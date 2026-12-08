package relayer

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os/exec"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/astrooracle/offchain/pkg/aggregator"
	"github.com/astrooracle/offchain/pkg/protocol"
)

const (
	defaultBaseGasWanted        uint64 = 10_000_000
	defaultPerObsGasWanted      uint64 = 11_500_000
	defaultGasPriceUgnotPer1k   uint64 = 2
	defaultMinGasFeeUgnot       uint64 = 25_000
	defaultMaxRetries                  = 3
	defaultRetryDelay                  = 4 * time.Second
	defaultMinBalanceUgnot      uint64 = 10_000_000 // 10 GNOT
)

// FeedRule defines push triggers for one feed.
type FeedRule struct {
	FeedID       string
	HeartbeatSec int64
	DeviationBps uint64
}

// LastPushed records the most recent on-chain push state per feed.
type LastPushed struct {
	Price     uint64
	Timestamp int64
}

// Broadcaster submits batched feed updates to a Gno.land chain.
type Broadcaster interface {
	Name() string
	BroadcastBatch(ctx context.Context, updates []protocol.BatchFeedUpdate) (string, error)
}

// GasReporter is an optional interface implemented by broadcasters that capture gas used.
type GasReporter interface {
	LastGasUsed() uint64
}

// ShouldPush determines whether a feed bundle should be pushed based on first push, heartbeat, or deviation.
func ShouldPush(rule FeedRule, bundle aggregator.PriceBundle, last LastPushed, hasLast bool, now int64) (bool, string) {
	if !bundle.QuorumMet || len(bundle.Observations) == 0 {
		return false, "quorum_not_met"
	}
	if !hasLast {
		return true, "initial"
	}
	if bundle.MedianTimestamp <= last.Timestamp {
		return false, "no_newer_timestamp"
	}
	if rule.HeartbeatSec > 0 && now-last.Timestamp >= rule.HeartbeatSec {
		return true, "heartbeat"
	}
	if rule.DeviationBps > 0 && deviationBps(last.Price, bundle.MedianPrice) >= rule.DeviationBps {
		return true, "deviation"
	}
	return false, "within_bounds"
}

func deviationBps(oldPrice, newPrice uint64) uint64 {
	if oldPrice == 0 {
		return 0
	}
	var diff uint64
	if newPrice >= oldPrice {
		diff = newPrice - oldPrice
	} else {
		diff = oldPrice - newPrice
	}
	return (diff * 10000) / oldPrice
}

// FailoverBroadcaster attempts multiple Broadcaster backends (e.g., RPC endpoints) in order.
type FailoverBroadcaster struct {
	backends    []Broadcaster
	lastGasUsed atomic.Uint64
}

// NewFailoverBroadcaster constructs a FailoverBroadcaster.
func NewFailoverBroadcaster(backends ...Broadcaster) (*FailoverBroadcaster, error) {
	if len(backends) == 0 {
		return nil, errors.New("relayer: at least one broadcaster required")
	}
	return &FailoverBroadcaster{backends: backends}, nil
}

func (f *FailoverBroadcaster) Name() string { return "failover" }

// LastGasUsed returns the gas used reported by the last successful backend.
func (f *FailoverBroadcaster) LastGasUsed() uint64 {
	return f.lastGasUsed.Load()
}

func (f *FailoverBroadcaster) BroadcastBatch(ctx context.Context, updates []protocol.BatchFeedUpdate) (string, error) {
	var errs []string
	for _, b := range f.backends {
		txHash, err := b.BroadcastBatch(ctx, updates)
		if err == nil {
			if reporter, ok := b.(GasReporter); ok {
				f.lastGasUsed.Store(reporter.LastGasUsed())
			}
			return txHash, nil
		}
		errs = append(errs, fmt.Sprintf("%s: %v", b.Name(), err))
	}
	return "", fmt.Errorf("all RPC broadcasters failed: %s", strings.Join(errs, "; "))
}

// CommandRunner abstracts exec.CommandContext for unit testing gnokey calls.
type CommandRunner func(ctx context.Context, name string, args ...string) ([]byte, error)

// GnokeyBroadcaster executes `gnokey maketx call` against a specific Gno RPC endpoint.
type GnokeyBroadcaster struct {
	GnokeyBin             string
	HomeDir               string
	KeyName               string
	ChainID               string
	Remote                string
	RealmPath             string
	GasFee                string
	GasWanted             string
	MaxDeposit            string
	Password              string
	UseStdinPassword      bool
	BaseGasWanted         uint64
	PerObsGasWanted       uint64
	GasPriceUgnotPer1kGas uint64
	MaxRetries            int
	RetryDelay            time.Duration
	SleepFn               func(time.Duration)
	Runner                CommandRunner

	lastGasUsed atomic.Uint64
}

func (g *GnokeyBroadcaster) Name() string {
	return "gnokey@" + g.Remote
}

// LastGasUsed returns the gas reported by gnokey during the most recent successful broadcast.
func (g *GnokeyBroadcaster) LastGasUsed() uint64 {
	return g.lastGasUsed.Load()
}

// EstimateGas computes conservative Onyx-calibrated gas-wanted and gas-fee (ugnot) for a batch.
func (g *GnokeyBroadcaster) EstimateGas(updates []protocol.BatchFeedUpdate) (gasWanted uint64, gasFeeUgnot uint64) {
	base := g.BaseGasWanted
	if base == 0 {
		base = defaultBaseGasWanted
	}
	perObs := g.PerObsGasWanted
	if perObs == 0 {
		perObs = defaultPerObsGasWanted
	}
	pricePer1k := g.GasPriceUgnotPer1kGas
	if pricePer1k == 0 {
		pricePer1k = defaultGasPriceUgnotPer1k
	}

	var totalObs uint64
	for _, u := range updates {
		totalObs += uint64(len(u.Observations))
	}
	if totalObs == 0 {
		totalObs = 1
	}

	gasWanted = base + perObs*totalObs
	gasFeeUgnot = ((gasWanted + 999) / 1000) * pricePer1k
	if gasFeeUgnot < defaultMinGasFeeUgnot {
		gasFeeUgnot = defaultMinGasFeeUgnot
	}
	return gasWanted, gasFeeUgnot
}

func (g *GnokeyBroadcaster) BroadcastBatch(ctx context.Context, updates []protocol.BatchFeedUpdate) (string, error) {
	if len(updates) == 0 {
		return "", errors.New("empty batch")
	}
	bin := g.GnokeyBin
	if bin == "" {
		bin = "gnokey"
	}

	estGasWanted, estGasFee := g.EstimateGas(updates)
	gasWanted := strings.TrimSpace(g.GasWanted)
	if gasWanted == "" || strings.EqualFold(gasWanted, "auto") {
		gasWanted = strconv.FormatUint(estGasWanted, 10)
	}
	gasFee := strings.TrimSpace(g.GasFee)
	if gasFee == "" || strings.EqualFold(gasFee, "auto") {
		gasFee = fmt.Sprintf("%dugnot", estGasFee)
	}

	var funcName string
	var callArgs []string
	if len(updates) == 1 {
		packed, err := protocol.PackObservations(updates[0].Observations)
		if err != nil {
			return "", err
		}
		funcName = "UpdatePricePacked"
		callArgs = []string{"-args", updates[0].FeedID, "-args", packed}
	} else {
		packedBatch, err := protocol.PackBatch(updates)
		if err != nil {
			return "", err
		}
		funcName = "UpdatePricesBatchPacked"
		callArgs = []string{"-args", packedBatch}
	}

	args := []string{
		"maketx", "call",
		"-pkgpath", g.RealmPath,
		"-func", funcName,
		"-gas-fee", gasFee,
		"-gas-wanted", gasWanted,
		"-chainid", g.ChainID,
		"-remote", g.Remote,
		"-broadcast=true",
	}
	if g.HomeDir != "" {
		args = append(args, "-home", g.HomeDir)
	}
	if g.MaxDeposit != "" {
		args = append(args, "-max-deposit", g.MaxDeposit)
	}
	if g.UseStdinPassword || g.Password != "" {
		args = append(args, "-insecure-password-stdin=true")
	}
	args = append(args, callArgs...)
	args = append(args, g.KeyName)

	runner := g.Runner
	if runner == nil {
		runner = func(c context.Context, name string, a ...string) ([]byte, error) {
			cmd := exec.CommandContext(c, name, a...)
			if g.UseStdinPassword || g.Password != "" {
				cmd.Stdin = strings.NewReader(g.Password + "\n")
			}
			return cmd.CombinedOutput()
		}
	}

	attempts := g.MaxRetries
	if attempts < 0 {
		attempts = 1
	} else if attempts == 0 {
		attempts = defaultMaxRetries
	}
	delay := g.RetryDelay
	if delay <= 0 {
		delay = defaultRetryDelay
	}

	var lastErr error
	for attempt := 1; attempt <= attempts; attempt++ {
		outBytes, err := runner(ctx, bin, args...)
		out := strings.TrimSpace(string(outBytes))
		if err == nil {
			txHash, gasUsed := ParseGnokeyOutput(out)
			if gasUsed > 0 {
				g.lastGasUsed.Store(gasUsed)
			}
			if txHash != "" {
				return txHash, nil
			}
			return out, nil
		}

		lastErr = fmt.Errorf("%w: %s", err, out)
		if attempt < attempts && isTransientRPCError(out+" "+err.Error()) {
			if !sleepWithContext(ctx, delay, g.SleepFn) {
				return "", ctx.Err()
			}
			continue
		}
		return "", lastErr
	}
	return "", lastErr
}

// ParseGnokeyOutput extracts TX HASH and GAS USED fields emitted by gnokey maketx call.
func ParseGnokeyOutput(out string) (txHash string, gasUsed uint64) {
	for _, rawLine := range strings.Split(out, "\n") {
		line := strings.TrimSpace(rawLine)
		if strings.HasPrefix(line, "TX HASH:") {
			txHash = strings.TrimSpace(strings.TrimPrefix(line, "TX HASH:"))
		} else if strings.HasPrefix(line, "GAS USED:") {
			valStr := strings.TrimSpace(strings.TrimPrefix(line, "GAS USED:"))
			if parsed, err := strconv.ParseUint(valStr, 10, 64); err == nil {
				gasUsed = parsed
			}
		}
	}
	return txHash, gasUsed
}

func isTransientRPCError(msg string) bool {
	lower := strings.ToLower(msg)
	for _, needle := range []string{
		"unexpected node",
		"getblocknode",
		"invalid sequence",
		"timeout",
		"eof",
		"connection reset",
		"connection refused",
	} {
		if strings.Contains(lower, needle) {
			return true
		}
	}
	return false
}

func sleepWithContext(ctx context.Context, d time.Duration, sleepFn func(time.Duration)) bool {
	if sleepFn != nil {
		if ctx.Err() != nil {
			return false
		}
		sleepFn(d)
		return ctx.Err() == nil
	}
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-t.C:
		return true
	}
}

// DryRunBroadcaster logs packed payloads without broadcasting on-chain transactions.
type DryRunBroadcaster struct {
	seq int
}

func (d *DryRunBroadcaster) Name() string { return "dry-run" }

func (d *DryRunBroadcaster) BroadcastBatch(_ context.Context, updates []protocol.BatchFeedUpdate) (string, error) {
	if _, err := protocol.PackBatch(updates); err != nil {
		return "", err
	}
	d.seq++
	return fmt.Sprintf("dry-run-tx-%d-feeds-%d", d.seq, len(updates)), nil
}

// Relayer polls the aggregator Pull-API and broadcasts batched updates when rules trigger.
type Relayer struct {
	aggregatorURL string
	rules         map[string]FeedRule
	broadcaster   Broadcaster
	httpClient    *http.Client
	nowFn         func() time.Time

	mu                sync.RWMutex
	last              map[string]LastPushed
	lastTxHash        string
	lastPushUnix      int64
	lastGasUsed       uint64
	balanceUgnot      uint64
	balanceKnown      bool
	minBalanceUgnot   uint64
	consecutiveErrors uint64
	pushesTotal       uint64
	pushErrorsTotal   uint64
	notifier          *WebhookNotifier
}

// NewRelayer initializes a Relayer.
func NewRelayer(aggregatorURL string, rules []FeedRule, broadcaster Broadcaster) *Relayer {
	ruleMap := make(map[string]FeedRule, len(rules))
	for _, r := range rules {
		ruleMap[r.FeedID] = r
	}
	return &Relayer{
		aggregatorURL:   strings.TrimRight(aggregatorURL, "/"),
		rules:           ruleMap,
		broadcaster:     broadcaster,
		httpClient:      &http.Client{Timeout: 8 * time.Second},
		nowFn:           time.Now,
		last:            make(map[string]LastPushed),
		minBalanceUgnot: defaultMinBalanceUgnot,
	}
}

// SetNotifier attaches an optional webhook alert notifier.
func (r *Relayer) SetNotifier(notifier *WebhookNotifier) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.notifier = notifier
}

// SetMinBalanceUgnot sets the low-balance alert threshold in ugnot.
func (r *Relayer) SetMinBalanceUgnot(minUgnot uint64) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.minBalanceUgnot = minUgnot
}

// CheckBalance queries the relayer account balance on Gno RPC and alerts if below threshold.
func (r *Relayer) CheckBalance(ctx context.Context, rpcURL, address string) (uint64, error) {
	bal, err := QueryBalanceUgnot(ctx, r.httpClient, rpcURL, address)
	if err != nil {
		return 0, err
	}
	r.mu.Lock()
	r.balanceUgnot = bal
	r.balanceKnown = true
	threshold := r.minBalanceUgnot
	notifier := r.notifier
	r.mu.Unlock()

	if notifier != nil && threshold > 0 && bal < threshold {
		notifier.Notify(
			ctx,
			"low-balance:"+address,
			"warning",
			"Relayer GNOT balance low",
			fmt.Sprintf("address=%s balance=%dugnot (< %dugnot threshold)", address, bal, threshold),
		)
	}
	return bal, nil
}

// Step fetches all bundles from the aggregator, evaluates triggers, and broadcasts a single batch if needed.
func (r *Relayer) Step(ctx context.Context) (txHash string, pushed []string, err error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, r.aggregatorURL+"/v1/prices", nil)
	if err != nil {
		return "", nil, err
	}
	resp, err := r.httpClient.Do(req)
	if err != nil {
		r.recordError(ctx, "aggregator-unreachable", err)
		return "", nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		aggErr := fmt.Errorf("aggregator HTTP %d", resp.StatusCode)
		r.recordError(ctx, "aggregator-http", aggErr)
		return "", nil, aggErr
	}

	var payload struct {
		Feeds []aggregator.PriceBundle `json:"feeds"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		r.recordError(ctx, "aggregator-decode", err)
		return "", nil, err
	}

	now := r.nowFn().Unix()
	var batch []protocol.BatchFeedUpdate
	pendingState := make(map[string]LastPushed)

	r.mu.RLock()
	lastSnapshot := make(map[string]LastPushed, len(r.last))
	for k, v := range r.last {
		lastSnapshot[k] = v
	}
	notifier := r.notifier
	r.mu.RUnlock()

	seenFeeds := make(map[string]bool, len(payload.Feeds))
	for _, bundle := range payload.Feeds {
		rule, ok := r.rules[bundle.FeedID]
		if !ok {
			continue
		}
		seenFeeds[bundle.FeedID] = true
		if notifier != nil {
			if !bundle.QuorumMet {
				notifier.Notify(ctx, "quorum:"+bundle.FeedID, "warning",
					"Signer quorum below threshold",
					fmt.Sprintf("feed=%s signers=%d/%d", bundle.FeedID, bundle.SignerCount, bundle.Threshold))
			} else if rule.HeartbeatSec > 0 && bundle.MedianTimestamp > 0 && now-bundle.MedianTimestamp > rule.HeartbeatSec {
				notifier.Notify(ctx, "stale:"+bundle.FeedID, "warning",
					"Aggregator feed price stale",
					fmt.Sprintf("feed=%s age=%ds (> %ds)", bundle.FeedID, now-bundle.MedianTimestamp, rule.HeartbeatSec))
			}
		}

		last, hasLast := lastSnapshot[bundle.FeedID]
		okPush, _ := ShouldPush(rule, bundle, last, hasLast, now)
		if !okPush {
			continue
		}
		batch = append(batch, protocol.BatchFeedUpdate{
			FeedID:       bundle.FeedID,
			Observations: bundle.Observations,
		})
		pendingState[bundle.FeedID] = LastPushed{
			Price:     bundle.MedianPrice,
			Timestamp: bundle.MedianTimestamp,
		}
		pushed = append(pushed, bundle.FeedID)
	}

	if notifier != nil {
		for feedID := range r.rules {
			if !seenFeeds[feedID] {
				notifier.Notify(ctx, "missing:"+feedID, "warning",
					"Feed missing from Pull-API",
					fmt.Sprintf("feed=%s not returned by %s/v1/prices", feedID, r.aggregatorURL))
			}
		}
	}

	if len(batch) == 0 {
		return "", nil, nil
	}

	txHash, err = r.broadcaster.BroadcastBatch(ctx, batch)
	if err != nil {
		r.recordError(ctx, "broadcast-failed", err)
		return "", nil, err
	}

	var gasUsed uint64
	if reporter, ok := r.broadcaster.(GasReporter); ok {
		gasUsed = reporter.LastGasUsed()
	}

	r.mu.Lock()
	for id, st := range pendingState {
		r.last[id] = st
	}
	r.lastTxHash = txHash
	r.lastPushUnix = now
	if gasUsed > 0 {
		r.lastGasUsed = gasUsed
	}
	r.pushesTotal++
	r.consecutiveErrors = 0
	r.mu.Unlock()

	return txHash, pushed, nil
}

func (r *Relayer) recordError(ctx context.Context, key string, err error) {
	r.mu.Lock()
	r.pushErrorsTotal++
	r.consecutiveErrors++
	consec := r.consecutiveErrors
	notifier := r.notifier
	r.mu.Unlock()

	if notifier != nil && consec >= 3 {
		notifier.Notify(
			ctx,
			"relayer-error:"+key,
			"critical",
			fmt.Sprintf("Relayer failing (%d consecutive errors)", consec),
			err.Error(),
		)
	}
}

// Handler returns an HTTP handler exposing `/health` and Prometheus `/metrics`.
func (r *Relayer) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", r.handleHealth)
	mux.HandleFunc("/metrics", r.handleMetrics)
	return mux
}

func (r *Relayer) handleHealth(w http.ResponseWriter, _ *http.Request) {
	r.mu.RLock()
	status := "ok"
	if r.consecutiveErrors >= 3 {
		status = "degraded"
	}
	resp := map[string]any{
		"status":             status,
		"pushes_total":       r.pushesTotal,
		"push_errors_total":  r.pushErrorsTotal,
		"consecutive_errors": r.consecutiveErrors,
		"balance_ugnot":      r.balanceUgnot,
		"balance_known":      r.balanceKnown,
		"last_tx_hash":       r.lastTxHash,
		"last_push_unix":     r.lastPushUnix,
		"last_gas_used":      r.lastGasUsed,
		"tracked_feeds":      len(r.rules),
	}
	r.mu.RUnlock()

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}

func (r *Relayer) handleMetrics(w http.ResponseWriter, _ *http.Request) {
	r.mu.RLock()
	pushes := r.pushesTotal
	errs := r.pushErrorsTotal
	consec := r.consecutiveErrors
	lastPush := r.lastPushUnix
	lastGas := r.lastGasUsed
	bal := r.balanceUgnot
	balKnown := r.balanceKnown
	feeds := make(map[string]LastPushed, len(r.last))
	for k, v := range r.last {
		feeds[k] = v
	}
	r.mu.RUnlock()

	feedIDs := make([]string, 0, len(feeds))
	for id := range feeds {
		feedIDs = append(feedIDs, id)
	}
	sort.Strings(feedIDs)

	var b strings.Builder
	b.WriteString("# HELP astro_relayer_pushes_total Total successful on-chain relayer batch broadcasts\n")
	b.WriteString("# TYPE astro_relayer_pushes_total counter\n")
	fmt.Fprintf(&b, "astro_relayer_pushes_total %d\n", pushes)

	b.WriteString("# HELP astro_relayer_push_errors_total Total failed relayer steps or broadcasts\n")
	b.WriteString("# TYPE astro_relayer_push_errors_total counter\n")
	fmt.Fprintf(&b, "astro_relayer_push_errors_total %d\n", errs)

	b.WriteString("# HELP astro_relayer_consecutive_errors Consecutive relayer errors\n")
	b.WriteString("# TYPE astro_relayer_consecutive_errors gauge\n")
	fmt.Fprintf(&b, "astro_relayer_consecutive_errors %d\n", consec)

	b.WriteString("# HELP astro_relayer_last_push_timestamp_seconds Unix timestamp of last successful push\n")
	b.WriteString("# TYPE astro_relayer_last_push_timestamp_seconds gauge\n")
	fmt.Fprintf(&b, "astro_relayer_last_push_timestamp_seconds %d\n", lastPush)

	b.WriteString("# HELP astro_relayer_last_gas_used Gas consumed by last gnokey transaction\n")
	b.WriteString("# TYPE astro_relayer_last_gas_used gauge\n")
	fmt.Fprintf(&b, "astro_relayer_last_gas_used %d\n", lastGas)

	if balKnown {
		b.WriteString("# HELP astro_relayer_balance_ugnot Current relayer wallet balance in ugnot\n")
		b.WriteString("# TYPE astro_relayer_balance_ugnot gauge\n")
		fmt.Fprintf(&b, "astro_relayer_balance_ugnot %d\n", bal)
	}

	b.WriteString("# HELP astro_relayer_feed_last_push_timestamp_seconds Last pushed timestamp per feed\n")
	b.WriteString("# TYPE astro_relayer_feed_last_push_timestamp_seconds gauge\n")
	for _, id := range feedIDs {
		fmt.Fprintf(&b, "astro_relayer_feed_last_push_timestamp_seconds{feed=%q} %d\n", id, feeds[id].Timestamp)
	}

	b.WriteString("# HELP astro_relayer_feed_last_price Last pushed fixed-point price per feed\n")
	b.WriteString("# TYPE astro_relayer_feed_last_price gauge\n")
	for _, id := range feedIDs {
		fmt.Fprintf(&b, "astro_relayer_feed_last_price{feed=%q} %d\n", id, feeds[id].Price)
	}

	w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
	_, _ = w.Write([]byte(b.String()))
}

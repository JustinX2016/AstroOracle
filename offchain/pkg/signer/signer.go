package signer

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/astrooracle/offchain/pkg/fetcher"
	"github.com/astrooracle/offchain/pkg/protocol"
)

// Config defines runtime parameters for an independent AstroOracle Signer node.
type Config struct {
	PrivateKey     ed25519.PrivateKey
	ChainID        string
	RealmPath      string
	Feeds          []string
	Decimals       uint8
	AggregatorURL  string
	AggregatorURLs []string
	BoltURLs       []string
	SubmitToken    string
	Region         string
	Moniker        string
	HTTPTimeout    time.Duration
	V3RealmPath    string
	V3ToleranceBps uint64
	V3MaxAgeSec    int64
	V3CosignToken  string
}

// SubmitPayload is posted to aggregator /v1/submit and bolt /v1/bolt/observations endpoints.
type SubmitPayload struct {
	FeedID      string                     `json:"feed_id"`
	Decimals    uint8                      `json:"decimals"`
	Region      string                     `json:"region,omitempty"`
	Moniker     string                     `json:"moniker,omitempty"`
	Observation protocol.SignedObservation `json:"observation"`
}

// TargetStatus exposes per-collector push delivery health for observability.
type TargetStatus struct {
	URL       string `json:"url"`
	Kind      string `json:"kind"` // "aggregator" | "bolt"
	OkTotal   uint64 `json:"ok_total"`
	ErrTotal  uint64 `json:"err_total"`
	LastOKTs  int64  `json:"last_ok_ts"`
	LastError string `json:"last_error,omitempty"`
}

type pushTarget struct {
	baseURL string
	postURL string
	kind    string // "aggregator" | "bolt"
}

// Node fetches reference prices, computes trimmed medians, signs Ed25519 payloads, and caches/pushes them.
type Node struct {
	cfg        Config
	fetcher    *fetcher.MultiFetcher
	httpClient *http.Client
	nowFn      func() time.Time
	startedAt  time.Time
	targets    []pushTarget

	mu          sync.RWMutex
	latest      map[string]protocol.SignedObservation
	targetStats map[string]*TargetStatus

	signedTotal  atomic.Uint64
	pushOkTotal  atomic.Uint64
	pushErrTotal atomic.Uint64
	lastSignedTs atomic.Int64
}

func cleanHeaderField(raw string, maxLen int) string {
	var b strings.Builder
	for _, r := range strings.TrimSpace(raw) {
		if r < 0x20 || r == 0x7f {
			continue
		}
		b.WriteRune(r)
		if b.Len() >= maxLen {
			break
		}
	}
	return strings.TrimSpace(b.String())
}

func mergeUniqueURLs(groups ...[]string) []string {
	seen := make(map[string]bool)
	var out []string
	for _, grp := range groups {
		for _, raw := range grp {
			u := strings.TrimRight(strings.TrimSpace(raw), "/")
			low := strings.ToLower(u)
			if !(strings.HasPrefix(low, "http://") || strings.HasPrefix(low, "https://")) {
				continue
			}
			if !seen[u] {
				seen[u] = true
				out = append(out, u)
			}
		}
	}
	return out
}

// NewNode creates a new independent Signer Node with multi-target push failover.
func NewNode(cfg Config, mf *fetcher.MultiFetcher) (*Node, error) {
	if len(cfg.PrivateKey) != ed25519.PrivateKeySize {
		return nil, fmt.Errorf("signer: invalid ed25519 private key length %d", len(cfg.PrivateKey))
	}
	if cfg.ChainID == "" || cfg.RealmPath == "" || len(cfg.Feeds) == 0 {
		return nil, fmt.Errorf("signer: chainID, realmPath, and feeds are required")
	}
	if cfg.Decimals == 0 {
		cfg.Decimals = protocol.DefaultDecimals
	}
	if cfg.HTTPTimeout <= 0 {
		cfg.HTTPTimeout = 5 * time.Second
	}

	cfg.Region = cleanHeaderField(cfg.Region, 32)
	cfg.Moniker = cleanHeaderField(cfg.Moniker, 64)
	cfg.SubmitToken = strings.TrimSpace(cfg.SubmitToken)
	cfg.V3RealmPath = strings.TrimSpace(cfg.V3RealmPath)
	cfg.V3CosignToken = strings.TrimSpace(cfg.V3CosignToken)
	if cfg.V3ToleranceBps == 0 {
		cfg.V3ToleranceBps = 50
	}
	if cfg.V3MaxAgeSec <= 0 {
		cfg.V3MaxAgeSec = 30
	}

	aggURLs := mergeUniqueURLs([]string{cfg.AggregatorURL}, cfg.AggregatorURLs)
	boltURLs := mergeUniqueURLs(cfg.BoltURLs)
	cfg.AggregatorURLs = aggURLs
	cfg.BoltURLs = boltURLs
	if len(aggURLs) > 0 {
		cfg.AggregatorURL = aggURLs[0]
	}

	targets := make([]pushTarget, 0, len(aggURLs)+len(boltURLs))
	targetStats := make(map[string]*TargetStatus, len(aggURLs)+len(boltURLs))
	for _, u := range aggURLs {
		targets = append(targets, pushTarget{
			baseURL: u,
			postURL: u + "/v1/submit",
			kind:    "aggregator",
		})
		targetStats["aggregator:"+u] = &TargetStatus{URL: u, Kind: "aggregator"}
	}
	for _, u := range boltURLs {
		targets = append(targets, pushTarget{
			baseURL: u,
			postURL: u + "/v1/bolt/observations",
			kind:    "bolt",
		})
		targetStats["bolt:"+u] = &TargetStatus{URL: u, Kind: "bolt"}
	}

	now := time.Now()
	return &Node{
		cfg:         cfg,
		fetcher:     mf,
		httpClient:  &http.Client{Timeout: cfg.HTTPTimeout},
		nowFn:       time.Now,
		startedAt:   now,
		targets:     targets,
		latest:      make(map[string]protocol.SignedObservation, len(cfg.Feeds)),
		targetStats: targetStats,
	}, nil
}

// PublicKeyHex returns the lowercase hex-encoded Ed25519 public key.
func (n *Node) PublicKeyHex() string {
	pub := n.cfg.PrivateKey.Public().(ed25519.PublicKey)
	return hex.EncodeToString(pub)
}

// PollOnce fetches and signs all configured feeds, caches snapshots, and pushes concurrently to targets.
func (n *Node) PollOnce(ctx context.Context) map[string]error {
	errs := make(map[string]error)
	for _, feedID := range n.cfg.Feeds {
		price, err := n.fetcher.FetchMedian(ctx, feedID)
		if err != nil {
			errs[feedID] = err
			continue
		}
		ts := n.nowFn().Unix()
		obs, err := protocol.SignObservation(
			n.cfg.PrivateKey,
			n.cfg.ChainID,
			n.cfg.RealmPath,
			feedID,
			price,
			n.cfg.Decimals,
			ts,
		)
		if err != nil {
			errs[feedID] = err
			continue
		}

		n.mu.Lock()
		n.latest[feedID] = obs
		n.mu.Unlock()
		n.signedTotal.Add(1)
		n.lastSignedTs.Store(ts)

		if len(n.targets) > 0 {
			if pushErr := n.fanoutObservation(ctx, feedID, obs); pushErr != nil {
				errs[feedID] = pushErr
			}
		}
	}
	return errs
}

func (n *Node) fanoutObservation(ctx context.Context, feedID string, obs protocol.SignedObservation) error {
	payload := SubmitPayload{
		FeedID:      feedID,
		Decimals:    n.cfg.Decimals,
		Region:      n.cfg.Region,
		Moniker:     n.cfg.Moniker,
		Observation: obs,
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	type targetResult struct {
		kind string
		err  error
	}
	resCh := make(chan targetResult, len(n.targets))
	var wg sync.WaitGroup

	for _, t := range n.targets {
		wg.Add(1)
		go func(tgt pushTarget) {
			defer wg.Done()
			pushErr := n.postWithRetry(ctx, tgt, body)
			resCh <- targetResult{kind: tgt.kind, err: pushErr}
		}(t)
	}
	wg.Wait()
	close(resCh)

	aggTotal, aggOK := 0, 0
	boltTotal, boltOK := 0, 0
	var firstAggErr, firstBoltErr error

	for r := range resCh {
		if r.kind == "aggregator" {
			aggTotal++
			if r.err == nil {
				aggOK++
			} else if firstAggErr == nil {
				firstAggErr = r.err
			}
		} else {
			boltTotal++
			if r.err == nil {
				boltOK++
			} else if firstBoltErr == nil {
				firstBoltErr = r.err
			}
		}
	}

	if aggTotal > 0 {
		if aggOK == 0 {
			return firstAggErr
		}
		return nil
	}
	if boltTotal > 0 && boltOK == 0 {
		return firstBoltErr
	}
	return nil
}

func (n *Node) postWithRetry(ctx context.Context, tgt pushTarget, body []byte) error {
	var lastErr error
	for attempt := 0; attempt < 2; attempt++ {
		if attempt > 0 {
			timer := time.NewTimer(150 * time.Millisecond)
			select {
			case <-ctx.Done():
				timer.Stop()
				n.recordTargetOutcome(tgt, ctx.Err())
				return ctx.Err()
			case <-timer.C:
			}
		}
		retryable, err := n.postOnce(ctx, tgt.postURL, body)
		if err == nil {
			n.recordTargetOutcome(tgt, nil)
			return nil
		}
		lastErr = err
		if !retryable {
			break
		}
	}
	n.recordTargetOutcome(tgt, lastErr)
	return lastErr
}

func (n *Node) postOnce(ctx context.Context, postURL string, body []byte) (retryable bool, err error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, postURL, bytes.NewReader(body))
	if err != nil {
		return false, err
	}
	req.Header.Set("Content-Type", "application/json")
	if n.cfg.SubmitToken != "" {
		req.Header.Set("Authorization", "Bearer "+n.cfg.SubmitToken)
	}
	if n.cfg.Region != "" {
		req.Header.Set("X-Astro-Region", n.cfg.Region)
	}
	if n.cfg.Moniker != "" {
		req.Header.Set("X-Astro-Moniker", n.cfg.Moniker)
	}

	resp, err := n.httpClient.Do(req)
	if err != nil {
		return true, err
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))

	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		return false, nil
	}
	return resp.StatusCode >= 500 || resp.StatusCode == http.StatusTooManyRequests, fmt.Errorf("%s returned HTTP %d", postURL, resp.StatusCode)
}

func (n *Node) recordTargetOutcome(tgt pushTarget, err error) {
	key := tgt.kind + ":" + tgt.baseURL
	nowUnix := n.nowFn().Unix()

	n.mu.Lock()
	st := n.targetStats[key]
	if st != nil {
		if err == nil {
			st.OkTotal++
			st.LastOKTs = nowUnix
			st.LastError = ""
		} else {
			st.ErrTotal++
			st.LastError = err.Error()
		}
	}
	n.mu.Unlock()

	if err == nil {
		n.pushOkTotal.Add(1)
	} else {
		n.pushErrTotal.Add(1)
	}
}

// Snapshot returns a copy of the latest signed observation per feed.
func (n *Node) Snapshot() map[string]protocol.SignedObservation {
	n.mu.RLock()
	defer n.mu.RUnlock()
	out := make(map[string]protocol.SignedObservation, len(n.latest))
	for k, v := range n.latest {
		out[k] = v
	}
	return out
}

// TargetStatuses returns sorted per-target delivery counters.
func (n *Node) TargetStatuses() []TargetStatus {
	n.mu.RLock()
	defer n.mu.RUnlock()
	out := make([]TargetStatus, 0, len(n.targetStats))
	for _, st := range n.targetStats {
		out = append(out, *st)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Kind != out[j].Kind {
			return out[i].Kind < out[j].Kind
		}
		return out[i].URL < out[j].URL
	})
	return out
}

// Handler exposes GET /v1/observations, GET /latest, GET /health, GET /metrics, and POST /v3/cosign.
func (n *Node) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", n.handleHealth)
	mux.HandleFunc("/v1/observations", n.handleObservations)
	mux.HandleFunc("/latest", n.handleObservations)
	mux.HandleFunc("/metrics", n.handleMetrics)
	mux.HandleFunc("/v3/cosign", n.handleV3Cosign)
	return mux
}

func (n *Node) handleHealth(w http.ResponseWriter, _ *http.Request) {
	n.mu.RLock()
	cached := len(n.latest)
	n.mu.RUnlock()

	uptime := int64(n.nowFn().Sub(n.startedAt).Seconds())
	if uptime < 0 {
		uptime = 0
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status":         "ok",
		"pub_key_hex":    n.PublicKeyHex(),
		"moniker":        n.cfg.Moniker,
		"region":         n.cfg.Region,
		"chain_id":       n.cfg.ChainID,
		"realm_path":     n.cfg.RealmPath,
		"uptime_sec":     uptime,
		"signed_total":   n.signedTotal.Load(),
		"push_ok_total":  n.pushOkTotal.Load(),
		"push_err_total": n.pushErrTotal.Load(),
		"last_signed_ts": n.lastSignedTs.Load(),
		"feeds_cached":   cached,
		"targets":        n.TargetStatuses(),
	})
}

func (n *Node) handleObservations(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"pub_key_hex":  n.PublicKeyHex(),
		"moniker":      n.cfg.Moniker,
		"region":       n.cfg.Region,
		"chain_id":     n.cfg.ChainID,
		"realm_path":   n.cfg.RealmPath,
		"observations": n.Snapshot(),
	})
}

func (n *Node) handleMetrics(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
	uptime := int64(n.nowFn().Sub(n.startedAt).Seconds())
	if uptime < 0 {
		uptime = 0
	}

	var b strings.Builder
	b.WriteString("# HELP astro_signer_uptime_seconds Signer process uptime in seconds\n")
	b.WriteString("# TYPE astro_signer_uptime_seconds gauge\n")
	fmt.Fprintf(&b, "astro_signer_uptime_seconds %d\n", uptime)
	b.WriteString("# HELP astro_signer_signed_total Total feed observations signed\n")
	b.WriteString("# TYPE astro_signer_signed_total counter\n")
	fmt.Fprintf(&b, "astro_signer_signed_total %d\n", n.signedTotal.Load())
	b.WriteString("# HELP astro_signer_last_signed_timestamp Unix timestamp of last signed observation\n")
	b.WriteString("# TYPE astro_signer_last_signed_timestamp gauge\n")
	fmt.Fprintf(&b, "astro_signer_last_signed_timestamp %d\n", n.lastSignedTs.Load())

	targets := n.TargetStatuses()
	b.WriteString("# HELP astro_signer_push_ok_total Successful observation pushes per target\n")
	b.WriteString("# TYPE astro_signer_push_ok_total counter\n")
	for _, tgt := range targets {
		fmt.Fprintf(&b, "astro_signer_push_ok_total{target=%q,kind=%q} %d\n", tgt.URL, tgt.Kind, tgt.OkTotal)
	}
	b.WriteString("# HELP astro_signer_push_err_total Failed observation pushes per target\n")
	b.WriteString("# TYPE astro_signer_push_err_total counter\n")
	for _, tgt := range targets {
		fmt.Fprintf(&b, "astro_signer_push_err_total{target=%q,kind=%q} %d\n", tgt.URL, tgt.Kind, tgt.ErrTotal)
	}

	_, _ = w.Write([]byte(b.String()))
}

package keeper

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/astrooracle/offchain/pkg/client"
	"github.com/astrooracle/offchain/pkg/protocol"
	"github.com/astrooracle/offchain/pkg/relayer"
)

const (
	defaultFulfillGasWanted uint64 = 45_000_000
	defaultFulfillGasFee           = "150000ugnot"
	defaultCancelGasWanted  uint64 = 15_000_000
	defaultCancelGasFee            = "50000ugnot"
	defaultMaxDeposit              = "5000000ugnot"
	defaultMaxRetries              = 3
	defaultRetryDelay              = 2 * time.Second
	maxBackoffEntries              = 256
	baseRetryCooldown              = 10 * time.Second
	maxRetryCooldown               = 5 * time.Minute
	clientErrCooldown              = 10 * time.Minute
)

// CallBroadcaster broadcasts MsgCall transactions against a target Gno realm.
type CallBroadcaster interface {
	Call(ctx context.Context, realmPath, funcName string, args []string, gasWanted uint64, gasFee, maxDeposit string) (string, error)
}

// DryRunCaller simulates MsgCall transactions without executing gnokey.
type DryRunCaller struct {
	seq atomic.Uint64
}

func (d *DryRunCaller) Call(_ context.Context, realmPath, funcName string, args []string, _ uint64, _, _ string) (string, error) {
	id := d.seq.Add(1)
	return fmt.Sprintf("dry-run-keeper-%d-%s.%s(%d args)", id, realmPath, funcName, len(args)), nil
}

// CommandRunner abstracts exec.CommandContext for testing GnokeyCaller.
type CommandRunner func(ctx context.Context, name string, args ...string) ([]byte, error)

// GnokeyCaller invokes `gnokey maketx call` and pipes raw LF password on stdin.
type GnokeyCaller struct {
	GnokeyBin        string
	HomeDir          string
	KeyName          string
	ChainID          string
	Remote           string
	Password         string
	UseStdinPassword bool
	MaxRetries       int
	RetryDelay       time.Duration
	Runner           CommandRunner
}

func (g *GnokeyCaller) Call(
	ctx context.Context,
	realmPath, funcName string,
	args []string,
	gasWanted uint64,
	gasFee, maxDeposit string,
) (string, error) {
	bin := strings.TrimSpace(g.GnokeyBin)
	if bin == "" {
		bin = "gnokey"
	}
	cmdArgs := []string{
		"maketx", "call",
		"-pkgpath", realmPath,
		"-func", funcName,
		"-gas-fee", gasFee,
		"-gas-wanted", strconv.FormatUint(gasWanted, 10),
		"-chainid", g.ChainID,
		"-remote", g.Remote,
		"-broadcast=true",
	}
	if strings.TrimSpace(g.HomeDir) != "" {
		cmdArgs = append(cmdArgs, "-home", g.HomeDir)
	}
	if strings.TrimSpace(maxDeposit) != "" {
		cmdArgs = append(cmdArgs, "-max-deposit", maxDeposit)
	}
	if g.UseStdinPassword || g.Password != "" {
		cmdArgs = append(cmdArgs, "-insecure-password-stdin=true")
	}
	for _, a := range args {
		cmdArgs = append(cmdArgs, "-args", a)
	}
	cmdArgs = append(cmdArgs, g.KeyName)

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
	if attempts <= 0 {
		attempts = defaultMaxRetries
	}
	delay := g.RetryDelay
	if delay <= 0 {
		delay = defaultRetryDelay
	}

	var lastErr error
	for attempt := 1; attempt <= attempts; attempt++ {
		outBytes, err := runner(ctx, bin, cmdArgs...)
		out := strings.TrimSpace(string(outBytes))
		if err == nil {
			txHash, _ := relayer.ParseGnokeyOutput(out)
			if txHash != "" {
				return txHash, nil
			}
			return out, nil
		}
		lastErr = fmt.Errorf("%w: %s", err, out)
		if attempt < attempts && isTransientKeeperRPCError(out+" "+err.Error()) {
			t := time.NewTimer(delay)
			select {
			case <-ctx.Done():
				t.Stop()
				return "", ctx.Err()
			case <-t.C:
			}
			continue
		}
		return "", lastErr
	}
	return "", lastErr
}

func isTransientKeeperRPCError(msg string) bool {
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

// Config configures the Astro VRF + Astro Functions automated keeper.
type Config struct {
	RPCURL           string
	VRFRealm         string
	VRFAPIURL        string
	FunctionsRealm   string
	FunctionsAPIURL  string
	AutoCancel       bool
	FulfillGasWanted uint64
	FulfillGasFee    string
	MaxDeposit       string
	CancelGasWanted  uint64
	CancelGasFee     string
}

// StepSummary reports actions performed in one Keeper polling tick.
type StepSummary struct {
	BlockHeight        int64    `json:"block_height"`
	VRFFulfilled       int      `json:"vrf_fulfilled"`
	VRFCancelled       int      `json:"vrf_cancelled"`
	FunctionsFulfilled int      `json:"functions_fulfilled"`
	FunctionsCancelled int      `json:"functions_cancelled"`
	TxHashes           []string `json:"tx_hashes,omitempty"`
	Errors             []string `json:"errors,omitempty"`
}

type backoffState struct {
	failures   int
	until      time.Time
	lastReason string
}

// Keeper polls on-chain VRF & Functions active queues, fetches M-of-N proofs from off-chain APIs, and settles requests on Gno.land.
type Keeper struct {
	cfg        Config
	httpClient *http.Client
	apiClient  *client.Client
	caller     CallBroadcaster
	nowFn      func() time.Time

	mu                 sync.RWMutex
	backoff            map[string]backoffState
	notifier           *relayer.WebhookNotifier
	lastBlockHeight    int64
	lastStepUnix       int64
	lastTxHash         string
	vrfFulfilledTotal  uint64
	vrfCancelledTotal  uint64
	funcFulfilledTotal uint64
	funcCancelledTotal uint64
	errorsTotal        uint64
	balanceUgnot       uint64
	balanceKnown       bool
	minBalanceUgnot    uint64
}

// New initializes a Keeper. apiBaseURL can be any non-empty base URL (the specific VRFAPIURL / FunctionsAPIURL come from Config).
func New(cfg Config, caller CallBroadcaster) (*Keeper, error) {
	if strings.TrimSpace(cfg.RPCURL) == "" {
		return nil, errors.New("keeper: RPCURL is required")
	}
	if caller == nil {
		caller = &DryRunCaller{}
	}
	if cfg.FulfillGasWanted == 0 {
		cfg.FulfillGasWanted = defaultFulfillGasWanted
	}
	if strings.TrimSpace(cfg.FulfillGasFee) == "" {
		cfg.FulfillGasFee = defaultFulfillGasFee
	}
	if strings.TrimSpace(cfg.MaxDeposit) == "" {
		cfg.MaxDeposit = defaultMaxDeposit
	}
	if cfg.CancelGasWanted == 0 {
		cfg.CancelGasWanted = defaultCancelGasWanted
	}
	if strings.TrimSpace(cfg.CancelGasFee) == "" {
		cfg.CancelGasFee = defaultCancelGasFee
	}

	dummyAgg := strings.TrimSpace(cfg.VRFAPIURL)
	if dummyAgg == "" {
		dummyAgg = strings.TrimSpace(cfg.FunctionsAPIURL)
	}
	if dummyAgg == "" {
		dummyAgg = "http://127.0.0.1:8791"
	}
	apiClient, err := client.New(dummyAgg)
	if err != nil {
		return nil, err
	}

	return &Keeper{
		cfg:        cfg,
		httpClient: &http.Client{Timeout: 10 * time.Second},
		apiClient:  apiClient,
		caller:     caller,
		nowFn:      time.Now,
		backoff:    make(map[string]backoffState),
	}, nil
}

// SetNotifier attaches an optional webhook notifier for keeper alerts.
func (k *Keeper) SetNotifier(n *relayer.WebhookNotifier) {
	k.mu.Lock()
	defer k.mu.Unlock()
	k.notifier = n
}

// CheckBalance queries keeper address GNOT balance and alerts when below minUgnot.
func (k *Keeper) CheckBalance(ctx context.Context, address string, minUgnot uint64) (uint64, error) {
	cleanAddr := strings.TrimSpace(address)
	if cleanAddr == "" {
		return 0, nil
	}
	bal, err := relayer.QueryBalanceUgnot(ctx, k.httpClient, k.cfg.RPCURL, cleanAddr)
	if err != nil {
		return 0, err
	}
	k.mu.Lock()
	k.balanceUgnot = bal
	k.balanceKnown = true
	k.minBalanceUgnot = minUgnot
	notifier := k.notifier
	k.mu.Unlock()

	if notifier != nil && minUgnot > 0 && bal < minUgnot {
		notifier.Notify(
			ctx,
			"keeper-low-balance:"+cleanAddr,
			"warning",
			"Keeper GNOT balance low",
			fmt.Sprintf("address=%s balance=%dugnot (< %dugnot threshold)", cleanAddr, bal, minUgnot),
		)
	}
	return bal, nil
}

func (k *Keeper) isInCooldown(key string, now time.Time) bool {
	k.mu.RLock()
	st, ok := k.backoff[key]
	k.mu.RUnlock()
	if !ok {
		return false
	}
	return now.Before(st.until)
}

func (k *Keeper) clearCooldown(key string) {
	k.mu.Lock()
	delete(k.backoff, key)
	k.mu.Unlock()
}

func (k *Keeper) recordFailure(ctx context.Context, key string, now time.Time, err error) {
	var httpCode int
	var sc interface{ StatusCode() int }
	if errors.As(err, &sc) {
		httpCode = sc.StatusCode()
	}

	k.mu.Lock()
	if len(k.backoff) >= maxBackoffEntries {
		for bk, bv := range k.backoff {
			if !now.Before(bv.until) {
				delete(k.backoff, bk)
			}
		}
		if len(k.backoff) >= maxBackoffEntries {
			for bk := range k.backoff {
				delete(k.backoff, bk)
				break
			}
		}
	}
	prev := k.backoff[key]
	failures := prev.failures + 1
	cooldown := baseRetryCooldown * time.Duration(1<<minInt(failures-1, 5))
	if cooldown > maxRetryCooldown {
		cooldown = maxRetryCooldown
	}
	if httpCode == 400 || httpCode == 403 || httpCode == 422 {
		cooldown = clientErrCooldown
	}
	k.backoff[key] = backoffState{
		failures:   failures,
		until:      now.Add(cooldown),
		lastReason: err.Error(),
	}
	k.errorsTotal++
	notifier := k.notifier
	k.mu.Unlock()

	if notifier != nil && failures >= 3 {
		notifier.Notify(
			ctx,
			"keeper-fail:"+key,
			"error",
			"Keeper request processing failed",
			fmt.Sprintf("key=%s failures=%d err=%v", key, failures, err),
		)
	}
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

// Step checks current block height and settles or cancels pending VRF & Functions requests.
func (k *Keeper) Step(ctx context.Context) StepSummary {
	now := k.nowFn()
	var summary StepSummary

	height, err := protocol.QueryLatestBlockHeight(ctx, k.httpClient, k.cfg.RPCURL)
	if err != nil {
		k.mu.Lock()
		k.errorsTotal++
		k.mu.Unlock()
		summary.Errors = append(summary.Errors, fmt.Sprintf("block_height: %v", err))
		return summary
	}
	summary.BlockHeight = height

	if strings.TrimSpace(k.cfg.VRFRealm) != "" && strings.TrimSpace(k.cfg.VRFAPIURL) != "" {
		k.stepVRF(ctx, now, height, &summary)
	}
	if strings.TrimSpace(k.cfg.FunctionsRealm) != "" && strings.TrimSpace(k.cfg.FunctionsAPIURL) != "" {
		k.stepFunctions(ctx, now, height, &summary)
	}

	k.mu.Lock()
	k.lastBlockHeight = height
	k.lastStepUnix = now.Unix()
	if len(summary.TxHashes) > 0 {
		k.lastTxHash = summary.TxHashes[len(summary.TxHashes)-1]
	}
	k.vrfFulfilledTotal += uint64(summary.VRFFulfilled)
	k.vrfCancelledTotal += uint64(summary.VRFCancelled)
	k.funcFulfilledTotal += uint64(summary.FunctionsFulfilled)
	k.funcCancelledTotal += uint64(summary.FunctionsCancelled)
	k.mu.Unlock()

	return summary
}

func (k *Keeper) stepVRF(ctx context.Context, now time.Time, height int64, summary *StepSummary) {
	state, err := k.apiClient.FetchVRFState(ctx, k.cfg.RPCURL, k.cfg.VRFRealm)
	if err != nil {
		k.mu.Lock()
		k.errorsTotal++
		k.mu.Unlock()
		summary.Errors = append(summary.Errors, fmt.Sprintf("vrf_state: %v", err))
		return
	}
	if state.Paused {
		return
	}
	realmPath := state.RealmPath
	if strings.TrimSpace(realmPath) == "" {
		realmPath = k.cfg.VRFRealm
	}

	for _, req := range state.ActiveRequests {
		if req.Status != "PENDING" {
			continue
		}
		key := fmt.Sprintf("vrf:%d", req.ID)
		if k.isInCooldown(key, now) {
			continue
		}

		if state.MaxFulfillBlocks > 0 && height > req.RequestHeight+state.MaxFulfillBlocks {
			if k.cfg.AutoCancel {
				txHash, err := k.caller.Call(
					ctx,
					k.cfg.VRFRealm,
					"CancelExpiredRequest",
					[]string{strconv.FormatUint(req.ID, 10)},
					k.cfg.CancelGasWanted,
					k.cfg.CancelGasFee,
					k.cfg.MaxDeposit,
				)
				if err != nil {
					k.recordFailure(ctx, key, now, err)
					summary.Errors = append(summary.Errors, fmt.Sprintf("%s cancel: %v", key, err))
					continue
				}
				k.clearCooldown(key)
				summary.VRFCancelled++
				summary.TxHashes = append(summary.TxHashes, txHash)
			}
			continue
		}

		if height < req.RequestHeight+state.MinConfirmBlocks {
			continue
		}

		prove, err := k.apiClient.ProveVRF(ctx, k.cfg.VRFAPIURL, client.VRFProveRequest{
			RequestID:     req.ID,
			Seed:          req.Seed,
			Requester:     req.Requester,
			RequestHeight: req.RequestHeight,
			NumWords:      req.NumWords,
			VRFRealm:      realmPath,
		})
		if err != nil {
			k.recordFailure(ctx, key, now, err)
			summary.Errors = append(summary.Errors, fmt.Sprintf("%s prove: %v", key, err))
			continue
		}
		if !prove.QuorumMet || strings.TrimSpace(prove.PackedProofs) == "" {
			err = fmt.Errorf("vrf quorum not met (%d/%d)", prove.SignerCount, prove.Threshold)
			k.recordFailure(ctx, key, now, err)
			summary.Errors = append(summary.Errors, fmt.Sprintf("%s: %v", key, err))
			continue
		}

		txHash, err := k.caller.Call(
			ctx,
			k.cfg.VRFRealm,
			"FulfillRandomWords",
			[]string{strconv.FormatUint(req.ID, 10), prove.PackedProofs},
			k.cfg.FulfillGasWanted,
			k.cfg.FulfillGasFee,
			k.cfg.MaxDeposit,
		)
		if err != nil {
			k.recordFailure(ctx, key, now, err)
			summary.Errors = append(summary.Errors, fmt.Sprintf("%s fulfill: %v", key, err))
			continue
		}
		k.clearCooldown(key)
		summary.VRFFulfilled++
		summary.TxHashes = append(summary.TxHashes, txHash)
	}
}

func (k *Keeper) stepFunctions(ctx context.Context, now time.Time, height int64, summary *StepSummary) {
	state, err := k.apiClient.FetchFunctionsState(ctx, k.cfg.RPCURL, k.cfg.FunctionsRealm)
	if err != nil {
		k.mu.Lock()
		k.errorsTotal++
		k.mu.Unlock()
		summary.Errors = append(summary.Errors, fmt.Sprintf("functions_state: %v", err))
		return
	}
	if state.Paused {
		return
	}
	realmPath := state.RealmPath
	if strings.TrimSpace(realmPath) == "" {
		realmPath = k.cfg.FunctionsRealm
	}

	for _, req := range state.ActiveRequests {
		if req.Status != "PENDING" {
			continue
		}
		key := fmt.Sprintf("fn:%d", req.ID)
		if k.isInCooldown(key, now) {
			continue
		}

		if state.MaxFulfillBlocks > 0 && height > req.RequestHeight+state.MaxFulfillBlocks {
			if k.cfg.AutoCancel {
				txHash, err := k.caller.Call(
					ctx,
					k.cfg.FunctionsRealm,
					"CancelExpiredRequest",
					[]string{strconv.FormatUint(req.ID, 10)},
					k.cfg.CancelGasWanted,
					k.cfg.CancelGasFee,
					k.cfg.MaxDeposit,
				)
				if err != nil {
					k.recordFailure(ctx, key, now, err)
					summary.Errors = append(summary.Errors, fmt.Sprintf("%s cancel: %v", key, err))
					continue
				}
				k.clearCooldown(key)
				summary.FunctionsCancelled++
				summary.TxHashes = append(summary.TxHashes, txHash)
			}
			continue
		}

		execResp, err := k.apiClient.ExecuteFunction(ctx, k.cfg.FunctionsAPIURL, client.FunctionExecuteRequest{
			RequestID:      req.ID,
			URL:            req.URL,
			JSONPath:       req.JSONPath,
			ValueType:      req.ValueType,
			FunctionsRealm: realmPath,
		})
		if err != nil {
			k.recordFailure(ctx, key, now, err)
			summary.Errors = append(summary.Errors, fmt.Sprintf("%s execute: %v", key, err))
			continue
		}
		if !execResp.QuorumMet || strings.TrimSpace(execResp.PackedAttestations) == "" {
			err = fmt.Errorf("functions quorum not met (%d/%d)", execResp.SignerCount, execResp.Threshold)
			k.recordFailure(ctx, key, now, err)
			summary.Errors = append(summary.Errors, fmt.Sprintf("%s: %v", key, err))
			continue
		}

		txHash, err := k.caller.Call(
			ctx,
			k.cfg.FunctionsRealm,
			"FulfillRequest",
			[]string{
				strconv.FormatUint(req.ID, 10),
				strconv.Itoa(execResp.HTTPStatus),
				execResp.ResultValue,
				execResp.PackedAttestations,
			},
			k.cfg.FulfillGasWanted,
			k.cfg.FulfillGasFee,
			k.cfg.MaxDeposit,
		)
		if err != nil {
			k.recordFailure(ctx, key, now, err)
			summary.Errors = append(summary.Errors, fmt.Sprintf("%s fulfill: %v", key, err))
			continue
		}
		k.clearCooldown(key)
		summary.FunctionsFulfilled++
		summary.TxHashes = append(summary.TxHashes, txHash)
	}
}

// Handler exposes HTTP /health and /metrics endpoints for monitoring.
func (k *Keeper) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		k.mu.RLock()
		payload := map[string]any{
			"status":               "ok",
			"vrf_realm":            k.cfg.VRFRealm,
			"functions_realm":      k.cfg.FunctionsRealm,
			"last_block_height":    k.lastBlockHeight,
			"last_step_unix":       k.lastStepUnix,
			"last_tx_hash":         k.lastTxHash,
			"vrf_fulfilled_total":  k.vrfFulfilledTotal,
			"vrf_cancelled_total":  k.vrfCancelledTotal,
			"func_fulfilled_total": k.funcFulfilledTotal,
			"func_cancelled_total": k.funcCancelledTotal,
			"errors_total":         k.errorsTotal,
			"backoff_entries":      len(k.backoff),
			"balance_ugnot":        k.balanceUgnot,
			"balance_known":        k.balanceKnown,
			"auto_cancel":          k.cfg.AutoCancel,
		}
		k.mu.RUnlock()
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_ = json.NewEncoder(w).Encode(payload)
	})
	mux.HandleFunc("/metrics", func(w http.ResponseWriter, r *http.Request) {
		k.mu.RLock()
		lines := []string{
			fmt.Sprintf("astro_keeper_last_block_height %d", k.lastBlockHeight),
			fmt.Sprintf("astro_keeper_last_step_unix %d", k.lastStepUnix),
			fmt.Sprintf("astro_keeper_vrf_fulfilled_total %d", k.vrfFulfilledTotal),
			fmt.Sprintf("astro_keeper_vrf_cancelled_total %d", k.vrfCancelledTotal),
			fmt.Sprintf("astro_keeper_functions_fulfilled_total %d", k.funcFulfilledTotal),
			fmt.Sprintf("astro_keeper_functions_cancelled_total %d", k.funcCancelledTotal),
			fmt.Sprintf("astro_keeper_errors_total %d", k.errorsTotal),
			fmt.Sprintf("astro_keeper_backoff_entries %d", len(k.backoff)),
			fmt.Sprintf("astro_keeper_balance_ugnot %d", k.balanceUgnot),
		}
		k.mu.RUnlock()
		w.Header().Set("Content-Type", "text/plain; version=0.0.4")
		_, _ = w.Write([]byte(strings.Join(lines, "\n") + "\n"))
	})
	return mux
}

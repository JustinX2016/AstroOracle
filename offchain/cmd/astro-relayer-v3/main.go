package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/astrooracle/offchain/pkg/aggregator"
	"github.com/astrooracle/offchain/pkg/protocol"
	"github.com/astrooracle/offchain/pkg/relayer"
)

type v3OracleExport struct {
	CommitteeEpoch uint64 `json:"committee_epoch"`
	GlobalPaused   bool   `json:"global_paused"`
	Feeds          []struct {
		NumericID    uint16 `json:"numeric_id"`
		FeedID       string `json:"feed_id"`
		HeartbeatSec int64  `json:"heartbeat_sec"`
		Paused       bool   `json:"paused"`
		HasPrice     bool   `json:"has_price"`
		Price        uint64 `json:"price"`
		Timestamp    int64  `json:"timestamp"`
		RoundID      uint64 `json:"round_id"`
	} `json:"feeds"`
}

type relayerV3Daemon struct {
	aggURL          string
	rpcURL          string
	chainID         string
	v3Realm         string
	committeeRealm  string
	submitToken     string
	signers         []aggregator.V3SignerEndpoint
	gnokeyBin       string
	homeDir         string
	keyName         string
	password        string
	relayerAddr     string
	heartbeatSec    int64
	deviationBps    uint64
	gasWanted       string
	gasFee          string
	maxDeposit      string
	minBalanceUgnot uint64
	httpClient      *http.Client
	notifier        *relayer.WebhookNotifier

	mu              sync.RWMutex
	committeeEpoch  uint64
	threshold       int
	balanceUgnot    uint64
	balanceKnown    bool
	lowBalanceGuard bool
	pushesTotal     uint64
	noopTotal       uint64
	errorsTotal     uint64
	lastPushTs      int64
	lastTxHash      string
	lastGasUsed     uint64
	lastError       string
}

func main() {
	aggURL := flag.String("aggregator", envOrDefault("ASTRO_AGGREGATOR_URL", "http://127.0.0.1:18080"), "Aggregator Pull-API base URL")
	rpcURL := flag.String("gno-rpc", envOrDefault("ASTRO_GNO_RPC", "https://rpc.gno.land:443"), "Target Gno RPC URL")
	chainID := flag.String("chain-id", envOrDefault("ASTRO_CHAIN_ID", "gnoland-1"), "Target Gno chain ID")
	v3Realm := flag.String("v3-realm", envOrDefault("ASTRO_V3_REALM_PATH", "gno.land/r/nym-astro000/astrooracle/oracle_v3"), "Target oracle_v3 realm path")
	commRealm := flag.String("committee-realm", envOrDefault("ASTRO_COMMITTEE_REALM", "gno.land/r/nym-astro000/astrooracle/committee"), "Target v3 committee realm path")
	signersCSV := flag.String("v3-signers", envOrDefault("ASTRO_V3_SIGNERS", ""), "Comma-separated v3 cosigners (id:pubkeyHex:cosignURL)")
	submitToken := flag.String("submit-token", envOrDefault("ASTRO_SUBMIT_TOKEN", ""), "Bearer token for /v3/cosign")
	keyName := flag.String("key", envOrDefault("ASTRO_RELAYER_KEY", "mainnet-relayer"), "gnokey key name")
	gnokeyBin := flag.String("gnokey-bin", envOrDefault("GNOKEY_BIN", "/usr/local/bin/gnokey"), "gnokey executable path")
	homeDir := flag.String("home", envOrDefault("GNOHOME", ""), "gnokey home directory")
	password := flag.String("password", envOrDefault("ASTRO_RELAYER_PASSWORD", ""), "gnokey key password passed via stdin")
	relayerAddr := flag.String("address", envOrDefault("ASTRO_RELAYER_ADDRESS", ""), "Bech32 relayer address (g1...) for GNOT balance guard")
	heartbeatSec := flag.Int64("heartbeat", envOrDefaultInt64("ASTRO_V3_HEARTBEAT_SEC", 1800), "Heartbeat push interval in seconds")
	deviationBps := flag.Uint64("deviation-bps", envOrDefaultUint64("ASTRO_V3_DEVIATION_BPS", 50), "Deviation trigger in basis points")
	pollInterval := flag.Duration("interval", envOrDefaultDuration("ASTRO_V3_POLL_INTERVAL", 60*time.Second), "Evaluation loop interval")
	gasWanted := flag.String("gas-wanted", envOrDefault("ASTRO_V3_GAS_WANTED", "12000000"), "Tx gas wanted")
	gasFee := flag.String("gas-fee", envOrDefault("ASTRO_V3_GAS_FEE", "18000ugnot"), "Tx gas fee")
	maxDeposit := flag.String("max-deposit", envOrDefault("ASTRO_MAX_DEPOSIT", "5000000ugnot"), "Tx max storage deposit")
	minBalance := flag.Uint64("min-balance-ugnot", envOrDefaultUint64("ASTRO_MIN_BALANCE_UGNOT", 2_000_000), "Hard stop minimum balance in ugnot")
	listenAddr := flag.String("listen", envOrDefault("ASTRO_V3_RELAYER_LISTEN", "127.0.0.1:19091"), "HTTP listen address for /health and /metrics")
	alertWebhook := flag.String("alert-webhook", envOrDefault("ASTRO_ALERT_WEBHOOK_URL", ""), "Optional webhook URL for alerts")
	flag.Parse()

	signers, err := aggregator.ParseV3SignerEndpoints(*signersCSV, *submitToken)
	if err != nil {
		log.Fatalf("invalid -v3-signers: %v", err)
	}
	if len(signers) == 0 {
		log.Fatal("missing -v3-signers (ASTRO_V3_SIGNERS)")
	}

	d := &relayerV3Daemon{
		aggURL:          strings.TrimRight(strings.TrimSpace(*aggURL), "/"),
		rpcURL:          strings.TrimRight(strings.TrimSpace(*rpcURL), "/"),
		chainID:         strings.TrimSpace(*chainID),
		v3Realm:         strings.TrimSpace(*v3Realm),
		committeeRealm:  aggregator.DeriveCommitteeRealmPath(*v3Realm, *commRealm),
		submitToken:     strings.TrimSpace(*submitToken),
		signers:         signers,
		gnokeyBin:       strings.TrimSpace(*gnokeyBin),
		homeDir:         strings.TrimSpace(*homeDir),
		keyName:         strings.TrimSpace(*keyName),
		password:        *password,
		relayerAddr:     strings.TrimSpace(*relayerAddr),
		heartbeatSec:    *heartbeatSec,
		deviationBps:    *deviationBps,
		gasWanted:       strings.TrimSpace(*gasWanted),
		gasFee:          strings.TrimSpace(*gasFee),
		maxDeposit:      strings.TrimSpace(*maxDeposit),
		minBalanceUgnot: *minBalance,
		httpClient:      &http.Client{Timeout: 12 * time.Second},
	}
	if strings.TrimSpace(*alertWebhook) != "" {
		d.notifier = relayer.NewWebhookNotifier(*alertWebhook, 5*time.Minute)
	}

	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()

	mux := http.NewServeMux()
	mux.HandleFunc("/health", d.handleHealth)
	mux.HandleFunc("/metrics", d.handleMetrics)
	srv := &http.Server{
		Addr:              *listenAddr,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}
	go func() {
		log.Printf("astro-relayer-v3 listening on %s (chain=%s realm=%s min_balance=%dugnot)",
			*listenAddr, d.chainID, d.v3Realm, d.minBalanceUgnot)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Printf("relayer-v3 http server error: %v", err)
		}
	}()

	d.runCycle(ctx)
	ticker := time.NewTicker(*pollInterval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			sdCtx, sdCancel := context.WithTimeout(context.Background(), 3*time.Second)
			_ = srv.Shutdown(sdCtx)
			sdCancel()
			return
		case <-ticker.C:
			d.runCycle(ctx)
		}
	}
}

func (d *relayerV3Daemon) runCycle(ctx context.Context) {
	cCtx, cancel := context.WithTimeout(ctx, 45*time.Second)
	defer cancel()

	if err := d.evaluateAndPush(cCtx); err != nil {
		d.mu.Lock()
		d.errorsTotal++
		d.lastError = err.Error()
		d.mu.Unlock()
		log.Printf("[relayer-v3] cycle error: %v", err)
	}
}

func (d *relayerV3Daemon) evaluateAndPush(ctx context.Context) error {
	// 1. Query balance & update guard
	var bal uint64
	balKnown := false
	if d.relayerAddr != "" {
		b, err := relayer.QueryBalanceUgnot(ctx, d.httpClient, d.rpcURL, d.relayerAddr)
		if err != nil {
			return fmt.Errorf("query balance: %w", err)
		}
		bal = b
		balKnown = true
		d.mu.Lock()
		d.balanceUgnot = bal
		d.balanceKnown = true
		d.lowBalanceGuard = bal <= d.minBalanceUgnot
		d.mu.Unlock()
	}

	// 2. Query oracle_v3 & committee
	rawOracle, err := protocol.QueryRealmString(ctx, d.httpClient, d.rpcURL, d.v3Realm, "ExportStateJSON()")
	if err != nil {
		return fmt.Errorf("query oracle_v3: %w", err)
	}
	var ora v3OracleExport
	if err := json.Unmarshal([]byte(rawOracle), &ora); err != nil {
		return fmt.Errorf("decode oracle_v3: %w", err)
	}
	if ora.GlobalPaused || len(ora.Feeds) == 0 {
		d.recordNoop()
		return nil
	}

	epoch, thresh, err := aggregator.FetchV3CommitteeInfo(ctx, d.httpClient, d.rpcURL, d.committeeRealm)
	if err != nil {
		return fmt.Errorf("query committee: %w", err)
	}
	if thresh <= 0 {
		thresh = 1
	}
	d.mu.Lock()
	d.committeeEpoch = epoch
	d.threshold = thresh
	d.mu.Unlock()

	// 3. Query aggregator live medians
	aggPrices, aggDecs, err := d.fetchAggregatorPrices(ctx)
	if err != nil {
		return fmt.Errorf("fetch aggregator prices: %w", err)
	}

	// 4. Determine whether any registered non-paused feed requires update
	now := time.Now().Unix()
	needsPush := false
	feedIDMap := make(map[string]uint16, len(ora.Feeds))
	for _, f := range ora.Feeds {
		if f.NumericID > 0 {
			feedIDMap[f.FeedID] = f.NumericID
		}
		if f.Paused {
			continue
		}
		livePrice := aggPrices[f.FeedID]
		if livePrice == 0 {
			continue
		}
		if !f.HasPrice {
			needsPush = true
			continue
		}
		hb := d.heartbeatSec
		if hb <= 0 || (f.HeartbeatSec > 0 && f.HeartbeatSec < hb) {
			hb = f.HeartbeatSec
		}
		if hb > 0 && now-f.Timestamp >= hb {
			needsPush = true
			continue
		}
		if d.deviationBps > 0 && protocol.DeviationBps(f.Price, livePrice) >= d.deviationBps {
			needsPush = true
		}
	}

	if !needsPush {
		d.recordNoop()
		return nil
	}

	// 5. HARD SAFETY CHECK before calling gnokey
	if balKnown && bal <= d.minBalanceUgnot {
		log.Printf("[GUARD] balance %d <= min_balance %d ugnot; skipping broadcast", bal, d.minBalanceUgnot)
		if d.notifier != nil {
			d.notifier.Notify(ctx, "low-balance", "critical",
				"Mainnet oracle_v3 Relayer Low Balance Guard Triggered",
				fmt.Sprintf("address=%s balance=%dugnot <= min=%dugnot", d.relayerAddr, bal, d.minBalanceUgnot))
		}
		d.recordNoop()
		return nil
	}

	// 6. Build fresh M-of-N v3 Merkle batch locked to live committeeEpoch
	coord, err := aggregator.NewV3Coordinator(aggregator.V3Config{
		ChainID:        d.chainID,
		RealmPath:      d.v3Realm,
		CommitteeEpoch: epoch,
		Threshold:      thresh,
		FeedIDMap:      feedIDMap,
		Signers:        d.signers,
	})
	if err != nil {
		return fmt.Errorf("init v3 coordinator: %w", err)
	}
	snap, err := coord.RunRound(ctx, aggPrices, aggDecs)
	if err != nil {
		return fmt.Errorf("v3 cosign round: %w", err)
	}

	// 7. Broadcast UpdateBatchBase64 via gnokey
	args := []string{
		"maketx", "call",
		"-pkgpath", d.v3Realm,
		"-func", "UpdateBatchBase64",
		"-gas-fee", d.gasFee,
		"-gas-wanted", d.gasWanted,
		"-chainid", d.chainID,
		"-remote", d.rpcURL,
		"-broadcast=true",
	}
	if d.homeDir != "" {
		args = append(args, "-home", d.homeDir)
	}
	if d.maxDeposit != "" {
		args = append(args, "-max-deposit", d.maxDeposit)
	}
	if d.password != "" {
		args = append(args, "-insecure-password-stdin=true")
	}
	args = append(args, "-args", snap.BatchBase64, d.keyName)

	cmd := exec.CommandContext(ctx, d.gnokeyBin, args...)
	if d.password != "" {
		cmd.Stdin = strings.NewReader(d.password + "\n")
	}
	outBytes, execErr := cmd.CombinedOutput()
	out := strings.TrimSpace(string(outBytes))
	if execErr != nil {
		return fmt.Errorf("gnokey UpdateBatchBase64 failed (%v): %s", execErr, out)
	}
	txHash, gasUsed := relayer.ParseGnokeyOutput(out)

	// Re-query balance after broadcast
	if d.relayerAddr != "" {
		if postBal, bErr := relayer.QueryBalanceUgnot(ctx, d.httpClient, d.rpcURL, d.relayerAddr); bErr == nil {
			bal = postBal
		}
	}

	d.mu.Lock()
	d.pushesTotal++
	d.lastPushTs = time.Now().Unix()
	d.lastTxHash = txHash
	d.lastGasUsed = gasUsed
	d.lastError = ""
	if d.relayerAddr != "" {
		d.balanceUgnot = bal
		d.lowBalanceGuard = bal <= d.minBalanceUgnot
	}
	d.mu.Unlock()

	log.Printf("[relayer-v3] pushed epoch=%d feeds=%d signers=%d gas=%d tx=%s bal=%dugnot",
		epoch, len(snap.Feeds), snap.SignerCount, gasUsed, txHash, bal)
	return nil
}

func (d *relayerV3Daemon) recordNoop() {
	d.mu.Lock()
	d.noopTotal++
	d.lastError = ""
	d.mu.Unlock()
}

func (d *relayerV3Daemon) fetchAggregatorPrices(ctx context.Context) (map[string]uint64, map[string]uint8, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, d.aggURL+"/v1/prices", nil)
	if err != nil {
		return nil, nil, err
	}
	resp, err := d.httpClient.Do(req)
	if err != nil {
		return nil, nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, nil, fmt.Errorf("aggregator /v1/prices HTTP %d", resp.StatusCode)
	}
	var payload struct {
		Feeds []aggregator.PriceBundle `json:"feeds"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 2<<20)).Decode(&payload); err != nil {
		return nil, nil, err
	}
	prices := make(map[string]uint64, len(payload.Feeds))
	decs := make(map[string]uint8, len(payload.Feeds))
	for _, b := range payload.Feeds {
		if b.MedianPrice > 0 {
			prices[b.FeedID] = b.MedianPrice
			decs[b.FeedID] = b.Decimals
		}
	}
	return prices, decs, nil
}

func (d *relayerV3Daemon) handleHealth(w http.ResponseWriter, _ *http.Request) {
	d.mu.RLock()
	resp := map[string]any{
		"status":            "ok",
		"chain_id":          d.chainID,
		"realm_path":        d.v3Realm,
		"committee_epoch":   d.committeeEpoch,
		"threshold":         d.threshold,
		"relayer_address":   d.relayerAddr,
		"balance_ugnot":     d.balanceUgnot,
		"balance_known":     d.balanceKnown,
		"min_balance_ugnot": d.minBalanceUgnot,
		"low_balance_guard": d.lowBalanceGuard,
		"heartbeat_sec":     d.heartbeatSec,
		"deviation_bps":     d.deviationBps,
		"gas_wanted":        d.gasWanted,
		"gas_fee":           d.gasFee,
		"pushes_total":      d.pushesTotal,
		"noop_total":        d.noopTotal,
		"errors_total":      d.errorsTotal,
		"last_push_ts":      d.lastPushTs,
		"last_tx_hash":      d.lastTxHash,
		"last_gas_used":     d.lastGasUsed,
		"last_error":        d.lastError,
	}
	d.mu.RUnlock()
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}

func (d *relayerV3Daemon) handleMetrics(w http.ResponseWriter, _ *http.Request) {
	d.mu.RLock()
	bal := d.balanceUgnot
	pushes := d.pushesTotal
	noops := d.noopTotal
	errs := d.errorsTotal
	lastPush := d.lastPushTs
	lastGas := d.lastGasUsed
	guard := 0
	if d.lowBalanceGuard {
		guard = 1
	}
	d.mu.RUnlock()

	var b strings.Builder
	fmt.Fprintf(&b, "astro_relayer_v3_balance_ugnot %d\n", bal)
	fmt.Fprintf(&b, "astro_relayer_v3_min_balance_ugnot %d\n", d.minBalanceUgnot)
	fmt.Fprintf(&b, "astro_relayer_v3_low_balance_guard %d\n", guard)
	fmt.Fprintf(&b, "astro_relayer_v3_pushes_total %d\n", pushes)
	fmt.Fprintf(&b, "astro_relayer_v3_noop_total %d\n", noops)
	fmt.Fprintf(&b, "astro_relayer_v3_errors_total %d\n", errs)
	fmt.Fprintf(&b, "astro_relayer_v3_last_push_ts %d\n", lastPush)
	fmt.Fprintf(&b, "astro_relayer_v3_last_gas_used %d\n", lastGas)
	w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
	_, _ = w.Write([]byte(b.String()))
}

func envOrDefault(k, def string) string {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		return v
	}
	return def
}

func envOrDefaultInt64(k string, def int64) int64 {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		if n, err := strconv.ParseInt(v, 10, 64); err == nil {
			return n
		}
	}
	return def
}

func envOrDefaultUint64(k string, def uint64) uint64 {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		if n, err := strconv.ParseUint(v, 10, 64); err == nil {
			return n
		}
	}
	return def
}

func envOrDefaultDuration(k string, def time.Duration) time.Duration {
	if v := strings.TrimSpace(os.Getenv(k)); v != "" {
		if d, err := time.ParseDuration(v); err == nil && d > 0 {
			return d
		}
	}
	return def
}

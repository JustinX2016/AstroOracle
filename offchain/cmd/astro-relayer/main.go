package main

import (
	"context"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/astrooracle/offchain/pkg/relayer"
)

func main() {
	aggURL := flag.String("aggregator", envOrDefault("ASTRO_AGGREGATOR_URL", "http://127.0.0.1:8080"), "Aggregator Pull-API base URL")
	rpcCSV := flag.String("rpc-endpoints", envOrDefault("ASTRO_RPC_ENDPOINTS", "127.0.0.1:26657"), "Comma-separated Gno RPC endpoints for failover")
	chainID := flag.String("chain-id", envOrDefault("ASTRO_CHAIN_ID", "dev"), "Target Gno chain ID")
	realmPath := flag.String("realm", envOrDefault("ASTRO_REALM_PATH", "gno.land/r/astrooracle/oracle"), "Target Oracle realm path")
	keyName := flag.String("key", envOrDefault("ASTRO_RELAYER_KEY", "relayer"), "gnokey account name")
	gnokeyBin := flag.String("gnokey-bin", envOrDefault("GNOKEY_BIN", "gnokey"), "gnokey executable path")
	password := flag.String("password", envOrDefault("ASTRO_RELAYER_PASSWORD", ""), "gnokey key password passed via stdin")
	insecureStdin := flag.Bool("insecure-password-stdin", envOrDefault("ASTRO_INSECURE_PASSWORD_STDIN", "false") == "true", "pass password via gnokey stdin")
	homeDir := flag.String("home", envOrDefault("GNOHOME", ""), "optional gno home directory")
	gasFee := flag.String("gas-fee", envOrDefault("ASTRO_GAS_FEE", "auto"), "tx gas fee (or 'auto')")
	gasWanted := flag.String("gas-wanted", envOrDefault("ASTRO_GAS_WANTED", "auto"), "tx gas wanted (or 'auto')")
	gasPricePer1k := flag.Uint64("gas-price-per-1k", envOrDefaultUint64("ASTRO_GAS_PRICE_PER_1K", 2), "ugnot per 1000 gas when -gas-fee=auto")
	maxRetries := flag.Int("max-retries", envOrDefaultInt("ASTRO_MAX_RETRIES", 3), "max gnokey retry attempts on transient RPC errors")
	maxDeposit := flag.String("max-deposit", envOrDefault("ASTRO_MAX_DEPOSIT", "10000000ugnot"), "max storage deposit")
	feedsCSV := flag.String("feeds", envOrDefault("ASTRO_FEEDS", "GNOT/USD,BTC/USD,ETH/USD,USDC/USD,ATOM/USD"), "Comma-separated feed IDs")
	heartbeat := flag.Int64("heartbeat", envOrDefaultInt64("ASTRO_HEARTBEAT_SEC", 300), "Heartbeat push interval in seconds")
	deviationBps := flag.Uint64("deviation-bps", envOrDefaultUint64("ASTRO_DEVIATION_BPS", 50), "Deviation trigger in basis points")
	interval := flag.Duration("interval", 10*time.Second, "Relayer evaluation loop interval")
	listenAddr := flag.String("listen", envOrDefault("ASTRO_RELAYER_LISTEN", ":9091"), "HTTP listen address for /health and /metrics")
	relayerAddr := flag.String("address", envOrDefault("ASTRO_RELAYER_ADDRESS", ""), "Optional Bech32 address (g1...) for GNOT balance monitoring")
	minBalanceUgnot := flag.Uint64("min-balance-ugnot", envOrDefaultUint64("ASTRO_MIN_BALANCE_UGNOT", 10000000), "Minimum GNOT balance threshold in ugnot before alerting")
	alertWebhook := flag.String("alert-webhook", envOrDefault("ASTRO_ALERT_WEBHOOK_URL", ""), "Optional Discord/Slack/JSON webhook URL for alerts")
	dryRun := flag.Bool("dry-run", envOrDefault("ASTRO_DRY_RUN", "true") == "true", "Run without broadcasting transactions via gnokey")
	once := flag.Bool("once", false, "Run one balance check + one relayer step and exit")
	flag.Parse()

	endpoints := splitCSV(*rpcCSV)
	var bc relayer.Broadcaster
	if *dryRun {
		bc = &relayer.DryRunBroadcaster{}
	} else {
		backends := make([]relayer.Broadcaster, 0, len(endpoints))
		for _, ep := range endpoints {
			backends = append(backends, &relayer.GnokeyBroadcaster{
				GnokeyBin:             *gnokeyBin,
				HomeDir:               *homeDir,
				KeyName:               *keyName,
				ChainID:               *chainID,
				Remote:                ep,
				RealmPath:             *realmPath,
				GasFee:                *gasFee,
				GasWanted:             *gasWanted,
				GasPriceUgnotPer1kGas: *gasPricePer1k,
				MaxRetries:            *maxRetries,
				MaxDeposit:            *maxDeposit,
				Password:              *password,
				UseStdinPassword:      *insecureStdin || *password != "",
			})
		}
		fb, err := relayer.NewFailoverBroadcaster(backends...)
		if err != nil {
			log.Fatalf("init failover broadcaster: %v", err)
		}
		bc = fb
	}

	var rules []relayer.FeedRule
	for _, id := range splitCSV(*feedsCSV) {
		rules = append(rules, relayer.FeedRule{
			FeedID:       id,
			HeartbeatSec: *heartbeat,
			DeviationBps: *deviationBps,
		})
	}

	rel := relayer.NewRelayer(*aggURL, rules, bc)
	rel.SetMinBalanceUgnot(*minBalanceUgnot)
	if strings.TrimSpace(*alertWebhook) != "" {
		rel.SetNotifier(relayer.NewWebhookNotifier(*alertWebhook, 5*time.Minute))
	}

	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()

	var srv *http.Server
	if !*once && strings.TrimSpace(*listenAddr) != "" {
		srv = &http.Server{
			Addr:              *listenAddr,
			Handler:           rel.Handler(),
			ReadHeaderTimeout: 5 * time.Second,
		}
		go func() {
			log.Printf("astro-relayer metrics listening on %s (/health, /metrics)", *listenAddr)
			if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
				log.Printf("relayer http server error: %v", err)
			}
		}()
	}

	log.Printf("astro-relayer started (aggregator=%s chain=%s feeds=%d dry_run=%v gas=%s/%s)",
		*aggURL, *chainID, len(rules), *dryRun, *gasWanted, *gasFee)

	checkBal := func() {
		if *dryRun || strings.TrimSpace(*relayerAddr) == "" || len(endpoints) == 0 {
			return
		}
		bCtx, bCancel := context.WithTimeout(ctx, 10*time.Second)
		defer bCancel()
		for _, ep := range endpoints {
			bal, err := rel.CheckBalance(bCtx, ep, *relayerAddr)
			if err == nil {
				log.Printf("relayer balance address=%s balance=%dugnot (%.4f GNOT)", *relayerAddr, bal, float64(bal)/1e6)
				return
			}
		}
	}

	step := func() error {
		sCtx, sCancel := context.WithTimeout(ctx, 60*time.Second)
		defer sCancel()
		txHash, pushed, err := rel.Step(sCtx)
		if err != nil {
			log.Printf("relayer step error: %v", err)
			return err
		}
		if len(pushed) > 0 {
			var gasUsed uint64
			if gr, ok := bc.(relayer.GasReporter); ok {
				gasUsed = gr.LastGasUsed()
			}
			log.Printf("relayer pushed feeds=%v tx=%s gas_used=%d", pushed, txHash, gasUsed)
		}
		return nil
	}

	checkBal()
	stepErr := step()
	if *once {
		if stepErr != nil {
			os.Exit(1)
		}
		return
	}

	ticker := time.NewTicker(*interval)
	defer ticker.Stop()
	balTicker := time.NewTicker(60 * time.Second)
	defer balTicker.Stop()

	for {
		select {
		case <-ctx.Done():
			if srv != nil {
				shutCtx, sCancel := context.WithTimeout(context.Background(), 3*time.Second)
				_ = srv.Shutdown(shutCtx)
				sCancel()
			}
			return
		case <-ticker.C:
			_ = step()
		case <-balTicker.C:
			checkBal()
		}
	}
}

func splitCSV(raw string) []string {
	var out []string
	for _, item := range strings.Split(raw, ",") {
		item = strings.TrimSpace(item)
		if item != "" {
			out = append(out, item)
		}
	}
	return out
}

func envOrDefault(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func envOrDefaultInt(k string, def int) int {
	if v := os.Getenv(k); v != "" {
		if n, err := strconv.Atoi(v); err == nil {
			return n
		}
	}
	return def
}

func envOrDefaultInt64(k string, def int64) int64 {
	if v := os.Getenv(k); v != "" {
		if n, err := strconv.ParseInt(v, 10, 64); err == nil {
			return n
		}
	}
	return def
}

func envOrDefaultUint64(k string, def uint64) uint64 {
	if v := os.Getenv(k); v != "" {
		if n, err := strconv.ParseUint(v, 10, 64); err == nil {
			return n
		}
	}
	return def
}

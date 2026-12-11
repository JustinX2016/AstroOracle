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

	"github.com/astrooracle/offchain/pkg/keeper"
	"github.com/astrooracle/offchain/pkg/relayer"
)

func main() {
	rpcURL := flag.String("rpc", envOrDefault("ASTRO_RPC_URL", "https://rpc.onyx.testnets.gno.land:443"), "Target Gno JSON-RPC URL")
	chainID := flag.String("chain-id", envOrDefault("ASTRO_CHAIN_ID", "onyx-1"), "Target Gno chain ID")
	vrfRealm := flag.String("vrf-realm", envOrDefault("ASTRO_VRF_REALM", "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/vrf"), "Astro VRF realm path")
	vrfAPI := flag.String("vrf-api", envOrDefault("ASTRO_VRF_URL", "http://127.0.0.1:8791/api/vrf"), "Astro VRF API base URL")
	fnRealm := flag.String("functions-realm", envOrDefault("ASTRO_FUNCTIONS_REALM", "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/functions"), "Astro Functions realm path")
	fnAPI := flag.String("functions-api", envOrDefault("ASTRO_FUNCTIONS_URL", "http://127.0.0.1:8791/api/functions"), "Astro Functions API base URL")
	gnokeyBin := flag.String("gnokey-bin", envOrDefault("GNOKEY_BIN", "gnokey"), "gnokey executable path")
	homeDir := flag.String("home", envOrDefault("GNOHOME", ""), "optional gno home directory")
	keyName := flag.String("key", envOrDefault("ASTRO_KEEPER_KEY", "astro-keeper"), "gnokey account name")
	password := flag.String("password", envOrDefault("ASTRO_KEEPER_PASSWORD", ""), "gnokey password passed via stdin")
	insecureStdin := flag.Bool("insecure-password-stdin", envOrDefault("ASTRO_INSECURE_PASSWORD_STDIN", "false") == "true", "pass password via gnokey stdin")
	keeperAddr := flag.String("address", envOrDefault("ASTRO_KEEPER_ADDRESS", ""), "Optional keeper Bech32 address (g1...) for GNOT balance monitoring")
	minBalanceUgnot := flag.Uint64("min-balance-ugnot", envOrDefaultUint64("ASTRO_MIN_BALANCE_UGNOT", 3_000_000), "Minimum keeper GNOT balance threshold in ugnot")
	alertWebhook := flag.String("alert-webhook", envOrDefault("ASTRO_ALERT_WEBHOOK_URL", ""), "Optional webhook URL for alerts")
	interval := flag.Duration("interval", envOrDefaultDuration("ASTRO_KEEPER_INTERVAL", 6*time.Second), "Keeper poll interval")
	listenAddr := flag.String("listen", envOrDefault("ASTRO_KEEPER_LISTEN", "127.0.0.1:9092"), "HTTP listen address for /health and /metrics")
	autoCancel := flag.Bool("auto-cancel", envOrDefault("ASTRO_KEEPER_AUTO_CANCEL", "true") == "true", "Auto-cancel expired VRF & Functions requests")
	dryRun := flag.Bool("dry-run", envOrDefault("ASTRO_DRY_RUN", "true") == "true", "Run without broadcasting transactions via gnokey")
	once := flag.Bool("once", false, "Run one keeper evaluation step and exit")
	flag.Parse()

	var caller keeper.CallBroadcaster
	if *dryRun {
		caller = &keeper.DryRunCaller{}
	} else {
		caller = &keeper.GnokeyCaller{
			GnokeyBin:        *gnokeyBin,
			HomeDir:          *homeDir,
			KeyName:          *keyName,
			ChainID:          *chainID,
			Remote:           *rpcURL,
			Password:         *password,
			UseStdinPassword: *insecureStdin || *password != "",
			MaxRetries:       3,
			RetryDelay:       2 * time.Second,
		}
	}

	k, err := keeper.New(keeper.Config{
		RPCURL:          *rpcURL,
		VRFRealm:        *vrfRealm,
		VRFAPIURL:       *vrfAPI,
		FunctionsRealm:  *fnRealm,
		FunctionsAPIURL: *fnAPI,
		AutoCancel:      *autoCancel,
	}, caller)
	if err != nil {
		log.Fatalf("init astro-keeper: %v", err)
	}
	if strings.TrimSpace(*alertWebhook) != "" {
		k.SetNotifier(relayer.NewWebhookNotifier(*alertWebhook, 5*time.Minute))
	}

	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()

	var srv *http.Server
	if !*once && strings.TrimSpace(*listenAddr) != "" {
		srv = &http.Server{
			Addr:              *listenAddr,
			Handler:           k.Handler(),
			ReadHeaderTimeout: 5 * time.Second,
		}
		go func() {
			log.Printf("astro-keeper monitoring listening on %s (/health, /metrics)", *listenAddr)
			if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
				log.Printf("keeper http server error: %v", err)
			}
		}()
	}

	log.Printf(
		"astro-keeper started (chain=%s rpc=%s vrf=%s functions=%s interval=%s auto_cancel=%v dry_run=%v)",
		*chainID,
		*rpcURL,
		*vrfRealm,
		*fnRealm,
		*interval,
		*autoCancel,
		*dryRun,
	)

	checkBal := func() {
		if *dryRun || strings.TrimSpace(*keeperAddr) == "" {
			return
		}
		bCtx, bCancel := context.WithTimeout(ctx, 10*time.Second)
		defer bCancel()
		bal, err := k.CheckBalance(bCtx, *keeperAddr, *minBalanceUgnot)
		if err == nil {
			log.Printf("keeper balance address=%s balance=%dugnot (%.4f GNOT)", *keeperAddr, bal, float64(bal)/1e6)
		} else {
			log.Printf("keeper balance check error: %v", err)
		}
	}

	runStep := func() {
		sCtx, sCancel := context.WithTimeout(ctx, 45*time.Second)
		defer sCancel()
		sum := k.Step(sCtx)
		if sum.VRFFulfilled > 0 || sum.VRFCancelled > 0 || sum.FunctionsFulfilled > 0 || sum.FunctionsCancelled > 0 || len(sum.Errors) > 0 {
			log.Printf(
				"keeper step height=%d vrf=(+%d/-%d) fn=(+%d/-%d) txs=%v errs=%v",
				sum.BlockHeight,
				sum.VRFFulfilled,
				sum.VRFCancelled,
				sum.FunctionsFulfilled,
				sum.FunctionsCancelled,
				sum.TxHashes,
				sum.Errors,
			)
		}
	}

	checkBal()
	runStep()
	if *once {
		return
	}

	stepTicker := time.NewTicker(*interval)
	defer stepTicker.Stop()
	balTicker := time.NewTicker(5 * time.Minute)
	defer balTicker.Stop()

	for {
		select {
		case <-ctx.Done():
			log.Printf("astro-keeper shutting down")
			if srv != nil {
				sdCtx, sdCancel := context.WithTimeout(context.Background(), 5*time.Second)
				_ = srv.Shutdown(sdCtx)
				sdCancel()
			}
			return
		case <-balTicker.C:
			checkBal()
		case <-stepTicker.C:
			runStep()
		}
	}
}

func envOrDefault(key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return def
}

func envOrDefaultUint64(key string, def uint64) uint64 {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		if parsed, err := strconv.ParseUint(v, 10, 64); err == nil {
			return parsed
		}
	}
	return def
}

func envOrDefaultDuration(key string, def time.Duration) time.Duration {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		if d, err := time.ParseDuration(v); err == nil && d > 0 {
			return d
		}
	}
	return def
}

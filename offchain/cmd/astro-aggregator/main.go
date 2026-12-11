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

	"github.com/astrooracle/offchain/pkg/aggregator"
)

const defaultOracleV2Realm = "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2"

func main() {
	listenAddr := flag.String("listen", envOrDefault("ASTRO_AGG_LISTEN", ":8080"), "HTTP listen address")
	chainID := flag.String("chain-id", envOrDefault("ASTRO_CHAIN_ID", "onyx-1"), "Target Gno chain ID")
	realmPath := flag.String("realm", envOrDefault("ASTRO_REALM_PATH", defaultOracleV2Realm), "Target Oracle realm path")
	gnoRPCURL := flag.String("gno-rpc", envOrDefault("ASTRO_GNO_RPC", "https://rpc.onyx.testnets.gno.land:443"), "Upstream Gno RPC URL for /v1/rpc proxy")
	rpcURLsCSV := flag.String("rpc-urls", envOrDefault("ASTRO_RPC_ENDPOINTS", ""), "Comma-separated Gno RPC URLs for live on-chain committee sync")
	signersCSV := flag.String("signers", envOrDefault("ASTRO_ALLOWED_SIGNERS", ""), "Comma-separated Ed25519 public key hexes")
	threshold := flag.Int("threshold", envOrDefaultInt("ASTRO_THRESHOLD", 3), "Required M-of-N signer quorum")
	region := flag.String("region", envOrDefault("ASTRO_REGION", "ap-southeast"), "Aggregator regional location tag")
	submitToken := flag.String("submit-token", envOrDefault("ASTRO_SUBMIT_TOKEN", ""), "Optional Bearer token required on POST /v1/submit")
	syncRPCInterval := flag.Duration("sync-rpc-interval", envOrDefaultDuration("ASTRO_SYNC_RPC_INTERVAL", 0), "Optional on-chain oracle_v2 signer committee sync interval (e.g. 60s)")
	maxAge := flag.Duration("max-age", 60*time.Second, "Maximum accepted observation age")
	flag.Parse()

	signers := splitCSV(*signersCSV)
	rpcURLs := splitCSV(*rpcURLsCSV)
	srv, err := aggregator.NewServer(aggregator.Config{
		ChainID:        *chainID,
		RealmPath:      *realmPath,
		GnoRPCURL:      *gnoRPCURL,
		RPCURLs:        rpcURLs,
		AllowedSigners: signers,
		Threshold:      *threshold,
		MaxAge:         *maxAge,
		Region:         *region,
		SubmitToken:    *submitToken,
	})
	if err != nil {
		log.Fatalf("init aggregator: %v", err)
	}

	httpSrv := &http.Server{
		Addr:              *listenAddr,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
	}

	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()

	if *syncRPCInterval > 0 {
		srv.StartCommitteeSync(ctx, *syncRPCInterval)
	}

	go func() {
		log.Printf(
			"astro-aggregator listening on %s (chain=%s region=%s threshold=%d signers=%d sync_interval=%s)",
			*listenAddr,
			*chainID,
			*region,
			*threshold,
			len(signers),
			*syncRPCInterval,
		)
		if err := httpSrv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("http server error: %v", err)
		}
	}()

	<-ctx.Done()
	shutCtx, sCancel := context.WithTimeout(context.Background(), 3*time.Second)
	_ = httpSrv.Shutdown(shutCtx)
	sCancel()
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

func envOrDefaultDuration(k string, def time.Duration) time.Duration {
	if v := os.Getenv(k); v != "" {
		if d, err := time.ParseDuration(v); err == nil {
			return d
		}
	}
	return def
}

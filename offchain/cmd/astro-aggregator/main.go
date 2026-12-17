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
	v3RealmPath := flag.String("v3-realm", envOrDefault("ASTRO_V3_REALM_PATH", ""), "Optional AstroOracle v3 realm path to enable /v3/batch and /v3/pull/")
	v3CommitteeRealm := flag.String("v3-committee", envOrDefault("ASTRO_COMMITTEE_REALM", ""), "Optional v3 committee realm path for live epoch refresh")
	v3Epoch := flag.Uint64("v3-epoch", envOrDefaultUint64("ASTRO_V3_EPOCH", 1), "Initial v3 committee epoch")
	v3SignersCSV := flag.String("v3-signers", envOrDefault("ASTRO_V3_SIGNERS", ""), "Optional CSV of v3 cosigners (id:pubkeyHex:cosignURL)")
	v3Interval := flag.Duration("v3-interval", envOrDefaultDuration("ASTRO_V3_INTERVAL", 10*time.Second), "Interval for v3 Merkle batch co-signing rounds")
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

	if strings.TrimSpace(*v3RealmPath) != "" && strings.TrimSpace(*v3SignersCSV) != "" {
		v3Signers, v3Err := aggregator.ParseV3SignerEndpoints(*v3SignersCSV, *submitToken)
		if v3Err != nil {
			log.Fatalf("parse -v3-signers: %v", v3Err)
		}
		v3Coord, v3Err := aggregator.NewV3Coordinator(aggregator.V3Config{
			ChainID:        *chainID,
			RealmPath:      strings.TrimSpace(*v3RealmPath),
			CommitteeEpoch: *v3Epoch,
			Threshold:      *threshold,
			Signers:        v3Signers,
		})
		if v3Err != nil {
			log.Fatalf("init v3 coordinator: %v", v3Err)
		}
		srv.SetV3Coordinator(v3Coord)

		commRealm := aggregator.DeriveCommitteeRealmPath(*v3RealmPath, *v3CommitteeRealm)
		if commRealm != "" && strings.TrimSpace(*gnoRPCURL) != "" {
			go runV3CommitteeRefresh(ctx, v3Coord, *gnoRPCURL, commRealm)
		}
		go runV3RoundLoop(ctx, v3Coord, srv, *v3Interval)
		log.Printf("astro-aggregator v3 coordinator enabled (realm=%s epoch=%d signers=%d interval=%s)",
			strings.TrimSpace(*v3RealmPath), *v3Epoch, len(v3Signers), *v3Interval)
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

func envOrDefaultUint64(k string, def uint64) uint64 {
	if v := os.Getenv(k); v != "" {
		if n, err := strconv.ParseUint(strings.TrimSpace(v), 10, 64); err == nil {
			return n
		}
	}
	return def
}

func runV3CommitteeRefresh(ctx context.Context, coord *aggregator.V3Coordinator, rpcURL, committeeRealm string) {
	httpClient := &http.Client{Timeout: 8 * time.Second}
	refresh := func() {
		qCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
		defer cancel()
		epoch, thresh, err := aggregator.FetchV3CommitteeInfo(qCtx, httpClient, rpcURL, committeeRealm)
		if err != nil {
			log.Printf("[v3-committee-sync] warning: %v", err)
			return
		}
		if epoch > 0 {
			coord.UpdateEpoch(epoch, thresh, nil)
		}
	}
	refresh()
	ticker := time.NewTicker(60 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			refresh()
		}
	}
}

func runV3RoundLoop(ctx context.Context, coord *aggregator.V3Coordinator, srv *aggregator.Server, interval time.Duration) {
	if interval <= 0 {
		interval = 10 * time.Second
	}
	warmup := time.NewTimer(3 * time.Second)
	select {
	case <-ctx.Done():
		warmup.Stop()
		return
	case <-warmup.C:
	}

	step := func() {
		rCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
		defer cancel()
		if _, err := coord.RunRoundFromServer(rCtx, srv); err != nil {
			log.Printf("[v3-round] warning: %v", err)
		}
	}
	step()
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			step()
		}
	}
}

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

func main() {
	listenAddr := flag.String("listen", envOrDefault("ASTRO_AGG_LISTEN", ":8080"), "HTTP listen address")
	chainID := flag.String("chain-id", envOrDefault("ASTRO_CHAIN_ID", "dev"), "Target Gno chain ID")
	realmPath := flag.String("realm", envOrDefault("ASTRO_REALM_PATH", "gno.land/r/astrooracle/oracle"), "Target Oracle realm path")
	gnoRPCURL := flag.String("gno-rpc", envOrDefault("ASTRO_GNO_RPC", "https://rpc.onyx.testnets.gno.land:443"), "Upstream Gno RPC URL for /v1/rpc proxy")
	signersCSV := flag.String("signers", envOrDefault("ASTRO_ALLOWED_SIGNERS", ""), "Comma-separated Ed25519 public key hexes")
	threshold := flag.Int("threshold", envOrDefaultInt("ASTRO_THRESHOLD", 3), "Required M-of-N signer quorum")
	maxAge := flag.Duration("max-age", 60*time.Second, "Maximum accepted observation age")
	flag.Parse()

	signers := splitCSV(*signersCSV)
	srv, err := aggregator.NewServer(aggregator.Config{
		ChainID:        *chainID,
		RealmPath:      *realmPath,
		GnoRPCURL:      *gnoRPCURL,
		AllowedSigners: signers,
		Threshold:      *threshold,
		MaxAge:         *maxAge,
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

	go func() {
		log.Printf("astro-aggregator listening on %s (chain=%s threshold=%d signers=%d)", *listenAddr, *chainID, *threshold, len(signers))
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

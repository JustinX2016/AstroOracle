package main

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"encoding/hex"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/astrooracle/offchain/pkg/bolt"
	"github.com/astrooracle/offchain/pkg/fetcher"
)

func main() {
	listenAddr := flag.String("listen", envOrDefault("ASTRO_BOLT_LISTEN", ":8090"), "HTTP/WS listen address")
	chainID := flag.String("chain-id", envOrDefault("ASTRO_CHAIN_ID", "onyx-1"), "Target Gno chain ID")
	realmPath := flag.String("realm", envOrDefault("ASTRO_REALM_PATH", "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle"), "Target Oracle realm path")
	boltRealm := flag.String("bolt-realm", envOrDefault("ASTRO_BOLT_REALM_PATH", "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt"), "Target Bolt settlement realm path")
	feedsCSV := flag.String("feeds", envOrDefault("ASTRO_FEEDS", "ATOM/USD,BTC/USD,ETH/USD,GNOT/USD,USDC/USD"), "Comma-separated feed IDs")
	seedsFile := flag.String("seeds-file", envOrDefault("ASTRO_SIGNER_SEEDS_FILE", ""), "Path to local file containing 64-hex Ed25519 signer seeds (one per line or CSV)")
	seedsCSV := flag.String("seeds", envOrDefault("ASTRO_SIGNER_SEEDS_HEX", ""), "Comma-separated 64-hex Ed25519 signer seeds")
	interval := flag.Duration("interval", 250*time.Millisecond, "Tick emission interval")
	useWS := flag.Bool("ws", true, "Enable <1ms upstream CEX WebSocket price streaming")
	flag.Parse()

	feeds := splitCSV(*feedsCSV)
	rawSeeds := *seedsCSV
	if strings.TrimSpace(*seedsFile) != "" {
		fileBytes, readErr := os.ReadFile(strings.TrimSpace(*seedsFile))
		if readErr != nil {
			log.Fatalf("read seeds file failed: %v", readErr)
		}
		rawSeeds = string(fileBytes)
	}
	keys, err := parseSignerSeeds(rawSeeds)
	if err != nil {
		log.Fatalf("invalid signer seeds: %v", err)
	}

	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()

	var sources []fetcher.PriceSource
	if *useWS {
		sources = fetcher.DefaultStreamingSources(ctx, feeds, 4*time.Second)
	} else {
		sources = fetcher.DefaultPublicSources(4 * time.Second)
	}
	mf := fetcher.NewMultiFetcher(fetcher.DefaultConfig(), sources...)

	srv, err := bolt.NewServer(bolt.Config{
		ChainID:     *chainID,
		RealmPath:   *realmPath,
		BoltRealm:   *boltRealm,
		Feeds:       feeds,
		Interval:    *interval,
		Threshold:   len(keys),
		SignerKeys:  keys,
		MultiSource: mf,
	})
	if err != nil {
		log.Fatalf("init astro-bolt: %v", err)
	}

	go srv.Run(ctx)

	httpSrv := &http.Server{
		Addr:              *listenAddr,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 5 * time.Second,
	}

	go func() {
		log.Printf("astro-bolt WS/SSE server listening on %s (interval=%s chain=%s feeds=%d)", *listenAddr, *interval, *chainID, len(feeds))
		if err := httpSrv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("http server error: %v", err)
		}
	}()

	<-ctx.Done()
	shutCtx, sCancel := context.WithTimeout(context.Background(), 3*time.Second)
	_ = httpSrv.Shutdown(shutCtx)
	sCancel()
}

func parseSignerSeeds(rawInput string) ([]ed25519.PrivateKey, error) {
	clean := strings.TrimPrefix(rawInput, "\uFEFF")
	var tokens []string
	for _, line := range strings.Split(clean, "\n") {
		line = strings.TrimSpace(strings.TrimSuffix(line, "\r"))
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		for _, part := range strings.Split(line, ",") {
			part = strings.TrimSpace(part)
			if part != "" {
				tokens = append(tokens, part)
			}
		}
	}
	if len(tokens) == 0 {
		return nil, errors.New("no signer seeds provided (set -seeds-file or ASTRO_SIGNER_SEEDS_FILE)")
	}

	out := make([]ed25519.PrivateKey, 0, len(tokens))
	seen := make([][]byte, 0, len(tokens))
	for idx, raw := range tokens {
		norm := strings.TrimPrefix(strings.ToLower(strings.TrimSpace(raw)), "0x")
		b, err := hex.DecodeString(norm)
		if err != nil {
			return nil, fmt.Errorf("signer seed #%d is not valid hex", idx+1)
		}
		if len(b) != ed25519.SeedSize && len(b) != ed25519.PrivateKeySize {
			return nil, fmt.Errorf("signer seed #%d has %d bytes (expected 32 or 64)", idx+1, len(b))
		}
		seedPart := b[:ed25519.SeedSize]
		for _, prev := range seen {
			if bytes.Equal(prev, seedPart) {
				return nil, fmt.Errorf("duplicate signer seed at entry #%d", idx+1)
			}
		}
		seen = append(seen, seedPart)
		out = append(out, ed25519.NewKeyFromSeed(seedPart))
	}
	return out, nil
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

package main

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/hex"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/astrooracle/offchain/pkg/fetcher"
	"github.com/astrooracle/offchain/pkg/signer"
)

const defaultOracleV2Realm = "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2"

func main() {
	keygen := flag.Bool("keygen", false, "Generate a new Ed25519 signer seed and public key")
	seedFile := flag.String("seed-file", envOrDefault("ASTRO_SIGNER_SEED_FILE", ""), "Path to local file containing 32-byte hex Ed25519 seed")
	seedHex := flag.String("seed", envOrDefault("ASTRO_SIGNER_SEED", ""), "32-byte hex Ed25519 seed")
	chainID := flag.String("chain-id", envOrDefault("ASTRO_CHAIN_ID", "onyx-1"), "Target Gno chain ID")
	realmPath := flag.String("realm", envOrDefault("ASTRO_REALM_PATH", defaultOracleV2Realm), "Target Oracle realm path")
	feedsCSV := flag.String("feeds", envOrDefault("ASTRO_FEEDS", "GNOT/USD,BTC/USD,ETH/USD,USDC/USD,ATOM/USD"), "Comma-separated feed IDs")
	aggregatorURL := flag.String("aggregator", envOrDefault("ASTRO_AGGREGATOR_URL", ""), "Optional single Aggregator base URL to push signed observations")
	aggregatorsCSV := flag.String("aggregators", envOrDefault("ASTRO_AGGREGATOR_URLS", ""), "Optional comma-separated Aggregator base URLs for multi-region failover push")
	boltURLsCSV := flag.String("bolt-urls", envOrDefault("ASTRO_BOLT_URLS", ""), "Optional comma-separated Bolt gateway URLs for sub-second push")
	submitToken := flag.String("submit-token", envOrDefault("ASTRO_SUBMIT_TOKEN", ""), "Optional Bearer token for collector push authentication")
	submitTokenFile := flag.String("submit-token-file", envOrDefault("ASTRO_SUBMIT_TOKEN_FILE", ""), "Optional file containing Bearer submit token")
	v3RealmPath := flag.String("v3-realm", envOrDefault("ASTRO_V3_REALM_PATH", ""), "Optional AstroOracle v3 realm path for POST /v3/cosign verification")
	v3ToleranceBps := flag.Uint64("v3-tolerance-bps", 50, "Max local price deviation in bps allowed for v3 cosigning")
	v3MaxAge := flag.Int64("v3-max-age", 30, "Max age in seconds for v3 cosign requests and local observations")
	v3CosignToken := flag.String("v3-cosign-token", envOrDefault("ASTRO_V3_COSIGN_TOKEN", ""), "Optional Bearer token for POST /v3/cosign (defaults to submit token)")
	region := flag.String("region", envOrDefault("ASTRO_REGION", ""), "Operator region tag (e.g. ap-southeast, eu-central, us-east)")
	moniker := flag.String("moniker", envOrDefault("ASTRO_MONIKER", ""), "Validator node moniker label")
	listenAddr := flag.String("listen", envOrDefault("ASTRO_SIGNER_LISTEN", ":8081"), "HTTP listen address")
	streamWS := flag.Bool("stream", envOrDefault("ASTRO_WS_STREAM", "true") == "true", "Enable <1s real-time WebSocket exchange streamers (live mode)")
	interval := flag.Duration("interval", envOrDefaultDuration("ASTRO_POLL_INTERVAL", 0), "Polling/signing interval (default: 2s streaming, 10s REST)")
	mockPrices := flag.String("mock-prices", envOrDefault("ASTRO_MOCK_PRICES", ""), "Optional offline mock prices (e.g. GNOT/USD=1.51,BTC/USD=95000)")
	flag.Parse()

	if *interval <= 0 {
		if *streamWS && strings.TrimSpace(*mockPrices) == "" {
			*interval = 2 * time.Second
		} else {
			*interval = 10 * time.Second
		}
	}

	if *keygen {
		seed := make([]byte, ed25519.SeedSize)
		if _, err := rand.Read(seed); err != nil {
			log.Fatalf("keygen failed: %v", err)
		}
		priv := ed25519.NewKeyFromSeed(seed)
		pub := priv.Public().(ed25519.PublicKey)
		fmt.Printf("SEED_HEX=%s\nPUBKEY_HEX=%s\n", hex.EncodeToString(seed), hex.EncodeToString(pub))
		return
	}

	resolvedSeedFile := strings.TrimSpace(*seedFile)
	resolvedSeed := strings.TrimSpace(*seedHex)
	if resolvedSeedFile == "" && resolvedSeed == "" {
		if credsDir := strings.TrimSpace(os.Getenv("CREDENTIALS_DIRECTORY")); credsDir != "" {
			resolvedSeedFile = filepath.Join(credsDir, "signer.seed")
		}
	}

	if resolvedSeedFile != "" {
		if runtime.GOOS != "windows" {
			if st, statErr := os.Stat(resolvedSeedFile); statErr == nil {
				if st.Mode().Perm()&0o077 != 0 {
					log.Printf("SECURITY WARNING: seed file %s has permissions %#o; run chmod 0600 (or 0400) to restrict access", resolvedSeedFile, st.Mode().Perm())
				}
			}
		}
		rawBytes, readErr := os.ReadFile(resolvedSeedFile)
		if readErr != nil {
			log.Fatalf("read seed file failed: %v", readErr)
		}
		resolvedSeed = extractFirstSeedToken(string(rawBytes))
	}
	if resolvedSeed == "" {
		log.Fatal("missing -seed-file/-seed (or ASTRO_SIGNER_SEED_FILE/ASTRO_SIGNER_SEED/CREDENTIALS_DIRECTORY); run with -keygen to generate one")
	}
	seedBytes, err := hex.DecodeString(strings.TrimPrefix(strings.ToLower(resolvedSeed), "0x"))
	if err != nil || len(seedBytes) != ed25519.SeedSize {
		log.Fatalf("invalid seed hex: must decode to %d bytes", ed25519.SeedSize)
	}
	priv := ed25519.NewKeyFromSeed(seedBytes)

	resolvedToken := strings.TrimSpace(*submitToken)
	if strings.TrimSpace(*submitTokenFile) != "" {
		tokBytes, tokErr := os.ReadFile(strings.TrimSpace(*submitTokenFile))
		if tokErr != nil {
			log.Fatalf("read submit-token-file failed: %v", tokErr)
		}
		resolvedToken = extractFirstSeedToken(string(tokBytes))
	}

	feeds := splitCSV(*feedsCSV)
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()

	var mf *fetcher.MultiFetcher
	if strings.TrimSpace(*mockPrices) != "" {
		parsed := parseMockPrices(*mockPrices)
		mf = fetcher.NewMultiFetcher(
			fetcher.Config{Decimals: 8, MinSources: 2, MaxSpreadBps: 500},
			&fetcher.StaticSource{SourceName: "mock-a", Prices: parsed},
			&fetcher.StaticSource{SourceName: "mock-b", Prices: parsed},
		)
	} else if *streamWS {
		mf = fetcher.NewMultiFetcher(fetcher.DefaultConfig(), fetcher.DefaultStreamingSources(ctx, feeds, 4*time.Second)...)
	} else {
		mf = fetcher.NewMultiFetcher(fetcher.DefaultConfig(), fetcher.DefaultPublicSources(4*time.Second)...)
	}

	node, err := signer.NewNode(signer.Config{
		PrivateKey:     priv,
		ChainID:        *chainID,
		RealmPath:      *realmPath,
		Feeds:          feeds,
		Decimals:       8,
		AggregatorURL:  strings.TrimRight(*aggregatorURL, "/"),
		AggregatorURLs: splitCSV(*aggregatorsCSV),
		BoltURLs:       splitCSV(*boltURLsCSV),
		SubmitToken:    resolvedToken,
		Region:         *region,
		Moniker:        *moniker,
		V3RealmPath:    strings.TrimSpace(*v3RealmPath),
		V3ToleranceBps: *v3ToleranceBps,
		V3MaxAgeSec:    *v3MaxAge,
		V3CosignToken:  strings.TrimSpace(*v3CosignToken),
	}, mf)
	if err != nil {
		log.Fatalf("init signer node: %v", err)
	}

	srv := &http.Server{Addr: *listenAddr, Handler: node.Handler(), ReadHeaderTimeout: 5 * time.Second}
	go func() {
		log.Printf(
			"astro-signer listening on %s (pubkey=%s moniker=%q region=%q chain=%s aggregators=%d bolt_targets=%d)",
			*listenAddr,
			node.PublicKeyHex(),
			*moniker,
			*region,
			*chainID,
			len(splitCSV(*aggregatorsCSV))+boolToInt(*aggregatorURL != ""),
			len(splitCSV(*boltURLsCSV)),
		)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("http server error: %v", err)
		}
	}()

	ticker := time.NewTicker(*interval)
	defer ticker.Stop()

	runPoll := func() {
		pCtx, pCancel := context.WithTimeout(ctx, 8*time.Second)
		defer pCancel()
		if errs := node.PollOnce(pCtx); len(errs) > 0 {
			for feed, e := range errs {
				log.Printf("poll warning feed=%s err=%v", feed, e)
			}
		}
	}

	runPoll()
	for {
		select {
		case <-ctx.Done():
			shutCtx, sCancel := context.WithTimeout(context.Background(), 3*time.Second)
			_ = srv.Shutdown(shutCtx)
			sCancel()
			return
		case <-ticker.C:
			runPoll()
		}
	}
}

func boolToInt(v bool) int {
	if v {
		return 1
	}
	return 0
}

func parseMockPrices(raw string) map[string]float64 {
	out := make(map[string]float64)
	for _, entry := range strings.Split(raw, ",") {
		kv := strings.SplitN(strings.TrimSpace(entry), "=", 2)
		if len(kv) != 2 {
			continue
		}
		val, err := strconv.ParseFloat(strings.TrimSpace(kv[1]), 64)
		if err == nil && val > 0 {
			out[strings.TrimSpace(kv[0])] = val
		}
	}
	return out
}

func extractFirstSeedToken(raw string) string {
	clean := strings.TrimPrefix(raw, "\uFEFF")
	for _, line := range strings.Split(clean, "\n") {
		line = strings.TrimSpace(strings.TrimSuffix(line, "\r"))
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		return line
	}
	return ""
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

func envOrDefaultDuration(k string, def time.Duration) time.Duration {
	if v := os.Getenv(k); v != "" {
		if d, err := time.ParseDuration(v); err == nil {
			return d
		}
	}
	return def
}

package signer

import (
	"context"
	"crypto/ed25519"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/astrooracle/offchain/pkg/fetcher"
	"github.com/astrooracle/offchain/pkg/protocol"
)

func TestNodePollAndPush(t *testing.T) {
	priv := ed25519.NewKeyFromSeed([]byte("astrooracle-test-signer-00000001"))

	var received SubmitPayload
	aggMock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/submit" {
			t.Fatalf("unexpected path %s", r.URL.Path)
		}
		if err := json.NewDecoder(r.Body).Decode(&received); err != nil {
			t.Fatalf("decode error: %v", err)
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer aggMock.Close()

	mf := fetcher.NewMultiFetcher(
		fetcher.Config{Decimals: 8, MinSources: 2, MaxSpreadBps: 300},
		&fetcher.StaticSource{SourceName: "a", Prices: map[string]float64{"GNOT/USD": 1.50}},
		&fetcher.StaticSource{SourceName: "b", Prices: map[string]float64{"GNOT/USD": 1.52}},
	)

	node, err := NewNode(Config{
		PrivateKey:    priv,
		ChainID:       "dev",
		RealmPath:     "gno.land/r/astrooracle/oracle",
		Feeds:         []string{"GNOT/USD"},
		Decimals:      8,
		AggregatorURL: aggMock.URL,
	}, mf)
	if err != nil {
		t.Fatalf("NewNode error = %v", err)
	}
	node.nowFn = func() time.Time { return time.Unix(1700000100, 0) }

	errs := node.PollOnce(context.Background())
	if len(errs) != 0 {
		t.Fatalf("PollOnce errors = %v", errs)
	}

	if received.FeedID != "GNOT/USD" || received.Observation.Price != 151000000 {
		t.Fatalf("unexpected received payload: %+v", received)
	}
	if !protocol.VerifyObservation("dev", "gno.land/r/astrooracle/oracle", "GNOT/USD", 8, received.Observation) {
		t.Fatalf("pushed signature did not verify")
	}

	snap := node.Snapshot()
	if len(snap) != 1 || snap["GNOT/USD"].Price != 151000000 {
		t.Fatalf("unexpected snapshot: %+v", snap)
	}
}

func TestMultiAggregatorFailoverBoltAndMetrics(t *testing.T) {
	priv := ed25519.NewKeyFromSeed([]byte("astrooracle-test-signer-00000002"))

	var failHits atomic.Int32
	failingAgg := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		failHits.Add(1)
		http.Error(w, "region down", http.StatusInternalServerError)
	}))
	defer failingAgg.Close()

	var aggAuth, aggRegion, aggMoniker string
	healthyAgg := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		aggAuth = r.Header.Get("Authorization")
		aggRegion = r.Header.Get("X-Astro-Region")
		aggMoniker = r.Header.Get("X-Astro-Moniker")
		w.WriteHeader(http.StatusOK)
	}))
	defer healthyAgg.Close()

	var boltPath, boltAuth string
	boltMock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		boltPath = r.URL.Path
		boltAuth = r.Header.Get("Authorization")
		w.WriteHeader(http.StatusOK)
	}))
	defer boltMock.Close()

	mf := fetcher.NewMultiFetcher(
		fetcher.Config{Decimals: 8, MinSources: 2, MaxSpreadBps: 300},
		&fetcher.StaticSource{SourceName: "a", Prices: map[string]float64{"BTC/USD": 95000}},
		&fetcher.StaticSource{SourceName: "b", Prices: map[string]float64{"BTC/USD": 95000}},
	)

	node, err := NewNode(Config{
		PrivateKey:     priv,
		ChainID:        "onyx-1",
		RealmPath:      "gno.land/r/test/oracle_v2",
		Feeds:          []string{"BTC/USD"},
		Decimals:       8,
		AggregatorURLs: []string{failingAgg.URL, healthyAgg.URL},
		BoltURLs:       []string{boltMock.URL},
		SubmitToken:    "secret-phase-h-token",
		Region:         "eu-central",
		Moniker:        "frankfurt-val-01",
	}, mf)
	if err != nil {
		t.Fatalf("NewNode error = %v", err)
	}
	node.nowFn = func() time.Time { return time.Unix(1700000500, 0) }

	// Because healthyAgg succeeded, PollOnce should report zero errors even though failingAgg returned 500 (twice with retry).
	if errs := node.PollOnce(context.Background()); len(errs) != 0 {
		t.Fatalf("expected failover success, got errs=%v", errs)
	}
	if failHits.Load() != 2 {
		t.Fatalf("expected 1 retry on 500 target (2 hits), got %d", failHits.Load())
	}
	if aggAuth != "Bearer secret-phase-h-token" || aggRegion != "eu-central" || aggMoniker != "frankfurt-val-01" {
		t.Fatalf("unexpected headers: auth=%q region=%q moniker=%q", aggAuth, aggRegion, aggMoniker)
	}
	if boltPath != "/v1/bolt/observations" || boltAuth != "Bearer secret-phase-h-token" {
		t.Fatalf("unexpected bolt push: path=%q auth=%q", boltPath, boltAuth)
	}

	ts := httptest.NewServer(node.Handler())
	defer ts.Close()

	hResp, err := http.Get(ts.URL + "/health")
	if err != nil || hResp.StatusCode != http.StatusOK {
		t.Fatalf("/health failed: %v", err)
	}
	var healthJSON struct {
		Status       string         `json:"status"`
		Region       string         `json:"region"`
		Moniker      string         `json:"moniker"`
		PushOkTotal  uint64         `json:"push_ok_total"`
		PushErrTotal uint64         `json:"push_err_total"`
		Targets      []TargetStatus `json:"targets"`
	}
	_ = json.NewDecoder(hResp.Body).Decode(&healthJSON)
	hResp.Body.Close()
	if healthJSON.Status != "ok" || healthJSON.Region != "eu-central" || healthJSON.PushOkTotal != 2 || healthJSON.PushErrTotal != 1 || len(healthJSON.Targets) != 3 {
		t.Fatalf("unexpected /health payload: %+v", healthJSON)
	}

	lResp, err := http.Get(ts.URL + "/latest")
	if err != nil || lResp.StatusCode != http.StatusOK {
		t.Fatalf("/latest failed: %v", err)
	}
	lResp.Body.Close()

	mResp, err := http.Get(ts.URL + "/metrics")
	if err != nil || mResp.StatusCode != http.StatusOK {
		t.Fatalf("/metrics failed: %v", err)
	}
	var mb strings.Builder
	buf := make([]byte, 2048)
	nRead, _ := mResp.Body.Read(buf)
	mResp.Body.Close()
	mb.Write(buf[:nRead])
	if !strings.Contains(mb.String(), "astro_signer_signed_total 1") || !strings.Contains(mb.String(), `astro_signer_push_ok_total{target=`) {
		t.Fatalf("unexpected /metrics output:\n%s", mb.String())
	}
}

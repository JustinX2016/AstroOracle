package signer

import (
	"context"
	"crypto/ed25519"
	"encoding/json"
	"net/http"
	"net/http/httptest"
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

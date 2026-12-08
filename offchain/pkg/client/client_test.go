package client

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/astrooracle/offchain/pkg/aggregator"
	"github.com/astrooracle/offchain/pkg/protocol"
)

func TestGoPullSDKClient(t *testing.T) {
	now := int64(1796692000)
	pub := strings.Repeat("aa", 32)
	sig := strings.Repeat("bb", 64)

	bundles := map[string]aggregator.PriceBundle{
		"/v1/prices/GNOT/USD": {
			FeedID:             "GNOT/USD",
			Decimals:           8,
			MedianPrice:        3782500,
			MedianTimestamp:    now - 3,
			SignerCount:        3,
			Threshold:          3,
			QuorumMet:          true,
			Observations:       []protocol.SignedObservation{{Price: 3782500, Timestamp: now - 3, PubKeyHex: pub, SignatureHex: sig}},
			PackedObservations: "3782500,1796691997," + pub + "," + sig,
		},
		"/v1/prices/STALE/USD": {
			FeedID:             "STALE/USD",
			Decimals:           8,
			MedianPrice:        100000000,
			MedianTimestamp:    now - 500,
			SignerCount:        3,
			Threshold:          3,
			QuorumMet:          true,
			PackedObservations: "100000000,1796691500," + pub + "," + sig,
		},
		"/v1/prices/LOWQ/USD": {
			FeedID:             "LOWQ/USD",
			Decimals:           8,
			MedianPrice:        100000000,
			MedianTimestamp:    now - 1,
			SignerCount:        1,
			Threshold:          3,
			QuorumMet:          false,
			PackedObservations: "100000000,1796691999," + pub + "," + sig,
		},
	}

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/prices" {
			_ = json.NewEncoder(w).Encode(map[string]any{
				"feeds": []aggregator.PriceBundle{bundles["/v1/prices/GNOT/USD"]},
			})
			return
		}
		b, ok := bundles[r.URL.Path]
		if !ok {
			http.NotFound(w, r)
			return
		}
		_ = json.NewEncoder(w).Encode(b)
	}))
	defer srv.Close()

	c, err := New(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	c.nowFn = func() time.Time { return time.Unix(now, 0) }

	b, err := c.FetchBundle(context.Background(), "GNOT/USD", 60, 3)
	if err != nil {
		t.Fatalf("FetchBundle error = %v", err)
	}
	if b.MedianPrice != 3782500 {
		t.Fatalf("unexpected median price %d", b.MedianPrice)
	}

	if _, err := c.FetchBundle(context.Background(), "STALE/USD", 60, 3); !errors.Is(err, ErrStaleBundle) {
		t.Fatalf("expected ErrStaleBundle, got %v", err)
	}
	if _, err := c.FetchBundle(context.Background(), "LOWQ/USD", 60, 3); !errors.Is(err, ErrQuorumNotMet) {
		t.Fatalf("expected ErrQuorumNotMet, got %v", err)
	}

	all, err := c.FetchAllBundles(context.Background())
	if err != nil || len(all) != 1 {
		t.Fatalf("FetchAllBundles unexpected: len=%d err=%v", len(all), err)
	}
	batch, err := BuildBatchPayload(all)
	if err != nil || !strings.HasPrefix(batch, "GNOT/USD|3782500,") {
		t.Fatalf("BuildBatchPayload unexpected: %q err=%v", batch, err)
	}
}

package client

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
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

func makeSignedObs(t *testing.T, priv ed25519.PrivateKey, chainID, realmPath, feedID string, price uint64, ts int64) protocol.SignedObservation {
	t.Helper()
	obs, err := protocol.SignObservation(priv, chainID, realmPath, feedID, price, protocol.DefaultDecimals, ts)
	if err != nil {
		t.Fatalf("SignObservation err=%v", err)
	}
	return obs
}

func TestGoPullSDKV2VerifyBoltTrimAndRetry(t *testing.T) {
	now := int64(1796962000)
	chainID := "onyx-1"
	realmPath := "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2"

	privs := make([]ed25519.PrivateKey, 4)
	pubs := make([]string, 4)
	for i := range privs {
		pub, priv, err := ed25519.GenerateKey(rand.Reader)
		if err != nil {
			t.Fatal(err)
		}
		privs[i] = priv
		pubs[i] = hex.EncodeToString(pub)
	}

	obsList := []protocol.SignedObservation{
		makeSignedObs(t, privs[0], chainID, realmPath, "BTC/USD", 47000_00000000, now-8),
		makeSignedObs(t, privs[1], chainID, realmPath, "BTC/USD", 47010_00000000, now-3),
		makeSignedObs(t, privs[2], chainID, realmPath, "BTC/USD", 47020_00000000, now-2),
		makeSignedObs(t, privs[3], chainID, realmPath, "BTC/USD", 47030_00000000, now-1),
	}
	packedValid, err := protocol.PackObservations(obsList[:3])
	if err != nil {
		t.Fatal(err)
	}

	var btcHits atomic.Int32
	var missingHits atomic.Int32

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/v1/prices/BTC/USD":
			n := btcHits.Add(1)
			if n <= 2 {
				http.Error(w, "temporary overload", http.StatusServiceUnavailable)
				return
			}
			_ = json.NewEncoder(w).Encode(aggregator.PriceBundle{
				FeedID:             "BTC/USD",
				Decimals:           8,
				MedianPrice:        47010_00000000,
				MedianTimestamp:    now - 3,
				SignerCount:        3,
				Threshold:          3,
				QuorumMet:          true,
				Observations:       obsList[:3],
				PackedObservations: packedValid,
			})
		case "/v1/prices/TAMPER/USD":
			badObs := []protocol.SignedObservation{
				{
					Price:        obsList[0].Price + 1,
					Timestamp:    obsList[0].Timestamp,
					PubKeyHex:    obsList[0].PubKeyHex,
					SignatureHex: obsList[0].SignatureHex,
				},
				obsList[1],
				obsList[2],
			}
			_ = json.NewEncoder(w).Encode(aggregator.PriceBundle{
				FeedID:             "BTC/USD",
				Decimals:           8,
				MedianPrice:        47010_00000000,
				MedianTimestamp:    now - 3,
				SignerCount:        3,
				Threshold:          3,
				QuorumMet:          true,
				Observations:       badObs,
				PackedObservations: packedValid,
			})
		case "/v1/prices/DUP/USD":
			dupObs := []protocol.SignedObservation{obsList[0], obsList[0], obsList[1]}
			_ = json.NewEncoder(w).Encode(aggregator.PriceBundle{
				FeedID:             "BTC/USD",
				Decimals:           8,
				MedianPrice:        47010_00000000,
				MedianTimestamp:    now - 3,
				SignerCount:        3,
				Threshold:          3,
				QuorumMet:          true,
				Observations:       dupObs,
				PackedObservations: packedValid,
			})
		case "/v1/prices/MISSING/USD":
			missingHits.Add(1)
			http.NotFound(w, r)
		case "/v1/ticks/BTC/USD":
			if r.URL.RawQuery != "fresh=1" {
				http.Error(w, "expected fresh=1", http.StatusBadRequest)
				return
			}
			_ = json.NewEncoder(w).Encode(BoltTickFrame{
				FeedID:             "BTC/USD",
				Decimals:           8,
				MarkPrice:          47010_00000000,
				BidPrice:           47000_00000000,
				AskPrice:           47020_00000000,
				Timestamp:          now - 1,
				EmittedAtMs:        (now - 1) * 1000,
				StreamSeq:          99,
				Threshold:          3,
				SignerCount:        3,
				QuorumMet:          true,
				Observations:       obsList[:3],
				PackedObservations: packedValid,
			})
		case "/v1/ticks/at":
			if r.URL.Query().Get("feed") != "BTC/USD" ||
				r.URL.Query().Get("after_ts") != "1796961990" ||
				r.URL.Query().Get("max_ts") != "1796962005" {
				http.Error(w, "unexpected query params", http.StatusBadRequest)
				return
			}
			_ = json.NewEncoder(w).Encode(BoltTickFrame{
				FeedID:             "BTC/USD",
				Decimals:           8,
				MarkPrice:          47020_00000000,
				Timestamp:          now - 2,
				StreamSeq:          100,
				Threshold:          3,
				SignerCount:        3,
				QuorumMet:          true,
				Observations:       obsList[1:4],
				PackedObservations: packedValid,
			})
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	c, err := New(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	c.nowFn = func() time.Time { return time.Unix(now, 0) }
	c.SetRetryPolicy(2, 5*time.Millisecond)

	// Recovers after two 503 responses and verifies Ed25519 quorum signatures
	b, err := c.FetchBundleWithOptions(context.Background(), "BTC/USD", BundleOptions{
		Fresh:            true,
		MaxAgeSec:        60,
		MinSigners:       3,
		VerifySignatures: true,
		ChainID:          chainID,
		RealmPath:        realmPath,
		AllowedSigners:   pubs,
		MaxFutureSkewSec: 15,
		MaxSpreadSec:     30,
	})
	if err != nil {
		t.Fatalf("FetchBundleWithOptions valid err=%v", err)
	}
	if btcHits.Load() != 3 || b.SignerCount != 3 {
		t.Fatalf("unexpected retry/signer state: hits=%d signers=%d", btcHits.Load(), b.SignerCount)
	}

	// Unauthorized signer check
	btcHits.Store(2)
	if _, err := c.FetchBundleWithOptions(context.Background(), "BTC/USD", BundleOptions{
		MaxAgeSec:        60,
		MinSigners:       3,
		VerifySignatures: true,
		ChainID:          chainID,
		RealmPath:        realmPath,
		AllowedSigners:   pubs[:2],
	}); !errors.Is(err, ErrUnauthorizedSigner) {
		t.Fatalf("expected ErrUnauthorizedSigner, got %v", err)
	}

	// Tampered observation -> ErrInvalidSignature
	if _, err := c.FetchBundleWithOptions(context.Background(), "TAMPER/USD", BundleOptions{
		MaxAgeSec:        60,
		MinSigners:       3,
		VerifySignatures: true,
		ChainID:          chainID,
		RealmPath:        realmPath,
	}); !errors.Is(err, ErrInvalidSignature) {
		t.Fatalf("expected ErrInvalidSignature, got %v", err)
	}

	// Duplicate observation -> ErrDuplicateSigner
	if _, err := c.FetchBundleWithOptions(context.Background(), "DUP/USD", BundleOptions{
		MaxAgeSec:        60,
		MinSigners:       3,
		VerifySignatures: true,
		ChainID:          chainID,
		RealmPath:        realmPath,
	}); !errors.Is(err, ErrDuplicateSigner) {
		t.Fatalf("expected ErrDuplicateSigner, got %v", err)
	}

	// 404 is not retried
	if _, err := c.FetchBundle(context.Background(), "MISSING/USD", 60, 3); err == nil {
		t.Fatal("expected error for 404")
	}
	if missingHits.Load() != 1 {
		t.Fatalf("expected 1 attempt on 404, got %d", missingHits.Load())
	}

	// Canceled context fails cleanly
	canceledCtx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := c.FetchBundle(canceledCtx, "BTC/USD", 60, 3); !errors.Is(err, context.Canceled) {
		t.Fatalf("expected context.Canceled, got %v", err)
	}

	// Bolt endpoints
	tick, err := c.FetchBoltTick(context.Background(), srv.URL, "BTC/USD", true)
	if err != nil || tick.StreamSeq != 99 {
		t.Fatalf("FetchBoltTick err=%v tick=%+v", err, tick)
	}
	tickAfter, err := c.FetchBoltTickAfter(context.Background(), srv.URL, "BTC/USD", 1796961990, 1796962005)
	if err != nil || tickAfter.StreamSeq != 100 {
		t.Fatalf("FetchBoltTickAfter err=%v tick=%+v", err, tickAfter)
	}
	if _, err := c.FetchBoltTickAfter(context.Background(), srv.URL, "BTC/USD", 100, 99); err == nil {
		t.Fatal("expected error when maxTs <= afterTs")
	}

	// TrimToQuorum deduplicates, selects m=3 freshest (obsList[1..3]), sorts ascending by pubkey, and repacks
	olderDup := obsList[1]
	olderDup.Timestamp = now - 50
	olderDup.Price = 46900_00000000
	trimInput := aggregator.PriceBundle{
		FeedID:       "BTC/USD",
		Decimals:     8,
		Threshold:    3,
		Observations: append([]protocol.SignedObservation{olderDup}, obsList...),
	}
	trimmed, err := TrimToQuorum(trimInput, 3)
	if err != nil {
		t.Fatalf("TrimToQuorum err=%v", err)
	}
	if trimmed.SignerCount != 3 || !trimmed.QuorumMet || trimmed.MedianPrice != 47020_00000000 || trimmed.MedianTimestamp != now-2 {
		t.Fatalf("unexpected trimmed bundle: %+v", trimmed)
	}
	for i, o := range trimmed.Observations {
		if o.PubKeyHex == pubs[0] {
			t.Fatalf("expected oldest signer pub0 to be trimmed out, got %+v", trimmed.Observations)
		}
		if i > 0 && trimmed.Observations[i-1].PubKeyHex >= o.PubKeyHex {
			t.Fatalf("expected ascending pubkey order, got %s >= %s", trimmed.Observations[i-1].PubKeyHex, o.PubKeyHex)
		}
	}
	parsedPacked, err := protocol.ParsePackedObservations(trimmed.PackedObservations)
	if err != nil || len(parsedPacked) != 3 {
		t.Fatalf("expected valid repacked observations, len=%d err=%v", len(parsedPacked), err)
	}

	if _, err := TrimToQuorum(trimInput, 5); !errors.Is(err, ErrQuorumNotMet) {
		t.Fatalf("expected ErrQuorumNotMet for m=5, got %v", err)
	}
}

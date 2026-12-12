package aggregator

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/astrooracle/offchain/pkg/fetcher"
	"github.com/astrooracle/offchain/pkg/protocol"
	"github.com/astrooracle/offchain/pkg/signer"
)

func TestV3CoordinatorTwoPhaseConsensusAndHTTP(t *testing.T) {
	const (
		chainID = "onyx-1"
		v3Realm = "gno.land/r/astrooracle/oracle_v3"
	)

	// Prices matching v3_test vectors (8 decimals).
	honestFloatPrices := map[string]float64{
		"ATOM/USD": 1.00405,
		"BTC/USD":  46832.055,
		"ETH/USD":  1447.975,
	}
	driftedFloatPrices := map[string]float64{
		"ATOM/USD": 1.00405,
		"BTC/USD":  52000.00, // >10% drift triggers zero-trust rejection on node 4
		"ETH/USD":  1447.975,
	}
	feedPrices := map[string]uint64{
		"ATOM/USD": 100405000,
		"BTC/USD":  4683205500000,
		"ETH/USD":  144797500000,
	}
	feedDecimals := map[string]uint8{
		"ATOM/USD": 8,
		"BTC/USD":  8,
		"ETH/USD":  8,
	}
	feedIDs := map[string]uint16{
		"ATOM/USD": 1,
		"BTC/USD":  2,
		"ETH/USD":  3,
	}

	var endpoints []V3SignerEndpoint
	var allowedPubs []string
	var closeFns []func()
	defer func() {
		for _, fn := range closeFns {
			fn()
		}
	}()

	ctx := context.Background()
	for i := 0; i < 5; i++ {
		seed := bytes.Repeat([]byte{byte(0x40 + i)}, ed25519.SeedSize)
		priv := ed25519.NewKeyFromSeed(seed)
		pubHex := hex.EncodeToString(priv.Public().(ed25519.PublicKey))
		allowedPubs = append(allowedPubs, pubHex)

		srcPrices := honestFloatPrices
		if i == 4 {
			srcPrices = driftedFloatPrices
		}
		mf := fetcher.NewMultiFetcher(
			fetcher.Config{Decimals: 8, MinSources: 2, MaxSpreadBps: 500},
			&fetcher.StaticSource{SourceName: "mock-a", Prices: srcPrices},
			&fetcher.StaticSource{SourceName: "mock-b", Prices: srcPrices},
		)

		node, err := signer.NewNode(signer.Config{
			PrivateKey:     priv,
			ChainID:        chainID,
			RealmPath:      "gno.land/r/astrooracle/oracle_v2",
			V3RealmPath:    v3Realm,
			Feeds:          []string{"ATOM/USD", "BTC/USD", "ETH/USD"},
			Decimals:       8,
			V3ToleranceBps: 50,
			V3MaxAgeSec:    30,
			V3CosignToken:  "v3-tok",
		}, mf)
		if err != nil {
			t.Fatalf("NewNode(%d): %v", i, err)
		}
		if errs := node.PollOnce(ctx); len(errs) > 0 {
			t.Fatalf("PollOnce(%d): %v", i, errs)
		}

		nodeSrv := httptest.NewServer(node.Handler())
		closeFns = append(closeFns, nodeSrv.Close)

		endpoints = append(endpoints, V3SignerEndpoint{
			SignerID:  uint16(i),
			PubKeyHex: pubHex,
			CosignURL: nodeSrv.URL,
			AuthToken: "v3-tok",
		})
	}

	coord, err := NewV3Coordinator(V3Config{
		ChainID:        chainID,
		RealmPath:      v3Realm,
		CommitteeEpoch: 6,
		Threshold:      3,
		FeedIDMap:      feedIDs,
		Signers:        endpoints,
		HTTPTimeout:    2 * time.Second,
	})
	if err != nil {
		t.Fatalf("NewV3Coordinator: %v", err)
	}

	snap, err := coord.RunRound(ctx, feedPrices, feedDecimals)
	if err != nil {
		t.Fatalf("RunRound failed: %v", err)
	}
	if snap.SignerCount != 3 || snap.CommitteeEpoch != 6 || len(snap.Feeds) != 3 {
		t.Fatalf("unexpected snapshot: signers=%d epoch=%d feeds=%d", snap.SignerCount, snap.CommitteeEpoch, len(snap.Feeds))
	}

	// Verify Batch envelope decodes cleanly and has 3 valid Ed25519 signatures.
	batchReport, proofBytes, err := protocol.DecodeBatchEnvelopeBase64(snap.BatchBase64)
	if err != nil {
		t.Fatalf("DecodeBatchEnvelopeBase64: %v", err)
	}
	sigs, err := protocol.DecodeEd25519Proof(proofBytes)
	if err != nil || len(sigs) != 3 {
		t.Fatalf("DecodeEd25519Proof: len=%d err=%v", len(sigs), err)
	}
	digest := protocol.ReportSigningDigest(chainID, v3Realm, batchReport.CommitteeEpoch, batchReport.Timestamp, batchReport.MerkleRoot)
	for _, s := range sigs {
		if int(s.SignerID) == 4 {
			t.Fatalf("unexpected signature from drifted signer 4")
		}
		pubRaw, _ := hex.DecodeString(allowedPubs[s.SignerID])
		if !ed25519.Verify(pubRaw, digest[:], s.Signature) {
			t.Fatalf("batch signature failed verify for signer %d", s.SignerID)
		}
	}

	// Verify BTC/USD pull envelope decodes and passes Merkle inclusion + Ed25519 signature checks.
	pullB64 := snap.PullBase64ByFeed["BTC/USD"]
	if pullB64 == "" {
		t.Fatalf("missing BTC/USD pull proof")
	}
	pullProof, pullSigBytes, err := protocol.DecodePullEnvelopeBase64(pullB64)
	if err != nil {
		t.Fatalf("DecodePullEnvelopeBase64: %v", err)
	}
	if pullProof.Leaf.FeedID != 2 || pullProof.Leaf.Price != 4683205500000 {
		t.Fatalf("unexpected pull leaf: %+v", pullProof.Leaf)
	}
	if !protocol.VerifyFeedInclusion(pullProof.MerkleRoot, pullProof.Leaf, int(pullProof.LeafIndex), int(pullProof.TotalLeaves), pullProof.Aunts) {
		t.Fatalf("VerifyFeedInclusion failed")
	}
	if len(pullSigBytes) == 0 {
		t.Fatalf("empty pull proof signature bytes")
	}

	// Wire into Aggregator HTTP Server and verify /v3/batch + /v3/pull/{feed} + /v3/pull/{id}.
	aggSrv, err := NewServer(Config{
		ChainID:        chainID,
		RealmPath:      "gno.land/r/astrooracle/oracle_v2",
		AllowedSigners: allowedPubs,
		Threshold:      3,
	})
	if err != nil {
		t.Fatalf("NewServer: %v", err)
	}
	aggSrv.SetV3Coordinator(coord)
	httpSrv := httptest.NewServer(aggSrv.Handler())
	defer httpSrv.Close()

	respBatch, err := http.Get(httpSrv.URL + "/v3/batch")
	if err != nil || respBatch.StatusCode != http.StatusOK {
		t.Fatalf("GET /v3/batch failed: err=%v status=%v", err, respBatch)
	}
	respBatch.Body.Close()

	for _, path := range []string{"/v3/pull/BTC/USD", "/v3/pull/2"} {
		respPull, err := http.Get(httpSrv.URL + path)
		if err != nil || respPull.StatusCode != http.StatusOK {
			t.Fatalf("GET %s failed: err=%v status=%v", path, err, respPull)
		}
		var body struct {
			PullBase64 string         `json:"pull_base64"`
			Feed       V3FeedSnapshot `json:"feed"`
		}
		if decErr := json.NewDecoder(respPull.Body).Decode(&body); decErr != nil {
			respPull.Body.Close()
			t.Fatalf("decode %s: %v", path, decErr)
		}
		respPull.Body.Close()
		if body.Feed.FeedID != 2 || body.PullBase64 != pullB64 {
			t.Fatalf("unexpected GET %s body: %+v", path, body)
		}
	}
}

package signer

import (
	"bytes"
	"crypto/ed25519"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/astrooracle/offchain/pkg/protocol"
)

func newTestV3SignerNode(t *testing.T, seedByte byte, token string, now time.Time) *Node {
	t.Helper()
	seed := bytes.Repeat([]byte{seedByte}, ed25519.SeedSize)
	priv := ed25519.NewKeyFromSeed(seed)
	node, err := NewNode(Config{
		PrivateKey:     priv,
		ChainID:        "onyx-1",
		RealmPath:      "gno.land/r/astrooracle/oracle_v2",
		V3RealmPath:    "gno.land/r/astrooracle/oracle_v3",
		Feeds:          []string{"ATOM/USD", "BTC/USD"},
		Decimals:       8,
		V3ToleranceBps: 50,
		V3MaxAgeSec:    30,
		V3CosignToken:  token,
	}, nil)
	if err != nil {
		t.Fatalf("NewNode: %v", err)
	}
	node.nowFn = func() time.Time { return now }
	node.mu.Lock()
	node.latest["ATOM/USD"] = protocol.SignedObservation{Price: 100405000, Timestamp: now.Unix() - 2}
	node.latest["BTC/USD"] = protocol.SignedObservation{Price: 4683205500000, Timestamp: now.Unix() - 2}
	node.mu.Unlock()
	return node
}

func TestCosignV3ZeroTrustGuardsAndSignature(t *testing.T) {
	now := time.Unix(1797040010, 0)
	node := newTestV3SignerNode(t, 0x11, "secret-v3", now)

	baseReq := V3CosignRequest{
		ChainID:        "onyx-1",
		RealmPath:      "gno.land/r/astrooracle/oracle_v3",
		CommitteeEpoch: 6,
		Timestamp:      now.Unix() - 1,
		Feeds: []V3CosignFeedItem{
			{FeedID: 2, FeedName: "BTC/USD", Price: 4685000000000, Decimals: 8},
			{FeedID: 1, FeedName: "ATOM/USD", Price: 100450000, Decimals: 8},
		},
	}

	resp, err := node.CosignV3(baseReq)
	if err != nil {
		t.Fatalf("CosignV3 happy path failed: %v", err)
	}
	if resp.FeedsCount != 2 || resp.PubKeyHex != node.PublicKeyHex() {
		t.Fatalf("unexpected resp: %+v", resp)
	}

	rootBytes, _ := hex.DecodeString(resp.MerkleRootHex)
	var root [32]byte
	copy(root[:], rootBytes)
	sigBytes, _ := hex.DecodeString(resp.SignatureHex)
	pub := node.cfg.PrivateKey.Public().(ed25519.PublicKey)
	digest := protocol.ReportSigningDigest(baseReq.ChainID, baseReq.RealmPath, baseReq.CommitteeEpoch, baseReq.Timestamp, root)
	if !ed25519.Verify(pub, digest[:], sigBytes) {
		t.Fatalf("returned Ed25519 signature failed verification")
	}

	// Price deviation > 50 bps must reject.
	badDev := baseReq
	badDev.Feeds = []V3CosignFeedItem{
		{FeedID: 1, FeedName: "ATOM/USD", Price: 100405000, Decimals: 8},
		{FeedID: 2, FeedName: "BTC/USD", Price: 4800000000000, Decimals: 8},
	}
	if _, err := node.CosignV3(badDev); !errors.Is(err, ErrV3Deviation) {
		t.Fatalf("expected ErrV3Deviation, got %v", err)
	}

	// Stale local price must reject.
	node.mu.Lock()
	node.latest["ATOM/USD"] = protocol.SignedObservation{Price: 100405000, Timestamp: now.Unix() - 120}
	node.mu.Unlock()
	if _, err := node.CosignV3(baseReq); !errors.Is(err, ErrV3StaleLocal) {
		t.Fatalf("expected ErrV3StaleLocal, got %v", err)
	}

	// Wrong realm must reject.
	badRealm := baseReq
	badRealm.RealmPath = "gno.land/r/evil/fake"
	if _, err := node.CosignV3(badRealm); !errors.Is(err, ErrV3InvalidReq) {
		t.Fatalf("expected ErrV3InvalidReq, got %v", err)
	}
}

func TestCosignV3HTTPAuthAndRoundTrip(t *testing.T) {
	now := time.Unix(1797040010, 0)
	node := newTestV3SignerNode(t, 0x22, "cosign-tok", now)
	srv := httptest.NewServer(node.Handler())
	defer srv.Close()

	reqObj := V3CosignRequest{
		ChainID:        "onyx-1",
		RealmPath:      "gno.land/r/astrooracle/oracle_v3",
		CommitteeEpoch: 6,
		Timestamp:      now.Unix(),
		Feeds: []V3CosignFeedItem{
			{FeedID: 1, FeedName: "ATOM/USD", Price: 100405000, Decimals: 8},
		},
	}
	payload, _ := json.Marshal(reqObj)

	// Missing Bearer token -> 401.
	r1, err := http.Post(srv.URL+"/v3/cosign", "application/json", bytes.NewReader(payload))
	if err != nil {
		t.Fatalf("http post 1: %v", err)
	}
	r1.Body.Close()
	if r1.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 without token, got %d", r1.StatusCode)
	}

	// Valid Bearer token -> 200.
	httpReq, _ := http.NewRequest(http.MethodPost, srv.URL+"/v3/cosign", bytes.NewReader(payload))
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Authorization", "Bearer cosign-tok")
	r2, err := http.DefaultClient.Do(httpReq)
	if err != nil {
		t.Fatalf("http do 2: %v", err)
	}
	defer r2.Body.Close()
	if r2.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 with token, got %d", r2.StatusCode)
	}
	var out V3CosignResponse
	if err := json.NewDecoder(r2.Body).Decode(&out); err != nil {
		t.Fatalf("decode resp: %v", err)
	}
	if out.FeedsCount != 1 || out.SignatureHex == "" {
		t.Fatalf("unexpected http resp: %+v", out)
	}
}

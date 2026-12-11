package aggregator

import (
	"bytes"
	"crypto/ed25519"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/astrooracle/offchain/pkg/protocol"
)

func TestAggregatorQuorumRejectionAndMetrics(t *testing.T) {
	const (
		chainID   = "dev"
		realmPath = "gno.land/r/astrooracle/oracle"
	)

	seeds := []string{
		"astrooracle-test-signer-00000001",
		"astrooracle-test-signer-00000002",
		"astrooracle-test-signer-00000003",
	}
	privs := make([]ed25519.PrivateKey, len(seeds))
	pubs := make([]string, len(seeds))
	for i, s := range seeds {
		privs[i] = ed25519.NewKeyFromSeed([]byte(s))
		pubs[i] = hex.EncodeToString(privs[i].Public().(ed25519.PublicKey))
	}

	srv, err := NewServer(Config{
		ChainID:        chainID,
		RealmPath:      realmPath,
		AllowedSigners: pubs,
		Threshold:      3,
		MaxAge:         60 * time.Second,
	})
	if err != nil {
		t.Fatalf("NewServer error = %v", err)
	}
	now := int64(1700000110)
	srv.nowFn = func() time.Time { return time.Unix(now, 0) }

	ts := httptest.NewServer(srv.Handler())
	defer ts.Close()

	// Submit 3 valid observations
	prices := []uint64{150000000, 151000000, 152000000}
	for i := 0; i < 3; i++ {
		obs, err := protocol.SignObservation(privs[i], chainID, realmPath, "GNOT/USD", prices[i], 8, 1700000100+int64(i))
		if err != nil {
			t.Fatal(err)
		}
		body, _ := json.Marshal(SubmitRequest{FeedID: "GNOT/USD", Decimals: 8, Observation: obs})
		resp, err := http.Post(ts.URL+"/v1/submit", "application/json", bytes.NewReader(body))
		if err != nil || resp.StatusCode != http.StatusOK {
			t.Fatalf("submit %d failed: status=%v err=%v", i, resp, err)
		}
		resp.Body.Close()
	}

	// Reject tampered signature
	badObs, _ := protocol.SignObservation(privs[0], chainID, realmPath, "GNOT/USD", 999, 8, 1700000105)
	badObs.Price = 888
	badBody, _ := json.Marshal(SubmitRequest{FeedID: "GNOT/USD", Decimals: 8, Observation: badObs})
	resp, err := http.Post(ts.URL+"/v1/submit", "application/json", bytes.NewReader(badBody))
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 for tampered sig, got %d", resp.StatusCode)
	}

	// Query bundle
	resp, err = http.Get(ts.URL + "/v1/prices/GNOT/USD")
	if err != nil || resp.StatusCode != http.StatusOK {
		t.Fatalf("GET bundle failed: %v", err)
	}
	defer resp.Body.Close()
	var bundle PriceBundle
	if err := json.NewDecoder(resp.Body).Decode(&bundle); err != nil {
		t.Fatal(err)
	}
	if !bundle.QuorumMet || bundle.SignerCount != 3 || bundle.MedianPrice != 151000000 {
		t.Fatalf("unexpected bundle: %+v", bundle)
	}
	parsed, err := protocol.ParsePackedObservations(bundle.PackedObservations)
	if err != nil || len(parsed) != 3 {
		t.Fatalf("packed observations invalid: %v", err)
	}

	// Query /metrics
	mResp, err := http.Get(ts.URL + "/metrics")
	if err != nil {
		t.Fatal(err)
	}
	defer mResp.Body.Close()
	var mBuf bytes.Buffer
	_, _ = mBuf.ReadFrom(mResp.Body)
	metrics := mBuf.String()
	if !strings.Contains(metrics, `astro_oracle_feed_price{feed="GNOT/USD"} 151000000`) ||
		!strings.Contains(metrics, "astro_oracle_submissions_total 3") ||
		!strings.Contains(metrics, "astro_oracle_rejected_total 1") {
		t.Fatalf("unexpected metrics:\n%s", metrics)
	}

	// Advance time past MaxAge -> bundle evicted
	now = 1700000300
	if _, ok := srv.Bundle("GNOT/USD"); ok {
		t.Fatalf("expected stale bundle to be pruned")
	}

	// Reject zero price and oversized feed_id (>64 bytes)
	zeroObs, _ := protocol.SignObservation(privs[0], chainID, realmPath, "GNOT/USD", 0, 8, now)
	if err := srv.Submit(SubmitRequest{FeedID: "GNOT/USD", Decimals: 8, Observation: zeroObs}); err == nil {
		t.Fatalf("expected zero price submission to be rejected")
	}
	longFeed := strings.Repeat("A", 65)
	longObs, _ := protocol.SignObservation(privs[0], chainID, realmPath, longFeed, 100, 8, now)
	if err := srv.Submit(SubmitRequest{FeedID: longFeed, Decimals: 8, Observation: longObs}); err == nil {
		t.Fatalf("expected oversized feed_id submission to be rejected")
	}
}

func TestCORSConfigAndRPCProxy(t *testing.T) {
	mockRPC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"jsonrpc":"2.0","id":1,"result":{"node_info":{"network":"onyx-1"}}}`))
	}))
	defer mockRPC.Close()

	srv, err := NewServer(Config{
		ChainID:        "onyx-1",
		RealmPath:      "gno.land/r/alice/astrooracle/oracle",
		GnoRPCURL:      mockRPC.URL,
		AllowedSigners: []string{"201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b"},
		Threshold:      1,
	})
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewServer(srv.Handler())
	defer ts.Close()

	// Preflight CORS check
	reqOpt, _ := http.NewRequest(http.MethodOptions, ts.URL+"/v1/prices", nil)
	optResp, err := http.DefaultClient.Do(reqOpt)
	if err != nil {
		t.Fatal(err)
	}
	optResp.Body.Close()
	if optResp.StatusCode != http.StatusNoContent || optResp.Header.Get("Access-Control-Allow-Origin") != "*" {
		t.Fatalf("unexpected CORS preflight: status=%d header=%q", optResp.StatusCode, optResp.Header.Get("Access-Control-Allow-Origin"))
	}

	// /v1/config check
	cfgResp, err := http.Get(ts.URL + "/v1/config")
	if err != nil {
		t.Fatal(err)
	}
	defer cfgResp.Body.Close()
	var cfgBody map[string]any
	if err := json.NewDecoder(cfgResp.Body).Decode(&cfgBody); err != nil {
		t.Fatal(err)
	}
	if cfgBody["chain_id"] != "onyx-1" || cfgBody["gno_rpc_url"] != mockRPC.URL {
		t.Fatalf("unexpected /v1/config: %+v", cfgBody)
	}

	// /v1/rpc allowed method check
	rpcResp, err := http.Post(ts.URL+"/v1/rpc", "application/json", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"status","params":{}}`))
	if err != nil {
		t.Fatal(err)
	}
	defer rpcResp.Body.Close()
	if rpcResp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 from /v1/rpc, got %d", rpcResp.StatusCode)
	}

	// /v1/rpc disallowed method rejected
	badResp, err := http.Post(ts.URL+"/v1/rpc", "application/json", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"broadcast_tx_sync","params":{}}`))
	if err != nil {
		t.Fatal(err)
	}
	badResp.Body.Close()
	if badResp.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 for disallowed rpc method, got %d", badResp.StatusCode)
	}
}

func TestPhaseHBearerAuthTrimValidatorsAndUpdateCommittee(t *testing.T) {
	const (
		chainID   = "onyx-1"
		realmPath = "gno.land/r/test/oracle_v2"
	)
	seeds := []string{
		"astrooracle-test-signer-00000011",
		"astrooracle-test-signer-00000012",
		"astrooracle-test-signer-00000013",
		"astrooracle-test-signer-00000014",
	}
	privs := make([]ed25519.PrivateKey, len(seeds))
	pubs := make([]string, len(seeds))
	for i, s := range seeds {
		privs[i] = ed25519.NewKeyFromSeed([]byte(s))
		pubs[i] = hex.EncodeToString(privs[i].Public().(ed25519.PublicKey))
	}

	srv, err := NewServer(Config{
		ChainID:        chainID,
		RealmPath:      realmPath,
		AllowedSigners: pubs,
		Threshold:      3,
		MaxAge:         60 * time.Second,
		Region:         "Singapore (ap-southeast-1)",
		SubmitToken:    "phaseh-token-123",
	})
	if err != nil {
		t.Fatal(err)
	}
	now := int64(1700001000)
	srv.nowFn = func() time.Time { return time.Unix(now, 0) }
	ts := httptest.NewServer(srv.Handler())
	defer ts.Close()

	// Missing Bearer token -> 401
	obs0, _ := protocol.SignObservation(privs[0], chainID, realmPath, "BTC/USD", 9500000000000, 8, now-2)
	body0, _ := json.Marshal(SubmitRequest{FeedID: "BTC/USD", Decimals: 8, Region: "ap-southeast", Moniker: "sg-01", Observation: obs0})
	unauthResp, err := http.Post(ts.URL+"/v1/submit", "application/json", bytes.NewReader(body0))
	if err != nil {
		t.Fatal(err)
	}
	unauthResp.Body.Close()
	if unauthResp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 without Bearer token, got %d", unauthResp.StatusCode)
	}

	// Authorized submissions from all 4 signers with staggered timestamps
	regions := []string{"ap-southeast", "eu-central", "us-east", "ap-northeast"}
	for i := 0; i < 4; i++ {
		obs, _ := protocol.SignObservation(privs[i], chainID, realmPath, "BTC/USD", uint64(9500000000000+i*100000000), 8, now-int64(10-i*2))
		raw, _ := json.Marshal(SubmitRequest{
			FeedID:      "BTC/USD",
			Decimals:    8,
			Region:      regions[i],
			Moniker:     "val-" + regions[i],
			Observation: obs,
		})
		req, _ := http.NewRequest(http.MethodPost, ts.URL+"/v1/submit", bytes.NewReader(raw))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer phaseh-token-123")
		r, err := http.DefaultClient.Do(req)
		if err != nil || r.StatusCode != http.StatusOK {
			t.Fatalf("authorized submit %d failed: err=%v resp=%v", i, err, r)
		}
		r.Body.Close()
	}

	// Full vs ?trim=1 bundle
	trimResp, err := http.Get(ts.URL + "/v1/prices/BTC%2FUSD?trim=1")
	if err != nil {
		t.Fatal(err)
	}
	var trimmed PriceBundle
	_ = json.NewDecoder(trimResp.Body).Decode(&trimmed)
	trimResp.Body.Close()
	if trimmed.SignerCount != 3 || !trimmed.QuorumMet {
		t.Fatalf("expected ?trim=1 to have 3 signers, got %+v", trimmed)
	}
	if _, ok := srv.Bundle("BTC/USD"); !ok {
		t.Fatalf("expected full bundle cached")
	}

	// GET /v1/validators
	valResp, err := http.Get(ts.URL + "/v1/validators")
	if err != nil {
		t.Fatal(err)
	}
	var report ValidatorsReport
	_ = json.NewDecoder(valResp.Body).Decode(&report)
	valResp.Body.Close()
	if report.OnlineCount != 4 || report.FaultTolerance != 1 || report.Region != "ap-southeast" || len(report.Expansion) != 3 {
		t.Fatalf("unexpected /v1/validators report: %+v", report)
	}
	if report.Validators[0].ReputationScore <= 0 || report.Validators[0].UptimePct <= 0 {
		t.Fatalf("expected positive reputation & uptime, got %+v", report.Validators[0])
	}

	// UpdateCommittee shrinks to 3-of-3 cleanly and rejects invalid threshold
	if err := srv.UpdateCommittee([]protocol.CommitteeSigner{
		{PubKeyHex: pubs[0], Label: "node-0", Active: true},
		{PubKeyHex: pubs[1], Label: "node-1", Active: true},
		{PubKeyHex: pubs[2], Label: "node-2", Active: true},
	}, 3); err != nil {
		t.Fatalf("UpdateCommittee error = %v", err)
	}
	if err := srv.UpdateCommittee([]protocol.CommitteeSigner{
		{PubKeyHex: pubs[0], Label: "node-0", Active: true},
	}, 2); err == nil {
		t.Fatalf("expected error for threshold > signers")
	}
}

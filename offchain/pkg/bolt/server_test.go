package bolt

import (
	"bufio"
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/astrooracle/offchain/pkg/fetcher"
	"github.com/astrooracle/offchain/pkg/protocol"
)

func testSignerKeys(t *testing.T) []ed25519.PrivateKey {
	t.Helper()
	seeds := []string{
		"astrooracle-test-signer-00000001",
		"astrooracle-test-signer-00000002",
		"astrooracle-test-signer-00000003",
	}
	keys := make([]ed25519.PrivateKey, 0, len(seeds))
	for _, s := range seeds {
		keys = append(keys, ed25519.NewKeyFromSeed([]byte(s)))
	}
	return keys
}

func newTestBoltServer(t *testing.T) *Server {
	t.Helper()
	mf := fetcher.NewMultiFetcher(
		fetcher.Config{Decimals: 8, MinSources: 1},
		&fetcher.StaticSource{
			SourceName: "test-cex",
			Prices: map[string]float64{
				"BTC/USD": 50000.0,
				"ETH/USD": 2000.0,
			},
		},
	)
	srv, err := NewServer(Config{
		ChainID:     "onyx-1",
		RealmPath:   "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle",
		BoltRealm:   "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt",
		Feeds:       []string{"BTC/USD", "ETH/USD"},
		Interval:    80 * time.Millisecond,
		SpreadBps:   2,
		Threshold:   3,
		SignerKeys:  testSignerKeys(t),
		MultiSource: mf,
	})
	if err != nil {
		t.Fatalf("NewServer error: %v", err)
	}
	return srv
}

func TestBoltHTTPAndEd25519Verification(t *testing.T) {
	srv := newTestBoltServer(t)
	ticks := srv.TickOnce(context.Background())
	if len(ticks) != 2 {
		t.Fatalf("got %d ticks, want 2", len(ticks))
	}
	for _, tk := range ticks {
		if !tk.QuorumMet || tk.SignerCount != 3 {
			t.Fatalf("%s quorum_met=%v count=%d", tk.FeedID, tk.QuorumMet, tk.SignerCount)
		}
		if tk.BidPrice >= tk.MarkPrice || tk.AskPrice <= tk.MarkPrice {
			t.Fatalf("%s invalid spread bid=%d mark=%d ask=%d", tk.FeedID, tk.BidPrice, tk.MarkPrice, tk.AskPrice)
		}
		parsed, err := protocol.ParsePackedObservations(tk.PackedObservations)
		if err != nil || len(parsed) != 3 {
			t.Fatalf("%s ParsePackedObservations err=%v", tk.FeedID, err)
		}
		for _, obs := range parsed {
			if !protocol.VerifyObservation("onyx-1", srv.cfg.RealmPath, tk.FeedID, tk.Decimals, obs) {
				t.Fatalf("%s Ed25519 signature verification failed", tk.FeedID)
			}
		}
	}

	// Second tick sequence must increment monotonically.
	ticks2 := srv.TickOnce(context.Background())
	if ticks2[0].StreamSeq <= ticks[0].StreamSeq {
		t.Fatalf("non-monotonic seq: %d <= %d", ticks2[0].StreamSeq, ticks[0].StreamSeq)
	}

	ts := httptest.NewServer(srv.Handler())
	defer ts.Close()

	resp, err := http.Get(ts.URL + "/v1/bolt/ticks")
	if err != nil {
		t.Fatalf("GET /v1/bolt/ticks err: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("HTTP %d", resp.StatusCode)
	}
	var payload struct {
		Ticks []BoltTickFrame `json:"ticks"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		t.Fatalf("decode ticks: %v", err)
	}
	if len(payload.Ticks) != 2 {
		t.Fatalf("HTTP ticks len = %d, want 2", len(payload.Ticks))
	}
}

func TestBoltRFC6455WebSocketHandshakeAndTick(t *testing.T) {
	srv := newTestBoltServer(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go srv.Run(ctx)

	ts := httptest.NewServer(srv.Handler())
	defer ts.Close()

	addr := strings.TrimPrefix(ts.URL, "http://")

	// Perform raw RFC 6455 client handshake over net.DialTimeout
	netConn, err := net.DialTimeout("tcp", addr, 2*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer netConn.Close()

	secKey := base64.StdEncoding.EncodeToString([]byte("0123456789abcdef"))
	req := "GET /v1/bolt/ws?feeds=BTC/USD HTTP/1.1\r\nHost: " + addr + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: " + secKey + "\r\nSec-WebSocket-Version: 13\r\n\r\n"
	if _, err := io.WriteString(netConn, req); err != nil {
		t.Fatal(err)
	}

	br := bufio.NewReader(netConn)
	resp, err := http.ReadResponse(br, nil)
	if err != nil {
		t.Fatalf("WS ReadResponse: %v", err)
	}
	if resp.StatusCode != http.StatusSwitchingProtocols {
		t.Fatalf("WS status=%d, want 101", resp.StatusCode)
	}
	sum := sha1.Sum([]byte(secKey + wsGUID))
	wantAccept := base64.StdEncoding.EncodeToString(sum[:])
	if got := resp.Header.Get("Sec-WebSocket-Accept"); got != wantAccept {
		t.Fatalf("Sec-WebSocket-Accept=%q, want %q", got, wantAccept)
	}

	// Read one server text frame
	_ = netConn.SetReadDeadline(time.Now().Add(3 * time.Second))
	var hdr [2]byte
	if _, err := io.ReadFull(br, hdr[:]); err != nil {
		t.Fatalf("read ws frame header: %v", err)
	}
	pLen := int(hdr[1] & 0x7f)
	if pLen == 126 {
		var ext [2]byte
		if _, err := io.ReadFull(br, ext[:]); err != nil {
			t.Fatal(err)
		}
		pLen = int(binary.BigEndian.Uint16(ext[:]))
	}
	payload := make([]byte, pLen)
	if _, err := io.ReadFull(br, payload); err != nil {
		t.Fatalf("read ws payload: %v", err)
	}

	var frame BoltTickFrame
	if err := json.Unmarshal(payload, &frame); err != nil {
		t.Fatalf("unmarshal WS frame: %v", err)
	}
	if frame.FeedID != "BTC/USD" || frame.MarkPrice != 5000000000000 || !frame.QuorumMet {
		t.Fatalf("unexpected WS frame: %+v", frame)
	}
}

func TestBoltCompatAliasesAndHealth(t *testing.T) {
	srv := newTestBoltServer(t)
	_ = srv.TickOnce(context.Background())

	ts := httptest.NewServer(srv.Handler())
	defer ts.Close()

	resp, err := http.Get(ts.URL + "/health")
	if err != nil {
		t.Fatalf("GET /health err: %v", err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("/health HTTP %d", resp.StatusCode)
	}

	respFiltered, err := http.Get(ts.URL + "/v1/ticks?feeds=BTC/USD")
	if err != nil {
		t.Fatalf("GET /v1/ticks?feeds=BTC/USD err: %v", err)
	}
	defer respFiltered.Body.Close()
	if respFiltered.StatusCode != http.StatusOK {
		t.Fatalf("/v1/ticks HTTP %d", respFiltered.StatusCode)
	}
	var payload struct {
		Ticks []BoltTickFrame `json:"ticks"`
	}
	if err := json.NewDecoder(respFiltered.Body).Decode(&payload); err != nil {
		t.Fatalf("decode filtered ticks: %v", err)
	}
	if len(payload.Ticks) != 1 || payload.Ticks[0].FeedID != "BTC/USD" {
		t.Fatalf("got filtered ticks %+v, want single BTC/USD", payload.Ticks)
	}
}

func TestBoltFederatedCollectorPushAndHistoryLookup(t *testing.T) {
	keys := testSignerKeys(t)
	allowedHex := make([]string, len(keys))
	for i, priv := range keys {
		pub := priv.Public().(ed25519.PublicKey)
		allowedHex[i] = hex.EncodeToString(pub)
	}

	nowSec := int64(1700001000)
	srv, err := NewServer(Config{
		ChainID:        "onyx-1",
		RealmPath:      "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle",
		Feeds:          []string{"BTC/USD"},
		Interval:       50 * time.Millisecond,
		Threshold:      3,
		AllowedSigners: allowedHex,
		SubmitToken:    "secret-bolt-token",
		NowFn:          func() time.Time { return time.Unix(nowSec, 0) },
	})
	if err != nil {
		t.Fatalf("NewServer federated error: %v", err)
	}

	ts := httptest.NewServer(srv.Handler())
	defer ts.Close()

	// Verify unauthorized POST without Bearer token fails with 401.
	obs0, _ := protocol.SignObservation(keys[0], srv.cfg.ChainID, srv.cfg.RealmPath, "BTC/USD", 5000000000000, 8, nowSec)
	bodyBytes, _ := json.Marshal(SubmitObservationRequest{FeedID: "BTC/USD", Decimals: 8, Observation: obs0})
	respUnauth, err := http.Post(ts.URL+"/v1/bolt/observations", "application/json", bytes.NewReader(bodyBytes))
	if err != nil {
		t.Fatal(err)
	}
	respUnauth.Body.Close()
	if respUnauth.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 for missing bearer token, got %d", respUnauth.StatusCode)
	}

	// Submit valid observations from all 3 independent signers.
	for i, priv := range keys {
		obs, signErr := protocol.SignObservation(priv, srv.cfg.ChainID, srv.cfg.RealmPath, "BTC/USD", uint64(5000000000000+int64(i)*100000000), 8, nowSec)
		if signErr != nil {
			t.Fatal(signErr)
		}
		b, _ := json.Marshal(SubmitObservationRequest{FeedID: "BTC/USD", Decimals: 8, Observation: obs})
		req, _ := http.NewRequest(http.MethodPost, ts.URL+"/v1/bolt/observations", bytes.NewReader(b))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Authorization", "Bearer secret-bolt-token")
		r, postErr := http.DefaultClient.Do(req)
		if postErr != nil {
			t.Fatal(postErr)
		}
		r.Body.Close()
		if r.StatusCode != http.StatusAccepted {
			t.Fatalf("signer %d submit status=%d, want 202", i, r.StatusCode)
		}
	}

	// Reject bad signature, unknown signer, expired ts, and timestamp regression.
	badSig := obs0
	badSig.SignatureHex = strings.Repeat("00", 64)
	if err := srv.SubmitObservation("BTC/USD", 8, badSig); err == nil {
		t.Fatalf("expected bad signature error")
	}
	unknownPriv := ed25519.NewKeyFromSeed([]byte("astrooracle-unknown-signer-00099"))
	unknownObs, _ := protocol.SignObservation(unknownPriv, srv.cfg.ChainID, srv.cfg.RealmPath, "BTC/USD", 5000000000000, 8, nowSec)
	if err := srv.SubmitObservation("BTC/USD", 8, unknownObs); err == nil {
		t.Fatalf("expected unknown signer error")
	}
	staleObs, _ := protocol.SignObservation(keys[0], srv.cfg.ChainID, srv.cfg.RealmPath, "BTC/USD", 5000000000000, 8, nowSec-120)
	if err := srv.SubmitObservation("BTC/USD", 8, staleObs); err == nil {
		t.Fatalf("expected expired timestamp error")
	}
	olderObs, _ := protocol.SignObservation(keys[0], srv.cfg.ChainID, srv.cfg.RealmPath, "BTC/USD", 5000000000000, 8, nowSec-1)
	if err := srv.SubmitObservation("BTC/USD", 8, olderObs); err == nil {
		t.Fatalf("expected regression timestamp error")
	}

	// Emit round 1 at nowSec = 1700001000.
	ticks1 := srv.TickOnce(context.Background())
	if len(ticks1) != 1 || !ticks1[0].QuorumMet || ticks1[0].SignerCount != 3 || ticks1[0].MarkPrice != 5000100000000 {
		t.Fatalf("unexpected federated tick1: %+v", ticks1)
	}

	// Advance clock by 2s and submit round 2.
	nowSec += 2
	for i, priv := range keys {
		obs, _ := protocol.SignObservation(priv, srv.cfg.ChainID, srv.cfg.RealmPath, "BTC/USD", uint64(5010000000000+int64(i)*100000000), 8, nowSec)
		if err := srv.SubmitObservation("BTC/USD", 8, obs); err != nil {
			t.Fatalf("round 2 submit err: %v", err)
		}
	}
	_ = srv.TickOnce(context.Background())

	// Lookup earliest tick strictly after round 1 timestamp -> must return round 2.
	respAt, err := http.Get(ts.URL + "/v1/bolt/ticks/at?feed=BTC/USD&after_ts=1700001000")
	if err != nil {
		t.Fatal(err)
	}
	defer respAt.Body.Close()
	if respAt.StatusCode != http.StatusOK {
		t.Fatalf("/v1/bolt/ticks/at status=%d", respAt.StatusCode)
	}
	var gotAt BoltTickFrame
	if err := json.NewDecoder(respAt.Body).Decode(&gotAt); err != nil {
		t.Fatal(err)
	}
	if gotAt.Timestamp != 1700001002 || gotAt.MarkPrice != 5010100000000 {
		t.Fatalf("unexpected TickAfter frame: ts=%d mark=%d", gotAt.Timestamp, gotAt.MarkPrice)
	}

	// Check /health reports federated mode and 0 local signers.
	hResp, err := http.Get(ts.URL + "/health")
	if err != nil {
		t.Fatal(err)
	}
	defer hResp.Body.Close()
	var health map[string]any
	if err := json.NewDecoder(hResp.Body).Decode(&health); err != nil {
		t.Fatal(err)
	}
	if health["mode"] != "go-bolt-federated" {
		t.Fatalf("health mode=%v, want go-bolt-federated", health["mode"])
	}

	// Check invalid query returns 400 and missing future tick returns 404.
	r400, _ := http.Get(ts.URL + "/v1/bolt/ticks/at?feed=BTC/USD&after_ts=bad")
	r400.Body.Close()
	if r400.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 on bad after_ts, got %d", r400.StatusCode)
	}
	r404, _ := http.Get(ts.URL + "/v1/bolt/ticks/at?feed=BTC/USD&after_ts=1700001002")
	r404.Body.Close()
	if r404.StatusCode != http.StatusNotFound {
		t.Fatalf("expected 404 on future after_ts, got %d", r404.StatusCode)
	}
}

func TestBoltUpstreamPollingFederatedQuorum(t *testing.T) {
	keys := testSignerKeys(t)
	allowedHex := make([]string, len(keys))
	for i, priv := range keys {
		allowedHex[i] = hex.EncodeToString(priv.Public().(ed25519.PublicKey))
	}

	nowSec := time.Now().Unix()
	obsList := make([]protocol.SignedObservation, 0, len(keys))
	for _, priv := range keys {
		obs, _ := protocol.SignObservation(priv, "onyx-1", "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle", "BTC/USD", 5100000000000, 8, nowSec)
		obsList = append(obsList, obs)
	}

	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/v1/prices" {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"chain_id":   "onyx-1",
				"realm_path": "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle",
				"feeds": []map[string]any{
					{
						"feed_id":      "BTC/USD",
						"decimals":     8,
						"observations": obsList,
					},
				},
			})
			return
		}
		http.NotFound(w, r)
	}))
	defer upstream.Close()

	srv, err := NewServer(Config{
		ChainID:        "onyx-1",
		RealmPath:      "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle",
		Feeds:          []string{"BTC/USD"},
		Threshold:      3,
		AllowedSigners: allowedHex,
		UpstreamURLs:   []string{upstream.URL},
	})
	if err != nil {
		t.Fatal(err)
	}
	srv.pollUpstreamsOnce(context.Background())
	ticks := srv.TickOnce(context.Background())
	if len(ticks) != 1 || !ticks[0].QuorumMet || ticks[0].SignerCount != 3 || ticks[0].MarkPrice != 5100000000000 {
		t.Fatalf("unexpected polled federated ticks: %+v", ticks)
	}
}

func TestBoltWSHardeningLimitsAndShutdown(t *testing.T) {
	srv := newTestBoltServer(t)
	srv.cfg.MaxSubscribersPerIP = 1
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go srv.Run(ctx)

	ts := httptest.NewServer(srv.Handler())
	defer ts.Close()

	// Invalid feeds filter must fail with 400.
	rBad, err := http.Get(ts.URL + "/v1/ticks?feeds=BTC$BAD")
	if err != nil {
		t.Fatal(err)
	}
	rBad.Body.Close()
	if rBad.StatusCode != http.StatusBadRequest {
		t.Fatalf("expected 400 on invalid feeds query, got %d", rBad.StatusCode)
	}

	addr := strings.TrimPrefix(ts.URL, "http://")
	conn1, err := net.DialTimeout("tcp", addr, 2*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer conn1.Close()

	secKey := base64.StdEncoding.EncodeToString([]byte("0123456789abcdef"))
	req := "GET /v1/bolt/ws?feeds=BTC/USD HTTP/1.1\r\nHost: " + addr + "\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: " + secKey + "\r\nSec-WebSocket-Version: 13\r\n\r\n"
	_, _ = io.WriteString(conn1, req)
	br1 := bufio.NewReader(conn1)
	resp1, err := http.ReadResponse(br1, nil)
	if err != nil || resp1.StatusCode != http.StatusSwitchingProtocols {
		t.Fatalf("first WS failed: status=%v err=%v", resp1, err)
	}

	// Second subscriber from same IP must hit 429 Too Many Requests.
	req2, _ := http.NewRequest(http.MethodGet, ts.URL+"/v1/bolt/ws?feeds=BTC/USD", nil)
	req2.Header.Set("Connection", "Upgrade")
	req2.Header.Set("Upgrade", "websocket")
	req2.Header.Set("Sec-WebSocket-Key", secKey)
	r2, err := http.DefaultClient.Do(req2)
	if err != nil {
		t.Fatal(err)
	}
	r2.Body.Close()
	if r2.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("expected 429 on 2nd connection from same IP, got %d", r2.StatusCode)
	}

	// Send an unmasked client ping frame; server must reject with Close(1002) and disconnect.
	_, _ = conn1.Write([]byte{0x89, 0x02, 'h', 'i'})
	_ = conn1.SetReadDeadline(time.Now().Add(2 * time.Second))
	sawClose := false
	for i := 0; i < 32; i++ {
		var hdr [2]byte
		if _, err := io.ReadFull(br1, hdr[:]); err != nil {
			sawClose = true
			break
		}
		op := hdr[0] & 0x0f
		pLen := int(hdr[1] & 0x7f)
		if pLen == 126 {
			var ext [2]byte
			_, _ = io.ReadFull(br1, ext[:])
			pLen = int(binary.BigEndian.Uint16(ext[:]))
		}
		if pLen > 0 {
			buf := make([]byte, pLen)
			_, _ = io.ReadFull(br1, buf)
		}
		if op == 0x8 {
			sawClose = true
			break
		}
	}
	if !sawClose {
		t.Fatalf("expected server to close unmasked WS client")
	}

	srv.Shutdown()
}

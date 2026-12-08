package bolt

import (
	"bufio"
	"context"
	"crypto/ed25519"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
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

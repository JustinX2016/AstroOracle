package fetcher

import (
	"bufio"
	"context"
	"crypto/sha1"
	"encoding/base64"
	"fmt"
	"net/http"
	"net/http/httptest"
	"runtime"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

type countingFallback struct {
	calls atomic.Int32
	price float64
}

func (c *countingFallback) Name() string { return "rest-fallback" }
func (c *countingFallback) Fetch(_ context.Context, _ string) (float64, error) {
	c.calls.Add(1)
	return c.price, nil
}

func writeServerWSFrame(bw *bufio.Writer, opcode byte, payload []byte) error {
	n := len(payload)
	if err := bw.WriteByte(0x80 | opcode); err != nil {
		return err
	}
	if n < 126 {
		if err := bw.WriteByte(byte(n)); err != nil {
			return err
		}
	} else {
		if err := bw.WriteByte(126); err != nil {
			return err
		}
		if err := bw.WriteByte(byte(n >> 8)); err != nil {
			return err
		}
		if err := bw.WriteByte(byte(n)); err != nil {
			return err
		}
	}
	if n > 0 {
		if _, err := bw.Write(payload); err != nil {
			return err
		}
	}
	return bw.Flush()
}

func TestWSPriceSourceSubMillisecondCacheAndFallback(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := r.Header.Get("Sec-WebSocket-Key")
		if key == "" {
			http.Error(w, "missing Sec-WebSocket-Key", http.StatusBadRequest)
			return
		}
		hj, ok := w.(http.Hijacker)
		if !ok {
			http.Error(w, "no hijack", http.StatusInternalServerError)
			return
		}
		conn, rw, err := hj.Hijack()
		if err != nil {
			return
		}
		defer conn.Close()

		sum := sha1.Sum([]byte(key + wsGUID))
		accept := base64.StdEncoding.EncodeToString(sum[:])
		_, _ = fmt.Fprintf(rw,
			"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: %s\r\n\r\n",
			accept,
		)
		_ = rw.Flush()

		// Send Ping + two Binance miniTicker updates
		_ = writeServerWSFrame(rw.Writer, 0x9, []byte("hi"))
		_ = writeServerWSFrame(rw.Writer, 0x1, []byte(`{"stream":"btcusdt@miniTicker","data":{"s":"BTCUSDT","c":"47500.25"}}`))
		_ = writeServerWSFrame(rw.Writer, 0x1, []byte(`{"stream":"gnotusdt@miniTicker","data":{"s":"GNOTUSDT","c":"0.0385"}}`))

		time.Sleep(300 * time.Millisecond)
		_ = writeServerWSFrame(rw.Writer, 0x8, nil)
	}))
	defer srv.Close()

	wsURL := "ws://" + strings.TrimPrefix(srv.URL, "http://")
	fb := &countingFallback{price: 99999}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	src := NewWSPriceSource(ctx, NewBinanceWSAdapter(wsURL), []string{"BTC/USD", "GNOT/USD"}, fb, 5*time.Second)

	// Wait briefly for the WS server frame to arrive in cache
	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		p, err := src.Fetch(ctx, "BTC/USD")
		if err == nil && p == 47500.25 {
			break
		}
		time.Sleep(15 * time.Millisecond)
	}

	fb.calls.Store(0)
	start := time.Now()
	pBTC, err := src.Fetch(ctx, "BTC/USD")
	elapsed := time.Since(start)
	if err != nil || pBTC != 47500.25 {
		t.Fatalf("expected WS BTC price 47500.25, got %v (err=%v)", pBTC, err)
	}
	if fb.calls.Load() != 0 {
		t.Fatalf("expected zero fallback REST calls when WS cache is fresh, got %d", fb.calls.Load())
	}
	if elapsed > 20*time.Millisecond {
		t.Fatalf("expected sub-20ms WS cache read, took %s", elapsed)
	}

	// Verify unstreamed or stale symbol triggers REST fallback cleanly
	pETH, err := src.Fetch(ctx, "ETH/USD")
	if err != nil || pETH != 99999 || fb.calls.Load() != 1 {
		t.Fatalf("expected fallback for ETH/USD, got price=%v calls=%d err=%v", pETH, fb.calls.Load(), err)
	}
}

func TestExchangeWSMessageParsers(t *testing.T) {
	cb := NewCoinbaseWSAdapter("")
	cb.URL([]string{"BTC/USD"})
	if feed, p, ok := cb.ParseMessage([]byte(`{"type":"ticker","product_id":"BTC-USD","price":"47610.50"}`)); !ok || feed != "BTC/USD" || p != 47610.50 {
		t.Fatalf("coinbase parse mismatch: %s %v %v", feed, p, ok)
	}

	okx := NewOKXWSAdapter("")
	okx.URL([]string{"ETH/USD"})
	if feed, p, ok := okx.ParseMessage([]byte(`{"arg":{"instId":"ETH-USDT"},"data":[{"instId":"ETH-USDT","last":"1488.40"}]}`)); !ok || feed != "ETH/USD" || p != 1488.40 {
		t.Fatalf("okx parse mismatch: %s %v %v", feed, p, ok)
	}

	bybit := NewBybitWSAdapter("")
	bybit.URL([]string{"ATOM/USD"})
	if feed, p, ok := bybit.ParseMessage([]byte(`{"topic":"tickers.ATOMUSDT","data":{"symbol":"ATOMUSDT","lastPrice":"1.075"}}`)); !ok || feed != "ATOM/USD" || p != 1.075 {
		t.Fatalf("bybit parse mismatch: %s %v %v", feed, p, ok)
	}
}

func TestWSConnectAndConsumeNoGoroutineLeakOnDisconnect(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := r.Header.Get("Sec-WebSocket-Key")
		hj, ok := w.(http.Hijacker)
		if !ok || key == "" {
			http.Error(w, "bad ws", http.StatusBadRequest)
			return
		}
		conn, rw, err := hj.Hijack()
		if err != nil {
			return
		}
		sum := sha1.Sum([]byte(key + wsGUID))
		accept := base64.StdEncoding.EncodeToString(sum[:])
		_, _ = fmt.Fprintf(rw,
			"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: %s\r\n\r\n",
			accept,
		)
		_ = rw.Flush()
		_ = conn.Close()
	}))
	defer srv.Close()

	wsURL := "ws://" + strings.TrimPrefix(srv.URL, "http://")
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	src := &WSPriceSource{
		adapter:  NewBinanceWSAdapter(wsURL),
		feeds:    []string{"BTC/USD"},
		fallback: &countingFallback{price: 50000},
		maxStale: 5 * time.Second,
		nowFn:    time.Now,
		quotes:   make(map[string]wsQuote),
	}

	// Warm up one cycle, then measure goroutine stability across many reconnects.
	_ = src.connectAndConsume(ctx, wsURL)
	runtime.GC()
	time.Sleep(20 * time.Millisecond)
	baseline := runtime.NumGoroutine()

	for i := 0; i < 20; i++ {
		_ = src.connectAndConsume(ctx, wsURL)
	}
	runtime.GC()
	time.Sleep(30 * time.Millisecond)
	after := runtime.NumGoroutine()

	if after > baseline+2 {
		t.Fatalf("goroutine leak across reconnects: baseline=%d after=%d", baseline, after)
	}
}

package fetcher

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

type wsQuote struct {
	price     float64
	updatedAt time.Time
}

// WSAdapter defines exchange-specific WebSocket endpoint, subscriptions, and frame parser.
type WSAdapter interface {
	Name() string
	URL(feeds []string) (string, bool)
	SubscribePayloads(feeds []string) ([][]byte, error)
	ParseMessage(msg []byte) (feedID string, price float64, ok bool)
}

// WSPriceSource maintains a live WebSocket quote cache and transparently falls back to RESTSource when stale.
type WSPriceSource struct {
	adapter  WSAdapter
	feeds    []string
	fallback PriceSource
	maxStale time.Duration
	nowFn    func() time.Time

	mu     sync.RWMutex
	quotes map[string]wsQuote
}

// NewWSPriceSource starts a background WebSocket loop for adapter and returns a PriceSource.
func NewWSPriceSource(ctx context.Context, adapter WSAdapter, feeds []string, fallback PriceSource, maxStale time.Duration) *WSPriceSource {
	if maxStale <= 0 {
		maxStale = 15 * time.Second
	}
	s := &WSPriceSource{
		adapter:  adapter,
		feeds:    append([]string(nil), feeds...),
		fallback: fallback,
		maxStale: maxStale,
		nowFn:    time.Now,
		quotes:   make(map[string]wsQuote, len(feeds)),
	}
	go s.runLoop(ctx)
	return s
}

func (s *WSPriceSource) Name() string {
	return s.adapter.Name() + "-ws"
}

// Fetch returns cached real-time WS price in <1ms if fresh, otherwise falls back to REST.
func (s *WSPriceSource) Fetch(ctx context.Context, feedID string) (float64, error) {
	now := s.nowFn()
	s.mu.RLock()
	q, ok := s.quotes[feedID]
	s.mu.RUnlock()

	if ok && q.price > 0 && now.Sub(q.updatedAt) <= s.maxStale {
		return q.price, nil
	}
	if s.fallback != nil {
		return s.fallback.Fetch(ctx, feedID)
	}
	return 0, fmt.Errorf("%s: no fresh quote for %s", s.Name(), feedID)
}

func (s *WSPriceSource) recordQuote(feedID string, price float64) {
	if feedID == "" || price <= 0 {
		return
	}
	s.mu.Lock()
	s.quotes[feedID] = wsQuote{price: price, updatedAt: s.nowFn()}
	s.mu.Unlock()
}

func (s *WSPriceSource) runLoop(ctx context.Context) {
	wsURL, ok := s.adapter.URL(s.feeds)
	if !ok {
		return
	}

	backoff := time.Second
	for {
		if ctx.Err() != nil {
			return
		}
		err := s.connectAndConsume(ctx, wsURL)
		if ctx.Err() != nil {
			return
		}
		_ = err
		t := time.NewTimer(backoff)
		select {
		case <-ctx.Done():
			t.Stop()
			return
		case <-t.C:
		}
		backoff *= 2
		if backoff > 30*time.Second {
			backoff = 30 * time.Second
		}
	}
}

func (s *WSPriceSource) connectAndConsume(ctx context.Context, wsURL string) error {
	conn, err := dialWS(ctx, wsURL)
	if err != nil {
		return err
	}
	defer conn.Close()

	connCtx, cancel := context.WithCancel(ctx)
	defer cancel()

	go func() {
		<-connCtx.Done()
		_ = conn.Close()
	}()

	subs, err := s.adapter.SubscribePayloads(s.feeds)
	if err != nil {
		return err
	}
	for _, sub := range subs {
		if err := conn.WriteText(sub); err != nil {
			return err
		}
	}

	for {
		msg, err := conn.ReadText(connCtx)
		if err != nil {
			return err
		}
		if feedID, price, ok := s.adapter.ParseMessage(msg); ok {
			s.recordQuote(feedID, price)
		}
	}
}

// DefaultStreamingSources constructs WS-backed sources (with REST fallback) plus REST-only Kraken & KuCoin.
func DefaultStreamingSources(ctx context.Context, feeds []string, restTimeout time.Duration) []PriceSource {
	if restTimeout <= 0 {
		restTimeout = 4 * time.Second
	}
	client := &http.Client{Timeout: restTimeout}
	maxStale := 15 * time.Second

	return []PriceSource{
		NewWSPriceSource(ctx, NewBinanceWSAdapter(""), feeds, newBinanceSource(client), maxStale),
		NewWSPriceSource(ctx, NewCoinbaseWSAdapter(""), feeds, newCoinbaseSource(client), maxStale),
		NewWSPriceSource(ctx, NewOKXWSAdapter(""), feeds, newOKXSource(client), maxStale),
		NewWSPriceSource(ctx, NewBybitWSAdapter(""), feeds, newBybitSource(client), maxStale),
		newKrakenSource(client),
		newKuCoinSource(client),
	}
}

// --- Binance WebSocket Adapter ---

type binanceWSAdapter struct {
	baseURL string
	symMap  map[string]string
}

// NewBinanceWSAdapter builds a Binance combined-stream WebSocket adapter (optional baseURL for testing).
func NewBinanceWSAdapter(baseURL string) WSAdapter {
	return &binanceWSAdapter{baseURL: baseURL, symMap: make(map[string]string)}
}

func (b *binanceWSAdapter) Name() string { return "binance" }

func (b *binanceWSAdapter) URL(feeds []string) (string, bool) {
	streams := make([]string, 0, len(feeds))
	for _, f := range feeds {
		base, quote, ok := splitFeed(f)
		if !ok {
			continue
		}
		if quote == "USD" {
			quote = "USDT"
		}
		sym := strings.ToLower(base + quote)
		b.symMap[strings.ToUpper(base+quote)] = f
		streams = append(streams, sym+"@miniTicker")
	}
	if len(streams) == 0 {
		return "", false
	}
	if b.baseURL != "" {
		return b.baseURL + "/stream?streams=" + strings.Join(streams, "/"), true
	}
	return "wss://stream.binance.com:9443/stream?streams=" + strings.Join(streams, "/"), true
}

func (b *binanceWSAdapter) SubscribePayloads(_ []string) ([][]byte, error) { return nil, nil }

func (b *binanceWSAdapter) ParseMessage(msg []byte) (string, float64, bool) {
	var env struct {
		Data struct {
			Symbol string `json:"s"`
			Close  string `json:"c"`
		} `json:"data"`
		Symbol string `json:"s"`
		Close  string `json:"c"`
	}
	if err := json.Unmarshal(msg, &env); err != nil {
		return "", 0, false
	}
	sym := env.Data.Symbol
	priceStr := env.Data.Close
	if sym == "" {
		sym = env.Symbol
		priceStr = env.Close
	}
	feedID, ok := b.symMap[strings.ToUpper(sym)]
	if !ok {
		return "", 0, false
	}
	p, err := strconv.ParseFloat(priceStr, 64)
	if err != nil || p <= 0 {
		return "", 0, false
	}
	return feedID, p, true
}

// --- Coinbase WebSocket Adapter ---

type coinbaseWSAdapter struct {
	wsURL  string
	symMap map[string]string
}

// NewCoinbaseWSAdapter builds a Coinbase Exchange ticker WebSocket adapter.
func NewCoinbaseWSAdapter(wsURL string) WSAdapter {
	return &coinbaseWSAdapter{wsURL: wsURL, symMap: make(map[string]string)}
}

func (c *coinbaseWSAdapter) Name() string { return "coinbase" }

func (c *coinbaseWSAdapter) URL(feeds []string) (string, bool) {
	for _, f := range feeds {
		base, quote, ok := splitFeed(f)
		if ok {
			c.symMap[strings.ToUpper(base+"-"+quote)] = f
		}
	}
	if len(c.symMap) == 0 {
		return "", false
	}
	if c.wsURL != "" {
		return c.wsURL, true
	}
	return "wss://ws-feed.exchange.coinbase.com", true
}

func (c *coinbaseWSAdapter) SubscribePayloads(feeds []string) ([][]byte, error) {
	products := make([]string, 0, len(feeds))
	for _, f := range feeds {
		base, quote, ok := splitFeed(f)
		if ok {
			products = append(products, base+"-"+quote)
		}
	}
	if len(products) == 0 {
		return nil, nil
	}
	b, err := json.Marshal(map[string]any{
		"type":        "subscribe",
		"product_ids": products,
		"channels":    []string{"ticker"},
	})
	if err != nil {
		return nil, err
	}
	return [][]byte{b}, nil
}

func (c *coinbaseWSAdapter) ParseMessage(msg []byte) (string, float64, bool) {
	var env struct {
		Type      string `json:"type"`
		ProductID string `json:"product_id"`
		Price     string `json:"price"`
	}
	if err := json.Unmarshal(msg, &env); err != nil || env.Type != "ticker" {
		return "", 0, false
	}
	feedID, ok := c.symMap[strings.ToUpper(env.ProductID)]
	if !ok {
		return "", 0, false
	}
	p, err := strconv.ParseFloat(env.Price, 64)
	if err != nil || p <= 0 {
		return "", 0, false
	}
	return feedID, p, true
}

// --- OKX WebSocket Adapter ---

type okxWSAdapter struct {
	wsURL  string
	symMap map[string]string
}

// NewOKXWSAdapter builds an OKX public tickers WebSocket adapter.
func NewOKXWSAdapter(wsURL string) WSAdapter {
	return &okxWSAdapter{wsURL: wsURL, symMap: make(map[string]string)}
}

func (o *okxWSAdapter) Name() string { return "okx" }

func (o *okxWSAdapter) URL(feeds []string) (string, bool) {
	for _, f := range feeds {
		base, quote, ok := splitFeed(f)
		if !ok {
			continue
		}
		if quote == "USD" {
			quote = "USDT"
		}
		o.symMap[strings.ToUpper(base+"-"+quote)] = f
	}
	if len(o.symMap) == 0 {
		return "", false
	}
	if o.wsURL != "" {
		return o.wsURL, true
	}
	return "wss://ws.okx.com:8443/ws/v5/public", true
}

func (o *okxWSAdapter) SubscribePayloads(feeds []string) ([][]byte, error) {
	args := make([]map[string]string, 0, len(feeds))
	for _, f := range feeds {
		base, quote, ok := splitFeed(f)
		if !ok {
			continue
		}
		if quote == "USD" {
			quote = "USDT"
		}
		args = append(args, map[string]string{
			"channel": "tickers",
			"instId":  base + "-" + quote,
		})
	}
	if len(args) == 0 {
		return nil, nil
	}
	b, err := json.Marshal(map[string]any{
		"op":   "subscribe",
		"args": args,
	})
	if err != nil {
		return nil, err
	}
	return [][]byte{b}, nil
}

func (o *okxWSAdapter) ParseMessage(msg []byte) (string, float64, bool) {
	var env struct {
		Arg struct {
			InstID string `json:"instId"`
		} `json:"arg"`
		Data []struct {
			InstID string `json:"instId"`
			Last   string `json:"last"`
		} `json:"data"`
	}
	if err := json.Unmarshal(msg, &env); err != nil || len(env.Data) == 0 {
		return "", 0, false
	}
	inst := env.Data[0].InstID
	if inst == "" {
		inst = env.Arg.InstID
	}
	feedID, ok := o.symMap[strings.ToUpper(inst)]
	if !ok {
		return "", 0, false
	}
	p, err := strconv.ParseFloat(env.Data[0].Last, 64)
	if err != nil || p <= 0 {
		return "", 0, false
	}
	return feedID, p, true
}

// --- Bybit WebSocket Adapter ---

type bybitWSAdapter struct {
	wsURL  string
	symMap map[string]string
}

// NewBybitWSAdapter builds a Bybit v5 spot public tickers WebSocket adapter.
func NewBybitWSAdapter(wsURL string) WSAdapter {
	return &bybitWSAdapter{wsURL: wsURL, symMap: make(map[string]string)}
}

func (b *bybitWSAdapter) Name() string { return "bybit" }

func (b *bybitWSAdapter) URL(feeds []string) (string, bool) {
	for _, f := range feeds {
		base, quote, ok := splitFeed(f)
		if !ok {
			continue
		}
		if quote == "USD" {
			quote = "USDT"
		}
		b.symMap[strings.ToUpper(base+quote)] = f
	}
	if len(b.symMap) == 0 {
		return "", false
	}
	if b.wsURL != "" {
		return b.wsURL, true
	}
	return "wss://stream.bybit.com/v5/public/spot", true
}

func (b *bybitWSAdapter) SubscribePayloads(feeds []string) ([][]byte, error) {
	topics := make([]string, 0, len(feeds))
	for _, f := range feeds {
		base, quote, ok := splitFeed(f)
		if !ok {
			continue
		}
		if quote == "USD" {
			quote = "USDT"
		}
		topics = append(topics, "tickers."+base+quote)
	}
	if len(topics) == 0 {
		return nil, nil
	}
	raw, err := json.Marshal(map[string]any{
		"op":   "subscribe",
		"args": topics,
	})
	if err != nil {
		return nil, err
	}
	return [][]byte{raw}, nil
}

func (b *bybitWSAdapter) ParseMessage(msg []byte) (string, float64, bool) {
	var env struct {
		Topic string `json:"topic"`
		Data  struct {
			Symbol    string `json:"symbol"`
			LastPrice string `json:"lastPrice"`
		} `json:"data"`
	}
	if err := json.Unmarshal(msg, &env); err != nil {
		return "", 0, false
	}
	sym := env.Data.Symbol
	if sym == "" && strings.HasPrefix(env.Topic, "tickers.") {
		sym = strings.TrimPrefix(env.Topic, "tickers.")
	}
	feedID, ok := b.symMap[strings.ToUpper(sym)]
	if !ok {
		return "", 0, false
	}
	p, err := strconv.ParseFloat(env.Data.LastPrice, 64)
	if err != nil || p <= 0 {
		return "", 0, false
	}
	return feedID, p, true
}

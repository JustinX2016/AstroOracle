package fetcher

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// StaticSource returns fixed mock prices for offline testing and local Docker demos.
type StaticSource struct {
	SourceName string
	Prices     map[string]float64
}

func (s *StaticSource) Name() string { return s.SourceName }

func (s *StaticSource) Fetch(_ context.Context, feedID string) (float64, error) {
	p, ok := s.Prices[feedID]
	if !ok || p <= 0 {
		return 0, fmt.Errorf("static source %s: no price for %s", s.SourceName, feedID)
	}
	return p, nil
}

// RESTSource queries a public exchange HTTP JSON ticker endpoint.
type RESTSource struct {
	name   string
	client *http.Client
	urlFn  func(feedID string) (string, bool)
	parse  func(body []byte) (float64, error)
}

func (r *RESTSource) Name() string { return r.name }

func (r *RESTSource) Fetch(ctx context.Context, feedID string) (float64, error) {
	url, ok := r.urlFn(feedID)
	if !ok {
		return 0, fmt.Errorf("%s: unsupported feed %s", r.name, feedID)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return 0, err
	}
	resp, err := r.client.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("%s: http status %d", r.name, resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return 0, err
	}
	return r.parse(body)
}

// DefaultPublicSources returns public REST adapters for Binance, Coinbase, Kraken, OKX, and Bybit.
func DefaultPublicSources(timeout time.Duration) []PriceSource {
	if timeout <= 0 {
		timeout = 4 * time.Second
	}
	client := &http.Client{Timeout: timeout}

	return []PriceSource{
		newBinanceSource(client),
		newCoinbaseSource(client),
		newKrakenSource(client),
		newOKXSource(client),
		newBybitSource(client),
		newKuCoinSource(client),
	}
}

func splitFeed(feedID string) (base, quote string, ok bool) {
	parts := strings.Split(strings.ToUpper(strings.TrimSpace(feedID)), "/")
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return "", "", false
	}
	return parts[0], parts[1], true
}

func newBinanceSource(client *http.Client) PriceSource {
	return &RESTSource{
		name:   "binance",
		client: client,
		urlFn: func(feedID string) (string, bool) {
			base, quote, ok := splitFeed(feedID)
			if !ok {
				return "", false
			}
			if quote == "USD" {
				quote = "USDT"
			}
			return fmt.Sprintf("https://api.binance.com/api/v3/ticker/price?symbol=%s%s", base, quote), true
		},
		parse: func(body []byte) (float64, error) {
			var res struct {
				Price string `json:"price"`
			}
			if err := json.Unmarshal(body, &res); err != nil {
				return 0, err
			}
			return strconv.ParseFloat(res.Price, 64)
		},
	}
}

func newCoinbaseSource(client *http.Client) PriceSource {
	return &RESTSource{
		name:   "coinbase",
		client: client,
		urlFn: func(feedID string) (string, bool) {
			base, quote, ok := splitFeed(feedID)
			if !ok {
				return "", false
			}
			return fmt.Sprintf("https://api.exchange.coinbase.com/products/%s-%s/ticker", base, quote), true
		},
		parse: func(body []byte) (float64, error) {
			var res struct {
				Price string `json:"price"`
			}
			if err := json.Unmarshal(body, &res); err != nil {
				return 0, err
			}
			return strconv.ParseFloat(res.Price, 64)
		},
	}
}

func newKrakenSource(client *http.Client) PriceSource {
	return &RESTSource{
		name:   "kraken",
		client: client,
		urlFn: func(feedID string) (string, bool) {
			base, quote, ok := splitFeed(feedID)
			if !ok {
				return "", false
			}
			if base == "BTC" {
				base = "XBT"
			}
			return fmt.Sprintf("https://api.kraken.com/0/public/Ticker?pair=%s%s", base, quote), true
		},
		parse: func(body []byte) (float64, error) {
			var res struct {
				Error  []string                      `json:"error"`
				Result map[string]map[string]any     `json:"result"`
			}
			if err := json.Unmarshal(body, &res); err != nil {
				return 0, err
			}
			if len(res.Error) > 0 {
				return 0, fmt.Errorf("kraken error: %v", res.Error)
			}
			for _, ticker := range res.Result {
				if c, ok := ticker["c"].([]any); ok && len(c) > 0 {
					if s, ok := c[0].(string); ok {
						return strconv.ParseFloat(s, 64)
					}
				}
			}
			return 0, fmt.Errorf("kraken: missing last trade price")
		},
	}
}

func newOKXSource(client *http.Client) PriceSource {
	return &RESTSource{
		name:   "okx",
		client: client,
		urlFn: func(feedID string) (string, bool) {
			base, quote, ok := splitFeed(feedID)
			if !ok {
				return "", false
			}
			if quote == "USD" {
				quote = "USDT"
			}
			return fmt.Sprintf("https://www.okx.com/api/v5/market/ticker?instId=%s-%s", base, quote), true
		},
		parse: func(body []byte) (float64, error) {
			var res struct {
				Data []struct {
					Last string `json:"last"`
				} `json:"data"`
			}
			if err := json.Unmarshal(body, &res); err != nil {
				return 0, err
			}
			if len(res.Data) == 0 {
				return 0, fmt.Errorf("okx: empty data")
			}
			return strconv.ParseFloat(res.Data[0].Last, 64)
		},
	}
}

func newBybitSource(client *http.Client) PriceSource {
	return &RESTSource{
		name:   "bybit",
		client: client,
		urlFn: func(feedID string) (string, bool) {
			base, quote, ok := splitFeed(feedID)
			if !ok {
				return "", false
			}
			if quote == "USD" {
				quote = "USDT"
			}
			return fmt.Sprintf("https://api.bybit.com/v5/market/tickers?category=spot&symbol=%s%s", base, quote), true
		},
		parse: func(body []byte) (float64, error) {
			var res struct {
				Result struct {
					List []struct {
						LastPrice string `json:"lastPrice"`
					} `json:"list"`
				} `json:"result"`
			}
			if err := json.Unmarshal(body, &res); err != nil {
				return 0, err
			}
			if len(res.Result.List) == 0 {
				return 0, fmt.Errorf("bybit: empty list")
			}
			return strconv.ParseFloat(res.Result.List[0].LastPrice, 64)
		},
	}
}

func newKuCoinSource(client *http.Client) PriceSource {
	return &RESTSource{
		name:   "kucoin",
		client: client,
		urlFn: func(feedID string) (string, bool) {
			base, quote, ok := splitFeed(feedID)
			if !ok {
				return "", false
			}
			if quote == "USD" {
				quote = "USDT"
			}
			return fmt.Sprintf("https://api.kucoin.com/api/v1/market/orderbook/level1?symbol=%s-%s", base, quote), true
		},
		parse: func(body []byte) (float64, error) {
			var res struct {
				Code string `json:"code"`
				Data struct {
					Price string `json:"price"`
				} `json:"data"`
			}
			if err := json.Unmarshal(body, &res); err != nil {
				return 0, err
			}
			if res.Code != "" && res.Code != "200000" {
				return 0, fmt.Errorf("kucoin: error code %s", res.Code)
			}
			if res.Data.Price == "" {
				return 0, fmt.Errorf("kucoin: empty price")
			}
			return strconv.ParseFloat(res.Data.Price, 64)
		},
	}
}

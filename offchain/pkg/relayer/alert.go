package relayer

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

// WebhookNotifier sends deduplicated alert notifications to Discord, Slack, or generic JSON webhooks.
type WebhookNotifier struct {
	URL      string
	Cooldown time.Duration
	Client   *http.Client
	nowFn    func() time.Time

	mu       sync.Mutex
	lastSent map[string]time.Time
}

// NewWebhookNotifier initializes a WebhookNotifier with a default 5-minute cooldown per alert key.
func NewWebhookNotifier(webhookURL string, cooldown time.Duration) *WebhookNotifier {
	if cooldown <= 0 {
		cooldown = 5 * time.Minute
	}
	return &WebhookNotifier{
		URL:      strings.TrimSpace(webhookURL),
		Cooldown: cooldown,
		Client:   &http.Client{Timeout: 6 * time.Second},
		nowFn:    time.Now,
		lastSent: make(map[string]time.Time),
	}
}

// Notify delivers an alert if URL is configured and cooldown for key has elapsed.
// Returns true when an HTTP notification was dispatched successfully.
func (w *WebhookNotifier) Notify(ctx context.Context, key, severity, title, detail string) bool {
	if w == nil || w.URL == "" {
		return false
	}

	nowFn := w.nowFn
	if nowFn == nil {
		nowFn = time.Now
	}
	now := nowFn()
	cooldown := w.Cooldown
	if cooldown <= 0 {
		cooldown = 5 * time.Minute
	}

	w.mu.Lock()
	if w.lastSent == nil {
		w.lastSent = make(map[string]time.Time)
	}
	if prev, ok := w.lastSent[key]; ok && now.Sub(prev) < cooldown {
		w.mu.Unlock()
		return false
	}
	w.lastSent[key] = now
	w.mu.Unlock()

	msg := fmt.Sprintf("[AstroOracle][%s] %s — %s", strings.ToUpper(severity), title, detail)
	payload, err := json.Marshal(map[string]any{
		"service":   "astro-relayer",
		"severity":  severity,
		"key":       key,
		"title":     title,
		"detail":    detail,
		"timestamp": now.UTC().Format(time.RFC3339),
		"content":   msg, // Discord webhook compatibility
		"text":      msg, // Slack webhook compatibility
	})
	if err != nil {
		return false
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, w.URL, bytes.NewReader(payload))
	if err != nil {
		return false
	}
	req.Header.Set("Content-Type", "application/json")

	client := w.Client
	if client == nil {
		client = &http.Client{Timeout: 6 * time.Second}
	}
	resp, err := client.Do(req)
	if err != nil {
		return false
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
	return resp.StatusCode >= 200 && resp.StatusCode < 300
}

// QueryBalanceUgnot queries a Gno JSON-RPC endpoint for `bank/balances/<address>` and returns ugnot.
func QueryBalanceUgnot(ctx context.Context, client *http.Client, rpcURL, address string) (uint64, error) {
	if strings.TrimSpace(rpcURL) == "" || strings.TrimSpace(address) == "" {
		return 0, errors.New("relayer: rpcURL and address are required")
	}
	if client == nil {
		client = &http.Client{Timeout: 8 * time.Second}
	}
	endpoint := strings.TrimSpace(rpcURL)
	if !strings.HasPrefix(endpoint, "http://") && !strings.HasPrefix(endpoint, "https://") {
		endpoint = "http://" + endpoint
	}

	reqBody, err := json.Marshal(map[string]any{
		"jsonrpc": "2.0",
		"id":      1,
		"method":  "abci_query",
		"params": map[string]string{
			"path": "bank/balances/" + strings.TrimSpace(address),
			"data": "",
		},
	})
	if err != nil {
		return 0, err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(reqBody))
	if err != nil {
		return 0, err
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := client.Do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("rpc HTTP %d", resp.StatusCode)
	}

	var rpcRes struct {
		Error *struct {
			Message string `json:"message"`
			Data    string `json:"data"`
		} `json:"error"`
		Result *struct {
			Response struct {
				ResponseBase *struct {
					Data string `json:"Data"`
					Log  string `json:"Log"`
				} `json:"ResponseBase"`
				Data string `json:"Data"`
				Log  string `json:"Log"`
			} `json:"response"`
		} `json:"result"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&rpcRes); err != nil {
		return 0, err
	}
	if rpcRes.Error != nil {
		return 0, fmt.Errorf("rpc error: %s %s", rpcRes.Error.Message, rpcRes.Error.Data)
	}
	if rpcRes.Result == nil {
		return 0, errors.New("empty rpc result")
	}

	dataB64 := rpcRes.Result.Response.Data
	if rpcRes.Result.Response.ResponseBase != nil && rpcRes.Result.Response.ResponseBase.Data != "" {
		dataB64 = rpcRes.Result.Response.ResponseBase.Data
	}
	if dataB64 == "" {
		return 0, nil
	}
	rawBytes, err := base64.StdEncoding.DecodeString(dataB64)
	if err != nil {
		return 0, fmt.Errorf("decode abci balance data: %w", err)
	}

	return parseUgnotCoins(string(rawBytes))
}

func parseUgnotCoins(coinsRaw string) (uint64, error) {
	cleaned := strings.TrimSpace(coinsRaw)
	cleaned = strings.Trim(cleaned, `"`)
	if cleaned == "" {
		return 0, nil
	}
	for _, coin := range strings.Split(cleaned, ",") {
		coin = strings.TrimSpace(coin)
		if strings.HasSuffix(coin, "ugnot") {
			numStr := strings.TrimSuffix(coin, "ugnot")
			val, err := strconv.ParseUint(numStr, 10, 64)
			if err != nil {
				return 0, fmt.Errorf("parse ugnot balance %q: %w", coin, err)
			}
			return val, nil
		}
	}
	return 0, nil
}

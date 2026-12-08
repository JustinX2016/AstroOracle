package signer

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/astrooracle/offchain/pkg/fetcher"
	"github.com/astrooracle/offchain/pkg/protocol"
)

// Config defines runtime parameters for an independent AstroOracle Signer node.
type Config struct {
	PrivateKey    ed25519.PrivateKey
	ChainID       string
	RealmPath     string
	Feeds         []string
	Decimals      uint8
	AggregatorURL string
	HTTPTimeout   time.Duration
}

// SubmitPayload is posted to the aggregator's /v1/submit endpoint.
type SubmitPayload struct {
	FeedID      string                     `json:"feed_id"`
	Decimals    uint8                      `json:"decimals"`
	Observation protocol.SignedObservation `json:"observation"`
}

// Node fetches reference prices, computes trimmed medians, signs Ed25519 payloads, and caches/submits them.
type Node struct {
	cfg        Config
	fetcher    *fetcher.MultiFetcher
	httpClient *http.Client
	nowFn      func() time.Time

	mu     sync.RWMutex
	latest map[string]protocol.SignedObservation
}

// NewNode creates a new Signer Node.
func NewNode(cfg Config, mf *fetcher.MultiFetcher) (*Node, error) {
	if len(cfg.PrivateKey) != ed25519.PrivateKeySize {
		return nil, fmt.Errorf("signer: invalid ed25519 private key length %d", len(cfg.PrivateKey))
	}
	if cfg.ChainID == "" || cfg.RealmPath == "" || len(cfg.Feeds) == 0 {
		return nil, fmt.Errorf("signer: chainID, realmPath, and feeds are required")
	}
	if cfg.Decimals == 0 {
		cfg.Decimals = protocol.DefaultDecimals
	}
	if cfg.HTTPTimeout <= 0 {
		cfg.HTTPTimeout = 5 * time.Second
	}
	return &Node{
		cfg:        cfg,
		fetcher:    mf,
		httpClient: &http.Client{Timeout: cfg.HTTPTimeout},
		nowFn:      time.Now,
		latest:     make(map[string]protocol.SignedObservation, len(cfg.Feeds)),
	}, nil
}

// PublicKeyHex returns the lowercase hex-encoded Ed25519 public key.
func (n *Node) PublicKeyHex() string {
	pub := n.cfg.PrivateKey.Public().(ed25519.PublicKey)
	return hex.EncodeToString(pub)
}

// PollOnce fetches and signs all configured feeds, storing results and pushing to AggregatorURL if set.
func (n *Node) PollOnce(ctx context.Context) map[string]error {
	errs := make(map[string]error)
	for _, feedID := range n.cfg.Feeds {
		price, err := n.fetcher.FetchMedian(ctx, feedID)
		if err != nil {
			errs[feedID] = err
			continue
		}
		ts := n.nowFn().Unix()
		obs, err := protocol.SignObservation(
			n.cfg.PrivateKey,
			n.cfg.ChainID,
			n.cfg.RealmPath,
			feedID,
			price,
			n.cfg.Decimals,
			ts,
		)
		if err != nil {
			errs[feedID] = err
			continue
		}

		n.mu.Lock()
		n.latest[feedID] = obs
		n.mu.Unlock()

		if n.cfg.AggregatorURL != "" {
			if err := n.submitObservation(ctx, feedID, obs); err != nil {
				errs[feedID] = err
			}
		}
	}
	return errs
}

func (n *Node) submitObservation(ctx context.Context, feedID string, obs protocol.SignedObservation) error {
	payload := SubmitPayload{
		FeedID:      feedID,
		Decimals:    n.cfg.Decimals,
		Observation: obs,
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	url := n.cfg.AggregatorURL + "/v1/submit"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := n.httpClient.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 300 {
		return fmt.Errorf("aggregator returned HTTP %d", resp.StatusCode)
	}
	return nil
}

// Snapshot returns a copy of the latest signed observation per feed.
func (n *Node) Snapshot() map[string]protocol.SignedObservation {
	n.mu.RLock()
	defer n.mu.RUnlock()
	out := make(map[string]protocol.SignedObservation, len(n.latest))
	for k, v := range n.latest {
		out[k] = v
	}
	return out
}

// Handler exposes GET /v1/observations and GET /health.
func (n *Node) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprintf(w, `{"status":"ok","pub_key_hex":%q}`, n.PublicKeyHex())
	})
	mux.HandleFunc("/v1/observations", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"pub_key_hex":  n.PublicKeyHex(),
			"chain_id":     n.cfg.ChainID,
			"realm_path":   n.cfg.RealmPath,
			"observations": n.Snapshot(),
		})
	})
	return mux
}

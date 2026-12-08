package aggregator

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/astrooracle/offchain/pkg/protocol"
)

// Config configures the HTTP Pull-API Aggregator.
type Config struct {
	ChainID        string
	RealmPath      string
	GnoRPCURL      string // Optional upstream Gno JSON-RPC endpoint for /v1/rpc browser proxy
	AllowedSigners []string // hex-encoded 32-byte Ed25519 public keys
	Threshold      int
	MaxAge         time.Duration
}

// SubmitRequest matches the JSON payload posted by signer nodes.
type SubmitRequest struct {
	FeedID      string                     `json:"feed_id"`
	Decimals    uint8                      `json:"decimals"`
	Observation protocol.SignedObservation `json:"observation"`
}

// PriceBundle is returned by GET /v1/prices and GET /v1/prices/{feedID}.
type PriceBundle struct {
	FeedID             string                       `json:"feed_id"`
	Decimals           uint8                        `json:"decimals"`
	MedianPrice        uint64                       `json:"median_price"`
	MedianTimestamp    int64                        `json:"median_timestamp"`
	SignerCount        int                          `json:"signer_count"`
	Threshold          int                          `json:"threshold"`
	QuorumMet          bool                         `json:"quorum_met"`
	Observations       []protocol.SignedObservation `json:"observations"`
	PackedObservations string                       `json:"packed_observations"`
}

type feedEntry struct {
	decimals uint8
	bySigner map[string]protocol.SignedObservation
}

// Server collects signed observations from independent signers and serves Pull-Oracle bundles.
type Server struct {
	cfg     Config
	allowed map[string]bool
	nowFn   func() time.Time

	mu    sync.RWMutex
	feeds map[string]*feedEntry

	submissionsTotal atomic.Uint64
	rejectedTotal    atomic.Uint64
}

// NewServer initializes an Aggregator Server.
func NewServer(cfg Config) (*Server, error) {
	if cfg.ChainID == "" || cfg.RealmPath == "" {
		return nil, fmt.Errorf("aggregator: chainID and realmPath are required")
	}
	if cfg.Threshold <= 0 {
		cfg.Threshold = 1
	}
	if cfg.MaxAge <= 0 {
		cfg.MaxAge = 60 * time.Second
	}
	allowed := make(map[string]bool, len(cfg.AllowedSigners))
	for _, s := range cfg.AllowedSigners {
		norm := protocol.NormalizeHex(s)
		if len(norm) == 64 {
			allowed[norm] = true
		}
	}
	if len(allowed) == 0 {
		return nil, fmt.Errorf("aggregator: at least one valid allowed signer pubkey is required")
	}
	return &Server{
		cfg:     cfg,
		allowed: allowed,
		nowFn:   time.Now,
		feeds:   make(map[string]*feedEntry),
	}, nil
}

// Submit verifies and stores a signed observation.
func (s *Server) Submit(req SubmitRequest) error {
	if req.FeedID == "" || len(req.FeedID) > 64 {
		s.rejectedTotal.Add(1)
		return fmt.Errorf("invalid feed_id")
	}
	if req.Observation.Price == 0 {
		s.rejectedTotal.Add(1)
		return fmt.Errorf("observation price must be positive")
	}
	if req.Decimals == 0 {
		req.Decimals = protocol.DefaultDecimals
	}
	pubHex := protocol.NormalizeHex(req.Observation.PubKeyHex)
	if !s.allowed[pubHex] {
		s.rejectedTotal.Add(1)
		return fmt.Errorf("unauthorized signer %s", pubHex)
	}
	now := s.nowFn().Unix()
	maxAgeSec := int64(s.cfg.MaxAge.Seconds())
	if now-req.Observation.Timestamp > maxAgeSec || req.Observation.Timestamp > now+15 {
		s.rejectedTotal.Add(1)
		return fmt.Errorf("observation timestamp %d out of bounds (now=%d)", req.Observation.Timestamp, now)
	}
	req.Observation.PubKeyHex = pubHex
	req.Observation.SignatureHex = protocol.NormalizeHex(req.Observation.SignatureHex)

	if !protocol.VerifyObservation(s.cfg.ChainID, s.cfg.RealmPath, req.FeedID, req.Decimals, req.Observation) {
		s.rejectedTotal.Add(1)
		return fmt.Errorf("invalid ed25519 signature")
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	fe, ok := s.feeds[req.FeedID]
	if !ok {
		fe = &feedEntry{
			decimals: req.Decimals,
			bySigner: make(map[string]protocol.SignedObservation),
		}
		s.feeds[req.FeedID] = fe
	}
	if prev, exists := fe.bySigner[pubHex]; exists && req.Observation.Timestamp < prev.Timestamp {
		s.rejectedTotal.Add(1)
		return fmt.Errorf("stale timestamp %d < %d", req.Observation.Timestamp, prev.Timestamp)
	}
	fe.decimals = req.Decimals
	fe.bySigner[pubHex] = req.Observation
	s.submissionsTotal.Add(1)
	return nil
}

// Bundle returns the current aggregated Pull-Oracle bundle for feedID, pruning expired observations.
func (s *Server) Bundle(feedID string) (PriceBundle, bool) {
	now := s.nowFn().Unix()
	maxAgeSec := int64(s.cfg.MaxAge.Seconds())

	s.mu.Lock()
	defer s.mu.Unlock()

	fe, ok := s.feeds[feedID]
	if !ok {
		return PriceBundle{}, false
	}

	keys := make([]string, 0, len(fe.bySigner))
	for k, obs := range fe.bySigner {
		if now-obs.Timestamp > maxAgeSec {
			delete(fe.bySigner, k)
			continue
		}
		keys = append(keys, k)
	}
	if len(keys) == 0 {
		return PriceBundle{}, false
	}
	sort.Strings(keys)

	obsList := make([]protocol.SignedObservation, 0, len(keys))
	prices := make([]uint64, 0, len(keys))
	timestamps := make([]int64, 0, len(keys))
	for _, k := range keys {
		o := fe.bySigner[k]
		obsList = append(obsList, o)
		prices = append(prices, o.Price)
		timestamps = append(timestamps, o.Timestamp)
	}

	packed, _ := protocol.PackObservations(obsList)
	return PriceBundle{
		FeedID:             feedID,
		Decimals:           fe.decimals,
		MedianPrice:        medianUint64(prices),
		MedianTimestamp:    medianInt64(timestamps),
		SignerCount:        len(obsList),
		Threshold:          s.cfg.Threshold,
		QuorumMet:          len(obsList) >= s.cfg.Threshold,
		Observations:       obsList,
		PackedObservations: packed,
	}, true
}

// AllBundles returns deterministic sorted bundles across all active feeds.
func (s *Server) AllBundles() []PriceBundle {
	s.mu.RLock()
	feedIDs := make([]string, 0, len(s.feeds))
	for k := range s.feeds {
		feedIDs = append(feedIDs, k)
	}
	s.mu.RUnlock()

	sort.Strings(feedIDs)
	out := make([]PriceBundle, 0, len(feedIDs))
	for _, id := range feedIDs {
		if b, ok := s.Bundle(id); ok {
			out = append(out, b)
		}
	}
	return out
}

// Handler returns the CORS-enabled HTTP router for /v1/submit, /v1/prices, /v1/config, /v1/rpc, /health, and /metrics.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", s.handleHealth)
	mux.HandleFunc("/v1/config", s.handleConfig)
	mux.HandleFunc("/v1/rpc", s.handleRPCProxy)
	mux.HandleFunc("/v1/submit", s.handleSubmit)
	mux.HandleFunc("/v1/prices", s.handleAllPrices)
	mux.HandleFunc("/v1/prices/", s.handleSinglePrice)
	mux.HandleFunc("/metrics", s.handleMetrics)
	return withCORS(mux)
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) handleConfig(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	signers := make([]string, 0, len(s.allowed))
	for k := range s.allowed {
		signers = append(signers, k)
	}
	sort.Strings(signers)

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"chain_id":        s.cfg.ChainID,
		"realm_path":      s.cfg.RealmPath,
		"gno_rpc_url":     s.cfg.GnoRPCURL,
		"threshold":       s.cfg.Threshold,
		"allowed_signers": signers,
	})
}

func (s *Server) handleRPCProxy(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if strings.TrimSpace(s.cfg.GnoRPCURL) == "" {
		http.Error(w, "gno_rpc_url not configured on aggregator", http.StatusServiceUnavailable)
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		http.Error(w, "failed to read request body", http.StatusBadRequest)
		return
	}
	var rpcReq struct {
		Method string `json:"method"`
	}
	if err := json.Unmarshal(body, &rpcReq); err != nil {
		http.Error(w, "invalid json-rpc payload", http.StatusBadRequest)
		return
	}
	switch rpcReq.Method {
	case "status", "health", "abci_query", "block":
	default:
		http.Error(w, "disallowed json-rpc method", http.StatusForbidden)
		return
	}

	target := strings.TrimRight(s.cfg.GnoRPCURL, "/") + "/"
	req, err := http.NewRequestWithContext(r.Context(), http.MethodPost, target, bytes.NewReader(body))
	if err != nil {
		http.Error(w, "bad upstream url", http.StatusBadGateway)
		return
	}
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		http.Error(w, fmt.Sprintf("upstream rpc error: %v", err), http.StatusBadGateway)
		return
	}
	defer resp.Body.Close()

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(resp.StatusCode)
	_, _ = io.Copy(w, io.LimitReader(resp.Body, 4<<20))
}

func (s *Server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status":          "ok",
		"chain_id":        s.cfg.ChainID,
		"realm_path":      s.cfg.RealmPath,
		"threshold":       s.cfg.Threshold,
		"allowed_signers": len(s.allowed),
	})
}

func (s *Server) handleSubmit(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var req SubmitRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&req); err != nil {
		s.rejectedTotal.Add(1)
		http.Error(w, "invalid json", http.StatusBadRequest)
		return
	}
	if err := s.Submit(req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write([]byte(`{"accepted":true}`))
}

func (s *Server) handleAllPrices(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"chain_id":   s.cfg.ChainID,
		"realm_path": s.cfg.RealmPath,
		"feeds":      s.AllBundles(),
	})
}

func (s *Server) handleSinglePrice(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	feedID := strings.TrimPrefix(r.URL.Path, "/v1/prices/")
	feedID = strings.Trim(feedID, "/")
	if feedID == "" {
		s.handleAllPrices(w, r)
		return
	}
	bundle, ok := s.Bundle(feedID)
	if !ok {
		http.Error(w, "feed not found or stale", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(bundle)
}

func (s *Server) handleMetrics(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
	now := s.nowFn().Unix()
	bundles := s.AllBundles()

	var b strings.Builder
	b.WriteString("# HELP astro_oracle_submissions_total Total accepted signer observations\n")
	b.WriteString("# TYPE astro_oracle_submissions_total counter\n")
	fmt.Fprintf(&b, "astro_oracle_submissions_total %d\n", s.submissionsTotal.Load())
	b.WriteString("# HELP astro_oracle_rejected_total Total rejected signer observations\n")
	b.WriteString("# TYPE astro_oracle_rejected_total counter\n")
	fmt.Fprintf(&b, "astro_oracle_rejected_total %d\n", s.rejectedTotal.Load())

	b.WriteString("# HELP astro_oracle_feed_price Latest median fixed-point price\n")
	b.WriteString("# TYPE astro_oracle_feed_price gauge\n")
	for _, item := range bundles {
		fmt.Fprintf(&b, "astro_oracle_feed_price{feed=%q} %d\n", item.FeedID, item.MedianPrice)
	}

	b.WriteString("# HELP astro_oracle_feed_age_seconds Age in seconds since median observation timestamp\n")
	b.WriteString("# TYPE astro_oracle_feed_age_seconds gauge\n")
	for _, item := range bundles {
		age := now - item.MedianTimestamp
		if age < 0 {
			age = 0
		}
		fmt.Fprintf(&b, "astro_oracle_feed_age_seconds{feed=%q} %d\n", item.FeedID, age)
	}

	b.WriteString("# HELP astro_oracle_feed_signers Active signer count in bundle\n")
	b.WriteString("# TYPE astro_oracle_feed_signers gauge\n")
	for _, item := range bundles {
		fmt.Fprintf(&b, "astro_oracle_feed_signers{feed=%q} %d\n", item.FeedID, item.SignerCount)
	}

	_, _ = w.Write([]byte(b.String()))
}

func medianUint64(vals []uint64) uint64 {
	cp := make([]uint64, len(vals))
	copy(cp, vals)
	sort.Slice(cp, func(i, j int) bool { return cp[i] < cp[j] })
	n := len(cp)
	if n%2 == 1 {
		return cp[n/2]
	}
	return cp[n/2-1] + (cp[n/2]-cp[n/2-1])/2
}

func medianInt64(vals []int64) int64 {
	cp := make([]int64, len(vals))
	copy(cp, vals)
	sort.Slice(cp, func(i, j int) bool { return cp[i] < cp[j] })
	n := len(cp)
	if n%2 == 1 {
		return cp[n/2]
	}
	return cp[n/2-1] + (cp[n/2]-cp[n/2-1])/2
}

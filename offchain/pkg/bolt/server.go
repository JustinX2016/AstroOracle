package bolt

import (
	"bufio"
	"context"
	"crypto/ed25519"
	"crypto/sha1"
	"crypto/subtle"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/astrooracle/offchain/pkg/fetcher"
	"github.com/astrooracle/offchain/pkg/protocol"
)

const wsGUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

// ErrTooManySubscribers is returned when global or per-IP stream limits are reached.
var ErrTooManySubscribers = errors.New("bolt: subscriber limit reached")

// BoltTickFrame represents one M-of-N Ed25519 signed high-frequency tick for perpetual and options consumers.
type BoltTickFrame struct {
	FeedID             string                       `json:"feed_id"`
	Decimals           uint8                        `json:"decimals"`
	MarkPrice          uint64                       `json:"mark_price"`
	BidPrice           uint64                       `json:"bid_price"`
	AskPrice           uint64                       `json:"ask_price"`
	Timestamp          int64                        `json:"timestamp"`
	EmittedAtMs        int64                        `json:"emitted_at_ms"`
	StreamSeq          uint64                       `json:"stream_seq"`
	Threshold          int                          `json:"threshold"`
	SignerCount        int                          `json:"signer_count"`
	QuorumMet          bool                         `json:"quorum_met"`
	Observations       []protocol.SignedObservation `json:"observations"`
	PackedObservations string                       `json:"packed_observations"`
}

// SubmitObservationRequest is the JSON payload accepted by POST /v1/bolt/observations.
type SubmitObservationRequest struct {
	FeedID      string                     `json:"feed_id"`
	Decimals    uint8                      `json:"decimals"`
	Observation protocol.SignedObservation `json:"observation"`
}

// Config configures the zero-CGO Go Astro Bolt WebSocket + SSE high-frequency server.
type Config struct {
	ChainID             string
	RealmPath           string
	BoltRealm           string
	Feeds               []string
	Interval            time.Duration
	SpreadBps           uint64
	Threshold           int
	SignerKeys          []ed25519.PrivateKey
	AllowedSigners      []string
	UpstreamURLs        []string
	MaxObservationAge   time.Duration
	MaxPriceSpreadBps   uint64
	HistoryTTL          time.Duration
	MaxHistoryPerFeed   int
	MaxSubscribers      int
	MaxSubscribersPerIP int
	SubmitToken         string
	MultiSource         *fetcher.MultiFetcher
	NowFn               func() time.Time
}

type subscriber struct {
	feeds map[string]bool // nil = subscribe all
	ch    chan BoltTickFrame
	ip    string
	conn  net.Conn
}

// Server emits sub-second M-of-N Ed25519 signed BoltTickFrames over RFC 6455 WebSockets, SSE, and HTTP JSON.
type Server struct {
	cfg        Config
	nowFn      func() time.Time
	seq        atomic.Uint64
	allowed    map[string]bool
	httpClient *http.Client

	mu        sync.RWMutex
	latest    map[string]BoltTickFrame
	history   map[string][]BoltTickFrame
	collected map[string]map[string]protocol.SignedObservation
	subs      map[*subscriber]struct{}
	subsByIP  map[string]int

	done      chan struct{}
	closeOnce sync.Once
}

// NewServer constructs an Astro Bolt Server.
func NewServer(cfg Config) (*Server, error) {
	if strings.TrimSpace(cfg.ChainID) == "" || strings.TrimSpace(cfg.RealmPath) == "" {
		return nil, fmt.Errorf("bolt: chainID and realmPath are required")
	}
	if len(cfg.Feeds) == 0 {
		return nil, fmt.Errorf("bolt: at least one feed is required")
	}

	allowed := make(map[string]bool, len(cfg.AllowedSigners)+len(cfg.SignerKeys))
	for _, raw := range cfg.AllowedSigners {
		norm := protocol.NormalizeHex(raw)
		if len(norm) == ed25519.PublicKeySize*2 && isHexLower(norm) {
			allowed[norm] = true
		}
	}
	for _, priv := range cfg.SignerKeys {
		if len(priv) != ed25519.PrivateKeySize {
			return nil, fmt.Errorf("bolt: invalid local signer private key length %d", len(priv))
		}
		pub := priv.Public().(ed25519.PublicKey)
		allowed[hex.EncodeToString(pub)] = true
	}

	if len(cfg.SignerKeys) == 0 && len(allowed) == 0 {
		return nil, fmt.Errorf("bolt: at least one Ed25519 signer key or allowed signer is required")
	}
	if len(cfg.SignerKeys) > 0 && cfg.MultiSource == nil {
		return nil, fmt.Errorf("bolt: MultiFetcher is required when local signer keys are configured")
	}

	cleanUpstreams := make([]string, 0, len(cfg.UpstreamURLs))
	seenUp := make(map[string]bool, len(cfg.UpstreamURLs))
	for _, raw := range cfg.UpstreamURLs {
		u := strings.TrimRight(strings.TrimSpace(raw), "/")
		if !(strings.HasPrefix(strings.ToLower(u), "http://") || strings.HasPrefix(strings.ToLower(u), "https://")) {
			continue
		}
		if !seenUp[u] {
			seenUp[u] = true
			cleanUpstreams = append(cleanUpstreams, u)
		}
	}
	cfg.UpstreamURLs = cleanUpstreams

	if cfg.Interval <= 0 {
		cfg.Interval = 200 * time.Millisecond
	}
	if cfg.Threshold <= 0 {
		if len(cfg.SignerKeys) > 0 {
			cfg.Threshold = len(cfg.SignerKeys)
		} else {
			cfg.Threshold = 1
		}
	}
	if cfg.SpreadBps == 0 {
		cfg.SpreadBps = 2
	}
	if cfg.MaxObservationAge <= 0 {
		cfg.MaxObservationAge = 30 * time.Second
	}
	if cfg.MaxPriceSpreadBps == 0 {
		cfg.MaxPriceSpreadBps = 250
	}
	if cfg.HistoryTTL <= 0 {
		cfg.HistoryTTL = 5 * time.Minute
	}
	if cfg.MaxHistoryPerFeed <= 0 {
		cfg.MaxHistoryPerFeed = 1500
	}
	if cfg.MaxSubscribers <= 0 {
		cfg.MaxSubscribers = 256
	}
	if cfg.MaxSubscribersPerIP <= 0 {
		cfg.MaxSubscribersPerIP = 16
	}

	nowFn := cfg.NowFn
	if nowFn == nil {
		nowFn = time.Now
	}

	feedsCopy := make([]string, len(cfg.Feeds))
	copy(feedsCopy, cfg.Feeds)
	sort.Strings(feedsCopy)
	cfg.Feeds = feedsCopy

	return &Server{
		cfg:        cfg,
		nowFn:      nowFn,
		allowed:    allowed,
		httpClient: &http.Client{Timeout: 1800 * time.Millisecond},
		latest:     make(map[string]BoltTickFrame, len(cfg.Feeds)),
		history:    make(map[string][]BoltTickFrame, len(cfg.Feeds)),
		collected:  make(map[string]map[string]protocol.SignedObservation, len(cfg.Feeds)),
		subs:       make(map[*subscriber]struct{}),
		subsByIP:   make(map[string]int),
		done:       make(chan struct{}),
	}, nil
}

// Run starts the background tick signing/aggregation & broadcast loop until ctx is cancelled.
func (s *Server) Run(ctx context.Context) {
	if len(s.cfg.UpstreamURLs) > 0 {
		s.pollUpstreamsOnce(ctx)
		go s.pollUpstreams(ctx)
	}

	s.TickOnce(ctx)

	ticker := time.NewTicker(s.cfg.Interval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-s.done:
			return
		case <-ticker.C:
			s.TickOnce(ctx)
		}
	}
}

// Shutdown closes active WebSocket subscriber sockets and marks the server closed.
func (s *Server) Shutdown() {
	s.closeOnce.Do(func() {
		close(s.done)
		s.mu.Lock()
		conns := make([]net.Conn, 0, len(s.subs))
		for sub := range s.subs {
			if sub.conn != nil {
				conns = append(conns, sub.conn)
			}
		}
		s.mu.Unlock()
		for _, c := range conns {
			_ = c.Close()
		}
	})
}

func (s *Server) pollUpstreams(ctx context.Context) {
	pollInterval := s.cfg.Interval
	if pollInterval < time.Second {
		pollInterval = time.Second
	}
	ticker := time.NewTicker(pollInterval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-s.done:
			return
		case <-ticker.C:
			s.pollUpstreamsOnce(ctx)
		}
	}
}

func (s *Server) pollUpstreamsOnce(ctx context.Context) {
	var wg sync.WaitGroup
	for _, baseURL := range s.cfg.UpstreamURLs {
		wg.Add(1)
		go func(u string) {
			defer wg.Done()
			reqCtx, cancel := context.WithTimeout(ctx, 1800*time.Millisecond)
			defer cancel()

			req, err := http.NewRequestWithContext(reqCtx, http.MethodGet, u+"/v1/prices", nil)
			if err != nil {
				return
			}
			req.Header.Set("Accept", "application/json")
			resp, err := s.httpClient.Do(req)
			if err != nil {
				return
			}
			defer resp.Body.Close()
			if resp.StatusCode != http.StatusOK {
				return
			}

			var payload struct {
				ChainID   string `json:"chain_id"`
				RealmPath string `json:"realm_path"`
				Feeds     []struct {
					FeedID       string                       `json:"feed_id"`
					Decimals     uint8                        `json:"decimals"`
					Observations []protocol.SignedObservation `json:"observations"`
				} `json:"feeds"`
			}
			if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&payload); err != nil {
				return
			}
			if payload.ChainID != "" && payload.ChainID != s.cfg.ChainID {
				return
			}
			if payload.RealmPath != "" && payload.RealmPath != s.cfg.RealmPath {
				return
			}
			for _, f := range payload.Feeds {
				for _, obs := range f.Observations {
					_ = s.SubmitObservation(f.FeedID, f.Decimals, obs)
				}
			}
		}(baseURL)
	}
	wg.Wait()
}

// SubmitObservation validates and records a federated Ed25519-signed observation for feedID.
func (s *Server) SubmitObservation(feedID string, decimals uint8, obs protocol.SignedObservation) error {
	cleanFeed := strings.TrimSpace(feedID)
	if !isValidFeedID(cleanFeed) {
		return fmt.Errorf("bolt: invalid feed_id")
	}
	upperFeed := strings.ToUpper(cleanFeed)
	if decimals == 0 {
		decimals = protocol.DefaultDecimals
	}
	if obs.Price == 0 {
		return fmt.Errorf("bolt: observation price must be positive")
	}

	pubHex := protocol.NormalizeHex(obs.PubKeyHex)
	s.mu.RLock()
	isAllowed := s.allowed[pubHex]
	s.mu.RUnlock()
	if !isAllowed {
		return fmt.Errorf("bolt: unauthorized signer %s", pubHex)
	}

	nowSec := s.nowFn().Unix()
	maxAgeSec := int64(s.cfg.MaxObservationAge.Seconds())
	if maxAgeSec <= 0 {
		maxAgeSec = 30
	}
	if nowSec-obs.Timestamp > maxAgeSec || obs.Timestamp > nowSec+15 {
		return fmt.Errorf("bolt: observation timestamp %d out of bounds (now=%d)", obs.Timestamp, nowSec)
	}

	obs.PubKeyHex = pubHex
	obs.SignatureHex = protocol.NormalizeHex(obs.SignatureHex)

	canonicalFeed := s.resolveConfiguredFeedID(upperFeed)
	if !protocol.VerifyObservation(s.cfg.ChainID, s.cfg.RealmPath, canonicalFeed, decimals, obs) {
		if canonicalFeed == upperFeed || !protocol.VerifyObservation(s.cfg.ChainID, s.cfg.RealmPath, upperFeed, decimals, obs) {
			return fmt.Errorf("bolt: invalid ed25519 signature for %s", canonicalFeed)
		}
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	byPub, ok := s.collected[upperFeed]
	if !ok {
		byPub = make(map[string]protocol.SignedObservation)
		s.collected[upperFeed] = byPub
	}
	if prev, exists := byPub[pubHex]; exists && obs.Timestamp < prev.Timestamp {
		return fmt.Errorf("bolt: stale observation timestamp %d < %d", obs.Timestamp, prev.Timestamp)
	}
	byPub[pubHex] = obs
	return nil
}

func (s *Server) resolveConfiguredFeedID(upperFeed string) string {
	for _, f := range s.cfg.Feeds {
		if strings.ToUpper(f) == upperFeed {
			return f
		}
	}
	return upperFeed
}

// TickOnce builds, verifies, caches, and fans out M-of-N signed ticks across all configured feeds.
func (s *Server) TickOnce(ctx context.Context) []BoltTickFrame {
	now := s.nowFn()
	tsSec := now.Unix()
	emittedMs := now.UnixMilli()
	maxAgeSec := int64(s.cfg.MaxObservationAge.Seconds())
	if maxAgeSec <= 0 {
		maxAgeSec = 30
	}

	s.mu.RLock()
	thresholdSnapshot := s.cfg.Threshold
	s.mu.RUnlock()

	var wg sync.WaitGroup
	framesCh := make(chan BoltTickFrame, len(s.cfg.Feeds))

	for _, feedID := range s.cfg.Feeds {
		wg.Add(1)
		go func(fid string) {
			defer wg.Done()
			upperFeed := strings.ToUpper(fid)

			var localPrice uint64
			hasLocalPrice := false
			if len(s.cfg.SignerKeys) > 0 && s.cfg.MultiSource != nil {
				fCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
				p, err := s.cfg.MultiSource.FetchMedian(fCtx, fid)
				cancel()
				if err == nil && p > 0 {
					localPrice = p
					hasLocalPrice = true
				}
			}

			obs := make([]protocol.SignedObservation, 0, len(s.cfg.SignerKeys)+4)
			seenPub := make(map[string]bool, len(s.cfg.SignerKeys)+4)

			if hasLocalPrice {
				for _, priv := range s.cfg.SignerKeys {
					sigObs, err := protocol.SignObservation(
						priv,
						s.cfg.ChainID,
						s.cfg.RealmPath,
						fid,
						localPrice,
						protocol.DefaultDecimals,
						tsSec,
					)
					if err != nil {
						continue
					}
					obs = append(obs, sigObs)
					seenPub[sigObs.PubKeyHex] = true
				}
			}

			freshExt := s.collectFreshObservations(upperFeed, tsSec, maxAgeSec, seenPub)
			if len(freshExt) > 0 {
				refPrice := localPrice
				refTs := tsSec
				if !hasLocalPrice {
					extPrices := make([]uint64, len(freshExt))
					extTs := make([]int64, len(freshExt))
					for i, e := range freshExt {
						extPrices[i] = e.Price
						extTs[i] = e.Timestamp
					}
					refPrice = medianUint64(extPrices)
					refTs = medianInt64(extTs)
				}
				for _, ext := range freshExt {
					dt := ext.Timestamp - refTs
					if dt < 0 {
						dt = -dt
					}
					if dt > 20 {
						continue
					}
					if refPrice > 0 && s.cfg.MaxPriceSpreadBps > 0 && protocol.DeviationBps(refPrice, ext.Price) > s.cfg.MaxPriceSpreadBps {
						continue
					}
					obs = append(obs, ext)
					seenPub[ext.PubKeyHex] = true
				}
			}

			if len(obs) == 0 {
				return
			}
			sort.Slice(obs, func(i, j int) bool {
				return obs[i].PubKeyHex < obs[j].PubKeyHex
			})

			prices := make([]uint64, len(obs))
			timestamps := make([]int64, len(obs))
			for i, o := range obs {
				prices[i] = o.Price
				timestamps[i] = o.Timestamp
			}
			markPrice := medianUint64(prices)
			frameTs := medianInt64(timestamps)

			packed, err := protocol.PackObservations(obs)
			if err != nil {
				return
			}

			halfSpread, ok := protocol.MulDiv64(markPrice, s.cfg.SpreadBps, 10000)
			if !ok {
				halfSpread = 0
			}
			bidPrice := markPrice
			if markPrice > halfSpread {
				bidPrice = markPrice - halfSpread
			}
			var askPrice uint64
			if ^uint64(0)-markPrice < halfSpread {
				askPrice = ^uint64(0)
			} else {
				askPrice = markPrice + halfSpread
			}

			seq := s.seq.Add(1)
			framesCh <- BoltTickFrame{
				FeedID:             fid,
				Decimals:           protocol.DefaultDecimals,
				MarkPrice:          markPrice,
				BidPrice:           bidPrice,
				AskPrice:           askPrice,
				Timestamp:          frameTs,
				EmittedAtMs:        emittedMs,
				StreamSeq:          seq,
				Threshold:          thresholdSnapshot,
				SignerCount:        len(obs),
				QuorumMet:          len(obs) >= thresholdSnapshot,
				Observations:       obs,
				PackedObservations: packed,
			}
		}(feedID)
	}

	wg.Wait()
	close(framesCh)

	out := make([]BoltTickFrame, 0, len(s.cfg.Feeds))
	for f := range framesCh {
		out = append(out, f)
	}
	sort.Slice(out, func(i, j int) bool {
		return out[i].FeedID < out[j].FeedID
	})

	if len(out) == 0 {
		return nil
	}

	s.mu.Lock()
	for _, f := range out {
		s.latest[f.FeedID] = f
		s.appendHistoryLocked(f, tsSec)
	}
	subsSnapshot := make([]*subscriber, 0, len(s.subs))
	for sub := range s.subs {
		subsSnapshot = append(subsSnapshot, sub)
	}
	s.mu.Unlock()

	for _, sub := range subsSnapshot {
		for _, f := range out {
			if sub.feeds != nil && !sub.feeds[strings.ToUpper(f.FeedID)] {
				continue
			}
			select {
			case sub.ch <- f:
			default:
				// Drop oldest tick if slow subscriber lags
				select {
				case <-sub.ch:
				default:
				}
				select {
				case sub.ch <- f:
				default:
				}
			}
		}
	}

	return out
}

func (s *Server) collectFreshObservations(
	upperFeed string,
	nowSec, maxAgeSec int64,
	exclude map[string]bool,
) []protocol.SignedObservation {
	s.mu.Lock()
	defer s.mu.Unlock()
	byPub, ok := s.collected[upperFeed]
	if !ok || len(byPub) == 0 {
		return nil
	}
	var out []protocol.SignedObservation
	for pub, obs := range byPub {
		if nowSec-obs.Timestamp > maxAgeSec || obs.Timestamp > nowSec+15 {
			delete(byPub, pub)
			continue
		}
		if exclude[pub] {
			continue
		}
		out = append(out, obs)
	}
	return out
}

func (s *Server) appendHistoryLocked(f BoltTickFrame, nowSec int64) {
	upperFeed := strings.ToUpper(f.FeedID)
	ttlSec := int64(s.cfg.HistoryTTL.Seconds())
	if ttlSec <= 0 {
		ttlSec = 300
	}
	cutoff := nowSec - ttlSec

	h := s.history[upperFeed]
	dropUntil := 0
	for dropUntil < len(h) && h[dropUntil].Timestamp < cutoff {
		dropUntil++
	}
	if dropUntil > 0 {
		h = append([]BoltTickFrame(nil), h[dropUntil:]...)
	}

	// Avoid duplicate sub-second frames unless timestamp, price, or signer quorum grew.
	if n := len(h); n == 0 ||
		f.Timestamp > h[n-1].Timestamp ||
		f.MarkPrice != h[n-1].MarkPrice ||
		f.SignerCount > h[n-1].SignerCount {
		h = append(h, f)
	}
	if len(h) > s.cfg.MaxHistoryPerFeed {
		excess := len(h) - s.cfg.MaxHistoryPerFeed
		h = append([]BoltTickFrame(nil), h[excess:]...)
	}
	s.history[upperFeed] = h
}

// Snapshot returns deterministic sorted latest ticks across all cached feeds.
func (s *Server) Snapshot() []BoltTickFrame {
	s.mu.RLock()
	out := make([]BoltTickFrame, 0, len(s.latest))
	for _, f := range s.latest {
		out = append(out, f)
	}
	s.mu.RUnlock()

	sort.Slice(out, func(i, j int) bool {
		return out[i].FeedID < out[j].FeedID
	})
	return out
}

// Tick returns the latest cached BoltTickFrame for feedID.
func (s *Server) Tick(feedID string) (BoltTickFrame, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for k, v := range s.latest {
		if strings.EqualFold(k, feedID) {
			return v, true
		}
	}
	return BoltTickFrame{}, false
}

// TickAfter returns the earliest cached BoltTickFrame strictly after afterTs (and <= maxTs if > 0).
func (s *Server) TickAfter(feedID string, afterTs, maxTs int64) (BoltTickFrame, bool) {
	upperFeed := strings.ToUpper(strings.TrimSpace(feedID))
	if upperFeed == "" {
		return BoltTickFrame{}, false
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	h := s.history[upperFeed]
	for _, f := range h {
		if f.Timestamp <= afterTs {
			continue
		}
		if maxTs > 0 && f.Timestamp > maxTs {
			continue
		}
		return f, true
	}
	return BoltTickFrame{}, false
}

// Handler returns the CORS-enabled HTTP + RFC 6455 WebSocket + SSE router.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", s.handleHealth)
	mux.HandleFunc("/v1/bolt/ticks", s.handleAllTicks)
	mux.HandleFunc("/v1/bolt/ticks/at", s.handleTickAt)
	mux.HandleFunc("/v1/bolt/ticks/", s.handleSingleTick)
	mux.HandleFunc("/v1/bolt/observations", s.handleSubmitObservation)
	mux.HandleFunc("/v1/bolt/stream", s.handleSSE)
	mux.HandleFunc("/v1/bolt/ws", s.handleWS)
	// Vercel-compatible route aliases so external VITE_BOLT_URL works identically
	mux.HandleFunc("/v1/ticks", s.handleAllTicks)
	mux.HandleFunc("/v1/ticks/at", s.handleTickAt)
	mux.HandleFunc("/v1/ticks/", s.handleSingleTick)
	mux.HandleFunc("/v1/observations", s.handleSubmitObservation)
	mux.HandleFunc("/v1/stream", s.handleSSE)
	mux.HandleFunc("/v1/ws", s.handleWS)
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

func writeJSONError(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

func (s *Server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	s.mu.RLock()
	subCount := len(s.subs)
	feedCount := len(s.latest)
	historyFeeds := len(s.history)
	threshold := s.cfg.Threshold
	allowedCount := len(s.allowed)
	localCount := len(s.cfg.SignerKeys)
	s.mu.RUnlock()

	mode := "go-bolt-ws"
	if localCount == 0 {
		mode = "go-bolt-federated"
	} else if allowedCount > localCount {
		mode = "go-bolt-hybrid"
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status":          "ok",
		"mode":            mode,
		"chain_id":        s.cfg.ChainID,
		"realm_path":      s.cfg.RealmPath,
		"bolt_realm":      s.cfg.BoltRealm,
		"interval_ms":     s.cfg.Interval.Milliseconds(),
		"threshold":       threshold,
		"allowed_signers": allowedCount,
		"local_signers":   localCount,
		"upstream_urls":   len(s.cfg.UpstreamURLs),
		"active_feeds":    feedCount,
		"history_feeds":   historyFeeds,
		"subscribers":     subCount,
		"latest_seq":      s.seq.Load(),
	})
}

// UpdateCommittee atomically merges active on-chain signers with local signer keys and updates threshold.
func (s *Server) UpdateCommittee(signers []protocol.CommitteeSigner, threshold int) error {
	nextAllowed := make(map[string]bool, len(signers)+len(s.cfg.SignerKeys))
	for _, item := range signers {
		if !item.Active {
			continue
		}
		norm := protocol.NormalizeHex(item.PubKeyHex)
		if len(norm) == ed25519.PublicKeySize*2 && isHexLower(norm) {
			nextAllowed[norm] = true
		}
	}
	for _, priv := range s.cfg.SignerKeys {
		pub := priv.Public().(ed25519.PublicKey)
		nextAllowed[hex.EncodeToString(pub)] = true
	}
	if len(nextAllowed) == 0 {
		return fmt.Errorf("bolt: UpdateCommittee requires at least one allowed signer")
	}
	if threshold < 1 || threshold > len(nextAllowed) {
		return fmt.Errorf("bolt: invalid threshold %d for %d allowed signers", threshold, len(nextAllowed))
	}

	s.mu.Lock()
	s.allowed = nextAllowed
	s.cfg.Threshold = threshold
	s.mu.Unlock()
	return nil
}

// StartCommitteeSync periodically refreshes active on-chain oracle_v2 signers and threshold via multi-RPC failover.
func (s *Server) StartCommitteeSync(ctx context.Context, rpcURLs []string, interval time.Duration) {
	if interval <= 0 || len(rpcURLs) == 0 {
		return
	}
	syncOnce := func() {
		sCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		st, err := protocol.FetchOnChainCommitteeMultiRPC(sCtx, s.httpClient, rpcURLs, s.cfg.RealmPath)
		if err != nil {
			log.Printf("[bolt] committee sync warning: %v", err)
			return
		}
		if err := s.UpdateCommittee(st.Signers, st.Threshold); err != nil {
			log.Printf("[bolt] UpdateCommittee skipped: %v", err)
		}
	}
	syncOnce()
	go func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-s.done:
				return
			case <-ticker.C:
				syncOnce()
			}
		}
	}()
}

func (s *Server) handleSubmitObservation(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	if s.cfg.SubmitToken != "" {
		auth := r.Header.Get("Authorization")
		const prefix = "Bearer "
		if !strings.HasPrefix(auth, prefix) {
			writeJSONError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		got := strings.TrimPrefix(auth, prefix)
		if subtle.ConstantTimeCompare([]byte(got), []byte(s.cfg.SubmitToken)) != 1 {
			writeJSONError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
	}

	r.Body = http.MaxBytesReader(w, r.Body, 64<<10)
	var req SubmitObservationRequest
	dec := json.NewDecoder(r.Body)
	if err := dec.Decode(&req); err != nil {
		writeJSONError(w, http.StatusBadRequest, "invalid json observation payload")
		return
	}
	if err := s.SubmitObservation(req.FeedID, req.Decimals, req.Observation); err != nil {
		writeJSONError(w, http.StatusBadRequest, err.Error())
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusAccepted)
	_ = json.NewEncoder(w).Encode(map[string]string{
		"status":  "accepted",
		"feed_id": strings.ToUpper(strings.TrimSpace(req.FeedID)),
	})
}

func (s *Server) handleAllTicks(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	allowed, err := parseFeedsParam(r.URL.Query().Get("feeds"))
	if err != nil {
		writeJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	ticks := s.Snapshot()
	if len(allowed) > 0 {
		filtered := make([]BoltTickFrame, 0, len(ticks))
		for _, tk := range ticks {
			if allowed[strings.ToUpper(tk.FeedID)] {
				filtered = append(filtered, tk)
			}
		}
		ticks = filtered
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"chain_id":    s.cfg.ChainID,
		"realm_path":  s.cfg.RealmPath,
		"bolt_realm":  s.cfg.BoltRealm,
		"interval_ms": s.cfg.Interval.Milliseconds(),
		"ticks":       ticks,
	})
}

func (s *Server) handleTickAt(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	q := r.URL.Query()
	feedID := strings.TrimSpace(q.Get("feed"))
	if !isValidFeedID(feedID) {
		writeJSONError(w, http.StatusBadRequest, "invalid or missing feed parameter")
		return
	}
	afterRaw := strings.TrimSpace(q.Get("after_ts"))
	afterTs, err := strconv.ParseInt(afterRaw, 10, 64)
	if err != nil || afterTs <= 0 {
		writeJSONError(w, http.StatusBadRequest, "after_ts must be a positive unix timestamp")
		return
	}
	var maxTs int64
	if maxRaw := strings.TrimSpace(q.Get("max_ts")); maxRaw != "" {
		parsedMax, maxErr := strconv.ParseInt(maxRaw, 10, 64)
		if maxErr != nil || parsedMax <= afterTs {
			writeJSONError(w, http.StatusBadRequest, "max_ts must be greater than after_ts")
			return
		}
		maxTs = parsedMax
	}

	tick, ok := s.TickAfter(feedID, afterTs, maxTs)
	if !ok {
		writeJSONError(w, http.StatusNotFound, "no tick found after timestamp")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(tick)
}

func (s *Server) handleSingleTick(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	feedID := strings.TrimPrefix(r.URL.Path, "/v1/bolt/ticks/")
	if feedID == r.URL.Path {
		feedID = strings.TrimPrefix(r.URL.Path, "/v1/ticks/")
	}
	feedID = strings.Trim(feedID, "/")
	if feedID == "at" {
		s.handleTickAt(w, r)
		return
	}
	if feedID == "" {
		s.handleAllTicks(w, r)
		return
	}
	tick, ok := s.Tick(feedID)
	if !ok {
		writeJSONError(w, http.StatusNotFound, "tick not available")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(tick)
}

func (s *Server) subscribe(filter map[string]bool, ip string) (*subscriber, func(), error) {
	select {
	case <-s.done:
		return nil, nil, ErrTooManySubscribers
	default:
	}

	sub := &subscriber{
		feeds: filter,
		ch:    make(chan BoltTickFrame, 64),
		ip:    ip,
	}

	s.mu.Lock()
	if len(s.subs) >= s.cfg.MaxSubscribers || s.subsByIP[ip] >= s.cfg.MaxSubscribersPerIP {
		s.mu.Unlock()
		return nil, nil, ErrTooManySubscribers
	}
	s.subs[sub] = struct{}{}
	s.subsByIP[ip]++
	for _, f := range s.latest {
		if sub.feeds == nil || sub.feeds[strings.ToUpper(f.FeedID)] {
			select {
			case sub.ch <- f:
			default:
			}
		}
	}
	s.mu.Unlock()

	cleanup := func() {
		s.mu.Lock()
		if _, exists := s.subs[sub]; exists {
			delete(s.subs, sub)
			if s.subsByIP[ip] <= 1 {
				delete(s.subsByIP, ip)
			} else {
				s.subsByIP[ip]--
			}
		}
		s.mu.Unlock()
	}
	return sub, cleanup, nil
}

func (s *Server) attachConn(sub *subscriber, conn net.Conn) {
	s.mu.Lock()
	sub.conn = conn
	s.mu.Unlock()
}

func (s *Server) handleSSE(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	filter, err := parseFeedsParam(r.URL.Query().Get("feeds"))
	if err != nil {
		writeJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	flusher, ok := w.(http.Flusher)
	if !ok {
		writeJSONError(w, http.StatusInternalServerError, "streaming unsupported")
		return
	}
	sub, cleanup, err := s.subscribe(filter, clientIP(r))
	if err != nil {
		writeJSONError(w, http.StatusTooManyRequests, err.Error())
		return
	}
	defer cleanup()

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	_, _ = io.WriteString(w, "retry: 1000\n\n")
	flusher.Flush()

	for {
		select {
		case <-r.Context().Done():
			return
		case <-s.done:
			return
		case frame := <-sub.ch:
			data, err := json.Marshal(frame)
			if err != nil {
				continue
			}
			_, _ = fmt.Fprintf(w, "event: tick\ndata: %s\n\n", data)
			flusher.Flush()
		}
	}
}

func (s *Server) handleWS(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		writeJSONError(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}
	filter, err := parseFeedsParam(r.URL.Query().Get("feeds"))
	if err != nil {
		writeJSONError(w, http.StatusBadRequest, err.Error())
		return
	}
	if !headerContainsToken(r.Header.Get("Connection"), "upgrade") ||
		!strings.EqualFold(strings.TrimSpace(r.Header.Get("Upgrade")), "websocket") {
		http.Error(w, "expected websocket upgrade", http.StatusUpgradeRequired)
		return
	}
	wsKey := strings.TrimSpace(r.Header.Get("Sec-WebSocket-Key"))
	if wsKey == "" {
		http.Error(w, "missing Sec-WebSocket-Key", http.StatusBadRequest)
		return
	}

	sub, cleanup, err := s.subscribe(filter, clientIP(r))
	if err != nil {
		writeJSONError(w, http.StatusTooManyRequests, err.Error())
		return
	}
	defer cleanup()

	hj, ok := w.(http.Hijacker)
	if !ok {
		http.Error(w, "hijacking not supported", http.StatusInternalServerError)
		return
	}
	conn, rw, err := hj.Hijack()
	if err != nil {
		return
	}
	s.attachConn(sub, conn)
	defer conn.Close()

	sum := sha1.Sum([]byte(wsKey + wsGUID))
	accept := base64.StdEncoding.EncodeToString(sum[:])
	handshake := fmt.Sprintf(
		"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: %s\r\n\r\n",
		accept,
	)
	_ = conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	if _, err := io.WriteString(rw, handshake); err != nil {
		return
	}
	if err := rw.Flush(); err != nil {
		return
	}

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	var writeMu sync.Mutex
	// Read client control frames (ping / pong / close) in background to detect disconnect.
	go func() {
		defer cancel()
		readWSControlLoop(conn, rw.Reader, &writeMu)
	}()

	pingTicker := time.NewTicker(25 * time.Second)
	defer pingTicker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-s.done:
			return
		case <-pingTicker.C:
			writeMu.Lock()
			_ = conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			err = writeServerWSFrame(conn, 0x9, []byte("ping"))
			writeMu.Unlock()
			if err != nil {
				return
			}
		case frame := <-sub.ch:
			payload, err := json.Marshal(frame)
			if err != nil {
				continue
			}
			writeMu.Lock()
			_ = conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			err = writeServerWSFrame(conn, 0x1, payload)
			writeMu.Unlock()
			if err != nil {
				return
			}
		}
	}
}

func headerContainsToken(headerVal, token string) bool {
	for _, part := range strings.Split(headerVal, ",") {
		if strings.EqualFold(strings.TrimSpace(part), token) {
			return true
		}
	}
	return false
}

func writeServerWSFrame(w io.Writer, opcode byte, payload []byte) error {
	var hdr [10]byte
	hdr[0] = 0x80 | (opcode & 0x0f)
	n := len(payload)
	var hLen int
	switch {
	case n < 126:
		hdr[1] = byte(n)
		hLen = 2
	case n <= 0xffff:
		hdr[1] = 126
		binary.BigEndian.PutUint16(hdr[2:4], uint16(n))
		hLen = 4
	default:
		hdr[1] = 127
		binary.BigEndian.PutUint64(hdr[2:10], uint64(n))
		hLen = 10
	}
	if _, err := w.Write(hdr[:hLen]); err != nil {
		return err
	}
	_, err := w.Write(payload)
	return err
}

func writeWSClose(conn net.Conn, writeMu *sync.Mutex, code uint16) {
	var body [2]byte
	binary.BigEndian.PutUint16(body[:], code)
	writeMu.Lock()
	_ = conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	_ = writeServerWSFrame(conn, 0x8, body[:])
	writeMu.Unlock()
}

func readWSControlLoop(conn net.Conn, br *bufio.Reader, writeMu *sync.Mutex) {
	var hdr [2]byte
	for {
		_ = conn.SetReadDeadline(time.Now().Add(60 * time.Second))
		if _, err := io.ReadFull(br, hdr[:]); err != nil {
			return
		}
		fin := (hdr[0] & 0x80) != 0
		opcode := hdr[0] & 0x0f
		masked := (hdr[1] & 0x80) != 0
		pLen := uint64(hdr[1] & 0x7f)

		// RFC 6455 §5.1: every client-to-server frame must be masked.
		if !masked {
			writeWSClose(conn, writeMu, 1002)
			return
		}

		switch pLen {
		case 126:
			var ext [2]byte
			if _, err := io.ReadFull(br, ext[:]); err != nil {
				return
			}
			pLen = uint64(binary.BigEndian.Uint16(ext[:]))
		case 127:
			var ext [8]byte
			if _, err := io.ReadFull(br, ext[:]); err != nil {
				return
			}
			pLen = binary.BigEndian.Uint64(ext[:])
		}

		// RFC 6455 §5.5: control frames cannot be fragmented and payload <= 125 bytes.
		if opcode >= 0x8 && (!fin || pLen > 125) {
			writeWSClose(conn, writeMu, 1002)
			return
		}
		if opcode < 0x8 && pLen > 4096 {
			writeWSClose(conn, writeMu, 1009)
			return
		}

		var maskKey [4]byte
		if _, err := io.ReadFull(br, maskKey[:]); err != nil {
			return
		}
		payload := make([]byte, pLen)
		if pLen > 0 {
			if _, err := io.ReadFull(br, payload); err != nil {
				return
			}
			for i := range payload {
				payload[i] ^= maskKey[i%4]
			}
		}

		switch opcode {
		case 0x8: // close
			writeMu.Lock()
			_ = conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			_ = writeServerWSFrame(conn, 0x8, nil)
			writeMu.Unlock()
			return
		case 0x9: // ping -> pong
			writeMu.Lock()
			_ = conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			_ = writeServerWSFrame(conn, 0xA, payload)
			writeMu.Unlock()
		case 0xA: // pong refreshes read deadline on next loop iteration
		}
	}
}

func isValidFeedID(feedID string) bool {
	if len(feedID) == 0 || len(feedID) > 64 {
		return false
	}
	for i := 0; i < len(feedID); i++ {
		c := feedID[i]
		isAlphaNum := (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')
		if !isAlphaNum && c != '/' && c != '_' && c != '-' {
			return false
		}
	}
	return true
}

func parseFeedsParam(raw string) (map[string]bool, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil, nil
	}
	parts := strings.Split(trimmed, ",")
	if len(parts) > 32 {
		return nil, fmt.Errorf("too many feeds in filter (max 32)")
	}
	filter := make(map[string]bool, len(parts))
	for _, item := range parts {
		clean := strings.TrimSpace(item)
		if !isValidFeedID(clean) {
			return nil, fmt.Errorf("invalid feed id in filter")
		}
		filter[strings.ToUpper(clean)] = true
	}
	return filter, nil
}

func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(strings.TrimSpace(r.RemoteAddr))
	if err != nil {
		host = strings.TrimSpace(r.RemoteAddr)
	}
	if ip := net.ParseIP(host); ip != nil && ip.IsLoopback() {
		if cf := strings.TrimSpace(r.Header.Get("CF-Connecting-IP")); cf != "" {
			if parsed := net.ParseIP(cf); parsed != nil {
				return parsed.String()
			}
		}
	}
	if host == "" {
		return "unknown"
	}
	return host
}

func isHexLower(s string) bool {
	if len(s) == 0 {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		if !((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f')) {
			return false
		}
	}
	return true
}

func medianUint64(vals []uint64) uint64 {
	sorted := append([]uint64(nil), vals...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i] < sorted[j] })
	n := len(sorted)
	if n%2 == 1 {
		return sorted[n/2]
	}
	a, b := sorted[n/2-1], sorted[n/2]
	return a + (b-a)/2
}

func medianInt64(vals []int64) int64 {
	sorted := append([]int64(nil), vals...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i] < sorted[j] })
	n := len(sorted)
	if n%2 == 1 {
		return sorted[n/2]
	}
	a, b := sorted[n/2-1], sorted[n/2]
	return a + (b-a)/2
}

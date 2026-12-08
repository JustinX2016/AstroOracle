package bolt

import (
	"bufio"
	"context"
	"crypto/ed25519"
	"crypto/sha1"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/astrooracle/offchain/pkg/fetcher"
	"github.com/astrooracle/offchain/pkg/protocol"
)

const wsGUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

// BoltTickFrame represents one M-of-N Ed25519 signed high-frequency tick for AstroDex Perps & Options.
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

// Config configures the zero-CGO Go Astro Bolt WebSocket + SSE high-frequency server.
type Config struct {
	ChainID     string
	RealmPath   string
	BoltRealm   string
	Feeds       []string
	Interval    time.Duration
	SpreadBps   uint64
	Threshold   int
	SignerKeys  []ed25519.PrivateKey
	MultiSource *fetcher.MultiFetcher
	NowFn       func() time.Time
}

type subscriber struct {
	feeds map[string]bool // nil = subscribe all
	ch    chan BoltTickFrame
}

// Server emits sub-second M-of-N Ed25519 signed BoltTickFrames over RFC 6455 WebSockets, SSE, and HTTP JSON.
type Server struct {
	cfg     Config
	nowFn   func() time.Time
	seq     atomic.Uint64

	mu     sync.RWMutex
	latest map[string]BoltTickFrame
	subs   map[*subscriber]struct{}
}

// NewServer constructs an Astro Bolt Server.
func NewServer(cfg Config) (*Server, error) {
	if strings.TrimSpace(cfg.ChainID) == "" || strings.TrimSpace(cfg.RealmPath) == "" {
		return nil, fmt.Errorf("bolt: chainID and realmPath are required")
	}
	if len(cfg.Feeds) == 0 {
		return nil, fmt.Errorf("bolt: at least one feed is required")
	}
	if len(cfg.SignerKeys) == 0 {
		return nil, fmt.Errorf("bolt: at least one Ed25519 signer key is required")
	}
	if cfg.MultiSource == nil {
		return nil, fmt.Errorf("bolt: MultiFetcher is required")
	}
	if cfg.Interval <= 0 {
		cfg.Interval = 200 * time.Millisecond
	}
	if cfg.Threshold <= 0 {
		cfg.Threshold = len(cfg.SignerKeys)
	}
	if cfg.SpreadBps == 0 {
		cfg.SpreadBps = 2
	}
	nowFn := cfg.NowFn
	if nowFn == nil {
		nowFn = time.Now
	}

	sort.Strings(cfg.Feeds)

	return &Server{
		cfg:    cfg,
		nowFn:  nowFn,
		latest: make(map[string]BoltTickFrame, len(cfg.Feeds)),
		subs:   make(map[*subscriber]struct{}),
	}, nil
}

// Run starts the background tick signing & broadcast loop until ctx is cancelled.
func (s *Server) Run(ctx context.Context) {
	s.TickOnce(ctx)

	ticker := time.NewTicker(s.cfg.Interval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.TickOnce(ctx)
		}
	}
}

// TickOnce fetches all configured feeds concurrently, signs each with M-of-N Ed25519 keys, caches, and fans out.
func (s *Server) TickOnce(ctx context.Context) []BoltTickFrame {
	now := s.nowFn()
	tsSec := now.Unix()
	emittedMs := now.UnixMilli()

	var wg sync.WaitGroup
	framesCh := make(chan BoltTickFrame, len(s.cfg.Feeds))

	for _, feedID := range s.cfg.Feeds {
		wg.Add(1)
		go func(fid string) {
			defer wg.Done()
			fCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
			defer cancel()

			markPrice, err := s.cfg.MultiSource.FetchMedian(fCtx, fid)
			if err != nil || markPrice == 0 {
				return
			}

			obs := make([]protocol.SignedObservation, 0, len(s.cfg.SignerKeys))
			for _, priv := range s.cfg.SignerKeys {
				sigObs, err := protocol.SignObservation(
					priv,
					s.cfg.ChainID,
					s.cfg.RealmPath,
					fid,
					markPrice,
					protocol.DefaultDecimals,
					tsSec,
				)
				if err != nil {
					continue
				}
				obs = append(obs, sigObs)
			}
			if len(obs) == 0 {
				return
			}
			sort.Slice(obs, func(i, j int) bool {
				return obs[i].PubKeyHex < obs[j].PubKeyHex
			})

			packed, err := protocol.PackObservations(obs)
			if err != nil {
				return
			}

			halfSpread := (markPrice * s.cfg.SpreadBps) / 10000
			bidPrice := markPrice
			if markPrice > halfSpread {
				bidPrice = markPrice - halfSpread
			}
			askPrice := markPrice + halfSpread

			seq := s.seq.Add(1)
			framesCh <- BoltTickFrame{
				FeedID:             fid,
				Decimals:           protocol.DefaultDecimals,
				MarkPrice:          markPrice,
				BidPrice:           bidPrice,
				AskPrice:           askPrice,
				Timestamp:          tsSec,
				EmittedAtMs:        emittedMs,
				StreamSeq:          seq,
				Threshold:          s.cfg.Threshold,
				SignerCount:        len(obs),
				QuorumMet:          len(obs) >= s.cfg.Threshold,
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

// Handler returns the CORS-enabled HTTP + RFC 6455 WebSocket + SSE router.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", s.handleHealth)
	mux.HandleFunc("/v1/bolt/ticks", s.handleAllTicks)
	mux.HandleFunc("/v1/bolt/ticks/", s.handleSingleTick)
	mux.HandleFunc("/v1/bolt/stream", s.handleSSE)
	mux.HandleFunc("/v1/bolt/ws", s.handleWS)
	// Vercel-compatible route aliases so external VITE_BOLT_URL works identically
	mux.HandleFunc("/v1/ticks", s.handleAllTicks)
	mux.HandleFunc("/v1/ticks/", s.handleSingleTick)
	mux.HandleFunc("/v1/stream", s.handleSSE)
	mux.HandleFunc("/v1/ws", s.handleWS)
	return withCORS(mux)
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	s.mu.RLock()
	subCount := len(s.subs)
	feedCount := len(s.latest)
	s.mu.RUnlock()

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status":         "ok",
		"mode":           "go-bolt-ws",
		"chain_id":       s.cfg.ChainID,
		"realm_path":     s.cfg.RealmPath,
		"bolt_realm":     s.cfg.BoltRealm,
		"interval_ms":    s.cfg.Interval.Milliseconds(),
		"threshold":      s.cfg.Threshold,
		"allowed_signers": len(s.cfg.SignerKeys),
		"active_feeds":   feedCount,
		"subscribers":    subCount,
		"latest_seq":     s.seq.Load(),
	})
}

func (s *Server) handleAllTicks(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	ticks := s.Snapshot()
	if feedsQuery := strings.TrimSpace(r.URL.Query().Get("feeds")); feedsQuery != "" {
		allowed := make(map[string]bool)
		for _, item := range strings.Split(feedsQuery, ",") {
			if norm := strings.ToUpper(strings.TrimSpace(item)); norm != "" {
				allowed[norm] = true
			}
		}
		if len(allowed) > 0 {
			filtered := make([]BoltTickFrame, 0, len(ticks))
			for _, tk := range ticks {
				if allowed[strings.ToUpper(tk.FeedID)] {
					filtered = append(filtered, tk)
				}
			}
			ticks = filtered
		}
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

func (s *Server) handleSingleTick(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	feedID := strings.TrimPrefix(r.URL.Path, "/v1/bolt/ticks/")
	if feedID == r.URL.Path {
		feedID = strings.TrimPrefix(r.URL.Path, "/v1/ticks/")
	}
	feedID = strings.Trim(feedID, "/")
	if feedID == "" {
		s.handleAllTicks(w, r)
		return
	}
	tick, ok := s.Tick(feedID)
	if !ok {
		http.Error(w, "tick not available", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(tick)
}

func (s *Server) subscribe(feedsQuery string) (*subscriber, func()) {
	var filter map[string]bool
	if strings.TrimSpace(feedsQuery) != "" {
		filter = make(map[string]bool)
		for _, item := range strings.Split(feedsQuery, ",") {
			norm := strings.ToUpper(strings.TrimSpace(item))
			if norm != "" {
				filter[norm] = true
			}
		}
		if len(filter) == 0 {
			filter = nil
		}
	}

	sub := &subscriber{
		feeds: filter,
		ch:    make(chan BoltTickFrame, 64),
	}

	s.mu.Lock()
	s.subs[sub] = struct{}{}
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
		delete(s.subs, sub)
		s.mu.Unlock()
	}
	return sub, cleanup
}

func (s *Server) handleSSE(w http.ResponseWriter, r *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	_, _ = io.WriteString(w, "retry: 1000\n\n")
	flusher.Flush()

	sub, cleanup := s.subscribe(r.URL.Query().Get("feeds"))
	defer cleanup()

	for {
		select {
		case <-r.Context().Done():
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

	hj, ok := w.(http.Hijacker)
	if !ok {
		http.Error(w, "hijacking not supported", http.StatusInternalServerError)
		return
	}
	conn, rw, err := hj.Hijack()
	if err != nil {
		return
	}
	defer conn.Close()

	sum := sha1.Sum([]byte(wsKey + wsGUID))
	accept := base64.StdEncoding.EncodeToString(sum[:])
	handshake := fmt.Sprintf(
		"HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: %s\r\n\r\n",
		accept,
	)
	if _, err := io.WriteString(rw, handshake); err != nil {
		return
	}
	if err := rw.Flush(); err != nil {
		return
	}

	sub, cleanup := s.subscribe(r.URL.Query().Get("feeds"))
	defer cleanup()

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	var writeMu sync.Mutex
	// Read client control frames (ping / close) in background to detect disconnect.
	go func() {
		defer cancel()
		readWSControlLoop(conn, rw.Reader, &writeMu)
	}()

	for {
		select {
		case <-ctx.Done():
			return
		case frame := <-sub.ch:
			payload, err := json.Marshal(frame)
			if err != nil {
				continue
			}
			writeMu.Lock()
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

func readWSControlLoop(conn net.Conn, br *bufio.Reader, writeMu *sync.Mutex) {
	var hdr [2]byte
	for {
		if _, err := io.ReadFull(br, hdr[:]); err != nil {
			return
		}
		opcode := hdr[0] & 0x0f
		masked := (hdr[1] & 0x80) != 0
		pLen := uint64(hdr[1] & 0x7f)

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
		if pLen > 1<<20 {
			return
		}

		var maskKey [4]byte
		if masked {
			if _, err := io.ReadFull(br, maskKey[:]); err != nil {
				return
			}
		}
		payload := make([]byte, pLen)
		if pLen > 0 {
			if _, err := io.ReadFull(br, payload); err != nil {
				return
			}
			if masked {
				for i := range payload {
					payload[i] ^= maskKey[i%4]
				}
			}
		}

		switch opcode {
		case 0x8: // close
			writeMu.Lock()
			_ = writeServerWSFrame(conn, 0x8, nil)
			writeMu.Unlock()
			return
		case 0x9: // ping -> pong
			writeMu.Lock()
			_ = writeServerWSFrame(conn, 0xA, payload)
			writeMu.Unlock()
		}
	}
}

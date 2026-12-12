package aggregator

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math"
	"math/bits"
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
	GnoRPCURL      string   // Optional upstream Gno JSON-RPC endpoint for /v1/rpc proxy
	RPCURLs        []string // Optional Gno RPC endpoints for live committee sync + failover
	AllowedSigners []string // hex-encoded 32-byte Ed25519 public keys
	Threshold      int
	MaxAge         time.Duration
	Region         string // Regional tag of this aggregator instance (e.g. ap-southeast)
	SubmitToken    string // Optional Bearer token required on POST /v1/submit
}

// SubmitRequest matches the JSON payload posted by signer nodes.
type SubmitRequest struct {
	FeedID      string                     `json:"feed_id"`
	Decimals    uint8                      `json:"decimals"`
	Region      string                     `json:"region,omitempty"`
	Moniker     string                     `json:"moniker,omitempty"`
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

// ValidatorTelemetry reports non-punitive (slashing-free) rolling reputation and uptime per signer.
type ValidatorTelemetry struct {
	PubKeyHex       string  `json:"pub_key_hex"`
	Label           string  `json:"label"`
	Moniker         string  `json:"moniker,omitempty"`
	Region          string  `json:"region"`
	Online          bool    `json:"online"`
	AcceptedCount   uint64  `json:"accepted_count"`
	RejectedCount   uint64  `json:"rejected_count"`
	LastSeenTs      int64   `json:"last_seen_ts"`
	AgeSec          int64   `json:"age_sec"`
	UptimePct       float64 `json:"uptime_pct"`
	AvgDevBps       uint64  `json:"avg_dev_bps"`
	MaxDevBps       uint64  `json:"max_dev_bps"`
	LastDevBps      uint64  `json:"last_dev_bps"`
	LastSkewSec     int64   `json:"last_skew_sec"`
	ReputationScore int     `json:"reputation_score"`
}

// ExpansionStage summarizes Phase H committee expansion progress.
type ExpansionStage struct {
	Name      string `json:"name"`
	Threshold int    `json:"threshold"`
	TargetN   int    `json:"target_n"`
	Met       bool   `json:"met"`
}

// ValidatorsReport is returned by GET /v1/validators.
type ValidatorsReport struct {
	ChainID            string               `json:"chain_id"`
	RealmPath          string               `json:"realm_path"`
	Region             string               `json:"region"`
	Threshold          int                  `json:"threshold"`
	AllowedCount       int                  `json:"allowed_count"`
	OnlineCount        int                  `json:"online_count"`
	FaultTolerance     int                  `json:"fault_tolerance"`
	RegionDistribution map[string]int       `json:"region_distribution"`
	Expansion          []ExpansionStage     `json:"expansion"`
	Validators         []ValidatorTelemetry `json:"validators"`
}

type feedEntry struct {
	decimals uint8
	bySigner map[string]protocol.SignedObservation
}

type signerStats struct {
	label         string
	moniker       string
	region        string
	acceptedTotal uint64
	rejectedTotal uint64
	startedAt     int64
	firstSeenTs   int64
	lastSeenTs    int64
	devSumBps     uint64
	devSamples    uint64
	maxDevBps     uint64
	lastDevBps    uint64
	skewAbsSumSec uint64
	skewSamples   uint64
	lastSkewSec   int64
	minuteBuckets [60]int64
}

func (st *signerStats) recordMinuteBucket(nowSec int64) {
	if nowSec <= 0 {
		return
	}
	minute := nowSec / 60
	slot := minute % 60
	if slot < 0 {
		slot += 60
	}
	st.minuteBuckets[slot] = minute
}

func (st *signerStats) calcUptimePct(nowSec int64) float64 {
	if st.acceptedTotal == 0 {
		return 0
	}
	nowMin := nowSec / 60
	cutoffMin := nowMin - 59
	activeSlots := 0
	for _, m := range st.minuteBuckets {
		if m >= cutoffMin && m <= nowMin+1 {
			activeSlots++
		}
	}
	startRef := st.firstSeenTs
	if startRef <= 0 {
		startRef = st.startedAt
	}
	elapsed := nowMin - (startRef / 60) + 1
	if elapsed < 1 {
		elapsed = 1
	}
	if elapsed > 60 {
		elapsed = 60
	}
	pct := (float64(activeSlots) * 100.0) / float64(elapsed)
	if pct > 100.0 {
		pct = 100.0
	}
	return math.Round(pct*10.0) / 10.0
}

func (st *signerStats) calcReputation(nowSec int64) (uptimePct float64, avgDevBps uint64, score int) {
	if st.acceptedTotal == 0 {
		return 0, 0, 0
	}
	uptimePct = st.calcUptimePct(nowSec)
	if st.devSamples > 0 {
		avgDevBps = st.devSumBps / st.devSamples
	}
	var avgSkewAbs float64
	if st.skewSamples > 0 {
		avgSkewAbs = float64(st.skewAbsSumSec) / float64(st.skewSamples)
	}

	accuracy := 100.0 - float64(avgDevBps)*2.0
	if accuracy < 0 {
		accuracy = 0
	}
	freshnessPenalty := avgSkewAbs - 2.0
	if freshnessPenalty < 0 {
		freshnessPenalty = 0
	}
	freshness := 100.0 - freshnessPenalty*10.0
	if freshness < 0 {
		freshness = 0
	}

	rawScore := uptimePct*0.50 + accuracy*0.30 + freshness*0.20
	if rawScore < 0 {
		rawScore = 0
	} else if rawScore > 100 {
		rawScore = 100
	}
	return uptimePct, avgDevBps, int(math.Round(rawScore))
}

func sanitizeMetaText(raw string, maxLen int) string {
	var b strings.Builder
	for _, r := range strings.TrimSpace(raw) {
		if r < 0x20 || r == 0x7f {
			continue
		}
		b.WriteRune(r)
		if b.Len() >= maxLen {
			break
		}
	}
	return strings.TrimSpace(b.String())
}

func normalizeRegionCode(raw string) string {
	clean := strings.ToLower(sanitizeMetaText(raw, 48))
	switch {
	case clean == "":
		return ""
	case strings.Contains(clean, "ap-southeast") || strings.Contains(clean, "singapore"):
		return "ap-southeast"
	case strings.Contains(clean, "ap-northeast") || strings.Contains(clean, "tokyo"):
		return "ap-northeast"
	case strings.Contains(clean, "eu-central") || strings.Contains(clean, "frankfurt") || strings.Contains(clean, "zurich"):
		return "eu-central"
	case strings.Contains(clean, "eu-west") || strings.Contains(clean, "london") || strings.Contains(clean, "dublin"):
		return "eu-west"
	case strings.Contains(clean, "us-east") || strings.Contains(clean, "virginia"):
		return "us-east"
	case strings.Contains(clean, "us-west") || strings.Contains(clean, "oregon"):
		return "us-west"
	default:
		return sanitizeMetaText(clean, 32)
	}
}

func calcDevBps(ref, val uint64) uint64 {
	if ref == 0 || val == ref {
		return 0
	}
	var diff uint64
	if val > ref {
		diff = val - ref
	} else {
		diff = ref - val
	}
	hi, lo := bits.Mul64(diff, 10000)
	if hi >= ref {
		return ^uint64(0)
	}
	q, _ := bits.Div64(hi, lo, ref)
	return q
}

// Server collects signed observations from independent signers and serves Pull-Oracle bundles.
type Server struct {
	cfg        Config
	nowFn      func() time.Time
	httpClient *http.Client
	rpcURLs    []string

	mu          sync.RWMutex
	allowed     map[string]bool
	threshold   int
	feeds       map[string]*feedEntry
	signerStats map[string]*signerStats
	v3Coord     *V3Coordinator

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
	cfg.Region = normalizeRegionCode(cfg.Region)
	if cfg.Region == "" {
		cfg.Region = "global"
	}
	cfg.SubmitToken = strings.TrimSpace(cfg.SubmitToken)

	nowSec := time.Now().Unix()
	allowed := make(map[string]bool, len(cfg.AllowedSigners))
	stats := make(map[string]*signerStats, len(cfg.AllowedSigners))
	for _, s := range cfg.AllowedSigners {
		norm := protocol.NormalizeHex(s)
		if len(norm) == 64 {
			allowed[norm] = true
			stats[norm] = &signerStats{startedAt: nowSec}
		}
	}
	if len(allowed) == 0 {
		return nil, fmt.Errorf("aggregator: at least one valid allowed signer pubkey is required")
	}

	var rpcURLs []string
	seenRPC := make(map[string]bool)
	for _, raw := range append([]string{cfg.GnoRPCURL}, cfg.RPCURLs...) {
		u := strings.TrimRight(strings.TrimSpace(raw), "/")
		low := strings.ToLower(u)
		if !(strings.HasPrefix(low, "http://") || strings.HasPrefix(low, "https://")) {
			continue
		}
		if !seenRPC[u] {
			seenRPC[u] = true
			rpcURLs = append(rpcURLs, u)
		}
	}

	return &Server{
		cfg:         cfg,
		nowFn:       time.Now,
		httpClient:  &http.Client{Timeout: 6 * time.Second},
		rpcURLs:     rpcURLs,
		allowed:     allowed,
		threshold:   cfg.Threshold,
		feeds:       make(map[string]*feedEntry),
		signerStats: stats,
	}, nil
}

// UpdateCommittee atomically updates the active signer allowlist and quorum threshold.
func (s *Server) UpdateCommittee(signers []protocol.CommitteeSigner, threshold int) error {
	clean := make(map[string]string, len(signers))
	for _, item := range signers {
		if !item.Active {
			continue
		}
		norm := protocol.NormalizeHex(item.PubKeyHex)
		if len(norm) != 64 {
			continue
		}
		clean[norm] = sanitizeMetaText(item.Label, 64)
	}
	if len(clean) == 0 {
		return fmt.Errorf("aggregator: UpdateCommittee requires at least one active signer")
	}
	if threshold < 1 || threshold > len(clean) {
		return fmt.Errorf("aggregator: invalid threshold %d for %d signers", threshold, len(clean))
	}

	nowSec := s.nowFn().Unix()
	s.mu.Lock()
	defer s.mu.Unlock()

	nextAllowed := make(map[string]bool, len(clean))
	for pub, label := range clean {
		nextAllowed[pub] = true
		st, ok := s.signerStats[pub]
		if !ok {
			s.signerStats[pub] = &signerStats{
				label:     label,
				startedAt: nowSec,
			}
		} else if label != "" {
			st.label = label
		}
	}
	for pub := range s.signerStats {
		if !nextAllowed[pub] {
			delete(s.signerStats, pub)
		}
	}
	s.allowed = nextAllowed
	s.threshold = threshold
	return nil
}

// SyncFromRPC pulls active signers and threshold from oracle_v2.ExportStateJSON() via multi-RPC failover.
func (s *Server) SyncFromRPC(ctx context.Context) error {
	if len(s.rpcURLs) == 0 {
		return fmt.Errorf("aggregator: no gno rpc urls configured for committee sync")
	}
	state, err := protocol.FetchOnChainCommitteeMultiRPC(ctx, s.httpClient, s.rpcURLs, s.cfg.RealmPath)
	if err != nil {
		return err
	}
	return s.UpdateCommittee(state.Signers, state.Threshold)
}

// StartCommitteeSync periodically refreshes authorized signers and threshold from on-chain oracle_v2 state.
func (s *Server) StartCommitteeSync(ctx context.Context, interval time.Duration) {
	if interval <= 0 || len(s.rpcURLs) == 0 {
		return
	}
	syncOnce := func() {
		sCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		if err := s.SyncFromRPC(sCtx); err != nil {
			log.Printf("[aggregator] committee sync warning (retaining existing quorum): %v", err)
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
			case <-ticker.C:
				syncOnce()
			}
		}
	}()
}

// Submit verifies and stores a signed observation and updates non-punitive signer telemetry.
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
	s.mu.RLock()
	isAllowed := s.allowed[pubHex]
	s.mu.RUnlock()
	if !isAllowed {
		s.rejectedTotal.Add(1)
		return fmt.Errorf("unauthorized signer %s", pubHex)
	}

	now := s.nowFn().Unix()
	maxAgeSec := int64(s.cfg.MaxAge.Seconds())
	if now-req.Observation.Timestamp > maxAgeSec || req.Observation.Timestamp > now+15 {
		s.recordRejectedForSigner(pubHex)
		return fmt.Errorf("observation timestamp %d out of bounds (now=%d)", req.Observation.Timestamp, now)
	}

	req.Observation.PubKeyHex = pubHex
	req.Observation.SignatureHex = protocol.NormalizeHex(req.Observation.SignatureHex)

	if !protocol.VerifyObservation(s.cfg.ChainID, s.cfg.RealmPath, req.FeedID, req.Decimals, req.Observation) {
		s.recordRejectedForSigner(pubHex)
		return fmt.Errorf("invalid ed25519 signature")
	}

	cleanRegion := normalizeRegionCode(req.Region)
	cleanMoniker := sanitizeMetaText(req.Moniker, 64)

	s.mu.Lock()
	defer s.mu.Unlock()

	if !s.allowed[pubHex] {
		s.rejectedTotal.Add(1)
		return fmt.Errorf("unauthorized signer %s", pubHex)
	}

	fe, ok := s.feeds[req.FeedID]
	if !ok {
		fe = &feedEntry{
			decimals: req.Decimals,
			bySigner: make(map[string]protocol.SignedObservation),
		}
		s.feeds[req.FeedID] = fe
	}
	if prev, exists := fe.bySigner[pubHex]; exists && req.Observation.Timestamp < prev.Timestamp {
		if st := s.signerStats[pubHex]; st != nil {
			st.rejectedTotal++
		}
		s.rejectedTotal.Add(1)
		return fmt.Errorf("stale timestamp %d < %d", req.Observation.Timestamp, prev.Timestamp)
	}
	fe.decimals = req.Decimals
	fe.bySigner[pubHex] = req.Observation
	s.submissionsTotal.Add(1)

	st := s.signerStats[pubHex]
	if st == nil {
		st = &signerStats{startedAt: now}
		s.signerStats[pubHex] = st
	}
	if st.firstSeenTs == 0 {
		st.firstSeenTs = now
	}
	st.acceptedTotal++
	st.lastSeenTs = now
	st.recordMinuteBucket(now)
	if cleanRegion != "" {
		st.region = cleanRegion
	}
	if cleanMoniker != "" {
		st.moniker = cleanMoniker
	}

	skew := req.Observation.Timestamp - now
	st.lastSkewSec = skew
	absSkew := skew
	if absSkew < 0 {
		absSkew = -absSkew
	}
	st.skewAbsSumSec += uint64(absSkew)
	st.skewSamples++

	// Compute live median deviation across currently fresh signers on this feed when >= 2 signers present.
	freshPrices := make([]uint64, 0, len(fe.bySigner))
	for _, obs := range fe.bySigner {
		if now-obs.Timestamp <= maxAgeSec {
			freshPrices = append(freshPrices, obs.Price)
		}
	}
	if len(freshPrices) >= 2 {
		med := medianUint64(freshPrices)
		dev := calcDevBps(med, req.Observation.Price)
		st.lastDevBps = dev
		st.devSumBps += dev
		st.devSamples++
		if dev > st.maxDevBps {
			st.maxDevBps = dev
		}
	}

	return nil
}

func (s *Server) recordRejectedForSigner(pubHex string) {
	s.rejectedTotal.Add(1)
	s.mu.Lock()
	if st := s.signerStats[pubHex]; st != nil {
		st.rejectedTotal++
	}
	s.mu.Unlock()
}

func trimObservationsToQuorum(obs []protocol.SignedObservation, threshold int) []protocol.SignedObservation {
	if threshold <= 0 || len(obs) <= threshold {
		return obs
	}
	ranked := make([]protocol.SignedObservation, len(obs))
	copy(ranked, obs)
	sort.Slice(ranked, func(i, j int) bool {
		if ranked[i].Timestamp != ranked[j].Timestamp {
			return ranked[i].Timestamp > ranked[j].Timestamp
		}
		return ranked[i].PubKeyHex < ranked[j].PubKeyHex
	})
	picked := ranked[:threshold]
	sort.Slice(picked, func(i, j int) bool {
		return picked[i].PubKeyHex < picked[j].PubKeyHex
	})
	return picked
}

func buildBundleFromObs(feedID string, decimals uint8, threshold int, obsList []protocol.SignedObservation) PriceBundle {
	prices := make([]uint64, 0, len(obsList))
	timestamps := make([]int64, 0, len(obsList))
	for _, o := range obsList {
		prices = append(prices, o.Price)
		timestamps = append(timestamps, o.Timestamp)
	}
	packed, _ := protocol.PackObservations(obsList)
	return PriceBundle{
		FeedID:             feedID,
		Decimals:           decimals,
		MedianPrice:        medianUint64(prices),
		MedianTimestamp:    medianInt64(timestamps),
		SignerCount:        len(obsList),
		Threshold:          threshold,
		QuorumMet:          len(obsList) >= threshold,
		Observations:       obsList,
		PackedObservations: packed,
	}
}

// Bundle returns the current aggregated Pull-Oracle bundle for feedID, pruning expired observations.
func (s *Server) Bundle(feedID string) (PriceBundle, bool) {
	return s.bundleWithOptions(feedID, false)
}

// BundleTrimmed returns a bundle trimmed down to exact M threshold freshest signers for optimal GnoVM gas.
func (s *Server) BundleTrimmed(feedID string) (PriceBundle, bool) {
	return s.bundleWithOptions(feedID, true)
}

func (s *Server) bundleWithOptions(feedID string, trim bool) (PriceBundle, bool) {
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
	for _, k := range keys {
		obsList = append(obsList, fe.bySigner[k])
	}
	if trim {
		obsList = trimObservationsToQuorum(obsList, s.threshold)
	}
	return buildBundleFromObs(feedID, fe.decimals, s.threshold, obsList), true
}

// AllBundles returns deterministic sorted bundles across all active feeds.
func (s *Server) AllBundles() []PriceBundle {
	return s.allBundlesWithOptions(false)
}

func (s *Server) allBundlesWithOptions(trim bool) []PriceBundle {
	s.mu.RLock()
	feedIDs := make([]string, 0, len(s.feeds))
	for k := range s.feeds {
		feedIDs = append(feedIDs, k)
	}
	s.mu.RUnlock()

	sort.Strings(feedIDs)
	out := make([]PriceBundle, 0, len(feedIDs))
	for _, id := range feedIDs {
		if b, ok := s.bundleWithOptions(id, trim); ok {
			out = append(out, b)
		}
	}
	return out
}

// ValidatorsSnapshot computes current per-signer uptime, accuracy, reputation, and Phase H expansion status.
func (s *Server) ValidatorsSnapshot() ValidatorsReport {
	now := s.nowFn().Unix()
	maxAgeSec := int64(s.cfg.MaxAge.Seconds())

	s.mu.RLock()
	threshold := s.threshold
	allowedCount := len(s.allowed)
	pubs := make([]string, 0, len(s.allowed))
	for pub := range s.allowed {
		pubs = append(pubs, pub)
	}
	sort.Strings(pubs)

	validators := make([]ValidatorTelemetry, 0, len(pubs))
	regionDist := map[string]int{
		"ap-southeast": 0,
		"ap-northeast": 0,
		"eu-central":   0,
		"eu-west":      0,
		"us-east":      0,
		"us-west":      0,
	}
	onlineCount := 0

	for _, pub := range pubs {
		st := s.signerStats[pub]
		if st == nil {
			validators = append(validators, ValidatorTelemetry{
				PubKeyHex: pub,
				Region:    "unreported",
				AgeSec:    -1,
			})
			continue
		}
		var ageSec int64 = -1
		online := false
		if st.lastSeenTs > 0 {
			ageSec = now - st.lastSeenTs
			if ageSec < 0 {
				ageSec = 0
			}
			online = ageSec <= maxAgeSec
		}
		if online {
			onlineCount++
		}
		reg := st.region
		if reg == "" {
			reg = "unreported"
		} else {
			regionDist[reg] = regionDist[reg] + 1
		}
		uptimePct, avgDevBps, repScore := st.calcReputation(now)
		label := st.label
		if label == "" {
			label = st.moniker
		}
		validators = append(validators, ValidatorTelemetry{
			PubKeyHex:       pub,
			Label:           label,
			Moniker:         st.moniker,
			Region:          reg,
			Online:          online,
			AcceptedCount:   st.acceptedTotal,
			RejectedCount:   st.rejectedTotal,
			LastSeenTs:      st.lastSeenTs,
			AgeSec:          ageSec,
			UptimePct:       uptimePct,
			AvgDevBps:       avgDevBps,
			MaxDevBps:       st.maxDevBps,
			LastDevBps:      st.lastDevBps,
			LastSkewSec:     st.lastSkewSec,
			ReputationScore: repScore,
		})
	}
	s.mu.RUnlock()

	sort.Slice(validators, func(i, j int) bool {
		if validators[i].Online != validators[j].Online {
			return validators[i].Online
		}
		if validators[i].ReputationScore != validators[j].ReputationScore {
			return validators[i].ReputationScore > validators[j].ReputationScore
		}
		return validators[i].PubKeyHex < validators[j].PubKeyHex
	})

	faultTol := onlineCount - threshold
	if faultTol < 0 {
		faultTol = 0
	}

	expansion := []ExpansionStage{
		{Name: "3-of-4 Bootstrap", Threshold: 3, TargetN: 4, Met: allowedCount >= 4 && onlineCount >= 3},
		{Name: "3-of-5 Regional Quorum", Threshold: 3, TargetN: 5, Met: allowedCount >= 5 && threshold >= 3 && onlineCount >= 3},
		{Name: "5-of-9 Mainnet Mesh", Threshold: 5, TargetN: 9, Met: allowedCount >= 9 && threshold >= 5 && onlineCount >= 5},
	}

	return ValidatorsReport{
		ChainID:            s.cfg.ChainID,
		RealmPath:          s.cfg.RealmPath,
		Region:             s.cfg.Region,
		Threshold:          threshold,
		AllowedCount:       allowedCount,
		OnlineCount:        onlineCount,
		FaultTolerance:     faultTol,
		RegionDistribution: regionDist,
		Expansion:          expansion,
		Validators:         validators,
	}
}

// Handler returns the CORS-enabled HTTP router for /v1/submit, /v1/prices, /v1/validators, /v1/config, /v1/rpc, /v3/batch, /v3/pull, /health, and /metrics.
func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", s.handleHealth)
	mux.HandleFunc("/v1/config", s.handleConfig)
	mux.HandleFunc("/v1/rpc", s.handleRPCProxy)
	mux.HandleFunc("/v1/submit", s.handleSubmit)
	mux.HandleFunc("/v1/prices", s.handleAllPrices)
	mux.HandleFunc("/v1/prices/", s.handleSinglePrice)
	mux.HandleFunc("/v1/validators", s.handleValidators)
	mux.HandleFunc("/v3/batch", s.handleV3Batch)
	mux.HandleFunc("/v3/pull/", s.handleV3Pull)
	mux.HandleFunc("/metrics", s.handleMetrics)
	return withCORS(mux)
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Astro-Region, X-Astro-Moniker")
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
	s.mu.RLock()
	threshold := s.threshold
	signers := make([]string, 0, len(s.allowed))
	for k := range s.allowed {
		signers = append(signers, k)
	}
	s.mu.RUnlock()
	sort.Strings(signers)

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"chain_id":        s.cfg.ChainID,
		"realm_path":      s.cfg.RealmPath,
		"region":          s.cfg.Region,
		"gno_rpc_url":     s.cfg.GnoRPCURL,
		"threshold":       threshold,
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
	rep := s.ValidatorsSnapshot()
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"status":          "ok",
		"chain_id":        s.cfg.ChainID,
		"realm_path":      s.cfg.RealmPath,
		"region":          s.cfg.Region,
		"threshold":       rep.Threshold,
		"allowed_signers": rep.AllowedCount,
		"online_signers":  rep.OnlineCount,
	})
}

func equalTokens(expected, actual string) bool {
	ea := sha256.Sum256([]byte(expected))
	eb := sha256.Sum256([]byte(actual))
	return subtle.ConstantTimeCompare(ea[:], eb[:]) == 1
}

func (s *Server) handleSubmit(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if s.cfg.SubmitToken != "" {
		auth := r.Header.Get("Authorization")
		const prefix = "Bearer "
		if !strings.HasPrefix(auth, prefix) || !equalTokens(s.cfg.SubmitToken, strings.TrimPrefix(auth, prefix)) {
			s.rejectedTotal.Add(1)
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
	}

	var req SubmitRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&req); err != nil {
		s.rejectedTotal.Add(1)
		http.Error(w, "invalid json", http.StatusBadRequest)
		return
	}
	if req.Region == "" {
		req.Region = r.Header.Get("X-Astro-Region")
	}
	if req.Moniker == "" {
		req.Moniker = r.Header.Get("X-Astro-Moniker")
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
	trim := r.URL.Query().Get("trim") == "1"
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"chain_id":   s.cfg.ChainID,
		"realm_path": s.cfg.RealmPath,
		"feeds":      s.allBundlesWithOptions(trim),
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
	trim := r.URL.Query().Get("trim") == "1"
	bundle, ok := s.bundleWithOptions(feedID, trim)
	if !ok {
		http.Error(w, "feed not found or stale", http.StatusNotFound)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(bundle)
}

func (s *Server) handleValidators(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(s.ValidatorsSnapshot())
}

func (s *Server) handleMetrics(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
	now := s.nowFn().Unix()
	bundles := s.AllBundles()
	report := s.ValidatorsSnapshot()

	var b strings.Builder
	b.WriteString("# HELP astro_oracle_submissions_total Total accepted signer observations\n")
	b.WriteString("# TYPE astro_oracle_submissions_total counter\n")
	fmt.Fprintf(&b, "astro_oracle_submissions_total %d\n", s.submissionsTotal.Load())
	b.WriteString("# HELP astro_oracle_rejected_total Total rejected signer observations\n")
	b.WriteString("# TYPE astro_oracle_rejected_total counter\n")
	fmt.Fprintf(&b, "astro_oracle_rejected_total %d\n", s.rejectedTotal.Load())

	b.WriteString("# HELP astro_oracle_quorum_threshold Configured M-of-N signer quorum threshold\n")
	b.WriteString("# TYPE astro_oracle_quorum_threshold gauge\n")
	fmt.Fprintf(&b, "astro_oracle_quorum_threshold %d\n", report.Threshold)
	b.WriteString("# HELP astro_oracle_quorum_online Number of authorized signers currently online\n")
	b.WriteString("# TYPE astro_oracle_quorum_online gauge\n")
	fmt.Fprintf(&b, "astro_oracle_quorum_online %d\n", report.OnlineCount)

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

	b.WriteString("# HELP astro_oracle_signer_online Whether signer is reporting fresh observations (1=online, 0=offline)\n")
	b.WriteString("# TYPE astro_oracle_signer_online gauge\n")
	b.WriteString("# HELP astro_oracle_signer_reputation_score Rolling non-punitive signer reputation (0-100)\n")
	b.WriteString("# TYPE astro_oracle_signer_reputation_score gauge\n")
	b.WriteString("# HELP astro_oracle_signer_uptime_pct Rolling 60m uptime percentage\n")
	b.WriteString("# TYPE astro_oracle_signer_uptime_pct gauge\n")
	b.WriteString("# HELP astro_oracle_signer_deviation_bps Average median price deviation in bps\n")
	b.WriteString("# TYPE astro_oracle_signer_deviation_bps gauge\n")
	b.WriteString("# HELP astro_oracle_signer_last_seen_seconds Seconds since signer last submitted\n")
	b.WriteString("# TYPE astro_oracle_signer_last_seen_seconds gauge\n")
	b.WriteString("# HELP astro_oracle_signer_accepted_total Total accepted observations per signer\n")
	b.WriteString("# TYPE astro_oracle_signer_accepted_total counter\n")
	for _, v := range report.Validators {
		onlineVal := 0
		if v.Online {
			onlineVal = 1
		}
		lastSeenAge := v.AgeSec
		if lastSeenAge < 0 {
			lastSeenAge = -1
		}
		fmt.Fprintf(&b, "astro_oracle_signer_online{pubkey=%q,region=%q} %d\n", v.PubKeyHex, v.Region, onlineVal)
		fmt.Fprintf(&b, "astro_oracle_signer_reputation_score{pubkey=%q,region=%q} %d\n", v.PubKeyHex, v.Region, v.ReputationScore)
		fmt.Fprintf(&b, "astro_oracle_signer_uptime_pct{pubkey=%q,region=%q} %.1f\n", v.PubKeyHex, v.Region, v.UptimePct)
		fmt.Fprintf(&b, "astro_oracle_signer_deviation_bps{pubkey=%q,region=%q} %d\n", v.PubKeyHex, v.Region, v.AvgDevBps)
		fmt.Fprintf(&b, "astro_oracle_signer_last_seen_seconds{pubkey=%q,region=%q} %d\n", v.PubKeyHex, v.Region, lastSeenAge)
		fmt.Fprintf(&b, "astro_oracle_signer_accepted_total{pubkey=%q,region=%q} %d\n", v.PubKeyHex, v.Region, v.AcceptedCount)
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

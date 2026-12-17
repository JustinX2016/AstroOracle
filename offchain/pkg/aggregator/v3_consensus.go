package aggregator

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/astrooracle/offchain/pkg/protocol"
	"github.com/astrooracle/offchain/pkg/signer"
)

// V3SignerEndpoint identifies one committee member reachable for Phase 2 Merkle root co-signing.
type V3SignerEndpoint struct {
	SignerID  uint16 `json:"signer_id"`
	PubKeyHex string `json:"pub_key_hex"`
	CosignURL string `json:"cosign_url"`
	AuthToken string `json:"-"`
}

// V3Config configures 2-phase consensus rounds for AstroOracle v3.
type V3Config struct {
	ChainID        string
	RealmPath      string
	CommitteeEpoch uint64
	Threshold      int
	FeedIDMap      map[string]uint16
	Signers        []V3SignerEndpoint
	HTTPTimeout    time.Duration
}

// V3FeedSnapshot represents one feed leaf bundled inside a V3BatchSnapshot.
type V3FeedSnapshot struct {
	FeedID   uint16 `json:"feed_id"`
	FeedName string `json:"feed_name"`
	Price    uint64 `json:"price"`
	Decimals uint8  `json:"decimals"`
	Flags    uint8  `json:"flags"`
}

// V3BatchSnapshot holds the latest signed v3 Merkle batch and per-feed single-inclusion pull proofs.
type V3BatchSnapshot struct {
	ChainID        string            `json:"chain_id"`
	RealmPath      string            `json:"realm_path"`
	CommitteeEpoch uint64            `json:"committee_epoch"`
	Timestamp      int64             `json:"timestamp"`
	MerkleRootHex  string            `json:"merkle_root_hex"`
	SignerCount    int               `json:"signer_count"`
	Threshold      int               `json:"threshold"`
	Feeds          []V3FeedSnapshot  `json:"feeds"`
	BatchBase64    string            `json:"batch_base64"`
	PullBase64ByFeed map[string]string `json:"-"`
	PullBase64ByID   map[uint16]string `json:"-"`
}

// V3Coordinator orchestrates 2-phase zero-trust Merkle batch consensus across committee signers.
type V3Coordinator struct {
	cfg        V3Config
	httpClient *http.Client
	nowFn      func() time.Time
	nameByID   map[uint16]string

	mu     sync.RWMutex
	latest *V3BatchSnapshot
}

// NewV3Coordinator creates a 2-phase v3 batch coordinator.
func NewV3Coordinator(cfg V3Config) (*V3Coordinator, error) {
	if strings.TrimSpace(cfg.ChainID) == "" || strings.TrimSpace(cfg.RealmPath) == "" {
		return nil, fmt.Errorf("v3 coordinator: chainID and realmPath required")
	}
	if cfg.CommitteeEpoch == 0 {
		cfg.CommitteeEpoch = 1
	}
	if cfg.Threshold <= 0 {
		cfg.Threshold = 1
	}
	if cfg.HTTPTimeout <= 0 {
		cfg.HTTPTimeout = 4 * time.Second
	}
	if len(cfg.FeedIDMap) == 0 {
		cfg.FeedIDMap = map[string]uint16{
			"ATOM/USD": 1,
			"BTC/USD":  2,
			"ETH/USD":  3,
			"GNOT/USD": 4,
			"USDC/USD": 5,
		}
	}
	nameByID := make(map[uint16]string, len(cfg.FeedIDMap))
	for name, id := range cfg.FeedIDMap {
		if id == 0 {
			return nil, fmt.Errorf("v3 coordinator: feed %q cannot use numeric ID 0", name)
		}
		nameByID[id] = name
	}
	return &V3Coordinator{
		cfg:        cfg,
		httpClient: &http.Client{Timeout: cfg.HTTPTimeout},
		nowFn:      time.Now,
		nameByID:   nameByID,
	}, nil
}

// UpdateEpoch dynamically advances the coordinator's active epoch and/or signer set.
func (c *V3Coordinator) UpdateEpoch(epoch uint64, threshold int, signers []V3SignerEndpoint) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if epoch > 0 {
		c.cfg.CommitteeEpoch = epoch
	}
	if threshold > 0 {
		c.cfg.Threshold = threshold
	}
	if len(signers) > 0 {
		cp := make([]V3SignerEndpoint, len(signers))
		copy(cp, signers)
		c.cfg.Signers = cp
	}
}

// LatestSnapshot returns the most recent quorum-signed v3 batch snapshot.
func (c *V3Coordinator) LatestSnapshot() (*V3BatchSnapshot, bool) {
	c.mu.RLock()
	defer c.mu.RUnlock()
	if c.latest == nil {
		return nil, false
	}
	return c.latest, true
}

// RunRoundFromServer gathers live median prices from s.AllBundles() and executes Phase 1 + Phase 2 consensus.
func (c *V3Coordinator) RunRoundFromServer(ctx context.Context, s *Server) (*V3BatchSnapshot, error) {
	bundles := s.AllBundles()
	if len(bundles) == 0 {
		return nil, fmt.Errorf("v3 coordinator: no active feeds on aggregator")
	}
	prices := make(map[string]uint64, len(bundles))
	decs := make(map[string]uint8, len(bundles))
	for _, b := range bundles {
		if b.MedianPrice > 0 {
			prices[b.FeedID] = b.MedianPrice
			decs[b.FeedID] = b.Decimals
		}
	}
	return c.RunRound(ctx, prices, decs)
}

// RunRound builds a canonical v3 Merkle batch from proposed feed medians, collects M-of-N
// zero-trust co-signatures over POST /v3/cosign, verifies each Ed25519 signature, and caches envelopes.
func (c *V3Coordinator) RunRound(
	ctx context.Context,
	pricesByFeed map[string]uint64,
	decimalsByFeed map[string]uint8,
) (*V3BatchSnapshot, error) {
	c.mu.RLock()
	epoch := c.cfg.CommitteeEpoch
	threshold := c.cfg.Threshold
	signers := append([]V3SignerEndpoint(nil), c.cfg.Signers...)
	feedIDMap := c.cfg.FeedIDMap
	c.mu.RUnlock()

	if len(signers) < threshold {
		return nil, fmt.Errorf("v3 coordinator: configured signers %d < threshold %d", len(signers), threshold)
	}

	var items []signer.V3CosignFeedItem
	var leaves []protocol.FeedLeaf
	var snaps []V3FeedSnapshot
	for feedName, price := range pricesByFeed {
		if price == 0 {
			continue
		}
		numID, ok := feedIDMap[feedName]
		if !ok || numID == 0 {
			continue
		}
		dec := decimalsByFeed[feedName]
		if dec == 0 {
			dec = protocol.DefaultDecimals
		}
		items = append(items, signer.V3CosignFeedItem{
			FeedID:   numID,
			FeedName: feedName,
			Price:    price,
			Decimals: dec,
		})
	}
	if len(items) == 0 {
		return nil, fmt.Errorf("v3 coordinator: no mapped feeds with positive price")
	}
	sort.Slice(items, func(i, j int) bool {
		return items[i].FeedID < items[j].FeedID
	})
	for _, it := range items {
		leaves = append(leaves, protocol.FeedLeaf{
			FeedID:   it.FeedID,
			Price:    it.Price,
			Decimals: it.Decimals,
			Flags:    it.Flags,
		})
		snaps = append(snaps, V3FeedSnapshot{
			FeedID:   it.FeedID,
			FeedName: it.FeedName,
			Price:    it.Price,
			Decimals: it.Decimals,
			Flags:    it.Flags,
		})
	}

	root, auntsByIdx, err := protocol.ComputeFeedsMerkleTree(leaves)
	if err != nil {
		return nil, err
	}
	rootHex := hex.EncodeToString(root[:])
	ts := c.nowFn().Unix()

	reqObj := signer.V3CosignRequest{
		ChainID:        c.cfg.ChainID,
		RealmPath:      c.cfg.RealmPath,
		CommitteeEpoch: epoch,
		Timestamp:      ts,
		Feeds:          items,
	}
	reqBody, err := json.Marshal(reqObj)
	if err != nil {
		return nil, err
	}
	digest := protocol.ReportSigningDigest(c.cfg.ChainID, c.cfg.RealmPath, epoch, ts, root)

	type cosignResult struct {
		entry protocol.Ed25519SigEntry
		err   error
	}
	ch := make(chan cosignResult, len(signers))
	var wg sync.WaitGroup
	for _, ep := range signers {
		wg.Add(1)
		go func(endpoint V3SignerEndpoint) {
			defer wg.Done()
			entry, callErr := c.requestCosign(ctx, endpoint, reqBody, rootHex, digest)
			ch <- cosignResult{entry: entry, err: callErr}
		}(ep)
	}
	wg.Wait()
	close(ch)

	seenIDs := make(map[uint16]bool)
	validSigs := make([]protocol.Ed25519SigEntry, 0, len(signers))
	var errs []string
	for res := range ch {
		if res.err != nil {
			errs = append(errs, res.err.Error())
			continue
		}
		if seenIDs[res.entry.SignerID] {
			continue
		}
		seenIDs[res.entry.SignerID] = true
		validSigs = append(validSigs, res.entry)
	}
	if len(validSigs) < threshold {
		return nil, fmt.Errorf("v3 coordinator: quorum not reached (%d/%d valid); errors: %s", len(validSigs), threshold, strings.Join(errs, "; "))
	}

	sort.Slice(validSigs, func(i, j int) bool {
		return validSigs[i].SignerID < validSigs[j].SignerID
	})
	if len(validSigs) > threshold {
		validSigs = validSigs[:threshold]
	}

	proofBytes, err := protocol.EncodeEd25519Proof(validSigs)
	if err != nil {
		return nil, err
	}

	batchRaw, err := protocol.EncodeBatchEnvelope(protocol.BatchReport{
		Version:        protocol.CodecVersion1,
		Scheme:         protocol.SchemeEd25519Bitmask,
		CommitteeEpoch: epoch,
		Timestamp:      ts,
		MerkleRoot:     root,
		Feeds:          leaves,
	}, proofBytes)
	if err != nil {
		return nil, err
	}

	pullByFeed := make(map[string]string, len(leaves))
	pullByID := make(map[uint16]string, len(leaves))
	for i, leaf := range leaves {
		pullRaw, pErr := protocol.EncodePullEnvelope(protocol.SingleFeedProof{
			Version:        protocol.CodecVersion1,
			Scheme:         protocol.SchemeEd25519Bitmask,
			CommitteeEpoch: epoch,
			Timestamp:      ts,
			TotalLeaves:    uint16(len(leaves)),
			MerkleRoot:     root,
			Leaf:           leaf,
			LeafIndex:      uint16(i),
			Aunts:          auntsByIdx[i],
		}, proofBytes)
		if pErr != nil {
			return nil, pErr
		}
		b64 := protocol.EncodeBase64V3(pullRaw)
		pullByID[leaf.FeedID] = b64
		pullByFeed[snaps[i].FeedName] = b64
	}

	out := &V3BatchSnapshot{
		ChainID:          c.cfg.ChainID,
		RealmPath:        c.cfg.RealmPath,
		CommitteeEpoch:   epoch,
		Timestamp:        ts,
		MerkleRootHex:    rootHex,
		SignerCount:      len(validSigs),
		Threshold:        threshold,
		Feeds:            snaps,
		BatchBase64:      protocol.EncodeBase64V3(batchRaw),
		PullBase64ByFeed: pullByFeed,
		PullBase64ByID:   pullByID,
	}

	c.mu.Lock()
	c.latest = out
	c.mu.Unlock()
	return out, nil
}

func (c *V3Coordinator) requestCosign(
	ctx context.Context,
	ep V3SignerEndpoint,
	reqBody []byte,
	expectedRootHex string,
	digest [32]byte,
) (protocol.Ed25519SigEntry, error) {
	url := strings.TrimRight(strings.TrimSpace(ep.CosignURL), "/")
	if !strings.HasSuffix(url, "/v3/cosign") {
		url += "/v3/cosign"
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(reqBody))
	if err != nil {
		return protocol.Ed25519SigEntry{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	if ep.AuthToken != "" {
		req.Header.Set("Authorization", "Bearer "+ep.AuthToken)
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return protocol.Ed25519SigEntry{}, fmt.Errorf("signer %d post: %w", ep.SignerID, err)
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(io.LimitReader(resp.Body, 256<<10))
	if resp.StatusCode != http.StatusOK {
		return protocol.Ed25519SigEntry{}, fmt.Errorf("signer %d status %d: %s", ep.SignerID, resp.StatusCode, strings.TrimSpace(string(body)))
	}

	var parsed signer.V3CosignResponse
	if err := json.Unmarshal(body, &parsed); err != nil {
		return protocol.Ed25519SigEntry{}, fmt.Errorf("signer %d json: %w", ep.SignerID, err)
	}
	if !strings.EqualFold(parsed.MerkleRootHex, expectedRootHex) {
		return protocol.Ed25519SigEntry{}, fmt.Errorf("signer %d merkle root mismatch", ep.SignerID)
	}

	expectedPub := protocol.NormalizeHex(ep.PubKeyHex)
	if protocol.NormalizeHex(parsed.PubKeyHex) != expectedPub {
		return protocol.Ed25519SigEntry{}, fmt.Errorf("signer %d pubkey mismatch", ep.SignerID)
	}
	pubBytes, err := hex.DecodeString(expectedPub)
	if err != nil || len(pubBytes) != ed25519.PublicKeySize {
		return protocol.Ed25519SigEntry{}, fmt.Errorf("signer %d invalid pubkey hex", ep.SignerID)
	}
	sigBytes, err := hex.DecodeString(protocol.NormalizeHex(parsed.SignatureHex))
	if err != nil || len(sigBytes) != ed25519.SignatureSize {
		return protocol.Ed25519SigEntry{}, fmt.Errorf("signer %d invalid sig hex", ep.SignerID)
	}
	if !ed25519.Verify(pubBytes, digest[:], sigBytes) {
		return protocol.Ed25519SigEntry{}, fmt.Errorf("signer %d ed25519 verify failed", ep.SignerID)
	}
	return protocol.Ed25519SigEntry{
		SignerID:  ep.SignerID,
		Signature: sigBytes,
	}, nil
}

// SetV3Coordinator attaches a v3 2-phase consensus coordinator to serve /v3/batch and /v3/pull/.
func (s *Server) SetV3Coordinator(coord *V3Coordinator) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.v3Coord = coord
}

// V3Coordinator returns the attached V3Coordinator if configured.
func (s *Server) V3Coordinator() *V3Coordinator {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.v3Coord
}

func (s *Server) handleV3Batch(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	coord := s.V3Coordinator()
	if coord == nil {
		http.Error(w, "v3 consensus coordinator not configured", http.StatusServiceUnavailable)
		return
	}
	snap, ok := coord.LatestSnapshot()
	if !ok {
		http.Error(w, "no signed v3 batch available yet", http.StatusServiceUnavailable)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(snap)
}

func (s *Server) handleV3Pull(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	coord := s.V3Coordinator()
	if coord == nil {
		http.Error(w, "v3 consensus coordinator not configured", http.StatusServiceUnavailable)
		return
	}
	snap, ok := coord.LatestSnapshot()
	if !ok {
		http.Error(w, "no signed v3 batch available yet", http.StatusServiceUnavailable)
		return
	}

	rawKey := strings.Trim(strings.TrimPrefix(r.URL.Path, "/v3/pull/"), "/")
	if rawKey == "" {
		http.Error(w, "missing feed id or name", http.StatusBadRequest)
		return
	}

	var b64 string
	var matched *V3FeedSnapshot
	if parsedID, err := strconv.ParseUint(rawKey, 10, 16); err == nil {
		b64 = snap.PullBase64ByID[uint16(parsedID)]
		for i := range snap.Feeds {
			if snap.Feeds[i].FeedID == uint16(parsedID) {
				matched = &snap.Feeds[i]
				break
			}
		}
	} else {
		upper := strings.ToUpper(rawKey)
		b64 = snap.PullBase64ByFeed[upper]
		for i := range snap.Feeds {
			if snap.Feeds[i].FeedName == upper {
				matched = &snap.Feeds[i]
				break
			}
		}
	}
	if b64 == "" || matched == nil {
		http.Error(w, fmt.Sprintf("feed %q not found in latest v3 batch", rawKey), http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"chain_id":        snap.ChainID,
		"realm_path":      snap.RealmPath,
		"committee_epoch": snap.CommitteeEpoch,
		"timestamp":       snap.Timestamp,
		"merkle_root_hex": snap.MerkleRootHex,
		"signer_count":    snap.SignerCount,
		"feed":            matched,
		"pull_base64":     b64,
	})
}

// DeriveCommitteeRealmPath converts an oracle_v3 realm path into its sibling committee realm path when omitted.
func DeriveCommitteeRealmPath(v3RealmPath, explicitCommittee string) string {
	if clean := strings.TrimSpace(explicitCommittee); clean != "" {
		return clean
	}
	cleanV3 := strings.TrimRight(strings.TrimSpace(v3RealmPath), "/")
	if strings.HasSuffix(cleanV3, "/oracle_v3") {
		return strings.TrimSuffix(cleanV3, "/oracle_v3") + "/committee"
	}
	return ""
}

// ParseV3SignerEndpoints parses CSV entries formatted as "signerID:pubkeyHex:cosignURL".
func ParseV3SignerEndpoints(rawCSV, authToken string) ([]V3SignerEndpoint, error) {
	var out []V3SignerEndpoint
	for _, entry := range strings.Split(rawCSV, ",") {
		entry = strings.TrimSpace(entry)
		if entry == "" {
			continue
		}
		parts := strings.SplitN(entry, ":", 3)
		if len(parts) != 3 {
			return nil, fmt.Errorf("invalid v3 signer entry %q (want id:pubkey:url)", entry)
		}
		idVal, err := strconv.ParseUint(strings.TrimSpace(parts[0]), 10, 16)
		if err != nil {
			return nil, fmt.Errorf("invalid v3 signer id %q: %w", parts[0], err)
		}
		pub := protocol.NormalizeHex(parts[1])
		url := strings.TrimSpace(parts[2])
		if pub == "" || url == "" {
			return nil, fmt.Errorf("empty pubkey or url in v3 signer entry %q", entry)
		}
		out = append(out, V3SignerEndpoint{
			SignerID:  uint16(idVal),
			PubKeyHex: pub,
			CosignURL: url,
			AuthToken: authToken,
		})
	}
	return out, nil
}

// FetchV3CommitteeInfo queries committee.ExportCommitteeJSON() for live epoch & threshold.
func FetchV3CommitteeInfo(ctx context.Context, httpClient *http.Client, rpcURL, committeeRealm string) (epoch uint64, threshold int, err error) {
	raw, err := protocol.QueryRealmString(ctx, httpClient, rpcURL, committeeRealm, "ExportCommitteeJSON()")
	if err != nil {
		return 0, 0, err
	}
	var parsed struct {
		CurrentEpoch uint64 `json:"current_epoch"`
		Threshold    int    `json:"threshold"`
	}
	if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
		return 0, 0, fmt.Errorf("decode committee json: %w", err)
	}
	return parsed.CurrentEpoch, parsed.Threshold, nil
}

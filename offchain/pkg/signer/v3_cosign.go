package signer

import (
	"crypto/ed25519"
	"crypto/subtle"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/bits"
	"net/http"
	"sort"
	"strings"

	"github.com/astrooracle/offchain/pkg/protocol"
)

var (
	ErrV3Unauthorized = errors.New("v3 cosign: unauthorized bearer token")
	ErrV3InvalidReq   = errors.New("v3 cosign: invalid cosign request")
	ErrV3Deviation    = errors.New("v3 cosign: proposed price exceeds local tolerance")
	ErrV3StaleLocal   = errors.New("v3 cosign: local observation missing or stale")
)

// V3CosignFeedItem is one proposed feed leaf in a Phase 1 co-sign request.
type V3CosignFeedItem struct {
	FeedID   uint16 `json:"feed_id"`
	FeedName string `json:"feed_name"`
	Price    uint64 `json:"price"`
	Decimals uint8  `json:"decimals"`
	Flags    uint8  `json:"flags,omitempty"`
}

// V3CosignRequest carries the coordinator's proposed feed batch for independent zero-trust verification.
type V3CosignRequest struct {
	ChainID        string             `json:"chain_id"`
	RealmPath      string             `json:"realm_path"`
	CommitteeEpoch uint64             `json:"committee_epoch"`
	Timestamp      int64              `json:"timestamp"`
	Feeds          []V3CosignFeedItem `json:"feeds"`
}

// V3CosignResponse returns the validator's Ed25519 signature over the independently recomputed MerkleRoot.
type V3CosignResponse struct {
	PubKeyHex      string `json:"pub_key_hex"`
	MerkleRootHex  string `json:"merkle_root_hex"`
	SignatureHex   string `json:"signature_hex"`
	CommitteeEpoch uint64 `json:"committee_epoch"`
	Timestamp      int64  `json:"timestamp"`
	FeedsCount     int    `json:"feeds_count"`
}

func calcDeviationBps(ref, val uint64) uint64 {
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

func (n *Node) targetV3RealmPath() string {
	if n.cfg.V3RealmPath != "" {
		return n.cfg.V3RealmPath
	}
	return n.cfg.RealmPath
}

func (n *Node) cosignAuthToken() string {
	if n.cfg.V3CosignToken != "" {
		return n.cfg.V3CosignToken
	}
	return n.cfg.SubmitToken
}

// CosignV3 verifies every feed leaf in req against the node's own latest local observations,
// independently recomputes the Merkle root, and signs the consensus digest with Ed25519.
func (n *Node) CosignV3(req V3CosignRequest) (V3CosignResponse, error) {
	if req.ChainID != n.cfg.ChainID {
		return V3CosignResponse{}, fmt.Errorf("%w: chain_id mismatch %q != %q", ErrV3InvalidReq, req.ChainID, n.cfg.ChainID)
	}
	expectedRealm := n.targetV3RealmPath()
	if req.RealmPath != expectedRealm {
		return V3CosignResponse{}, fmt.Errorf("%w: realm_path mismatch %q != %q", ErrV3InvalidReq, req.RealmPath, expectedRealm)
	}
	if req.CommitteeEpoch == 0 || req.Timestamp <= 0 {
		return V3CosignResponse{}, fmt.Errorf("%w: invalid epoch or timestamp", ErrV3InvalidReq)
	}
	if len(req.Feeds) == 0 || len(req.Feeds) > protocol.MaxFeedsPerReport {
		return V3CosignResponse{}, fmt.Errorf("%w: invalid feed count %d", ErrV3InvalidReq, len(req.Feeds))
	}

	now := n.nowFn().Unix()
	maxAge := n.cfg.V3MaxAgeSec
	if maxAge <= 0 {
		maxAge = 30
	}
	if now-req.Timestamp > maxAge || req.Timestamp > now+15 {
		return V3CosignResponse{}, fmt.Errorf("%w: timestamp %d outside window around %d", ErrV3InvalidReq, req.Timestamp, now)
	}

	// Sort copy canonically by ascending FeedID and verify each feed against local signed cache.
	items := make([]V3CosignFeedItem, len(req.Feeds))
	copy(items, req.Feeds)
	sort.Slice(items, func(i, j int) bool {
		return items[i].FeedID < items[j].FeedID
	})

	tolBps := n.cfg.V3ToleranceBps
	if tolBps == 0 {
		tolBps = 50
	}

	n.mu.RLock()
	leaves := make([]protocol.FeedLeaf, len(items))
	for i, item := range items {
		if item.FeedID == 0 || item.Price == 0 || strings.TrimSpace(item.FeedName) == "" {
			n.mu.RUnlock()
			return V3CosignResponse{}, fmt.Errorf("%w: invalid feed entry %+v", ErrV3InvalidReq, item)
		}
		if i > 0 && item.FeedID <= items[i-1].FeedID {
			n.mu.RUnlock()
			return V3CosignResponse{}, fmt.Errorf("%w: duplicate feed_id %d", ErrV3InvalidReq, item.FeedID)
		}
		obs, ok := n.latest[item.FeedName]
		if !ok || obs.Price == 0 || now-obs.Timestamp > maxAge {
			n.mu.RUnlock()
			return V3CosignResponse{}, fmt.Errorf("%w: %s", ErrV3StaleLocal, item.FeedName)
		}
		dec := item.Decimals
		if dec == 0 {
			dec = n.cfg.Decimals
		}
		if dec != n.cfg.Decimals {
			n.mu.RUnlock()
			return V3CosignResponse{}, fmt.Errorf("%w: %s decimals %d != %d", ErrV3InvalidReq, item.FeedName, dec, n.cfg.Decimals)
		}
		dev := calcDeviationBps(obs.Price, item.Price)
		if dev > tolBps {
			n.mu.RUnlock()
			return V3CosignResponse{}, fmt.Errorf("%w: %s dev=%d bps > tol=%d bps", ErrV3Deviation, item.FeedName, dev, tolBps)
		}
		leaves[i] = protocol.FeedLeaf{
			FeedID:   item.FeedID,
			Price:    item.Price,
			Decimals: dec,
			Flags:    item.Flags,
		}
	}
	n.mu.RUnlock()

	root, err := protocol.ComputeFeedsMerkleRoot(leaves)
	if err != nil {
		return V3CosignResponse{}, fmt.Errorf("%w: %v", ErrV3InvalidReq, err)
	}

	digest := protocol.ReportSigningDigest(req.ChainID, req.RealmPath, req.CommitteeEpoch, req.Timestamp, root)
	sig := ed25519.Sign(n.cfg.PrivateKey, digest[:])

	return V3CosignResponse{
		PubKeyHex:      n.PublicKeyHex(),
		MerkleRootHex:  hex.EncodeToString(root[:]),
		SignatureHex:   hex.EncodeToString(sig),
		CommitteeEpoch: req.CommitteeEpoch,
		Timestamp:      req.Timestamp,
		FeedsCount:     len(leaves),
	}, nil
}

func (n *Node) handleV3Cosign(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeV3ErrorJSON(w, http.StatusMethodNotAllowed, "method not allowed")
		return
	}

	if tok := n.cosignAuthToken(); tok != "" {
		auth := strings.TrimSpace(r.Header.Get("Authorization"))
		const prefix = "Bearer "
		if !strings.HasPrefix(auth, prefix) {
			writeV3ErrorJSON(w, http.StatusUnauthorized, ErrV3Unauthorized.Error())
			return
		}
		got := strings.TrimSpace(auth[len(prefix):])
		if subtle.ConstantTimeCompare([]byte(got), []byte(tok)) != 1 {
			writeV3ErrorJSON(w, http.StatusUnauthorized, ErrV3Unauthorized.Error())
			return
		}
	}

	body, err := io.ReadAll(io.LimitReader(r.Body, 1<<20))
	if err != nil {
		writeV3ErrorJSON(w, http.StatusBadRequest, "failed to read body")
		return
	}
	var req V3CosignRequest
	if err := json.Unmarshal(body, &req); err != nil {
		writeV3ErrorJSON(w, http.StatusBadRequest, "invalid json request")
		return
	}

	resp, err := n.CosignV3(req)
	if err != nil {
		status := http.StatusUnprocessableEntity
		if errors.Is(err, ErrV3InvalidReq) {
			status = http.StatusBadRequest
		}
		writeV3ErrorJSON(w, status, err.Error())
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(resp)
}

func writeV3ErrorJSON(w http.ResponseWriter, status int, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

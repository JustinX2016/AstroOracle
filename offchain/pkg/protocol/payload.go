package protocol

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"math/bits"
	"strconv"
	"strings"
)

const (
	// DomainV1 is the canonical domain separation prefix for AstroOracle v1 payloads.
	DomainV1 = "ASTRO_ORACLE_V1"

	// DefaultDecimals is the standard fixed-point precision (1e8) for USD feeds.
	DefaultDecimals uint8 = 8

	MaxObservationsPerFeed = 64
	MaxFeedsPerBatch       = 32
)

var (
	ErrInvalidObservation = errors.New("invalid signed observation")
	ErrInvalidPackedData  = errors.New("invalid packed observation data")
)

// Observation represents an unsigned price observation produced by a single signer.
type Observation struct {
	FeedID    string `json:"feed_id"`
	Price     uint64 `json:"price"`
	Decimals  uint8  `json:"decimals"`
	Timestamp int64  `json:"timestamp"`
}

// SignedObservation is an observation paired with the signer's Ed25519 public key and signature.
type SignedObservation struct {
	Price        uint64 `json:"price"`
	Timestamp    int64  `json:"timestamp"`
	PubKeyHex    string `json:"pub_key_hex"`
	SignatureHex string `json:"signature_hex"`
}

// BatchFeedUpdate groups observations for one feed inside a multi-feed batch.
type BatchFeedUpdate struct {
	FeedID       string              `json:"feed_id"`
	Observations []SignedObservation `json:"observations"`
}

// EncodeSigningPayload encodes the canonical binary payload matching gno/p/astrooracle/types byte-for-byte.
func EncodeSigningPayload(chainID, realmPath, feedID string, price uint64, decimals uint8, timestamp int64) []byte {
	totalLen := len(DomainV1) + 2 + len(chainID) + 2 + len(realmPath) + 2 + len(feedID) + 8 + 1 + 8
	buf := make([]byte, 0, totalLen)
	buf = append(buf, DomainV1...)
	buf = appendLenPrefixed(buf, chainID)
	buf = appendLenPrefixed(buf, realmPath)
	buf = appendLenPrefixed(buf, feedID)

	var num [8]byte
	binary.BigEndian.PutUint64(num[:], price)
	buf = append(buf, num[:]...)
	buf = append(buf, decimals)
	binary.BigEndian.PutUint64(num[:], uint64(timestamp))
	buf = append(buf, num[:]...)
	return buf
}

func appendLenPrefixed(dst []byte, s string) []byte {
	var lenBuf [2]byte
	binary.BigEndian.PutUint16(lenBuf[:], uint16(len(s)))
	dst = append(dst, lenBuf[:]...)
	return append(dst, s...)
}

// SigningDigest returns the SHA-256 digest of the canonical signing payload.
func SigningDigest(chainID, realmPath, feedID string, price uint64, decimals uint8, timestamp int64) [32]byte {
	payload := EncodeSigningPayload(chainID, realmPath, feedID, price, decimals, timestamp)
	return sha256.Sum256(payload)
}

// SignObservation signs a price observation using the signer's Ed25519 private key.
func SignObservation(
	priv ed25519.PrivateKey,
	chainID, realmPath, feedID string,
	price uint64,
	decimals uint8,
	timestamp int64,
) (SignedObservation, error) {
	if len(priv) != ed25519.PrivateKeySize {
		return SignedObservation{}, fmt.Errorf("invalid ed25519 private key size: %d", len(priv))
	}
	if price == 0 || timestamp <= 0 || feedID == "" || chainID == "" || realmPath == "" {
		return SignedObservation{}, ErrInvalidObservation
	}

	digest := SigningDigest(chainID, realmPath, feedID, price, decimals, timestamp)
	sig := ed25519.Sign(priv, digest[:])
	pub := priv.Public().(ed25519.PublicKey)

	return SignedObservation{
		Price:        price,
		Timestamp:    timestamp,
		PubKeyHex:    hex.EncodeToString(pub),
		SignatureHex: hex.EncodeToString(sig),
	}, nil
}

// VerifyObservation checks the Ed25519 signature of a SignedObservation against the canonical digest.
func VerifyObservation(chainID, realmPath, feedID string, decimals uint8, obs SignedObservation) bool {
	if obs.Price == 0 || obs.Timestamp <= 0 {
		return false
	}
	pubBytes, err := hex.DecodeString(NormalizeHex(obs.PubKeyHex))
	if err != nil || len(pubBytes) != ed25519.PublicKeySize {
		return false
	}
	sigBytes, err := hex.DecodeString(NormalizeHex(obs.SignatureHex))
	if err != nil || len(sigBytes) != ed25519.SignatureSize {
		return false
	}
	digest := SigningDigest(chainID, realmPath, feedID, obs.Price, decimals, obs.Timestamp)
	return ed25519.Verify(pubBytes, digest[:], sigBytes)
}

// NormalizeHex lowercases hex and strips an optional 0x prefix.
func NormalizeHex(s string) string {
	s = strings.TrimSpace(strings.ToLower(s))
	return strings.TrimPrefix(s, "0x")
}

// PackObservations serializes observations as "price,timestamp,pubKeyHex,sigHex;...".
func PackObservations(obs []SignedObservation) (string, error) {
	if len(obs) == 0 {
		return "", ErrInvalidPackedData
	}
	parts := make([]string, len(obs))
	for i, o := range obs {
		pub := NormalizeHex(o.PubKeyHex)
		sig := NormalizeHex(o.SignatureHex)
		if o.Price == 0 || o.Timestamp <= 0 || len(pub) != ed25519.PublicKeySize*2 || len(sig) != ed25519.SignatureSize*2 {
			return "", ErrInvalidObservation
		}
		parts[i] = fmt.Sprintf("%d,%d,%s,%s", o.Price, o.Timestamp, pub, sig)
	}
	return strings.Join(parts, ";"), nil
}

// ParsePackedObservations decodes a semicolon-delimited observation list.
func ParsePackedObservations(packed string) ([]SignedObservation, error) {
	packed = strings.TrimSpace(packed)
	if packed == "" {
		return nil, ErrInvalidPackedData
	}
	items := strings.Split(packed, ";")
	if len(items) > MaxObservationsPerFeed {
		return nil, ErrInvalidPackedData
	}
	out := make([]SignedObservation, 0, len(items))
	for _, item := range items {
		item = strings.TrimSpace(item)
		if item == "" {
			return nil, ErrInvalidPackedData
		}
		fields := strings.Split(item, ",")
		if len(fields) != 4 {
			return nil, ErrInvalidPackedData
		}
		price, err := strconv.ParseUint(strings.TrimSpace(fields[0]), 10, 64)
		if err != nil || price == 0 {
			return nil, ErrInvalidPackedData
		}
		ts, err := strconv.ParseInt(strings.TrimSpace(fields[1]), 10, 64)
		if err != nil || ts <= 0 {
			return nil, ErrInvalidPackedData
		}
		pub := NormalizeHex(fields[2])
		sig := NormalizeHex(fields[3])
		if len(pub) != ed25519.PublicKeySize*2 || len(sig) != ed25519.SignatureSize*2 || !isLowerHex(pub) || !isLowerHex(sig) {
			return nil, ErrInvalidPackedData
		}
		out = append(out, SignedObservation{
			Price:        price,
			Timestamp:    ts,
			PubKeyHex:    pub,
			SignatureHex: sig,
		})
	}
	return out, nil
}

// PackBatch serializes multi-feed updates as newline-separated "feedID|packedObs" lines.
func PackBatch(updates []BatchFeedUpdate) (string, error) {
	if len(updates) == 0 {
		return "", ErrInvalidPackedData
	}
	lines := make([]string, len(updates))
	for i, u := range updates {
		if u.FeedID == "" || strings.ContainsAny(u.FeedID, "|\n") {
			return "", ErrInvalidPackedData
		}
		packedObs, err := PackObservations(u.Observations)
		if err != nil {
			return "", err
		}
		lines[i] = u.FeedID + "|" + packedObs
	}
	return strings.Join(lines, "\n"), nil
}

// ParsePackedBatch decodes newline-separated "feedID|packedObs" records.
func ParsePackedBatch(packed string) ([]BatchFeedUpdate, error) {
	packed = strings.TrimSpace(packed)
	if packed == "" {
		return nil, ErrInvalidPackedData
	}
	lines := strings.Split(packed, "\n")
	if len(lines) > MaxFeedsPerBatch {
		return nil, ErrInvalidPackedData
	}
	out := make([]BatchFeedUpdate, 0, len(lines))
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		idx := strings.IndexByte(line, '|')
		if idx <= 0 || idx >= len(line)-1 {
			return nil, ErrInvalidPackedData
		}
		feedID := strings.TrimSpace(line[:idx])
		obs, err := ParsePackedObservations(line[idx+1:])
		if err != nil {
			return nil, err
		}
		out = append(out, BatchFeedUpdate{
			FeedID:       feedID,
			Observations: obs,
		})
	}
	if len(out) == 0 {
		return nil, ErrInvalidPackedData
	}
	return out, nil
}

func isLowerHex(s string) bool {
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

// MulDiv64 computes floor(a * b / d) without 64-bit intermediate overflow.
func MulDiv64(a, b, d uint64) (uint64, bool) {
	if d == 0 {
		return 0, false
	}
	hi, lo := bits.Mul64(a, b)
	if hi >= d {
		return ^uint64(0), false
	}
	q, _ := bits.Div64(hi, lo, d)
	return q, true
}

// DeviationBps computes abs(newPrice - oldPrice) * 10000 / oldPrice using overflow-safe 128-bit math.
func DeviationBps(oldPrice, newPrice uint64) uint64 {
	if oldPrice == 0 || oldPrice == newPrice {
		return 0
	}
	var diff uint64
	if newPrice >= oldPrice {
		diff = newPrice - oldPrice
	} else {
		diff = oldPrice - newPrice
	}
	res, ok := MulDiv64(diff, 10000, oldPrice)
	if !ok {
		return ^uint64(0)
	}
	return res
}

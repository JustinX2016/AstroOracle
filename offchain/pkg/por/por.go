package por

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"strconv"
	"strings"
)

const PoRDomainV1 = "ASTRO_POR_V1"

type SignedPoRAttestation struct {
	ReservesScaled    uint64 `json:"reserves_scaled"`
	LiabilitiesScaled uint64 `json:"liabilities_scaled"`
	NavScaled         uint64 `json:"nav_scaled"`
	Timestamp         int64  `json:"timestamp"`
	PubKeyHex         string `json:"pub_key_hex"`
	SignatureHex      string `json:"signature_hex"`
}

func appendLenPrefixed(dst []byte, s string) []byte {
	var lenBuf [2]byte
	binary.BigEndian.PutUint16(lenBuf[:], uint16(len(s)))
	dst = append(dst, lenBuf[:]...)
	return append(dst, s...)
}

// EncodePoRPayload builds the canonical binary payload matching r/astrooracle/por.
func EncodePoRPayload(
	chainID, realmPath, reserveID string,
	reservesScaled, liabilitiesScaled, navScaled uint64,
	timestamp int64,
) []byte {
	totalLen := len(PoRDomainV1) + 2 + len(chainID) + 2 + len(realmPath) + 2 + len(reserveID) + 32
	buf := make([]byte, 0, totalLen)
	buf = append(buf, PoRDomainV1...)
	buf = appendLenPrefixed(buf, chainID)
	buf = appendLenPrefixed(buf, realmPath)
	buf = appendLenPrefixed(buf, reserveID)

	var num [8]byte
	binary.BigEndian.PutUint64(num[:], reservesScaled)
	buf = append(buf, num[:]...)
	binary.BigEndian.PutUint64(num[:], liabilitiesScaled)
	buf = append(buf, num[:]...)
	binary.BigEndian.PutUint64(num[:], navScaled)
	buf = append(buf, num[:]...)
	binary.BigEndian.PutUint64(num[:], uint64(timestamp))
	buf = append(buf, num[:]...)
	return buf
}

// SigningDigest returns SHA-256 over the canonical PoR payload.
func SigningDigest(
	chainID, realmPath, reserveID string,
	reservesScaled, liabilitiesScaled, navScaled uint64,
	timestamp int64,
) [32]byte {
	return sha256.Sum256(EncodePoRPayload(chainID, realmPath, reserveID, reservesScaled, liabilitiesScaled, navScaled, timestamp))
}

// SignReserveAttestation signs a reserve snapshot with an Ed25519 private key.
func SignReserveAttestation(
	priv ed25519.PrivateKey,
	chainID, realmPath, reserveID string,
	reservesScaled, liabilitiesScaled, navScaled uint64,
	timestamp int64,
) SignedPoRAttestation {
	digest := SigningDigest(chainID, realmPath, reserveID, reservesScaled, liabilitiesScaled, navScaled, timestamp)
	sig := ed25519.Sign(priv, digest[:])
	pub := priv.Public().(ed25519.PublicKey)
	return SignedPoRAttestation{
		ReservesScaled:    reservesScaled,
		LiabilitiesScaled: liabilitiesScaled,
		NavScaled:         navScaled,
		Timestamp:         timestamp,
		PubKeyHex:         strings.ToLower(hex.EncodeToString(pub)),
		SignatureHex:      strings.ToLower(hex.EncodeToString(sig)),
	}
}

// PackReserveAttestations encodes signed reserve records for por.UpdateReservePacked.
func PackReserveAttestations(items []SignedPoRAttestation) string {
	parts := make([]string, 0, len(items))
	for _, it := range items {
		parts = append(parts, fmt.Sprintf(
			"%d|%d|%d|%d|%s|%s",
			it.ReservesScaled,
			it.LiabilitiesScaled,
			it.NavScaled,
			it.Timestamp,
			strings.ToLower(strings.TrimPrefix(it.PubKeyHex, "0x")),
			strings.ToLower(strings.TrimPrefix(it.SignatureHex, "0x")),
		))
	}
	return strings.Join(parts, ";")
}

// ParsePackedReserveAttestations decodes semicolon-separated PoR packed strings.
func ParsePackedReserveAttestations(packed string) ([]SignedPoRAttestation, error) {
	packed = strings.TrimSpace(packed)
	if packed == "" {
		return nil, errors.New("empty packed attestations")
	}
	items := strings.Split(packed, ";")
	out := make([]SignedPoRAttestation, 0, len(items))
	for _, raw := range items {
		fields := strings.Split(strings.TrimSpace(raw), "|")
		if len(fields) != 6 {
			return nil, errors.New("expected 6 pipe-separated fields")
		}
		resAmt, err := strconv.ParseUint(fields[0], 10, 64)
		if err != nil {
			return nil, err
		}
		liabAmt, err := strconv.ParseUint(fields[1], 10, 64)
		if err != nil {
			return nil, err
		}
		navAmt, err := strconv.ParseUint(fields[2], 10, 64)
		if err != nil {
			return nil, err
		}
		ts, err := strconv.ParseInt(fields[3], 10, 64)
		if err != nil || ts <= 0 {
			return nil, errors.New("invalid timestamp")
		}
		out = append(out, SignedPoRAttestation{
			ReservesScaled:    resAmt,
			LiabilitiesScaled: liabAmt,
			NavScaled:         navAmt,
			Timestamp:         ts,
			PubKeyHex:         fields[4],
			SignatureHex:      fields[5],
		})
	}
	return out, nil
}

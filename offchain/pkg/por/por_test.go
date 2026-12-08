package por

import (
	"bytes"
	"crypto/ed25519"
	"encoding/hex"
	"testing"
)

func TestPoRSigningAndPackingRoundtrip(t *testing.T) {
	seed, _ := hex.DecodeString("0101010101010101010101010101010101010101010101010101010101010101")
	priv := ed25519.NewKeyFromSeed(seed)
	att := SignReserveAttestation(
		priv,
		"dev",
		"gno.land/r/astrooracle/por",
		"stGNOT/GNOT",
		10150000000,
		10000000000,
		100000000,
		1700000600,
	)

	digest := SigningDigest("dev", "gno.land/r/astrooracle/por", "stGNOT/GNOT", 10150000000, 10000000000, 100000000, 1700000600)
	sigBytes, _ := hex.DecodeString(att.SignatureHex)
	pub := priv.Public().(ed25519.PublicKey)
	if !ed25519.Verify(pub, digest[:], sigBytes) {
		t.Fatal("signature did not verify against PoR digest")
	}

	packed := PackReserveAttestations([]SignedPoRAttestation{att})
	parsed, err := ParsePackedReserveAttestations(packed)
	if err != nil {
		t.Fatalf("parse failed: %v", err)
	}
	if len(parsed) != 1 || !bytes.Equal([]byte(parsed[0].SignatureHex), []byte(att.SignatureHex)) {
		t.Fatalf("unexpected parsed attestation: %+v", parsed)
	}
}

package protocol

import (
	"crypto/ed25519"
	"encoding/hex"
	"testing"
)

func testSignerKey(seedStr string) ed25519.PrivateKey {
	if len(seedStr) != ed25519.SeedSize {
		panic("seed must be 32 bytes")
	}
	return ed25519.NewKeyFromSeed([]byte(seedStr))
}

func TestSignVerifyAndPackRoundTrip(t *testing.T) {
	const (
		chainID   = "dev"
		realmPath = "gno.land/r/astrooracle/oracle"
		feedID    = "GNOT/USD"
		decimals  = uint8(8)
		ts        = int64(1700000100)
	)

	seeds := []string{
		"astrooracle-test-signer-00000001",
		"astrooracle-test-signer-00000002",
		"astrooracle-test-signer-00000003",
		"astrooracle-test-signer-00000004",
		"astrooracle-test-signer-00000005",
	}
	prices := []uint64{150000000, 151000000, 152000000, 150500000, 999000000}

	obs := make([]SignedObservation, len(seeds))
	for i, s := range seeds {
		priv := testSignerKey(s)
		signed, err := SignObservation(priv, chainID, realmPath, feedID, prices[i], decimals, ts+int64(i))
		if err != nil {
			t.Fatalf("SignObservation(%d) error = %v", i, err)
		}
		if !VerifyObservation(chainID, realmPath, feedID, decimals, signed) {
			t.Fatalf("VerifyObservation(%d) returned false", i)
		}
		if VerifyObservation("gnoland-1", realmPath, feedID, decimals, signed) {
			t.Fatalf("VerifyObservation(%d) should fail for different chainID", i)
		}
		if VerifyObservation(chainID, "gno.land/r/other/oracle", feedID, decimals, signed) {
			t.Fatalf("VerifyObservation(%d) should fail for different realmPath", i)
		}
		obs[i] = signed
	}

	packed, err := PackObservations(obs)
	if err != nil {
		t.Fatalf("PackObservations error = %v", err)
	}
	parsed, err := ParsePackedObservations(packed)
	if err != nil {
		t.Fatalf("ParsePackedObservations error = %v", err)
	}
	if len(parsed) != len(obs) {
		t.Fatalf("parsed len = %d, want %d", len(parsed), len(obs))
	}
	for i := range parsed {
		if parsed[i] != obs[i] {
			t.Fatalf("parsed[%d] = %+v, want %+v", i, parsed[i], obs[i])
		}
	}

	batchStr, err := PackBatch([]BatchFeedUpdate{
		{FeedID: "GNOT/USD", Observations: obs[:3]},
		{FeedID: "BTC/USD", Observations: obs[:3]},
	})
	if err != nil {
		t.Fatalf("PackBatch error = %v", err)
	}
	batchParsed, err := ParsePackedBatch(batchStr)
	if err != nil {
		t.Fatalf("ParsePackedBatch error = %v", err)
	}
	if len(batchParsed) != 2 || batchParsed[0].FeedID != "GNOT/USD" || batchParsed[1].FeedID != "BTC/USD" {
		t.Fatalf("unexpected batch parsed: %+v", batchParsed)
	}
}

func TestGenerateDeterministicGnoVectors(t *testing.T) {
	const (
		chainID   = "dev"
		realmPath = "gno.land/r/astrooracle/oracle"
	)

	seeds := []string{
		"astrooracle-test-signer-00000001",
		"astrooracle-test-signer-00000002",
		"astrooracle-test-signer-00000003",
		"astrooracle-test-signer-00000004",
		"astrooracle-test-signer-00000005",
	}

	digest := SigningDigest(chainID, realmPath, "GNOT/USD", 150000000, 8, 1700000100)
	t.Logf("DIGEST_GNOT_150_T100=%s", hex.EncodeToString(digest[:]))

	for i, s := range seeds {
		priv := testSignerKey(s)
		pub := priv.Public().(ed25519.PublicKey)
		t.Logf("SIGNER_%d_PUB=%s", i+1, hex.EncodeToString(pub))
	}

	// Vector set 1: GNOT/USD round 1 at ts=1700000100..1700000104 (median = 151000000)
	gnotPrices := []uint64{150000000, 151000000, 152000000, 150500000, 500000000}
	for i := 0; i < 5; i++ {
		obs, err := SignObservation(testSignerKey(seeds[i]), chainID, realmPath, "GNOT/USD", gnotPrices[i], 8, 1700000100+int64(i))
		if err != nil {
			t.Fatal(err)
		}
		t.Logf("V1_GNOT_S%d=%d,%d,%s,%s", i+1, obs.Price, obs.Timestamp, obs.PubKeyHex, obs.SignatureHex)
	}

	// Vector set 2: GNOT/USD round 2 at ts=1700000200 (price=153000000, +1.32% within circuit breaker)
	for i := 0; i < 3; i++ {
		obs, err := SignObservation(testSignerKey(seeds[i]), chainID, realmPath, "GNOT/USD", 153000000+uint64(i)*100000, 8, 1700000200+int64(i))
		if err != nil {
			t.Fatal(err)
		}
		t.Logf("V2_GNOT_S%d=%d,%d,%s,%s", i+1, obs.Price, obs.Timestamp, obs.PubKeyHex, obs.SignatureHex)
	}

	// Vector set 3: GNOT/USD extreme jump at ts=1700000300 (price=300000000, triggers circuit breaker)
	for i := 0; i < 3; i++ {
		obs, err := SignObservation(testSignerKey(seeds[i]), chainID, realmPath, "GNOT/USD", 300000000, 8, 1700000300+int64(i))
		if err != nil {
			t.Fatal(err)
		}
		t.Logf("V3_GNOT_JUMP_S%d=%d,%d,%s,%s", i+1, obs.Price, obs.Timestamp, obs.PubKeyHex, obs.SignatureHex)
	}

	// Vector set 4: BTC/USD at ts=1700000150 (price=9500000000000)
	for i := 0; i < 3; i++ {
		obs, err := SignObservation(testSignerKey(seeds[i]), chainID, realmPath, "BTC/USD", 9500000000000+uint64(i)*100000000, 8, 1700000150+int64(i))
		if err != nil {
			t.Fatal(err)
		}
		t.Logf("V4_BTC_S%d=%d,%d,%s,%s", i+1, obs.Price, obs.Timestamp, obs.PubKeyHex, obs.SignatureHex)
	}
}

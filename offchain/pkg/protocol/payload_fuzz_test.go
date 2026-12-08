package protocol

import (
	"math/big"
	"math/bits"
	"testing"
)

func FuzzParsePackedObservations(f *testing.F) {
	pub := "201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b"
	sig := "e1f698d2fdbe2b07b14f4522be3308b8448c61404219078652cc8df99aaba41af9eddfc0f32430bf24ef9370cd97cc4575f09ef21554c916358a8ee5fffdbc01"
	f.Add("150000000,1700000100," + pub + "," + sig)
	f.Add("")
	f.Add("0,1700000100," + pub + "," + sig)
	f.Add("150000000,-1," + pub + "," + sig)
	f.Add("bad;1,2,zzzz,yyyy")

	f.Fuzz(func(t *testing.T, input string) {
		obs, err := ParsePackedObservations(input)
		if err != nil {
			return
		}
		if len(obs) == 0 {
			t.Fatal("accepted empty observations without error")
		}
		repacked, err := PackObservations(obs)
		if err != nil {
			t.Fatalf("PackObservations rejected parsed output: %v", err)
		}
		obs2, err := ParsePackedObservations(repacked)
		if err != nil || len(obs2) != len(obs) {
			t.Fatalf("roundtrip mismatch: len1=%d len2=%d err=%v", len(obs), len(obs2), err)
		}
		for i := range obs {
			if obs[i] != obs2[i] {
				t.Fatalf("observation %d mismatch after roundtrip: %+v vs %+v", i, obs[i], obs2[i])
			}
		}
	})
}

func FuzzParsePackedBatch(f *testing.F) {
	pub := "201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b"
	sig := "e1f698d2fdbe2b07b14f4522be3308b8448c61404219078652cc8df99aaba41af9eddfc0f32430bf24ef9370cd97cc4575f09ef21554c916358a8ee5fffdbc01"
	f.Add("GNOT/USD|150000000,1700000100," + pub + "," + sig + "\nBTC/USD|9500000000000,1700000101," + pub + "," + sig)
	f.Add("|bad")
	f.Add("GNOT/USD|")

	f.Fuzz(func(t *testing.T, input string) {
		batch, err := ParsePackedBatch(input)
		if err != nil {
			return
		}
		if len(batch) == 0 {
			t.Fatal("accepted empty batch without error")
		}
		repacked, err := PackBatch(batch)
		if err != nil {
			t.Fatalf("PackBatch failed on parsed batch: %v", err)
		}
		batch2, err := ParsePackedBatch(repacked)
		if err != nil || len(batch2) != len(batch) {
			t.Fatalf("batch roundtrip failed: len1=%d len2=%d err=%v", len(batch), len(batch2), err)
		}
	})
}

func FuzzEncodeSigningPayloadAndDigest(f *testing.F) {
	f.Add("onyx-1", "gno.land/r/g1abc/astrooracle/oracle", "GNOT/USD", uint64(3782500), uint8(8), int64(1796691728))
	f.Add("", "", "", uint64(0), uint8(0), int64(-1))

	f.Fuzz(func(t *testing.T, chainID, realmPath, feedID string, price uint64, decimals uint8, ts int64) {
		if len(chainID) > 65535 || len(realmPath) > 65535 || len(feedID) > 65535 {
			return
		}
		d1 := SigningDigest(chainID, realmPath, feedID, price, decimals, ts)
		d2 := SigningDigest(chainID, realmPath, feedID, price, decimals, ts)
		if d1 != d2 {
			t.Fatal("non-deterministic signing digest")
		}
	})
}

func deviationBpsU128Exact(oldPrice, newPrice uint64) uint64 {
	if oldPrice == 0 {
		return 0
	}
	var diff uint64
	if newPrice >= oldPrice {
		diff = newPrice - oldPrice
	} else {
		diff = oldPrice - newPrice
	}
	if diff == 0 {
		return 0
	}
	hi, lo := bits.Mul64(diff, 10000)
	if hi >= oldPrice {
		return ^uint64(0)
	}
	q, _ := bits.Div64(hi, lo, oldPrice)
	return q
}

func FuzzDeviationBpsU128(f *testing.F) {
	f.Add(uint64(100), uint64(105))
	f.Add(^uint64(0), uint64(1))
	f.Add(uint64(1), ^uint64(0))
	f.Add(uint64(0), uint64(500))

	maxU64 := new(big.Int).SetUint64(^uint64(0))
	tenK := big.NewInt(10000)

	f.Fuzz(func(t *testing.T, oldPrice, newPrice uint64) {
		got := deviationBpsU128Exact(oldPrice, newPrice)
		if oldPrice == 0 {
			if got != 0 {
				t.Fatalf("oldPrice=0 returned %d", got)
			}
			return
		}
		var diff uint64
		if newPrice >= oldPrice {
			diff = newPrice - oldPrice
		} else {
			diff = oldPrice - newPrice
		}
		num := new(big.Int).Mul(new(big.Int).SetUint64(diff), tenK)
		wantBig := new(big.Int).Div(num, new(big.Int).SetUint64(oldPrice))
		if wantBig.Cmp(maxU64) >= 0 {
			if got != ^uint64(0) {
				t.Fatalf("expected saturated MaxUint64, got %d", got)
			}
			return
		}
		if got != wantBig.Uint64() {
			t.Fatalf("U128 DeviationBps(%d, %d) = %d, big.Int want %d", oldPrice, newPrice, got, wantBig.Uint64())
		}
	})
}

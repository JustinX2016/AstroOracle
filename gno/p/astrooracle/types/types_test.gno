package types

import (
	"encoding/hex"
	"strings"
	"testing"
)

func TestSigningDigestMatchesGoVector(t *testing.T) {
	digest := SigningDigest("dev", "gno.land/r/astrooracle/oracle", "GNOT/USD", 150000000, 8, 1700000100)
	got := hex.EncodeToString(digest[:])
	want := "bc87f9ba1416c24b78cb91f71f8cba4d843ee25b70cc480fcd71d8aa43e66046"
	if got != want {
		t.Fatalf("digest = %s, want %s", got, want)
	}
}

func TestU128AndMulDiv64(t *testing.T) {
	// (1<<63) * 4 / 2 == 1<<64 (overflows uint64) -> ok == false
	_, ok := MulDiv64(uint64(1)<<63, 4, 2)
	if ok {
		t.Fatalf("expected overflow for (1<<63)*4/2")
	}

	// (1<<63) * 2 / 4 == 1<<62 (fits in uint64)
	q, ok := MulDiv64(uint64(1)<<63, 2, 4)
	if !ok || q != (uint64(1)<<62) {
		t.Fatalf("MulDiv64 = (%d, %v), want (%d, true)", q, ok, uint64(1)<<62)
	}

	sum, overflow := Mul64(^uint64(0), 2).Add(Mul64(10, 3))
	if overflow {
		t.Fatalf("unexpected U128 add overflow")
	}
	divQ, rem := sum.Div64(5)
	// ((2^64-1)*2 + 30) = 2^65 + 28; (2^65 + 28) / 5
	// 2^65 + 28 = 36893488147419103260; /5 = 7378697629483820652, rem = 0
	if divQ.Hi != 0 || divQ.Lo != 7378697629483820652 || rem != 0 {
		t.Fatalf("Div64 = (%+v, %d), want ({0 7378697629483820652}, 0)", divQ, rem)
	}
}

func TestDeviationBpsOverflowSafe(t *testing.T) {
	if got := DeviationBps(100_00000000, 105_00000000); got != 500 {
		t.Fatalf("got %d, want 500", got)
	}
	if got := DeviationBps(100_00000000, 90_00000000); got != 1000 {
		t.Fatalf("got %d, want 1000", got)
	}
	if got := DeviationBps(0, 100); got != 0 {
		t.Fatalf("got %d, want 0", got)
	}
	// Large values where diff * 10000 exceeds MaxUint64
	if got := DeviationBps(10_000_000_000_000_000_000, 11_000_000_000_000_000_000); got != 1000 {
		t.Fatalf("large DeviationBps = %d, want 1000", got)
	}
}

func TestFormatFixed(t *testing.T) {
	cases := []struct {
		price uint64
		dec   uint8
		want  string
	}{
		{9500012345678, 8, "95000.12345678"},
		{150000000, 8, "1.50000000"},
		{500, 8, "0.00000500"},
		{42, 0, "42"},
	}
	for _, tc := range cases {
		if got := FormatFixed(tc.price, tc.dec); got != tc.want {
			t.Fatalf("FormatFixed(%d, %d) = %q, want %q", tc.price, tc.dec, got, tc.want)
		}
	}
}

func TestParsePackedObservationsAndBatch(t *testing.T) {
	pub := "201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b"
	sig := "e1f698d2fdbe2b07b14f4522be3308b8448c61404219078652cc8df99aaba41af9eddfc0f32430bf24ef9370cd97cc4575f09ef21554c916358a8ee5fffdbc01"
	packed := "150000000,1700000100,0x" + pub + "," + sig

	obs, err := ParsePackedObservations(packed)
	if err != nil {
		t.Fatalf("ParsePackedObservations error = %v", err)
	}
	if len(obs) != 1 || obs[0].Price != 150000000 || obs[0].Timestamp != 1700000100 || obs[0].PubKeyHex != pub || obs[0].SignatureHex != sig {
		t.Fatalf("unexpected obs: %+v", obs)
	}

	batch, err := ParsePackedBatch("GNOT/USD|" + packed + "\nBTC/USD|" + packed)
	if err != nil {
		t.Fatalf("ParsePackedBatch error = %v", err)
	}
	if len(batch) != 2 || batch[0].FeedID != "GNOT/USD" || batch[1].FeedID != "BTC/USD" {
		t.Fatalf("unexpected batch: %+v", batch)
	}

	if _, err = ParsePackedObservations("bad,data"); err == nil || !strings.Contains(err.Error(), ErrInvalidPackedData.Error()) {
		t.Fatalf("expected ErrInvalidPackedData, got %v", err)
	}
	if _, err = ParsePackedBatch("missingpipe"); err == nil || !strings.Contains(err.Error(), ErrInvalidPackedData.Error()) {
		t.Fatalf("expected ErrInvalidPackedData, got %v", err)
	}
}

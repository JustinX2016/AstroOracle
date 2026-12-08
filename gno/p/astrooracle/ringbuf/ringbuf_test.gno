package ringbuf

import (
	"testing"

	"gno.land/p/astrooracle/types"
)

func TestRingBufferWrapAround(t *testing.T) {
	rb := New(3)
	if rb.Capacity() != 3 || rb.Count() != 0 {
		t.Fatalf("unexpected initial cap/count: %d/%d", rb.Capacity(), rb.Count())
	}

	for i := uint64(1); i <= 5; i++ {
		rb.Push(types.PriceData{
			FeedID:    "GNOT/USD",
			Price:     i * 100,
			Decimals:  8,
			Timestamp: int64(1000 + i*10),
			RoundID:   i,
		})
	}

	if rb.Count() != 3 {
		t.Fatalf("Count() = %d, want 3", rb.Count())
	}
	latest, ok := rb.Latest()
	if !ok || latest.RoundID != 5 || latest.Price != 500 {
		t.Fatalf("Latest = (%+v, %v)", latest, ok)
	}

	// Round 1 & 2 evicted; Round 3..5 retained
	if _, ok := rb.GetByRound(2); ok {
		t.Fatalf("expected round 2 to be evicted")
	}

	r3, ok := rb.GetByRound(3)
	if !ok || r3.Price != 300 {
		t.Fatalf("GetByRound(3) = (%+v, %v)", r3, ok)
	}

	recent := rb.Recent(10)
	if len(recent) != 3 || recent[0].RoundID != 5 || recent[1].RoundID != 4 || recent[2].RoundID != 3 {
		t.Fatalf("unexpected Recent(): %+v", recent)
	}
}

func TestComputeTWAP(t *testing.T) {
	rb := New(16)
	// t=1000: price=100; t=1060: price=200; evaluate TWAP over 120s at now=1120 -> 60s@100 + 60s@200 = 150
	rb.Push(types.PriceData{FeedID: "GNOT/USD", Price: 100_00000000, Timestamp: 1000, RoundID: 1})
	rb.Push(types.PriceData{FeedID: "GNOT/USD", Price: 200_00000000, Timestamp: 1060, RoundID: 2})

	twap, err := rb.ComputeTWAP(120, 1120)
	if err != nil {
		t.Fatalf("ComputeTWAP(120) error = %v", err)
	}
	if twap != 150_00000000 {
		t.Fatalf("TWAP(120) = %d, want %d", twap, uint64(150_00000000))
	}

	// Partial window clamp: window 90s at now=1120 => [1030, 1120]: 30s@100 + 60s@200 = 166.66666666...
	twap2, err := rb.ComputeTWAP(90, 1120)
	if err != nil {
		t.Fatalf("ComputeTWAP(90) error = %v", err)
	}
	if twap2 != 166_66666666 {
		t.Fatalf("TWAP(90) = %d, want %d", twap2, uint64(166_66666666))
	}
}

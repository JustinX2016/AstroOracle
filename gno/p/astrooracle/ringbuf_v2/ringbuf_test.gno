package ringbuf_v2

import (
	"testing"

	"gno.land/p/astrooracle/types_v2"
)

func TestComputeTWAPWithCount(t *testing.T) {
	rb := New(4)
	if _, _, err := rb.ComputeTWAPWithCount(100, 1000); err != ErrNoData {
		t.Fatalf("expected ErrNoData, got %v", err)
	}
	rb.Push(types_v2.PriceData{RoundID: 1, Price: 100, Timestamp: 900})
	rb.Push(types_v2.PriceData{RoundID: 2, Price: 200, Timestamp: 950})

	avg, samples, err := rb.ComputeTWAPWithCount(100, 1000)
	if err != nil {
		t.Fatalf("ComputeTWAPWithCount err=%v", err)
	}
	if samples != 2 || avg != 150 {
		t.Fatalf("got avg=%d samples=%d, want avg=150 samples=2", avg, samples)
	}
}

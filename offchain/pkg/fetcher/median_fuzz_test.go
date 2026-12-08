package fetcher

import (
	"context"
	"errors"
	"math"
	"testing"
)

type fixedValSource struct {
	name string
	val  float64
}

func (f fixedValSource) Name() string { return f.name }
func (f fixedValSource) Fetch(_ context.Context, _ string) (float64, error) {
	if f.val <= 0 || math.IsNaN(f.val) || math.IsInf(f.val, 0) {
		return 0, errors.New("invalid mock price")
	}
	return f.val, nil
}

func FuzzTrimmedMedian(f *testing.F) {
	f.Add(100.0, 100.5, 101.0, 99.8, 250.0)
	f.Add(0.0378, 0.0379, 0.0377, 0.03785, 0.0380)
	f.Add(1.0, 1.0, 1.0, 1.0, 1.0)

	f.Fuzz(func(t *testing.T, a, b, c, d, e float64) {
		vals := []float64{a, b, c, d, e}
		sources := make([]PriceSource, 0, len(vals))
		var valid []float64
		for i, v := range vals {
			sources = append(sources, fixedValSource{name: string(rune('a' + i)), val: v})
			if v > 0 && !math.IsNaN(v) && !math.IsInf(v, 0) && v < 1e9 {
				valid = append(valid, v)
			}
		}

		mf := NewMultiFetcher(Config{Decimals: 8, MinSources: 2, MaxSpreadBps: 500, TrimOutliers: true}, sources...)
		res, err := mf.FetchMedian(context.Background(), "BTC/USD")
		if err != nil {
			return
		}
		if res == 0 {
			t.Fatal("returned 0 price without error")
		}
		if len(valid) >= 2 {
			minV, maxV := valid[0], valid[0]
			for _, v := range valid[1:] {
				if v < minV {
					minV = v
				}
				if v > maxV {
					maxV = v
				}
			}
			gotFloat := float64(res) / 1e8
			if gotFloat < minV*0.999 || gotFloat > maxV*1.001 {
				t.Fatalf("median %.8f outside [%v, %v]", gotFloat, minV, maxV)
			}
		}
	})
}

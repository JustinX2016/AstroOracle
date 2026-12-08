package fetcher

import (
	"context"
	"errors"
	"testing"
)

type errSource struct{ name string }

func (e errSource) Name() string                            { return e.name }
func (e errSource) Fetch(context.Context, string) (float64, error) { return 0, errors.New("timeout") }

func TestTrimmedMedianIgnoresOutliers(t *testing.T) {
	mf := NewMultiFetcher(
		DefaultConfig(),
		&StaticSource{SourceName: "s1", Prices: map[string]float64{"BTC/USD": 95000.00}},
		&StaticSource{SourceName: "s2", Prices: map[string]float64{"BTC/USD": 95050.00}},
		&StaticSource{SourceName: "s3", Prices: map[string]float64{"BTC/USD": 95100.00}},
		&StaticSource{SourceName: "s4", Prices: map[string]float64{"BTC/USD": 95020.00}},
		&StaticSource{SourceName: "spoof_high", Prices: map[string]float64{"BTC/USD": 950000.00}}, // trimmed
		&StaticSource{SourceName: "spoof_low", Prices: map[string]float64{"BTC/USD": 100.00}},     // trimmed
		errSource{name: "dead"},
	)

	got, err := mf.FetchMedian(context.Background(), "BTC/USD")
	if err != nil {
		t.Fatalf("FetchMedian error = %v", err)
	}
	// Remaining sorted: {95000, 95020, 95050, 95100} -> median avg(95020, 95050) = 95035.00
	want := uint64(95035_00000000)
	if got != want {
		t.Fatalf("FetchMedian = %d, want %d", got, want)
	}
}

func TestRejectsExcessSpreadAndInsufficientSources(t *testing.T) {
	mfSpread := NewMultiFetcher(
		Config{Decimals: 8, MinSources: 2, MaxSpreadBps: 100, TrimOutliers: false},
		&StaticSource{SourceName: "s1", Prices: map[string]float64{"ETH/USD": 3000}},
		&StaticSource{SourceName: "s2", Prices: map[string]float64{"ETH/USD": 3500}},
	)
	if _, err := mfSpread.FetchMedian(context.Background(), "ETH/USD"); !errors.Is(err, ErrOutlierSpread) {
		t.Fatalf("expected ErrOutlierSpread, got %v", err)
	}

	mfMin := NewMultiFetcher(
		Config{Decimals: 8, MinSources: 2, MaxSpreadBps: 300},
		&StaticSource{SourceName: "s1", Prices: map[string]float64{"ETH/USD": 3000}},
		errSource{name: "dead"},
	)
	if _, err := mfMin.FetchMedian(context.Background(), "ETH/USD"); !errors.Is(err, ErrNoHealthySources) {
		t.Fatalf("expected ErrNoHealthySources, got %v", err)
	}
}

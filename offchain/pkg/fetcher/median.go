package fetcher

import (
	"context"
	"errors"
	"fmt"
	"math"
	"sort"
	"sync"

	"github.com/astrooracle/offchain/pkg/protocol"
)

var (
	ErrNoHealthySources = errors.New("fetcher: insufficient healthy price sources")
	ErrOutlierSpread    = errors.New("fetcher: remaining sources spread exceeds threshold")
)

// PriceSource fetches a USD spot price (e.g., 95000.12) for a normalized feed ID like "BTC/USD".
type PriceSource interface {
	Name() string
	Fetch(ctx context.Context, feedID string) (float64, error)
}

// Config configures multi-source aggregation and outlier rejection.
type Config struct {
	Decimals       uint8
	MinSources     int
	MaxSpreadBps   uint64 // max (high - low) / median in bps after trimming; 0 disables check
	TrimOutliers   bool   // drops min and max when >= 4 sources succeed
}

// DefaultConfig returns sensible production defaults for 1e8 precision.
func DefaultConfig() Config {
	return Config{
		Decimals:     8,
		MinSources:   2,
		MaxSpreadBps: 300, // 3.00%
		TrimOutliers: true,
	}
}

// MultiFetcher concurrently queries multiple PriceSource instances and computes a trimmed median.
type MultiFetcher struct {
	sources []PriceSource
	cfg     Config
}

// NewMultiFetcher builds a MultiFetcher with the supplied sources and config.
func NewMultiFetcher(cfg Config, sources ...PriceSource) *MultiFetcher {
	if cfg.MinSources <= 0 {
		cfg.MinSources = 1
	}
	if cfg.Decimals == 0 {
		cfg.Decimals = 8
	}
	return &MultiFetcher{
		sources: sources,
		cfg:     cfg,
	}
}

// FetchMedian queries all sources concurrently and returns the trimmed median in fixed-point uint64.
func (m *MultiFetcher) FetchMedian(ctx context.Context, feedID string) (uint64, error) {
	if len(m.sources) < m.cfg.MinSources {
		return 0, fmt.Errorf("%w: configured %d < min %d", ErrNoHealthySources, len(m.sources), m.cfg.MinSources)
	}

	type result struct {
		source string
		price  uint64
		err    error
	}

	ch := make(chan result, len(m.sources))
	var wg sync.WaitGroup
	for _, src := range m.sources {
		wg.Add(1)
		go func(s PriceSource) {
			defer wg.Done()
			val, err := s.Fetch(ctx, feedID)
			if err != nil {
				ch <- result{source: s.Name(), err: err}
				return
			}
			scaled, err := scaleToFixed(val, m.cfg.Decimals)
			if err != nil {
				ch <- result{source: s.Name(), err: err}
				return
			}
			ch <- result{source: s.Name(), price: scaled}
		}(src)
	}
	wg.Wait()
	close(ch)

	values := make([]uint64, 0, len(m.sources))
	for r := range ch {
		if r.err == nil && r.price > 0 {
			values = append(values, r.price)
		}
	}

	if len(values) < m.cfg.MinSources {
		return 0, fmt.Errorf("%w: got %d healthy sources, need %d", ErrNoHealthySources, len(values), m.cfg.MinSources)
	}

	sort.Slice(values, func(i, j int) bool { return values[i] < values[j] })

	if m.cfg.TrimOutliers && len(values) >= 4 {
		values = values[1 : len(values)-1]
	}

	med := medianUint64(values)
	if m.cfg.MaxSpreadBps > 0 && len(values) >= 2 && med > 0 {
		spread := values[len(values)-1] - values[0]
		spreadBps, ok := protocol.MulDiv64(spread, 10000, med)
		if !ok {
			spreadBps = ^uint64(0)
		}
		if spreadBps > m.cfg.MaxSpreadBps {
			return 0, fmt.Errorf("%w: spread %d bps > max %d bps", ErrOutlierSpread, spreadBps, m.cfg.MaxSpreadBps)
		}
	}
	return med, nil
}

func scaleToFixed(val float64, decimals uint8) (uint64, error) {
	if math.IsNaN(val) || math.IsInf(val, 0) || val <= 0 {
		return 0, errors.New("invalid non-positive float price")
	}
	factor := math.Pow10(int(decimals))
	scaled := math.Round(val * factor)
	if scaled <= 0 || scaled >= float64(^uint64(0)) {
		return 0, errors.New("price out of uint64 range")
	}
	return uint64(scaled), nil
}

func medianUint64(sorted []uint64) uint64 {
	n := len(sorted)
	if n%2 == 1 {
		return sorted[n/2]
	}
	a, b := sorted[n/2-1], sorted[n/2]
	return a + (b-a)/2
}

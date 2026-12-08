package gnoswap_twap

import (
	"errors"
	"testing"
)

type mockPoolReader struct {
	ticks map[string]int32
	liqs  map[string]string
	errs  map[string]error
}

func (m *mockPoolReader) OracleConsult(poolPath string, secondsAgo uint32) (int32, string, error) {
	if err, ok := m.errs[poolPath]; ok && err != nil {
		return 0, "", err
	}
	t, ok := m.ticks[poolPath]
	if !ok {
		return 0, "", errors.New("pool not found")
	}
	return t, m.liqs[poolPath], nil
}

func assertNear(t *testing.T, got, want, tol uint64, label string) {
	t.Helper()
	var diff uint64
	if got >= want {
		diff = got - want
	} else {
		diff = want - got
	}
	if diff > tol {
		t.Fatalf("%s: got %d, want %d (+/- %d)", label, got, want, tol)
	}
}

func TestTickToPriceAccuracyAndBounds(t *testing.T) {
	// Tick 0 with identical decimals -> 1.00000000
	p0, err := TickToPrice(0, 6, 6, 8, false)
	if err != nil {
		t.Fatal(err)
	}
	if p0 != 100_000_000 {
		t.Fatalf("tick 0 got %d, want 100000000", p0)
	}

	// Tick 1000 -> 1.0001^1000 = 1.10516539...
	pPos, err := TickToPrice(1000, 6, 6, 8, false)
	if err != nil {
		t.Fatal(err)
	}
	assertNear(t, pPos, 110_516_539, 5, "tick +1000")

	// Tick -1000 -> 1.0001^-1000 = 0.90484196...
	pNeg, err := TickToPrice(-1000, 6, 6, 8, false)
	if err != nil {
		t.Fatal(err)
	}
	assertNear(t, pNeg, 90_484_196, 5, "tick -1000")

	// Inversion: tick -1000 with invert=true gives 1.0001^1000 = 1.10516539...
	pInv, err := TickToPrice(-1000, 6, 6, 8, true)
	if err != nil {
		t.Fatal(err)
	}
	assertNear(t, pInv, 110_516_539, 5, "tick -1000 inverted")

	// Large negative tick with 18 vs 6 decimals: -276324 -> 1.0001^-276324 ≈ 1e-12
	// Scaled by 10^(18 - 6 + 8) = 10^20 -> ~$1.00000000
	pScaled, err := TickToPrice(-276324, 18, 6, 8, false)
	if err != nil {
		t.Fatal(err)
	}
	assertNear(t, pScaled, 100_000_000, 15000, "tick -276324 (18/6 decimals)")

	// Extreme tick +69081 -> 1.0001^69081 ≈ 1000.0
	pBig, err := TickToPrice(69081, 6, 6, 8, false)
	if err != nil {
		t.Fatal(err)
	}
	assertNear(t, pBig, 100_000_000_000, 5_000_000, "tick +69081")

	if _, err := TickToPrice(MaxTick+1, 6, 6, 8, false); err != ErrTickOutOfRange {
		t.Fatalf("expected ErrTickOutOfRange, got %v", err)
	}
}

func TestGnoSwapAdapterConsultAndLiquidityFloor(t *testing.T) {
	poolPath := "gno.land/r/gnoswap/pool:ugnot:usdc:3000"
	reader := &mockPoolReader{
		ticks: map[string]int32{
			// GNOT(6 dec) / USDC(6 dec) = $0.037825 -> ln(0.037825)/ln(1.0001) ≈ -32750
			poolPath: -32750,
		},
		liqs: map[string]string{
			poolPath: "500000000000000000",
		},
		errs: map[string]error{},
	}

	adapter := NewAdapter(reader)
	if err := adapter.RegisterPool("GNOT/USD", PoolConfig{
		PoolPath:       poolPath,
		Token0Decimals: 6,
		Token1Decimals: 6,
		OutDecimals:    8,
		Invert:         false,
		MinLiquidity:   "100000000000000000",
	}); err != nil {
		t.Fatal(err)
	}

	twap, ok := adapter.GetTWAP("GNOT/USD", 600)
	if !ok {
		t.Fatal("expected valid TWAP from GnoSwap adapter")
	}
	assertNear(t, twap, 3_782_000, 15_000, "GNOT/USD GnoSwap TWAP")

	// Low harmonic liquidity triggers soft-bypass (ok = false)
	reader.liqs[poolPath] = "99999"
	if _, ok := adapter.GetTWAP("GNOT/USD", 600); ok {
		t.Fatal("expected liquidity below MinLiquidity to return ok=false")
	}

	// Pool error triggers soft-bypass (ok = false)
	reader.errs[poolPath] = errors.New("insufficient observation cardinality")
	if _, ok := adapter.GetTWAP("GNOT/USD", 600); ok {
		t.Fatal("expected OracleConsult error to return ok=false")
	}

	// Out-of-range uint32 windowSec must return ok=false cleanly without truncation
	reader.errs = map[string]error{}
	if _, ok := adapter.GetTWAP("GNOT/USD", int64(1)<<32); ok {
		t.Fatal("expected windowSec > uint32 max to return ok=false")
	}
}

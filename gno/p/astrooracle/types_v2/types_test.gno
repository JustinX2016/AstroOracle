package types_v2

import (
	"math"
	"testing"
)

func TestU128SubAndCmp(t *testing.T) {
	a := U128{Hi: 2, Lo: 5}
	b := U128{Hi: 1, Lo: 10}
	if a.Cmp(b) != 1 || b.Cmp(a) != -1 || a.Cmp(a) != 0 {
		t.Fatalf("unexpected U128 Cmp")
	}
	diff, under := a.Sub(b)
	if under || diff.Hi != 0 || diff.Lo != ^uint64(0)-4 {
		t.Fatalf("unexpected borrow subtraction: %+v under=%v", diff, under)
	}
	_, under2 := b.Sub(a)
	if !under2 {
		t.Fatalf("expected underflow when b < a")
	}
}

func TestI128ArithmeticAndBounds(t *testing.T) {
	z := I128FromU128(U128{}, true)
	if !z.IsZero() || z.IsNeg() || z.String() != "0" {
		t.Fatalf("expected canonical positive zero, got %+v", z)
	}

	min := I128FromInt64(math.MinInt64)
	if v, ok := min.Int64(); !ok || v != math.MinInt64 {
		t.Fatalf("MinInt64 roundtrip failed: %d ok=%v", v, ok)
	}
	if min.String() != "-9223372036854775808" {
		t.Fatalf("MinInt64 string=%s", min.String())
	}

	max := I128FromInt64(math.MaxInt64)
	sum, ok := min.Add(max)
	if !ok {
		t.Fatalf("min + max failed")
	}
	if v, vOk := sum.Int64(); !vOk || v != -1 {
		t.Fatalf("min + max = %d ok=%v, want -1", v, vOk)
	}

	// Cross 64-bit limb boundary via MulInt64
	p, ok := I128FromInt64(-5000000000000).MulInt64(1000000000)
	if !ok || p.String() != "-5000000000000000000000" {
		t.Fatalf("large MulInt64 = %s ok=%v", p.String(), ok)
	}
	if _, fits := p.Int64(); fits {
		t.Fatalf("expected value outside int64 range not to fit")
	}

	q, rem := p.Div64(1000000000)
	if rem != 0 || q.String() != "-5000000000000" {
		t.Fatalf("Div64 = %s rem=%d", q.String(), rem)
	}

	// Overflow detection on 128-bit Add & MulUint64
	huge := I128{Neg: false, Mag: U128{Hi: ^uint64(0), Lo: ^uint64(0)}}
	if _, ovOk := huge.Add(I128FromInt64(1)); ovOk {
		t.Fatalf("expected 128-bit addition overflow")
	}
	if _, mulOk := huge.MulUint64(2); mulOk {
		t.Fatalf("expected 128-bit multiplication overflow")
	}
	if huge.Negate().Cmp(huge) != -1 {
		t.Fatalf("expected negative < positive")
	}
}

func TestScalePriceAndEscapeJSON(t *testing.T) {
	if got, ok := ScalePrice(123456789, 8, 6); !ok || got != 1234567 {
		t.Fatalf("scale 8->6 = %d ok=%v", got, ok)
	}
	if got, ok := ScalePrice(1500000, 6, 18); !ok || got != 1500000000000000000 {
		t.Fatalf("scale 6->18 = %d ok=%v", got, ok)
	}
	if _, ok := ScalePrice(^uint64(0), 6, 18); ok {
		t.Fatalf("expected overflow on scaling max uint64 up")
	}
	if _, ok := ScalePrice(10, 0, 20); ok {
		t.Fatalf("expected false for exp > 19")
	}

	raw := "a\"b\\c\n\r\t\b\f\x00\x1f"
	got := EscapeJSON(raw)
	want := `a\"b\\c\n\r\t\b\f\u0000\u001f`
	if got != want {
		t.Fatalf("EscapeJSON = %q, want %q", got, want)
	}
}

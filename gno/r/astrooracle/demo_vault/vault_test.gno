package demo_vault

import (
	"chain"
	"strings"
	"testing"
	"time"

	"gno.land/r/astrooracle/oracle"
)

const (
	s1Pub = "201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b"
	s2Pub = "d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8"
	s3Pub = "2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368"

	v1Gnot1 = "150000000,1700000100,201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b,e1f698d2fdbe2b07b14f4522be3308b8448c61404219078652cc8df99aaba41af9eddfc0f32430bf24ef9370cd97cc4575f09ef21554c916358a8ee5fffdbc01"
	v1Gnot2 = "151000000,1700000101,d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8,799e0fea022754fee686d15dff1f012b82a0c9f0a9e8010099844d5b016e06d2c2d6449eabdd5e1beb102e3119c16b7fa6f34aaf5b62717ea47334b07124c105"
	v1Gnot3 = "152000000,1700000102,2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368,30c122d29479f835171fb25010ec23b256f6bf63381d7141026f254e435fe39a12995bec94f8b726b1395f5fcdb47929cd78ba120d94dc24f39731924063e10b"
)

func TestAtomicPullOracleVaultEvaluation(cur realm, t *testing.T) {
	user := chain.PackageAddress("gno.land/r/test/borrower")

	ctx := testing.GetContext()
	ctx.ChainID = "dev"
	ctx.Height = 50
	ctx.Time = time.Unix(1700000110, 0)
	ctx.OriginCaller = user
	testing.SetContext(ctx)

	// In cross-realm tests, oracle.init(cur) runs before a caller realm is bound,
	// so demo_vault bootstraps oracle admin once (locked permanently after first call).
	if oracle.Admin() == "" {
		oracle.BootstrapAdmin(cross(cur))
	}

	oracle.AddSigner(cross(cur), s1Pub, "s1")
	oracle.AddSigner(cross(cur), s2Pub, "s2")
	oracle.AddSigner(cross(cur), s3Pub, "s3")
	oracle.SetThreshold(cross(cur), 3)
	oracle.RegisterFeed(cross(cur), "GNOT/USD", 8, 120, 1000, 60, 15, 30, 8)

	packed := v1Gnot1 + ";" + v1Gnot2 + ";" + v1Gnot3
	// Median price of {1.50, 1.51, 1.52} = $1.51 (151000000)
	// 1,000 GNOT (6 decimals = 1_000_000_000 ugnot) -> $1,510.00 (1510_00000000)
	// Debt = $1,000.00 (1000_00000000) -> LTV = 1000/1510 = 6622 bps <= 7500 -> healthy
	valUSD, ltvBps, healthy := EvaluatePositionWithPull(
		cross(cur),
		"GNOT/USD",
		1_000_000_000,
		6,
		1000_00000000,
		60,
		packed,
	)
	if valUSD != 1510_00000000 {
		t.Fatalf("valUSD = %d, want 151000000000", valUSD)
	}
	if ltvBps != 6622 || !healthy {
		t.Fatalf("ltvBps = %d, healthy = %v", ltvBps, healthy)
	}

	// Read-only reuse (empty packedObs) with high debt ($1,200 -> 7947 bps > 7500 -> unhealthy)
	_, ltvHigh, healthyHigh := EvaluatePositionWithPull(
		cross(cur),
		"GNOT/USD",
		1_000_000_000,
		6,
		1200_00000000,
		60,
		"",
	)
	if ltvHigh != 7947 || healthyHigh {
		t.Fatalf("ltvHigh = %d, healthyHigh = %v", ltvHigh, healthyHigh)
	}

	rendered := Render("")
	if !strings.Contains(rendered, "GNOT/USD") || !strings.Contains(rendered, "7947 bps") {
		t.Fatalf("unexpected vault render:\n%s", rendered)
	}

	vaultJSON := ExportVaultJSON()
	if !strings.Contains(vaultJSON, `"has_eval":true`) || !strings.Contains(vaultJSON, `"ltv_bps":7947`) || !strings.Contains(vaultJSON, `"healthy":false`) {
		t.Fatalf("unexpected ExportVaultJSON:\n%s", vaultJSON)
	}

	// Advance time beyond maxAgeSec (60s) -> GetPriceStrict must panic
	ctx.Time = time.Unix(1700000300, 0)
	testing.SetContext(ctx)
	if r := revive(func() {
		EvaluatePositionWithPull(cross(cur), "GNOT/USD", 1_000_000_000, 6, 500_00000000, 60, "")
	}); r == nil {
		t.Fatalf("expected stale price panic")
	}

	// Excess collateral decimals (>18) must panic instead of wrapping pow10 uint64
	if r := revive(func() {
		EvaluatePositionWithPull(cross(cur), "GNOT/USD", 1_000_000_000, 19, 500_00000000, 300, "")
	}); r == nil {
		t.Fatalf("expected collateralDecimals > 18 panic")
	}
}

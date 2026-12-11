// PKGPATH: gno.land/r/astrooracle/vaultcaller
package vaultcaller

import (
	"chain"
	"strings"
	"testing"
	"time"

	"gno.land/r/astrooracle/demo_vault_v2"
	"gno.land/r/astrooracle/oracle_v2"
)

const (
	s1Pub = "59f33f0b01d82ab1c03081a9540c2194497c0f8cc6aec473ffb96f34d18476ac"
	s2Pub = "0eb3fac0c980ab7f6da736f5336a53e9b58d78e80c266d935fdae909a077c3ba"
	s3Pub = "9f5a117dde14829784dc2a23a42089ce4d27aff5e3234d86ff07b84360a7ddc3"

	v2GnotPostCommit = "150000000,1700000100,59f33f0b01d82ab1c03081a9540c2194497c0f8cc6aec473ffb96f34d18476ac,29befff9920b57a711f6e17f8ab9b80740ae6db47db974f82c21f69e1d316945e85f1f8cfd594b201f828055fa1c03c01aed23b6ee630c8e93b7f6b4f01c2e03;151000000,1700000101,0eb3fac0c980ab7f6da736f5336a53e9b58d78e80c266d935fdae909a077c3ba,18a7bf2348c3e7d0d449dd05de6463e939aeab8c4eb092b28a46525abb3460b1428688483871fb3ea2c589e26c067fb2ac38c6afb79f67b39684f716f1a67300;152000000,1700000102,9f5a117dde14829784dc2a23a42089ce4d27aff5e3234d86ff07b84360a7ddc3,81f7d3415a8df17f93d046488b06c07ed6d3e5ce3946af0f004e4b516f49d891c85bc569369885525457b740630fe2b2cf0d6598a1502835bea6d8ac9142000a"
)

func main(cur realm) {
	oracleAdm := oracle_v2.Admin()
	if oracleAdm == "" {
		panic("oracle_v2.Admin() is empty")
	}

	ctx := testing.GetContext()
	ctx.ChainID = "dev"
	ctx.Height = 100
	ctx.Time = time.Unix(1700000110, 0)
	ctx.OriginCaller = oracleAdm
	ctx.CurrentRealm = testing.NewUserRealm(oracleAdm)
	testing.SetContext(ctx)

	oracle_v2.AddSigner(cross(cur), s1Pub, "s1")
	oracle_v2.AddSigner(cross(cur), s2Pub, "s2")
	oracle_v2.AddSigner(cross(cur), s3Pub, "s3")
	oracle_v2.SetThreshold(cross(cur), 3)
	oracle_v2.RegisterFeed(cross(cur), "GNOT/USD", 8, 300, 1000, 3000, 300, 60, 15, 30, 8)

	borrower := chain.PackageAddress("gno.land/r/test/borrower")
	ctx.OriginCaller = borrower
	ctx.CurrentRealm = testing.NewUserRealm(borrower)
	testing.SetContext(ctx)

	// 1. Atomic Pull + Evaluate: median=$1.51, 1000 GNOT -> $1510, debt $1000 -> 6622 bps <= 7500 -> healthy
	valUSD, ltvBps, healthy := demo_vault_v2.EvaluatePositionWithPull(
		cross(cur),
		"GNOT/USD",
		1_000_000_000,
		6,
		1000_00000000,
		60,
		v2GnotPostCommit,
	)
	if valUSD != 1510_00000000 {
		panic("unexpected valUSD")
	}
	if ltvBps != 6622 || !healthy {
		panic("unexpected ltvBps or healthy flag")
	}

	// 2. Concurrent same-block Pull using the exact same bundle must succeed (no ErrReplayTimestamp panic)
	valUSD2, ltvBps2, healthy2 := demo_vault_v2.EvaluatePositionWithPull(
		cross(cur),
		"GNOT/USD",
		1_000_000_000,
		6,
		1000_00000000,
		60,
		v2GnotPostCommit,
	)
	if valUSD2 != 1510_00000000 || ltvBps2 != 6622 || !healthy2 {
		panic("concurrent same-block pull failed")
	}

	// 3. Read-only reuse (empty packedObs) with high debt ($1,200 -> 7947 bps > 7500 -> unhealthy)
	_, ltvHigh, healthyHigh := demo_vault_v2.EvaluatePositionWithPull(
		cross(cur),
		"GNOT/USD",
		1_000_000_000,
		6,
		1200_00000000,
		60,
		"",
	)
	if ltvHigh != 7947 || healthyHigh {
		panic("unexpected high-debt LTV result")
	}

	rendered := demo_vault_v2.Render("")
	if !strings.Contains(rendered, "AstroOracle Demo Lending Vault v2") || !strings.Contains(rendered, "GNOT/USD") || !strings.Contains(rendered, "7947 bps") {
		panic("unexpected Render output:\n" + rendered)
	}

	vaultJSON := demo_vault_v2.ExportVaultJSON()
	if !strings.Contains(vaultJSON, `"has_eval":true`) || !strings.Contains(vaultJSON, `"ltv_bps":7947`) || !strings.Contains(vaultJSON, `"healthy":false`) {
		panic("unexpected ExportVaultJSON:\n" + vaultJSON)
	}

	// 4. Advance time beyond maxAgeSec (60s) -> GetPriceStrict must panic
	ctx.Time = time.Unix(1700000300, 0)
	testing.SetContext(ctx)
	if r := revive(func() {
		demo_vault_v2.EvaluatePositionWithPull(cross(cur), "GNOT/USD", 1_000_000_000, 6, 500_00000000, 60, "")
	}); r == nil {
		panic("expected stale price panic")
	}

	// 5. Excess collateral decimals (>18) must panic
	if r := revive(func() {
		demo_vault_v2.EvaluatePositionWithPull(cross(cur), "GNOT/USD", 1_000_000_000, 19, 500_00000000, 300, "")
	}); r == nil {
		panic("expected collateralDecimals > 18 panic")
	}

	println("PASS")
}

// Output:
// PASS

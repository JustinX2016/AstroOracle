package oracle_v2

import (
	"chain"
	"strings"
	"testing"
	"time"

	"gno.land/p/astrooracle/verifier_v2"
)

const (
	s1Pub = "59f33f0b01d82ab1c03081a9540c2194497c0f8cc6aec473ffb96f34d18476ac"
	s2Pub = "0eb3fac0c980ab7f6da736f5336a53e9b58d78e80c266d935fdae909a077c3ba"
	s3Pub = "9f5a117dde14829784dc2a23a42089ce4d27aff5e3234d86ff07b84360a7ddc3"
	s4Pub = "23747a681d893c58d0499ff407eb7af6d80ed51002bf5283ee30cf5dd8831167"

	v2GnotR1          = "150000000,1700000100,59f33f0b01d82ab1c03081a9540c2194497c0f8cc6aec473ffb96f34d18476ac,29befff9920b57a711f6e17f8ab9b80740ae6db47db974f82c21f69e1d316945e85f1f8cfd594b201f828055fa1c03c01aed23b6ee630c8e93b7f6b4f01c2e03;151000000,1700000101,0eb3fac0c980ab7f6da736f5336a53e9b58d78e80c266d935fdae909a077c3ba,18a7bf2348c3e7d0d449dd05de6463e939aeab8c4eb092b28a46525abb3460b1428688483871fb3ea2c589e26c067fb2ac38c6afb79f67b39684f716f1a67300;152000000,1700000102,9f5a117dde14829784dc2a23a42089ce4d27aff5e3234d86ff07b84360a7ddc3,81f7d3415a8df17f93d046488b06c07ed6d3e5ce3946af0f004e4b516f49d891c85bc569369885525457b740630fe2b2cf0d6598a1502835bea6d8ac9142000a;150500000,1700000103,23747a681d893c58d0499ff407eb7af6d80ed51002bf5283ee30cf5dd8831167,1e35037d35b272650ff7bd858193af65678ab146b725e1219f17b9c50ad77c23337176be7fde40201d596cee65e5abda568a8f707e7567d8648c2202bfcd5e05"
	v2GnotCrossReplay = "150500000,1700000103,23747a681d893c58d0499ff407eb7af6d80ed51002bf5283ee30cf5dd8831167,1e35037d35b272650ff7bd858193af65678ab146b725e1219f17b9c50ad77c23337176be7fde40201d596cee65e5abda568a8f707e7567d8648c2202bfcd5e05;151000000,1700000104,59f33f0b01d82ab1c03081a9540c2194497c0f8cc6aec473ffb96f34d18476ac,429e562b74982ed16ab3409c79d5107af2a95c71056ba4ce1b5ce6aad417f56de229e8a7d6d31ae01be709ea05beb3bd245b2b52612d9d40063ba5d4f5cbb00a;151200000,1700000105,0eb3fac0c980ab7f6da736f5336a53e9b58d78e80c266d935fdae909a077c3ba,c31b5d6838735848414a4a9449c1c7fa7b47b9755863f752f7736e982e10f215e6ec281174a388f3236f27a45aa361b45071f67b9cbb0cc3aa46734cefde3503"
	v2GnotR2          = "153000000,1700000200,59f33f0b01d82ab1c03081a9540c2194497c0f8cc6aec473ffb96f34d18476ac,ce1a398ce54ba255ed8a01133cbf31f017d3a34723854428dd619d6aa3f6be8132f3084aaab5f1c5e6d9971587a33e8a8697def99e29db675ac7edef2056ed05;153100000,1700000201,0eb3fac0c980ab7f6da736f5336a53e9b58d78e80c266d935fdae909a077c3ba,67043aba4e5aef91f04d3e0057e0f793c2601536927871d0f7b09e15f7e8bce84129afd60790ba9a322f7354fb36ca0910e448064c4fdb8a1f33a68614d00e04;153200000,1700000202,9f5a117dde14829784dc2a23a42089ce4d27aff5e3234d86ff07b84360a7ddc3,23a5dda188973065a8e6fc4a0f1bc1abfd9c3636c911440d00eb716db87566db2f97a3199abf73da2c3e273481f2c75b0098f4b0fdab5581775ec310bdb4f200"
	v2GnotJumpEarly   = "183720000,1700000250,59f33f0b01d82ab1c03081a9540c2194497c0f8cc6aec473ffb96f34d18476ac,bb34345876b655862b8f75d35b26f4df5dfcc65be0973a8a71f7e6af0b644cdbf66c44857f17a850f9fdbf4e03e1e9c7e536348117b134835a7b52c9ac7b780a;183720000,1700000251,0eb3fac0c980ab7f6da736f5336a53e9b58d78e80c266d935fdae909a077c3ba,c5260cdb2c556e103cfd8e05c58bcd11f2b5d277432e342d682070ef031989c003436ba0f5f1ea6d7d7634bf19bed77483103ed3c06fd9ba8c58b8bdf53f0a0b;183720000,1700000252,9f5a117dde14829784dc2a23a42089ce4d27aff5e3234d86ff07b84360a7ddc3,0e49b9847bd780869029abe62be13b31f9b44cd4e2cf5074e475576365ce98b21b796d8834ffc3bdfdd084d8448e2842f45857f1203b9bb74f5bd58c4660c103"
	v2GnotJump4h      = "183720000,1700014601,59f33f0b01d82ab1c03081a9540c2194497c0f8cc6aec473ffb96f34d18476ac,300ffa2760301cf2c0c58fd1c67c3da96d9246b746935bf3b02dde81415e63f443d31716838b7035f872458a1ea484c3307f307809e505e306cc46d7756ae001;183720000,1700014602,0eb3fac0c980ab7f6da736f5336a53e9b58d78e80c266d935fdae909a077c3ba,033991d0408895ca6d51802a86820383d47a90a2a19a2de73966b4e270d027d29a1720c6e166c9e91c78471f6db4f83bbaeff855105e0b0ff692c5105a27c60d;183720000,1700014603,9f5a117dde14829784dc2a23a42089ce4d27aff5e3234d86ff07b84360a7ddc3,6649f728487c83743f677465c988c8726a4840e8774994aea367686fd616b5df43623cae88ac1838cab4c5fec87b7c4d17184bf4ffde8bc857c26138f220b803"
	v2GnotForceJump   = "350000000,1700014700,59f33f0b01d82ab1c03081a9540c2194497c0f8cc6aec473ffb96f34d18476ac,b21f25f7fbccb28025b2aa77bf564b41d328dcea45bb147a4010107d83a23cc2adae65f402c61a2f165d82ae51d1fedf9275e65f2d9008eb7847c99ed0e07503;350000000,1700014701,0eb3fac0c980ab7f6da736f5336a53e9b58d78e80c266d935fdae909a077c3ba,8de4cc1e912d4446926b369fcbb017c5ee9f271e7c8e2de47dc6f2ff1160fc82a2105cb31e38d8575a04235f7a311d803e163c67303e8fd4f24f0dd48d07280e;350000000,1700014702,9f5a117dde14829784dc2a23a42089ce4d27aff5e3234d86ff07b84360a7ddc3,2498487f2e6f13ff38239636d2430ef6c0591efd3a13624562f492005bf28ae1b906c526e137b9381b76f8342e7623c8d2482090598f73d645198e999b6f7109"
	v2BtcR1           = "9500000000000,1700000150,59f33f0b01d82ab1c03081a9540c2194497c0f8cc6aec473ffb96f34d18476ac,296e32086bcb4e39d301a4b20cb9f421da70d8dbf1769635a5660fdba082bbf12a22c901ba6b4772b2b89ca25f84d623b2d2f49653a5f6a6fddd686a4e3dc805;9500100000000,1700000151,0eb3fac0c980ab7f6da736f5336a53e9b58d78e80c266d935fdae909a077c3ba,9870b0c7779094097bda9f912925f59cc16bd88e309a741efa2987a5df37083a36720d9b8bd0d8e75e309154d6642dcf9878cb1f9aeac0b4f534a66e9cb28f07;9500200000000,1700000152,9f5a117dde14829784dc2a23a42089ce4d27aff5e3234d86ff07b84360a7ddc3,4c19dcb69fb84c45acfd1e1d3f4abec06c69c0f7d1ca557136c83c8f51fe49b30b1311b63e58e1e1281a0635f43107fc41eb7cf76f70da5169dd19d82d20e104"
)

var (
	adminAddr    = chain.PackageAddress("gno.land/r/test/admin")
	guardianAddr = chain.PackageAddress("gno.land/r/test/guardian")
	userAddr     = chain.PackageAddress("gno.land/r/test/user")
)

func setCallerAndTime(caller address, unixSec int64, height int64) {
	ctx := testing.GetContext()
	ctx.ChainID = "dev"
	ctx.Height = height
	ctx.Time = time.Unix(unixSec, 0)
	ctx.OriginCaller = caller
	ctx.CurrentRealm = testing.NewUserRealm(caller)
	testing.SetContext(ctx)
}

func resetOracleV2(cur realm) {
	selfPkgPath = "gno.land/r/astrooracle/oracle_v2"
	admin = adminAddr
	guardian = guardianAddr
	globalPaused = false
	feeds = make(map[string]*feedState)
	twapBindings = make(map[string]*twapBinding)
	setCallerAndTime(adminAddr, 1700000110, 100)

	signers = verifier_v2.NewSignerSet(1)
	AddSigner(cross(cur), s1Pub, "signer-1\nwith-newline")
	AddSigner(cross(cur), s2Pub, "signer-2")
	AddSigner(cross(cur), s3Pub, "signer-3")
	AddSigner(cross(cur), s4Pub, "signer-4")
	SetThreshold(cross(cur), 3)
	RegisterFeed(cross(cur), "GNOT/USD", 8, 300, 1000, 2500, 300, 60, 15, 30, 8)
	RegisterFeed(cross(cur), "BTC/USD", 8, 300, 1000, 2500, 300, 60, 15, 30, 8)
}

func assertPanics(t *testing.T, label string, fn func()) {
	t.Helper()
	if r := revive(fn); r == nil {
		t.Fatalf("%s: expected panic, got none", label)
	}
}

func TestOracleV2StatelessSameBlockPerSignerReplayAndRecovery(cur realm, t *testing.T) {
	resetOracleV2(cur)

	// Zero maxSpreadSec must be rejected.
	assertPanics(t, "zero spread", func() {
		RegisterFeed(cross(cur), "BAD/USD", 8, 300, 1000, 2500, 300, 60, 15, 0, 8)
	})

	setCallerAndTime(userAddr, 1700000110, 101)

	// 1. Stateless VerifyPricePacked works without mutating storage, multiple times in same block.
	st1, err := VerifyPricePacked("GNOT/USD", v2GnotR1)
	if err != nil || st1.Price != 150750000 || st1.RoundID != 0 {
		t.Fatalf("stateless VerifyPricePacked = (%+v, %v)", st1, err)
	}
	st2, err := VerifyPricePacked("GNOT/USD", v2GnotR1)
	if err != nil || st2.Price != st1.Price {
		t.Fatalf("second stateless VerifyPricePacked = (%+v, %v)", st2, err)
	}
	if _, latestErr := GetLatestPrice("GNOT/USD"); latestErr != ErrNoPriceData {
		t.Fatalf("stateless verify must not persist round, got %v", latestErr)
	}

	// 2. VerifyAndUpdateIfNewer writes round 1 first time, then returns stateless result (RoundID==0) without ErrReplayTimestamp second time.
	up1, err := VerifyAndUpdateIfNewer(cross(cur), "GNOT/USD", v2GnotR1, 1700000100, 60)
	if err != nil || up1.RoundID != 1 || up1.Price != 150750000 {
		t.Fatalf("first VerifyAndUpdateIfNewer = (%+v, %v)", up1, err)
	}
	up2, err := VerifyAndUpdateIfNewer(cross(cur), "GNOT/USD", v2GnotR1, 1700000100, 60)
	if err != nil || up2.RoundID != 0 || up2.Price != 150750000 {
		t.Fatalf("concurrent same-tick VerifyAndUpdateIfNewer = (%+v, %v)", up2, err)
	}

	// 3. Per-signer cross-round replay MUST fail even though median ts (1700000104) > round1 median ts (1700000101),
	// because signer 4 already committed ts=1700000103 in round 1.
	assertPanics(t, "cross-round signer replay", func() {
		UpdatePricePacked(cross(cur), "GNOT/USD", v2GnotCrossReplay)
	})

	// 4. GetTWAPStrict fails with only 1 round (needs >= 2 samples), then succeeds after round 2.
	if _, twapErr := GetTWAPStrict("GNOT/USD", 300, 60, 2); twapErr != ErrInsufficientSamples {
		t.Fatalf("expected ErrInsufficientSamples, got %v", twapErr)
	}

	setCallerAndTime(userAddr, 1700000210, 102)
	r2 := UpdatePricePacked(cross(cur), "GNOT/USD", v2GnotR2)
	if r2 != 2 {
		t.Fatalf("round 2 = %d, want 2", r2)
	}
	twap, err := GetTWAPStrict("GNOT/USD", 300, 60, 2)
	if err != nil || twap == 0 {
		t.Fatalf("GetTWAPStrict = (%d, %v)", twap, err)
	}

	// 5. Normalized decimal scaling (8 -> 6 and 8 -> 18)
	norm6, err := GetPriceNormalized("GNOT/USD", 60, 6)
	if err != nil || norm6.Decimals != 6 || norm6.Price != 1531000 {
		t.Fatalf("GetPriceNormalized(6) = (%+v, %v)", norm6, err)
	}
	norm18, err := GetPriceNormalized("GNOT/USD", 60, 18)
	if err != nil || norm18.Decimals != 18 || norm18.Price != 1531000000000000000 {
		t.Fatalf("GetPriceNormalized(18) = (%+v, %v)", norm18, err)
	}

	// 6. Time-scaled circuit breaker: +20% jump rejected at 49s elapsed, allowed at +4h elapsed (1000 + 4*300 = 2200 bps).
	setCallerAndTime(userAddr, 1700000260, 103)
	assertPanics(t, "early circuit breaker", func() {
		UpdatePricePacked(cross(cur), "GNOT/USD", v2GnotJumpEarly)
	})
	if eff, _ := EffectiveMaxDeviationBps("GNOT/USD", 1700014605); eff != 2200 {
		t.Fatalf("EffectiveMaxDeviationBps at +4h = %d, want 2200", eff)
	}
	setCallerAndTime(userAddr, 1700014610, 104)
	r3 := UpdatePricePacked(cross(cur), "GNOT/USD", v2GnotJump4h)
	if r3 != 3 {
		t.Fatalf("time-scaled round 3 = %d, want 3", r3)
	}

	// 7. Extreme +90.5% jump beyond ceiling: non-admin UpdatePrice fails, admin ForceSyncPricePacked succeeds.
	setCallerAndTime(userAddr, 1700014710, 105)
	assertPanics(t, "user force sync denied", func() {
		ForceSyncPricePacked(cross(cur), "GNOT/USD", v2GnotForceJump)
	})
	assertPanics(t, "ceiling breaker", func() {
		UpdatePricePacked(cross(cur), "GNOT/USD", v2GnotForceJump)
	})
	setCallerAndTime(adminAddr, 1700014710, 105)
	r4 := ForceSyncPricePacked(cross(cur), "GNOT/USD", v2GnotForceJump)
	if r4 != 4 {
		t.Fatalf("ForceSyncPricePacked round = %d, want 4", r4)
	}

	// 8. Best-effort batch: replayed GNOT/USD is skipped, valid BTC/USD succeeds.
	setCallerAndTime(userAddr, 1700000160, 106)
	upd, skip := UpdatePricesBatchPackedBestEffort(cross(cur), "GNOT/USD|"+v2GnotForceJump+"\nBTC/USD|"+v2BtcR1)
	if upd != 1 || skip != 1 {
		t.Fatalf("BestEffort = (%d updated, %d skipped), want (1, 1)", upd, skip)
	}

	// 9. ExportStateJSON escapes newline in signer-1 label per RFC 8259 and includes effective_max_deviation_bps.
	jsonOut := ExportStateJSON()
	if !strings.Contains(jsonOut, `signer-1\nwith-newline`) || !strings.Contains(jsonOut, `"effective_max_deviation_bps":`) {
		t.Fatalf("unexpected ExportStateJSON output: %s", jsonOut)
	}
}

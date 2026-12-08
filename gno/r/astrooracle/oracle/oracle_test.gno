package oracle

import (
	"chain"
	"strings"
	"testing"
	"time"

	"gno.land/p/astrooracle/gnoswap_twap"
	"gno.land/p/astrooracle/verifier"
)

const (
	s1Pub = "201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b"
	s2Pub = "d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8"
	s3Pub = "2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368"
	s4Pub = "1adbd82ef26e7128a04350ca463ecb40bd1446b46017aaa0c31ccba4f741c4d1"
	s5Pub = "bd190239d28daa03136a7240c785709b47b9730e0f9ae06c0203536c26f4e309"

	v1Gnot1 = "150000000,1700000100,201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b,e1f698d2fdbe2b07b14f4522be3308b8448c61404219078652cc8df99aaba41af9eddfc0f32430bf24ef9370cd97cc4575f09ef21554c916358a8ee5fffdbc01"
	v1Gnot2 = "151000000,1700000101,d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8,799e0fea022754fee686d15dff1f012b82a0c9f0a9e8010099844d5b016e06d2c2d6449eabdd5e1beb102e3119c16b7fa6f34aaf5b62717ea47334b07124c105"
	v1Gnot3 = "152000000,1700000102,2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368,30c122d29479f835171fb25010ec23b256f6bf63381d7141026f254e435fe39a12995bec94f8b726b1395f5fcdb47929cd78ba120d94dc24f39731924063e10b"
	v1Gnot4 = "150500000,1700000103,1adbd82ef26e7128a04350ca463ecb40bd1446b46017aaa0c31ccba4f741c4d1,94665e88ee8e5e138dc8c780ceb14bf71e2c8ca2766f2565f60aa9ccb367282f32147508db314993b9cf6477ba978bec8fa5f235aecf07518f9f4a1fedba3701"
	v1Gnot5 = "500000000,1700000104,bd190239d28daa03136a7240c785709b47b9730e0f9ae06c0203536c26f4e309,d4d06c27ca6a94f57c54022e5799b43a24d8649bdfa3f5a40f7a80bfaa522f69c877da47cfb0393741707384b6c0054fffae7726fb8f9ab128527f9d9d864100"

	v2Gnot1 = "153000000,1700000200,201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b,e1a9b67511999e1f99a39b2ad42f8191e42a8c7ef0ce8daafa109fabb3530c41f43f250704e3a10ea4f41c7d5de566bab408252a49dc54f5fb110bb05a67760a"
	v2Gnot2 = "153100000,1700000201,d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8,cc1e40d6618f5464f0cb80584ba4b805b000d7148c0c882a0d68ded67e1836014ec60fc21b73e350b409abdbb58f0971bff2a150c40e4b5c9731652316bedb0c"
	v2Gnot3 = "153200000,1700000202,2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368,92474c81d024cdc3e9826f0508be01cbe48751aa09c7592f398779564d4236cc8a2d1bf38146ea1f626d202e156bfd0c5bbabe9f4f75f61a77c56a1c2add5d0b"

	v3Jump1 = "300000000,1700000300,201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b,95be1456934ff5c76b2786133562e8f12b4f226099de93ee2cb1f6c8a4491cb48679cedb44d4b2b109a8344db1fac7fd9d20c1680c3af5c49d5f72f6a744ae0c"
	v3Jump2 = "300000000,1700000301,d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8,7d6d729f54c1ae20c554f4ad81d0d2773d6fb16fb407732cdd8628e7eeb7b383a9eb950994d1b1285c37d9c9acb2643c82062b04bc41c4a8039419f44d1c2608"
	v3Jump3 = "300000000,1700000302,2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368,c7403b2e7ba45bcccdecb1f8e292e9e75f5017cb2599d810ae8e3679a7730b740e88fda6576162800cf5aad33dec8bfaf6839f466caef9675a4e0128e54c9c08"

	v4Btc1 = "9500000000000,1700000150,201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b,612ddff309ac5386aa265c78e76ca58c69e984f0cf23b7b6a6314f5c3f00044887d22952e40c84f48690a73ce24edccbdbff64c3ece9d53d888fd0e343b64603"
	v4Btc2 = "9500100000000,1700000151,d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8,50bcf2075289c160a40c28e3deb4fc5afbd19f107804693d3ca3642a5692403e875611a8fb4fd97fd9ed92c97bf241e3ef92752a57de234c55a43fdc2cb23a0d"
	v4Btc3 = "9500200000000,1700000152,2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368,ce08573a392ae1490e0523f434f4c4b1e5565c80a64e18433a85559cafdb6d96786254c6fd5f34f40b5e873e330a4cd3901c64845209dc3fdc028605770f610d"
)

var (
	adminAddr    = chain.PackageAddress("gno.land/r/test/admin")
	guardianAddr = chain.PackageAddress("gno.land/r/test/guardian")
	userAddr     = chain.PackageAddress("gno.land/r/test/user")
)

type mockTWAP struct {
	price uint64
	ok    bool
}

func (m mockTWAP) GetTWAP(_ string, _ int64) (uint64, bool) {
	return m.price, m.ok
}

func setCallerAndTime(caller address, unixSec int64, height int64) {
	ctx := testing.GetContext()
	ctx.ChainID = "dev"
	ctx.Height = height
	ctx.Time = time.Unix(unixSec, 0)
	ctx.OriginCaller = caller
	ctx.CurrentRealm = testing.NewUserRealm(caller)
	testing.SetContext(ctx)
}

func resetOracleForTest(cur realm) {
	// Reset global state cleanly per test case using the existing admin address.
	admin = adminAddr
	guardian = guardianAddr
	globalPaused = false
	feeds = make(map[string]*feedState)
	twapBindings = make(map[string]*twapBinding)
	setCallerAndTime(adminAddr, 1700000110, 100)

	// Reinitialize signer set with 5 test signers and threshold 3.
	s := NewTestSignerSetup(cur)
	_ = s
}

func NewTestSignerSetup(cur realm) int {
	// Direct initialization helper inside package tests
	setCallerAndTime(adminAddr, 1700000110, 100)
	// Reset signers via package global
	// (we are in package oracle)
	signers = verifier.NewSignerSet(1)
	AddSigner(cross(cur), s1Pub, "signer-1")
	AddSigner(cross(cur), s2Pub, "signer-2")
	AddSigner(cross(cur), s3Pub, "signer-3")
	AddSigner(cross(cur), s4Pub, "signer-4")
	AddSigner(cross(cur), s5Pub, "signer-5")
	SetThreshold(cross(cur), 3)
	RegisterFeed(cross(cur), "GNOT/USD", 8, 120, 1000, 60, 15, 30, 4)
	RegisterFeed(cross(cur), "BTC/USD", 8, 120, 1000, 60, 15, 30, 4)
	return 5
}

func assertPanics(t *testing.T, label string, fn func()) {
	t.Helper()
	if r := revive(fn); r == nil {
		t.Fatalf("%s: expected panic, got none", label)
	}
}

func TestPullPushBatchAndGovernance(cur realm, t *testing.T) {
	resetOracleForTest(cur)

	// 1. Permissionless user can push valid 5-of-5 (with 1 outlier) to GNOT/USD
	setCallerAndTime(userAddr, 1700000110, 101)
	r1 := UpdatePricePacked(cross(cur), "GNOT/USD", v1Gnot1+";"+v1Gnot2+";"+v1Gnot3+";"+v1Gnot4+";"+v1Gnot5)
	if r1 != 1 {
		t.Fatalf("round 1 = %d, want 1", r1)
	}
	pd, err := GetPriceStrict("GNOT/USD", 60)
	if err != nil {
		t.Fatalf("GetPriceStrict error = %v", err)
	}
	if pd.Price != 151000000 || pd.SignerCount != 5 || pd.BlockHeight != 101 {
		t.Fatalf("unexpected PriceData: %+v", pd)
	}

	// 2. Replay attack with same or older timestamps must panic
	assertPanics(t, "replay", func() {
		UpdatePricePacked(cross(cur), "GNOT/USD", v1Gnot1+";"+v1Gnot2+";"+v1Gnot3)
	})

	// 3. Batch update GNOT/USD (round 2) + BTC/USD (round 1) at t=1700000210
	setCallerAndTime(userAddr, 1700000210, 105)
	batch := "GNOT/USD|" + v2Gnot1 + ";" + v2Gnot2 + ";" + v2Gnot3 + "\nBTC/USD|" + v4Btc1 + ";" + v4Btc2 + ";" + v4Btc3
	updated := UpdatePricesBatchPacked(cross(cur), batch)
	if updated != 2 {
		t.Fatalf("batch updated = %d, want 2", updated)
	}
	btc, err := GetPriceStrict("BTC/USD", 120)
	if err != nil || btc.Price != 9500100000000 {
		t.Fatalf("BTC = (%+v, %v)", btc, err)
	}

	// 4. Circuit breaker rejects +96% jump (300M vs 153.1M > 1000 bps)
	setCallerAndTime(userAddr, 1700000310, 110)
	assertPanics(t, "circuit breaker", func() {
		UpdatePricePacked(cross(cur), "GNOT/USD", v3Jump1+";"+v3Jump2+";"+v3Jump3)
	})

	// 5. Staleness check on GetPriceStrict
	setCallerAndTime(userAddr, 1700000900, 200)
	if _, err := GetPriceStrict("GNOT/USD", 60); err != ErrStalePrice {
		t.Fatalf("expected ErrStalePrice, got %v", err)
	}

	// 6. On-chain TWAP check over 150s window at t=1700000250
	setCallerAndTime(userAddr, 1700000250, 120)
	twap, err := GetTWAP("GNOT/USD", 150)
	if err != nil || twap == 0 {
		t.Fatalf("GetTWAP = (%d, %v)", twap, err)
	}

	// 7. Render dashboard checks
	overview := Render("")
	if !strings.Contains(overview, "AstroOracle") || !strings.Contains(overview, "GNOT/USD") || !strings.Contains(overview, "BTC/USD") {
		t.Fatalf("unexpected overview render:\n%s", overview)
	}
	detail := Render("feed/GNOT/USD")
	if !strings.Contains(detail, "1.53100000") || !strings.Contains(detail, "Recent Rounds") {
		t.Fatalf("unexpected feed render:\n%s", detail)
	}
	signersPage := Render("signers")
	if !strings.Contains(signersPage, s1Pub) {
		t.Fatalf("unexpected signers render:\n%s", signersPage)
	}

	// 8. JSON query exports for web UI (vm/qeval)
	stateJSON := ExportStateJSON()
	if !strings.Contains(stateJSON, `"feed_id":"GNOT/USD"`) || !strings.Contains(stateJSON, `"formatted_price":"1.53100000"`) || !strings.Contains(stateJSON, s1Pub) {
		t.Fatalf("unexpected ExportStateJSON:\n%s", stateJSON)
	}
	histJSON := ExportFeedHistoryJSON("GNOT/USD", 10)
	if !strings.Contains(histJSON, `"found":true`) || !strings.Contains(histJSON, `"round_id":2`) || !strings.Contains(histJSON, `"round_id":1`) {
		t.Fatalf("unexpected ExportFeedHistoryJSON:\n%s", histJSON)
	}
	missingHist := ExportFeedHistoryJSON("DOGE/USD", 5)
	if !strings.Contains(missingHist, `"found":false`) {
		t.Fatalf("unexpected missing ExportFeedHistoryJSON:\n%s", missingHist)
	}
}

func TestGuardianAndTWAPSanityGuard(cur realm, t *testing.T) {
	resetOracleForTest(cur)

	// Non-admin cannot add signer or pause
	setCallerAndTime(userAddr, 1700000110, 100)
	assertPanics(t, "user pause", func() {
		EmergencyPause(cross(cur))
	})

	// Guardian CAN emergency pause, CANNOT unpause or mutate threshold
	setCallerAndTime(guardianAddr, 1700000110, 100)
	EmergencyPause(cross(cur))
	if !IsPaused() {
		t.Fatalf("expected IsPaused() == true")
	}
	assertPanics(t, "guardian unpause", func() {
		SetPaused(cross(cur), false)
	})
	assertPanics(t, "guardian set threshold", func() {
		SetThreshold(cross(cur), 2)
	})

	// Admin unpauses
	setCallerAndTime(adminAddr, 1700000110, 100)
	SetPaused(cross(cur), false)
	if IsPaused() {
		t.Fatalf("expected IsPaused() == false")
	}

	// TWAP sanity check: bind mock GnoSwap TWAP at $2.00 with max 500 bps diff -> $1.51 update must fail
	SetTWAPSource(cross(cur), "GNOT/USD", mockTWAP{price: 200000000, ok: true}, 300, 500)
	setCallerAndTime(userAddr, 1700000110, 101)
	assertPanics(t, "twap divergence", func() {
		UpdatePricePacked(cross(cur), "GNOT/USD", v1Gnot1+";"+v1Gnot2+";"+v1Gnot3)
	})

	// Update TWAP mock to $1.50 (within 500 bps of $1.51) -> succeeds
	setCallerAndTime(adminAddr, 1700000110, 101)
	SetTWAPSource(cross(cur), "GNOT/USD", mockTWAP{price: 150000000, ok: true}, 300, 500)
	setCallerAndTime(userAddr, 1700000110, 102)
	round := UpdatePricePacked(cross(cur), "GNOT/USD", v1Gnot1+";"+v1Gnot2+";"+v1Gnot3)
	if round != 1 {
		t.Fatalf("expected round 1 after aligned TWAP, got %d", round)
	}
}

type mockGnoSwapPoolReader struct {
	tick int32
	liq  string
}

func (m *mockGnoSwapPoolReader) OracleConsult(_ string, _ uint32) (int32, string, error) {
	return m.tick, m.liq, nil
}

func TestGnoSwapTWAPAdapterIntegration(cur realm, t *testing.T) {
	resetOracleForTest(cur)

	poolReader := &mockGnoSwapPoolReader{
		// tick +4121 -> 1.0001^4121 ≈ $1.5100
		tick: 4121,
		liq:  "500000000000000",
	}
	adapter := gnoswap_twap.NewAdapter(poolReader)
	if err := adapter.RegisterPool("GNOT/USD", gnoswap_twap.PoolConfig{
		PoolPath:       "gno.land/r/gnoswap/pool:ugnot:usdc:3000",
		Token0Decimals: 6,
		Token1Decimals: 6,
		OutDecimals:    8,
		MinLiquidity:   "100000000000",
	}); err != nil {
		t.Fatal(err)
	}

	setCallerAndTime(adminAddr, 1700000110, 100)
	SetTWAPSource(cross(cur), "GNOT/USD", adapter, 600, 500) // 5% max divergence

	// $1.51 CEX median matches ~$1.51 GnoSwap TWAP -> accepted
	setCallerAndTime(userAddr, 1700000110, 101)
	round := UpdatePricePacked(cross(cur), "GNOT/USD", v1Gnot1+";"+v1Gnot2+";"+v1Gnot3)
	if round != 1 {
		t.Fatalf("expected round 1 with GnoSwap TWAP match, got %d", round)
	}

	// Manipulate pool tick up to +10000 (~$2.72) while CEX update attempts $1.531 -> ErrTWAPDivergence
	poolReader.tick = 10000
	setCallerAndTime(userAddr, 1700000210, 102)
	assertPanics(t, "gnoswap twap divergence", func() {
		UpdatePricePacked(cross(cur), "GNOT/USD", v2Gnot1+";"+v2Gnot2+";"+v2Gnot3)
	})
}

func TestTwoStepAdminTransferAndGuardianIsolation(cur realm, t *testing.T) {
	resetOracleForTest(cur)

	newAdminAddr := chain.PackageAddress("gno.land/r/test/dao_multisig")
	otherAddr := chain.PackageAddress("gno.land/r/test/attacker")

	// Non-admin cannot propose new admin
	setCallerAndTime(guardianAddr, 1700000110, 100)
	assertPanics(t, "guardian propose admin", func() {
		ProposeAdmin(cross(cur), newAdminAddr)
	})
	assertPanics(t, "guardian pause/unpause isolation", func() {
		SetPaused(cross(cur), false)
	})

	// Admin proposes DAO multisig as pendingAdmin
	setCallerAndTime(adminAddr, 1700000110, 100)
	ProposeAdmin(cross(cur), newAdminAddr)
	if PendingAdmin() != newAdminAddr {
		t.Fatalf("expected pendingAdmin %s, got %s", newAdminAddr, PendingAdmin())
	}

	// Attacker cannot call AcceptAdmin
	setCallerAndTime(otherAddr, 1700000110, 100)
	assertPanics(t, "unauthorized AcceptAdmin", func() {
		AcceptAdmin(cross(cur))
	})

	// Pending admin completes handover
	setCallerAndTime(newAdminAddr, 1700000110, 100)
	AcceptAdmin(cross(cur))
	if Admin() != newAdminAddr || PendingAdmin() != "" {
		t.Fatalf("handover failed: admin=%s pending=%s", Admin(), PendingAdmin())
	}
	if !strings.Contains(ExportStateJSON(), `"admin":"`+newAdminAddr.String()+`"`) {
		t.Fatal("ExportStateJSON did not reflect accepted admin")
	}

	// Previous admin is now locked out
	setCallerAndTime(adminAddr, 1700000110, 100)
	assertPanics(t, "old admin revoked", func() {
		SetThreshold(cross(cur), 2)
	})
}

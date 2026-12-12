package fee_escrow

import (
	"chain"
	"chain/banker"
	"testing"
	"time"

	"gno.land/r/astrooracle/committee"
)

var (
	testSponsor  = chain.PackageAddress("gno.land/r/test/sponsor")
	testVal1     = chain.PackageAddress("gno.land/r/test/val1")
	testVal2     = chain.PackageAddress("gno.land/r/test/val2")
	testCaller   = chain.PackageAddress("gno.land/r/test/oracle_v3")
	testTreasury = chain.PackageAddress("gno.land/r/test/treasury")
)

var vecPubsForEscrow = [2]string{
	"8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c",
	"8139770ea87d175f56a35466c34c7ecccb8d8a91b4ee37a25df60f5b8fc9b394",
}

func setCtx(caller address, send chain.Coins) {
	ctx := testing.GetContext()
	ctx.ChainID = "onyx-1"
	ctx.Time = time.Unix(1797040010, 0)
	ctx.OriginCaller = caller
	ctx.OriginSend = send
	ctx.CurrentRealm = testing.NewUserRealm(caller)
	testing.SetContext(ctx)
}

func resetEscrowForTest(cur realm) {
	_ = cur
	admin = DefaultInitialAdmin
	pendingAdmin = ""
	guardian = DefaultInitialAdmin
	paused = false
	feePerUpdateUgnot = DefaultFeePerUpdate
	validatorBps = DefaultValidatorBps
	treasuryBps = DefaultTreasuryBps
	treasuryBalance = 0
	totalSettledFees = 0
	authorizedCallers = make(map[address]bool)
	subBalances = make(map[address]uint64)
	validatorRewards = make(map[address]uint64)
}

func TestFeeEscrowLifecycle(cur realm, t *testing.T) {
	resetEscrowForTest(cur)

	setCtx(DefaultInitialAdmin, nil)
	committee.AddSigner(cross(cur), vecPubsForEscrow[0], "v0", "org0", "reg0", testVal1)
	committee.AddSigner(cross(cur), vecPubsForEscrow[1], "v1", "org1", "reg1", testVal2)
	epoch := committee.CurrentEpoch()

	SetAuthorizedCaller(cross(cur), testCaller, true)
	if !IsAuthorizedCaller(testCaller) {
		t.Fatalf("expected authorized caller")
	}

	realmAddr := chain.PackageAddress("gno.land/r/astrooracle/fee_escrow")
	testing.IssueCoins(realmAddr, chain.NewCoins(chain.NewCoin(DenomUgnot, 5000)))
	setCtx(testSponsor, chain.NewCoins(chain.NewCoin(DenomUgnot, 5000)))
	newBal := DepositSubscription(cross(cur))
	if newBal != 5000 || SubscriptionOf(testSponsor) != 5000 {
		t.Fatalf("unexpected deposit balance %d", newBal)
	}

	setCtx(testSponsor, nil)
	revive(func() {
		SettleReport(cross(cur), testSponsor, epoch, [4]uint64{0b11, 0, 0, 0})
	})
	if SubscriptionOf(testSponsor) != 5000 {
		t.Fatalf("unauthorized settle mutated balance")
	}

	setCtx(testCaller, nil)
	charged := SettleReport(cross(cur), testSponsor, epoch, [4]uint64{0b11, 0, 0, 0})
	if charged != 1000 || SubscriptionOf(testSponsor) != 4000 {
		t.Fatalf("charged=%d sub=%d", charged, SubscriptionOf(testSponsor))
	}
	if ValidatorRewardOf(testVal1) != 400 || ValidatorRewardOf(testVal2) != 400 || TreasuryBalance() != 200 {
		t.Fatalf("rewards v1=%d v2=%d treas=%d", ValidatorRewardOf(testVal1), ValidatorRewardOf(testVal2), TreasuryBalance())
	}

	setCtx(testVal1, nil)
	claimed := ClaimValidatorRewards(cross(cur))
	if claimed != 400 || ValidatorRewardOf(testVal1) != 0 {
		t.Fatalf("claim failed: %d", claimed)
	}
	b := banker.NewReadonlyBanker()
	if b.GetCoins(testVal1).AmountOf(DenomUgnot) != 400 {
		t.Fatalf("bank val1=%d", b.GetCoins(testVal1).AmountOf(DenomUgnot))
	}

	setCtx(testSponsor, nil)
	WithdrawSubscription(cross(cur), 1000)
	if SubscriptionOf(testSponsor) != 3000 || b.GetCoins(testSponsor).AmountOf(DenomUgnot) != 1000 {
		t.Fatalf("withdraw sub=%d bank=%d", SubscriptionOf(testSponsor), b.GetCoins(testSponsor).AmountOf(DenomUgnot))
	}

	setCtx(DefaultInitialAdmin, nil)
	tClaimed := ClaimTreasury(cross(cur), testTreasury)
	if tClaimed != 200 || TreasuryBalance() != 0 || b.GetCoins(testTreasury).AmountOf(DenomUgnot) != 200 {
		t.Fatalf("treasury claimed=%d bank=%d", tClaimed, b.GetCoins(testTreasury).AmountOf(DenomUgnot))
	}
}

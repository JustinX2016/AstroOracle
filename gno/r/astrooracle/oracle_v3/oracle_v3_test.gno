package oracle_v3

import (
	"chain"
	"encoding/base64"
	"strings"
	"testing"
	"time"

	"gno.land/r/astrooracle/committee"
	"gno.land/r/astrooracle/fee_escrow"
)

const (
	vecChainID = "onyx-1"
	vecTs      = int64(1797040000)
	vecNow     = int64(1797040010)
)

const vecBatch5Feeds3of5Ep6B64 = "AQEAAAAAAAAABgAAAABrHKeAAAUw3vmbIxSbwTuMYrdrxTKiYJawH61XvKMSb+F5qWRwzQABAAAAAAX8DwgIAAAAAAAAAAACAAAEQmTM3GAIAAAAAAAAAAADAAAAIbaagmAIAAAAAAAAAAAEAAAAAABEFbAIAAAAAAAAAAAFAAAAAAX2y2AIAAAAAAAAAADHAwAAhJY20Iuf2ZvoFDC9uDqoYFaEJ3sobb6Mc3k1b65mRZB1f5AqZ1jR+AQftPqdFZML/xEN+WRX3M76JRCMMZ+LDAABSKgXgLC2wB8k6hTEFJV0ENt64sIZgwD2dUM+FD4j+JBnctJx1JGn9zz56YTXu4PDwoQEZUv/K0j60T4dCDXuBQACY3IWxQcefTZqo/f67FjfflwU6g+61t58/426VGoDNemz2pIANKdrjFQWRz7GQEpIAJfXLye0akMq+/n+pjF/Cg"

const vecPull1From53of5Ep6B64 = "AQEAAAAAAAAABgAAAABrHKeAAAUw3vmbIxSbwTuMYrdrxTKiYJawH61XvKMSb+F5qWRwzQACAAAEQmTM3GAIAAAAAAAAAAABAAUDkBSLJS99hy3OhUNTZ+jFkOEWyt5WLVlDA/JF48QQxLpOF3uVoIRL67T7b1IEZ5ZLaDN1tnd9de76z+cMUZJx//HHBJo95hCG41fsWD0aias+wUdFr7sv0OtbKTmJ+gHkAMcDAACEljbQi5/Zm+gUML24OqhgVoQneyhtvoxzeTVvrmZFkHV/kCpnWNH4BB+0+p0Vkwv/EQ35ZFfczvolEIwxn4sMAAFIqBeAsLbAHyTqFMQUlXQQ23riwhmDAPZ1Qz4UPiP4kGdy0nHUkaf3PPnphNe7g8PChARlS/8rSPrRPh0INe4FAAJjchbFBx59Nmqj9/rsWN9+XBTqD7rW3nz/jbpUagM16bPakgA0p2uMVBZHPsZASkgAl9cvJ7RqQyr7+f6mMX8K"

var vecPubHexes = [5]string{
	"8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c",
	"8139770ea87d175f56a35466c34c7ecccb8d8a91b4ee37a25df60f5b8fc9b394",
	"ed4928c628d1c2c6eae90338905995612959273a5c63f93636c14614ac8737d1",
	"ca93ac1705187071d67b83c7ff0efe8108e8ec4530575d7726879333dbdabe7c",
	"6e7a1cdd29b0b78fd13af4c5598feff4ef2a97166e3ca6f2e4fbfccd80505bf1",
}

var (
	v3Sponsor = chain.PackageAddress("gno.land/r/test/v3sponsor")
	v3Val0    = chain.PackageAddress("gno.land/r/test/v3val0")
	v3Val1    = chain.PackageAddress("gno.land/r/test/v3val1")
	v3Val2    = chain.PackageAddress("gno.land/r/test/v3val2")
	v3Val3    = chain.PackageAddress("gno.land/r/test/v3val3")
	v3Val4    = chain.PackageAddress("gno.land/r/test/v3val4")
)

func setCtx(caller address, send chain.Coins, unixSec int64, height int64) {
	ctx := testing.GetContext()
	ctx.ChainID = vecChainID
	ctx.Height = height
	ctx.Time = time.Unix(unixSec, 0)
	ctx.OriginCaller = caller
	ctx.OriginSend = send
	ctx.CurrentRealm = testing.NewUserRealm(caller)
	testing.SetContext(ctx)
}

func ensureCommitteeEpoch6(cur realm) {
	if committee.ActiveCount() == 0 {
		setCtx(committee.Admin(), nil, vecNow, 100)
		payouts := [5]address{v3Val0, v3Val1, v3Val2, v3Val3, v3Val4}
		for i, pkHex := range vecPubHexes {
			committee.AddSigner(cross(cur), pkHex, "v3-node-"+string(rune('0'+i)), "org-"+string(rune('a'+i)), "reg-"+string(rune('a'+i)), payouts[i])
		}
	}
}

func resetOracleV3(cur realm) {
	ensureCommitteeEpoch6(cur)
	adminAddr := DefaultInitialAdmin
	setCtx(adminAddr, nil, vecNow, 100)

	selfPkgPath = "gno.land/r/astrooracle/oracle_v3"
	admin = adminAddr
	pendingAdmin = ""
	guardian = adminAddr
	globalPaused = false
	maxPublishAgeSec = DefaultMaxPublishAgeSec
	maxFutureSkewSec = DefaultMaxFutureSkewSec
	feeEscrowEnabled = false
	requireFeePayment = false
	feedsByName = make(map[string]*feedState)
	feedsByID = make(map[uint16]*feedState)

	names := [5]string{"ATOM/USD", "BTC/USD", "ETH/USD", "GNOT/USD", "USDC/USD"}
	for i, name := range names {
		id := uint16(i + 1)
		RegisterFeed(cross(cur), id, name, 8, 300, 1000, 3000, 300, 64)
	}
}

func TestOracleV3EndToEndBatchPullAndEscrow(cur realm, t *testing.T) {
	resetOracleV3(cur)

	// 1. Stateless pull verification before any state write.
	setCtx(v3Sponsor, nil, vecNow, 101)
	pullPD, err := VerifyPullBase64(vecPull1From53of5Ep6B64)
	if err != nil {
		t.Fatalf("VerifyPullBase64 failed: %v", err)
	}
	if pullPD.FeedID != "BTC/USD" || pullPD.Price != 4683205500000 || pullPD.SignerCount != 3 || pullPD.RoundID != 0 {
		t.Fatalf("unexpected pull PriceData: %+v", pullPD)
	}

	// 2. Single-verification batch update for all 5 feeds (free policy initially).
	updated, skipped := UpdateBatchBase64(cross(cur), vecBatch5Feeds3of5Ep6B64)
	if updated != 5 || skipped != 0 {
		t.Fatalf("UpdateBatchBase64 = (%d, %d), want (5, 0)", updated, skipped)
	}

	btc, err := GetPriceStrict("BTC/USD", 60)
	if err != nil || btc.Price != 4683205500000 || btc.RoundID != 1 {
		t.Fatalf("GetPriceStrict(BTC/USD) = (%+v, %v)", btc, err)
	}
	atom, err := GetLatestPriceByID(1)
	if err != nil || atom.Price != 100405000 {
		t.Fatalf("GetLatestPriceByID(1) = (%+v, %v)", atom, err)
	}
	norm6, err := GetPriceNormalized("USDC/USD", 60, 6)
	if err != nil || norm6.Price != 1000600 || norm6.Decimals != 6 {
		t.Fatalf("GetPriceNormalized(USDC/USD, 6) = (%+v, %v)", norm6, err)
	}

	// 3. Replaying same batch skips all 5 cleanly without panic.
	upd2, skip2 := UpdateBatchBase64(cross(cur), vecBatch5Feeds3of5Ep6B64)
	if upd2 != 0 || skip2 != 5 {
		t.Fatalf("replay batch = (%d, %d), want (0, 5)", upd2, skip2)
	}

	// 4. VerifyAndUpdatePullBase64 handles same-tick replay idempotently without panic.
	cachedPull, err := VerifyAndUpdatePullBase64(cross(cur), vecPull1From53of5Ep6B64, vecTs, 60)
	if err != nil || cachedPull.Price != 4683205500000 || cachedPull.RoundID != 0 {
		t.Fatalf("VerifyAndUpdatePullBase64 same-tick = (%+v, %v)", cachedPull, err)
	}

	// 5. Cross-realm fee_escrow integration: reset feed timestamps, enable fee policy, sponsor deposits, and settle on pull/update.
	feedsByID[2].lastBatchTs = 0
	oracleAddr := chain.PackageAddress("gno.land/r/astrooracle/oracle_v3")
	escrowAddr := chain.PackageAddress("gno.land/r/astrooracle/fee_escrow")
	setCtx(fee_escrow.Admin(), nil, vecNow, 102)
	fee_escrow.SetAuthorizedCaller(cross(cur), oracleAddr, true)
	setCtx(admin, nil, vecNow, 102)
	SetFeePolicy(cross(cur), true, true)

	testing.IssueCoins(escrowAddr, chain.NewCoins(chain.NewCoin(fee_escrow.DenomUgnot, 5000)))
	setCtx(v3Sponsor, chain.NewCoins(chain.NewCoin(fee_escrow.DenomUgnot, 5000)), vecNow, 102)
	fee_escrow.DepositSubscription(cross(cur))

	setCtx(v3Sponsor, nil, vecNow, 103)
	pdPaid, err := VerifyAndUpdatePullBase64(cross(cur), vecPull1From53of5Ep6B64, vecTs, 60)
	if err != nil || pdPaid.RoundID != 2 {
		t.Fatalf("paid VerifyAndUpdatePullBase64 = (%+v, %v)", pdPaid, err)
	}
	if fee_escrow.SubscriptionOf(v3Sponsor) != 4000 {
		t.Fatalf("expected sponsor escrow balance 4000 after 1000 ugnot settlement, got %d", fee_escrow.SubscriptionOf(v3Sponsor))
	}

	// 6. ExportStateJSON & Render checks.
	stateJSON := ExportStateJSON()
	if !strings.Contains(stateJSON, `"BTC/USD"`) || !strings.Contains(stateJSON, `"committee_epoch":6`) {
		t.Fatalf("unexpected ExportStateJSON: %s", stateJSON)
	}
	md := Render("")
	if !strings.Contains(md, "BTC/USD") || !strings.Contains(md, "AstroOracle v3") {
		t.Fatalf("unexpected Render: %s", md)
	}
}

func TestGasOracleV3_UpdateBatchBase64_5Feeds_3Signers(cur realm, t *testing.T) {
	resetOracleV3(cur)
	setCtx(v3Sponsor, nil, vecNow, 200)
	u, s := UpdateBatchBase64(cross(cur), vecBatch5Feeds3of5Ep6B64)
	if u != 5 || s != 0 {
		t.Fatalf("unexpected (%d, %d)", u, s)
	}
}

func TestGasOracleV3_UpdateBatchRaw_5Feeds_3Signers(cur realm, t *testing.T) {
	resetOracleV3(cur)
	raw, err := base64.RawStdEncoding.DecodeString(vecBatch5Feeds3of5Ep6B64)
	if err != nil {
		t.Fatalf("b64 decode: %v", err)
	}
	setCtx(v3Sponsor, nil, vecNow, 201)
	u, s := UpdateBatch(cross(cur), raw)
	if u != 5 || s != 0 {
		t.Fatalf("unexpected (%d, %d)", u, s)
	}
}

func TestGasOracleV3_VerifyPullBase64_1Feed(cur realm, t *testing.T) {
	resetOracleV3(cur)
	setCtx(v3Sponsor, nil, vecNow, 202)
	pd, err := VerifyPullBase64(vecPull1From53of5Ep6B64)
	if err != nil || pd.Price != 4683205500000 {
		t.Fatalf("pull err=%v pd=%+v", err, pd)
	}
}

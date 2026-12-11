// PKGPATH: gno.land/r/astrooracle/boltcaller
package boltcaller

import (
	"chain"
	"strings"
	"testing"
	"time"

	"gno.land/r/astrooracle/bolt_v2"
	"gno.land/r/astrooracle/oracle_v2"
)

const (
	s1Pub = "59f33f0b01d82ab1c03081a9540c2194497c0f8cc6aec473ffb96f34d18476ac"
	s2Pub = "0eb3fac0c980ab7f6da736f5336a53e9b58d78e80c266d935fdae909a077c3ba"
	s3Pub = "9f5a117dde14829784dc2a23a42089ce4d27aff5e3234d86ff07b84360a7ddc3"

	v2BoltSameTs     = "151000000,1700000090,59f33f0b01d82ab1c03081a9540c2194497c0f8cc6aec473ffb96f34d18476ac,8ddcee12d84d8f3287b46c6e9b669ed9cf29966dc4d18399bf5a465febde8080e43b8e351ef4881f1887ca8b194613bfdc14933c8e86be2345d595400339cc08;151000000,1700000090,0eb3fac0c980ab7f6da736f5336a53e9b58d78e80c266d935fdae909a077c3ba,ce253afec641e391fa7932b843a288fed58f0885dd9be2df6eb3f61cafad17784a5ca34ac5641e8b764436de8550df05d059dbd6c0b44490e9f54fef44346d04;151000000,1700000090,9f5a117dde14829784dc2a23a42089ce4d27aff5e3234d86ff07b84360a7ddc3,4c3270a1e4b66f6d6447d2baf945fcbe078473ea0d264d39faf1fadeea62e281b09691ce0bbb7caf02d6aea899a4bacea5a30ecc7b8784e5cf7acc952dedce03"
	v2BoltPostCommit = "150000000,1700000100,59f33f0b01d82ab1c03081a9540c2194497c0f8cc6aec473ffb96f34d18476ac,29befff9920b57a711f6e17f8ab9b80740ae6db47db974f82c21f69e1d316945e85f1f8cfd594b201f828055fa1c03c01aed23b6ee630c8e93b7f6b4f01c2e03;151000000,1700000101,0eb3fac0c980ab7f6da736f5336a53e9b58d78e80c266d935fdae909a077c3ba,18a7bf2348c3e7d0d449dd05de6463e939aeab8c4eb092b28a46525abb3460b1428688483871fb3ea2c589e26c067fb2ac38c6afb79f67b39684f716f1a67300;152000000,1700000102,9f5a117dde14829784dc2a23a42089ce4d27aff5e3234d86ff07b84360a7ddc3,81f7d3415a8df17f93d046488b06c07ed6d3e5ce3946af0f004e4b516f49d891c85bc569369885525457b740630fe2b2cf0d6598a1502835bea6d8ac9142000a"
	v2BoltFavorLong  = "140000000,1700000110,59f33f0b01d82ab1c03081a9540c2194497c0f8cc6aec473ffb96f34d18476ac,efea66cc3d8689769f548b7393bf9510bdd0123e84a99b9d169daa183f72053ee31a20b08fa8b98b438d8057781fc47dcfd5cd585553a79c25003930a44fb304;140000000,1700000111,0eb3fac0c980ab7f6da736f5336a53e9b58d78e80c266d935fdae909a077c3ba,45f917d414acbfa27e79152a9c4f8f3996645d0717f7a638b690dd7b26b4ac6b5fa9b4d543387772324b95afa5d9d47a86bbe9dbfb33d089c440c6e77e3b8908;140000000,1700000112,9f5a117dde14829784dc2a23a42089ce4d27aff5e3234d86ff07b84360a7ddc3,154e6525cdf025c5689a27f3feb93e3e7244cae032ea3f626960e58caaa0c110deddbe4acf7a9c60bbb98460e34cb96ce70bd9a8fa6e9d58112c9f3684eb810f"
	v2BoltFavorShort = "162000000,1700000120,59f33f0b01d82ab1c03081a9540c2194497c0f8cc6aec473ffb96f34d18476ac,e7ca7ba1b5057f784f470b5596fba172135621b278b126316b0a3d12e7807db27a38bc9b94703e3ad82dabe9ff8262e3a326d925b49a5fc9c9ba7677c296e80e;162000000,1700000121,0eb3fac0c980ab7f6da736f5336a53e9b58d78e80c266d935fdae909a077c3ba,3ba3c2c78603ded4de74d8f344cc5b0c7008373be1839bd809a57a3bf1c774706fd655a354c34207731b3251a0c74c471e83ea0d66dbd326f3cd8b8abb4a5809;162000000,1700000122,9f5a117dde14829784dc2a23a42089ce4d27aff5e3234d86ff07b84360a7ddc3,e9b5c4879efbe6db9fe2e4125cdb153574dcf987da224079ee939c414b613faf57d4f9d910c370cfb7504b1f7d1da461a0091c675170783bcd5787374464af0a"
)

func assertBoltPanics(label string, fn func()) {
	if r := revive(fn); r == nil {
		panic(label + ": expected panic, got none")
	}
}

func main(cur realm) {
	oracleAdm := oracle_v2.Admin()
	if oracleAdm == "" {
		panic("oracle_v2.Admin() is empty")
	}

	trader := chain.PackageAddress("gno.land/r/test/trader")
	ctx := testing.GetContext()
	ctx.ChainID = "dev"
	ctx.Height = 100
	ctx.Time = time.Unix(1700000090, 0)
	ctx.OriginCaller = oracleAdm
	ctx.CurrentRealm = testing.NewUserRealm(oracleAdm)
	testing.SetContext(ctx)

	oracle_v2.AddSigner(cross(cur), s1Pub, "s1")
	oracle_v2.AddSigner(cross(cur), s2Pub, "s2")
	oracle_v2.AddSigner(cross(cur), s3Pub, "s3")
	oracle_v2.SetThreshold(cross(cur), 3)
	oracle_v2.RegisterFeed(cross(cur), "GNOT/USD", 8, 300, 2000, 3000, 300, 60, 15, 30, 8)

	// Switch to trader at block 100, t=1700000090
	ctx.OriginCaller = trader
	ctx.CurrentRealm = testing.NewUserRealm(trader)
	testing.SetContext(ctx)

	id1 := bolt_v2.CommitOrder(cross(cur), "GNOT/USD", "LONG", 151000000000, 100000, 155000000)
	id2 := bolt_v2.CommitOrder(cross(cur), "GNOT/USD", "LONG", 302000000000, 100000, 155000000)
	if bolt_v2.ActiveOrderCount() != 2 {
		panic("expected 2 active orders")
	}

	// Same-block settle must fail (1-block delay).
	assertBoltPanics("same block settle", func() {
		bolt_v2.SettleOrder(cross(cur), id1, v2BoltPostCommit)
	})

	// Trader free-option / last-look cancel inside settle window MUST fail.
	ctx.Height = 101
	ctx.Time = time.Unix(1700000105, 0)
	testing.SetContext(ctx)
	assertBoltPanics("early trader cancel", func() {
		bolt_v2.CancelExpiredOrder(cross(cur), id1)
	})

	// Empty packedObs and same-timestamp lookahead tick MUST fail.
	assertBoltPanics("empty packedObs", func() {
		bolt_v2.SettleOrder(cross(cur), id1, "")
	})
	assertBoltPanics("timestamp equal to commit_time", func() {
		bolt_v2.SettleOrder(cross(cur), id1, v2BoltSameTs)
	})

	// Parallel same-block, same-tick settlement AND out-of-order settle (#2 before #1) MUST both succeed.
	fill2, base2 := bolt_v2.SettleOrder(cross(cur), id2, v2BoltPostCommit)
	if fill2 != 151000000 || base2 != 200000000000 {
		panic("unexpected order 2 fill")
	}
	fill1, base1 := bolt_v2.SettleOrder(cross(cur), id1, v2BoltPostCommit)
	if fill1 != 151000000 || base1 != 100000000000 {
		panic("unexpected order 1 fill")
	}
	if bolt_v2.ActiveOrderCount() != 0 {
		panic("expected ActiveOrderCount == 0 after settling")
	}

	// Double-settle MUST panic.
	assertBoltPanics("double settle", func() {
		bolt_v2.SettleOrder(cross(cur), id1, v2BoltPostCommit)
	})

	// Directional slippage checks.
	ctx.Height = 102
	ctx.Time = time.Unix(1700000105, 0)
	testing.SetContext(ctx)
	idLongOK := bolt_v2.CommitOrder(cross(cur), "GNOT/USD", "LONG", 140000000000, 100000, 151000000)
	idLongBad := bolt_v2.CommitOrder(cross(cur), "GNOT/USD", "LONG", 151000000000, 100000, 151000000)
	idShortOK := bolt_v2.CommitOrder(cross(cur), "GNOT/USD", "SHORT", 162000000000, 100000, 151000000)
	idShortBad := bolt_v2.CommitOrder(cross(cur), "GNOT/USD", "SHORT", 140000000000, 100000, 151000000)
	idExp := bolt_v2.CommitOrder(cross(cur), "GNOT/USD", "LONG", 100000000000, 100000, 155000000)

	ctx.Height = 103
	ctx.Time = time.Unix(1700000115, 0)
	testing.SetContext(ctx)
	fl, bl := bolt_v2.SettleOrder(cross(cur), idLongOK, v2BoltFavorLong)
	if fl != 140000000 || bl != 100000000000 {
		panic("unexpected favorable LONG fill")
	}
	assertBoltPanics("unfavorable SHORT fill", func() {
		bolt_v2.SettleOrder(cross(cur), idShortBad, v2BoltFavorLong)
	})

	ctx.Height = 104
	ctx.Time = time.Unix(1700000125, 0)
	testing.SetContext(ctx)
	fs, bs := bolt_v2.SettleOrder(cross(cur), idShortOK, v2BoltFavorShort)
	if fs != 162000000 || bs != 100000000000 {
		panic("unexpected favorable SHORT fill")
	}
	assertBoltPanics("unfavorable LONG fill", func() {
		bolt_v2.SettleOrder(cross(cur), idLongBad, v2BoltFavorShort)
	})

	// Advance past MaxSettleWindowSec (180s) to cancel idExp, idLongBad, idShortBad and verify storage drops to 0.
	ctx.Height = 105
	ctx.Time = time.Unix(1700000105+bolt_v2.MaxSettleWindowSec+1, 0)
	testing.SetContext(ctx)
	bolt_v2.CancelExpiredOrder(cross(cur), idExp)
	bolt_v2.CancelExpiredOrder(cross(cur), idLongBad)
	bolt_v2.CancelExpiredOrder(cross(cur), idShortBad)
	if bolt_v2.ActiveOrderCount() != 0 {
		panic("expected ActiveOrderCount == 0 after cancel")
	}

	jsonOut := bolt_v2.ExportBoltJSON()
	if !strings.Contains(jsonOut, `"settled_count":4`) || !strings.Contains(jsonOut, `"cancelled_count":3`) || !strings.Contains(jsonOut, `"active_count":0`) {
		panic("unexpected ExportBoltJSON: " + jsonOut)
	}
	rendered := bolt_v2.Render("")
	if !strings.Contains(rendered, "Astro Bolt v2") {
		panic("unexpected Render: " + rendered)
	}
	println("ok")
}

// Output:
// ok

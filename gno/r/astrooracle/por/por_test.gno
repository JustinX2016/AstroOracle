package por

import (
	"chain"
	"strings"
	"testing"
	"time"

	"gno.land/r/astrooracle/oracle"
)

const (
	porPub1 = "8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c"
	porPub2 = "8139770ea87d175f56a35466c34c7ecccb8d8a91b4ee37a25df60f5b8fc9b394"
	porPub3 = "ed4928c628d1c2c6eae90338905995612959273a5c63f93636c14614ac8737d1"

	porHealthy  = "10150000000|10000000000|100000000|1700000600|8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c|e2910e9f57eb9bbd23bc315a38bc31648a742750daa698e54b11b0ca8ec91c51e1b6c783baf051e56c29d561922ba9cf2029b2ae0f8f8f4e4f69197ee7e9ee07;10150000000|10000000000|100000000|1700000600|8139770ea87d175f56a35466c34c7ecccb8d8a91b4ee37a25df60f5b8fc9b394|aab8f27d458e5b0c5f1fac4b2ecce01b60d1e4439c8b4008ef56f03f971482dc71a740913e24c7d59e2262d4c823767854e59acf7a586bb31ddf34787e9cba0b;10150000000|10000000000|100000000|1700000600|ed4928c628d1c2c6eae90338905995612959273a5c63f93636c14614ac8737d1|a0fef42b977c58b9f5c6b0a17da15342310c181f7c39cbe53a1939b8bba59d4dac8a134b951753c542e9eba7db25c9446b984ec910652b7299960452550cc10a"
	porUnder    = "9600000000|10000000000|100000000|1700000660|8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c|4c717b2df1e2e5662406de23c4759f33a4097b5f8b1849077ddf8a4d8d07fc1195deff12e56eeeac31d285179fe02c2dfbd993d11ab907fa1212b1772cb3a70a;9600000000|10000000000|100000000|1700000660|8139770ea87d175f56a35466c34c7ecccb8d8a91b4ee37a25df60f5b8fc9b394|92f7ea9890f062cffa6e453818c32a2a49355735c5087514b716f118071bb5f882fc0dd1e429b94fa5b4fb8facb78f9956916bb27774cec1dc95da1f78373509;9600000000|10000000000|100000000|1700000660|ed4928c628d1c2c6eae90338905995612959273a5c63f93636c14614ac8737d1|63b517967173311d2cdf32a974eda135b91cd460d7313f187d85fb17d38345738ac30f0ee81e29222113f1b192bea34f3118a812503e0de0a22feccc3ff26508"
	porRecovery = "10500000000|10000000000|100000000|1700000720|8a88e3dd7409f195fd52db2d3cba5d72ca6709bf1d94121bf3748801b40f6f5c|996f54c3115ddc111ced89e1c93fc236396e718987a8290e11a3d161b84d9cfb78a26c8d657bf76749d9af13676e0af7cd3c6f469b030dd446d30dc7a7a2570c;10500000000|10000000000|100000000|1700000720|8139770ea87d175f56a35466c34c7ecccb8d8a91b4ee37a25df60f5b8fc9b394|e9148bed64b2c190f3c7342bafd47e628c204117f06b7ab2d9769eea86f5706000eaf93f1700db75119282d967b43e1634384c26403dd35fca5995ae85e2100c;10500000000|10000000000|100000000|1700000720|ed4928c628d1c2c6eae90338905995612959273a5c63f93636c14614ac8737d1|9354ba3f8a6c9239820df76ace6eede302325759df7807b7d435c721183e1a525aac8c97349265987c0468b0c59213588af2115ceb2515d09489681a8bca6b04"
)

func TestPoRAttestationAndMintGuardCircuitBreaker(cur realm, t *testing.T) {
	ctx := testing.GetContext()
	ctx.ChainID = "dev"
	ctx.Height = 300
	ctx.Time = time.Unix(1700000605, 0)
	ctx.OriginCaller = chain.PackageAddress("gno.land/r/test/admin")
	testing.SetContext(ctx)

	if oracle.Admin() == "" {
		oracle.BootstrapAdmin(cross(cur))
	}
	oracle.AddSigner(cross(cur), porPub1, "por-s1")
	oracle.AddSigner(cross(cur), porPub2, "por-s2")
	oracle.AddSigner(cross(cur), porPub3, "por-s3")
	oracle.SetThreshold(cross(cur), 3)

	ConfigureReserveFeed(cross(cur), "stGNOT/GNOT", "stGNOT", "AstroStake Validator Escrow", "LST", 6, 10000, 3600, 11000000000)

	round1 := UpdateReservePacked(cross(cur), "stGNOT/GNOT", porHealthy)
	if round1 != 1 {
		t.Fatalf("expected round 1, got %d", round1)
	}
	ok, reason := AssertMintAllowed("stGNOT/GNOT", 100000000)
	if !ok {
		t.Fatalf("expected healthy mint allowed, got %s", reason)
	}
	okTooBig, reasonTooBig := AssertMintAllowed("stGNOT/GNOT", 500000000)
	if okTooBig || reasonTooBig != "mint_breaches_backing_ratio" {
		t.Fatalf("expected backing breach guard, got ok=%v reason=%s", okTooBig, reasonTooBig)
	}

	// Undercollateralized drop to 96.00% should trip auto circuit breaker
	ctx.Height = 301
	ctx.Time = time.Unix(1700000665, 0)
	testing.SetContext(ctx)
	UpdateReservePacked(cross(cur), "stGNOT/GNOT", porUnder)
	okUnder, reasonUnder := AssertMintAllowed("stGNOT/GNOT", 1)
	if okUnder || reasonUnder != "undercollateralized_circuit_breaker" {
		t.Fatalf("expected circuit breaker trip, got ok=%v reason=%s", okUnder, reasonUnder)
	}

	// Healthy recovery attestation resets AutoPaused cleanly
	ctx.Height = 302
	ctx.Time = time.Unix(1700000725, 0)
	testing.SetContext(ctx)
	UpdateReservePacked(cross(cur), "stGNOT/GNOT", porRecovery)
	okRec, reasonRec := AssertMintAllowed("stGNOT/GNOT", 200000000)
	if !okRec {
		t.Fatalf("expected recovery mint allowed, got %s", reasonRec)
	}

	jsonOut := ExportPoRJSON()
	if !strings.Contains(jsonOut, `"reserve_id":"stGNOT/GNOT"`) || !strings.Contains(jsonOut, `"mint_allowed":true`) {
		t.Fatalf("unexpected ExportPoRJSON:\n%s", jsonOut)
	}
	rendered := Render("")
	if !strings.Contains(rendered, "Astro Proof of Reserve") || !strings.Contains(rendered, "105.00%") {
		t.Fatalf("unexpected Render:\n%s", rendered)
	}
}

package por_v2

import (
	"strings"
	"testing"
	"time"

	"gno.land/r/astrooracle/oracle_v2"
)

const (
	porPub1 = "a7a35913b32eec30831d6f57e7dca249903dea012bc2ca65206c4fc91b9abdf8"
	porPub2 = "4d3d31e48d663d7595a19567b2f0c6a42cdb26beb7adaf2610afbdff918377b9"
	porPub3 = "eeed4d39471b2467f100bc590b82dea14dd340e1ec4761e9ff6fd3c06cb5dda8"

	porHealthy  = "10150000000|10000000000|100000000|1700000600|a7a35913b32eec30831d6f57e7dca249903dea012bc2ca65206c4fc91b9abdf8|14af9d723f3ba2f95e43a672a5a44930fd0e6f11ec8c957eded693fb4df8f8cd9599623817fd534910f1f79dfcc3e5030c2402da02b0edfd7ccc173d9b56840b;10150000000|10000000000|100000000|1700000600|4d3d31e48d663d7595a19567b2f0c6a42cdb26beb7adaf2610afbdff918377b9|cd25dc564255087c351d17860f4a9a8369f6ab8f09b9d50856e18446721aff940b332e4d4ff04c8360ed78e1066f65791656cd05e1963f12ad5e1e5155a47d03;10150000000|10000000000|100000000|1700000600|eeed4d39471b2467f100bc590b82dea14dd340e1ec4761e9ff6fd3c06cb5dda8|a2eff70bf5c96b525614626656f5eb7a746f0bafc27cb06dbc4c7ecee639da03b559833a3277295f6be81fa5d65ae340a44186f94a6935d7614a5667e6c9af0c"
	porUnder    = "9600000000|10000000000|100000000|1700000660|a7a35913b32eec30831d6f57e7dca249903dea012bc2ca65206c4fc91b9abdf8|6ed62889c505582843229296997b235d7e620e371f3cf7fa1979625a67d8988e5946f2d2249316506cfd3f9b297ce57a2af10b434b22ffc31567c067b612cc03;9600000000|10000000000|100000000|1700000660|4d3d31e48d663d7595a19567b2f0c6a42cdb26beb7adaf2610afbdff918377b9|3a1e6dba43a6c58ff8a65d784c0d000a79ab4b49adcacc00ab6bc720cc875f6317a5ab523b7d6fdb673aa22ff1b0ad478acd06f384b06b9593df969f0822a40c;9600000000|10000000000|100000000|1700000660|eeed4d39471b2467f100bc590b82dea14dd340e1ec4761e9ff6fd3c06cb5dda8|bf825b1690e5c900a409a886786df1f94d1ebcd591b424b65eabb6af5e5ed7c80ead2b6c71369b02e28a6db3faa0b17ea7e9771934a9acbced13a96ff6f6b50f"
	porRecovery = "10500000000|10000000000|100000000|1700000720|a7a35913b32eec30831d6f57e7dca249903dea012bc2ca65206c4fc91b9abdf8|e21252fb9180b0a140e36058eab39d9c09c49cc61ddd24d5d39b4c0b8cd8f34ca077aedec218c12c18ecdac8317ca1bdf5ceb08fa228c1f6203555313a645f02;10500000000|10000000000|100000000|1700000720|4d3d31e48d663d7595a19567b2f0c6a42cdb26beb7adaf2610afbdff918377b9|a4c7f2ad2f0910de4ad1354c0f6b8f0ae74f9513b3443c897a4ecd0e699ce1b50f20bae2fb4cec8ec942d4e155b4e9fa30516c96db60797b260327db8285e200;10500000000|10000000000|100000000|1700000720|eeed4d39471b2467f100bc590b82dea14dd340e1ec4761e9ff6fd3c06cb5dda8|d0d90e39a31978425f70af925fcd9b1dcf8dc56c333117d5c0ba44897ee78b1f3b199f8f249fb79f4a7de184ab314122dcc4e0803e5b37fe743adc2646f08103"
)

func setTestCtx(caller address, height int64, unixSec int64) {
	ctx := testing.GetContext()
	ctx.ChainID = "dev"
	ctx.Height = height
	ctx.Time = time.Unix(unixSec, 0)
	ctx.OriginCaller = caller
	ctx.CurrentRealm = testing.NewUserRealm(caller)
	testing.SetContext(ctx)
}

func TestPoRV2AttestationAndMintGuardCircuitBreaker(cur realm, t *testing.T) {
	adminAddr := oracle_v2.Admin()

	setTestCtx(adminAddr, 300, 1700000605)
	oracle_v2.AddSigner(cross(cur), porPub1, "por-v2-s1")
	setTestCtx(adminAddr, 300, 1700000605)
	oracle_v2.AddSigner(cross(cur), porPub2, "por-v2-s2")
	setTestCtx(adminAddr, 300, 1700000605)
	oracle_v2.AddSigner(cross(cur), porPub3, "por-v2-s3")
	setTestCtx(adminAddr, 300, 1700000605)
	oracle_v2.SetThreshold(cross(cur), 3)

	setTestCtx(adminAddr, 300, 1700000605)
	ConfigureReserveFeed(cross(cur), "stGNOT/GNOT", "stGNOT", "AstroStake Validator Escrow", "LST", 6, 10000, 3600, 11000000000)

	setTestCtx(adminAddr, 300, 1700000605)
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
	setTestCtx(adminAddr, 301, 1700000665)
	UpdateReservePacked(cross(cur), "stGNOT/GNOT", porUnder)
	okUnder, reasonUnder := AssertMintAllowed("stGNOT/GNOT", 1)
	if okUnder || reasonUnder != "undercollateralized_circuit_breaker" {
		t.Fatalf("expected circuit breaker trip, got ok=%v reason=%s", okUnder, reasonUnder)
	}

	// Healthy recovery attestation resets AutoPaused cleanly
	setTestCtx(adminAddr, 302, 1700000725)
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
	if !strings.Contains(rendered, "Astro Proof of Reserve (PoR v2)") || !strings.Contains(rendered, "105.00%") {
		t.Fatalf("unexpected Render:\n%s", rendered)
	}
}

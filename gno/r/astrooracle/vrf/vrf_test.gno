package vrf

import (
	"chain"
	"strings"
	"testing"
	"time"

	"gno.land/r/astrooracle/oracle_v2"
)

const (
	vrfPub1 = "ef3ea9e7c55bc505a55f911337f6491b8451002c8ba58a54023c49082d3a101a"
	vrfPub2 = "795bbf13af8abddbeb3cbaba5e6d214555b75954fc4375a0365656914d7474c2"
	vrfPub3 = "af78c98afc844b7f5630a1a57fd4c088b523f129b71b6f677498672524f660ba"

	vrfProofForward = "ef3ea9e7c55bc505a55f911337f6491b8451002c8ba58a54023c49082d3a101a,7051b3683caac5cc69468d8955b8eb104d54c08fafb24e3519c60b996c39d0a8b3dc5a550211115f34e1bad2a4809a4fd11e7d6b7db69c945d07067a09cb8002;795bbf13af8abddbeb3cbaba5e6d214555b75954fc4375a0365656914d7474c2,82e5c1a069c87361a56c07b62866671b7e5d676109f446962ee31be0bfc18a68897649fe841a913293a12c35d2525c32b5a736e89ba4dad18d41cae52c802908;af78c98afc844b7f5630a1a57fd4c088b523f129b71b6f677498672524f660ba,7e349f0b0f4f84b4c2abd308836a6b82b4fb58adab38f935225c0c10ceffc9c68aaaab2ee2dd130baf1336b40179780ed295f1e1be206e53dbb5616af7e34400"
	vrfProofReverse = "af78c98afc844b7f5630a1a57fd4c088b523f129b71b6f677498672524f660ba,7e349f0b0f4f84b4c2abd308836a6b82b4fb58adab38f935225c0c10ceffc9c68aaaab2ee2dd130baf1336b40179780ed295f1e1be206e53dbb5616af7e34400;795bbf13af8abddbeb3cbaba5e6d214555b75954fc4375a0365656914d7474c2,82e5c1a069c87361a56c07b62866671b7e5d676109f446962ee31be0bfc18a68897649fe841a913293a12c35d2525c32b5a736e89ba4dad18d41cae52c802908;ef3ea9e7c55bc505a55f911337f6491b8451002c8ba58a54023c49082d3a101a,7051b3683caac5cc69468d8955b8eb104d54c08fafb24e3519c60b996c39d0a8b3dc5a550211115f34e1bad2a4809a4fd11e7d6b7db69c945d07067a09cb8002"
	expectedOutHex  = "91bde2d186e1bf47f45f47cd1378493fc8cb559ec2a78be3f93cf390d024a48d"
	expectedWord0   = uint64(16821045462363820990)
)

func setCtx(caller address, height int64, ts int64) {
	ctx := testing.GetContext()
	ctx.ChainID = "dev"
	ctx.Height = height
	ctx.Time = time.Unix(ts, 0)
	ctx.OriginCaller = caller
	ctx.CurrentRealm = testing.NewUserRealm(caller)
	testing.SetContext(ctx)
}

func assertPanics(t *testing.T, fn func(), label string) {
	t.Helper()
	if r := revive(fn); r == nil {
		t.Fatalf("expected panic: %s", label)
	}
}

func setupOracleSignersForVRF(cur realm) {
	setCtx(oracle_v2.Admin(), 90, 1700000000)
	// Cleanly add missing signers
	existing := make(map[string]bool)
	for _, s := range oracle_v2.ListSigners() {
		existing[s.PubKeyHex] = true
	}
	if !existing[vrfPub1] {
		oracle_v2.AddSigner(cross(cur), vrfPub1, "vrf-test-1")
	}
	if !existing[vrfPub2] {
		oracle_v2.AddSigner(cross(cur), vrfPub2, "vrf-test-2")
	}
	if !existing[vrfPub3] {
		oracle_v2.AddSigner(cross(cur), vrfPub3, "vrf-test-3")
	}
	oracle_v2.SetThreshold(cross(cur), 3)
	oracle_v2.SetPaused(cross(cur), false)
}

func resetVRFState() {
	selfPkgPath = "gno.land/r/astrooracle/vrf"
	paused = false
	minConfirmBlocks = DefaultMinConfirmBlocks
	maxFulfillBlocks = DefaultMaxFulfillBlocks
	nextRequestID = 0
	fulfilledCount = 0
	cancelledCount = 0
	activeOrder = nil
	activeReqs = make(map[uint64]*VRFRequest)
	recentReqs = nil
	byID = make(map[uint64]*VRFRequest)
}

func TestVRFRequestVerifyOrderInvarianceAndCancel(cur realm, t *testing.T) {
	resetVRFState()
	setupOracleSignersForVRF(cur)

	operator := chain.PackageAddress("gno.land/r/test/operator_a")
	setCtx(operator, 100, 1700000100)

	// Invalid seed or word count panics
	assertPanics(t, func() {
		RequestRandomWords(cross(cur), "bad,seed", 3, "memo")
	}, "comma in seed")
	assertPanics(t, func() {
		RequestRandomWords(cross(cur), "ok-seed", 9, "memo")
	}, "numWords > 8")

	// Queue request #1
	reqID := RequestRandomWords(cross(cur), "loot-box-77", 3, "Arena Chest\nDrop")
	if reqID != 1 {
		t.Fatalf("expected requestID 1, got %d", reqID)
	}

	// Too early at height 100 (< 100 + 1)
	assertPanics(t, func() {
		FulfillRandomWords(cross(cur), 1, vrfProofForward)
	}, "fulfill too early")

	// Move to height 101: check stateless parity for both forward & reversed signer order
	setCtx(operator, 101, 1700000105)
	outFwd, wordsFwd, cntFwd, err := VerifyVRFProof(1, "loot-box-77", operator.String(), 100, 3, vrfProofForward)
	if err != nil || outFwd != expectedOutHex || cntFwd != 3 || wordsFwd[0] != expectedWord0 {
		t.Fatalf("forward verify mismatch: err=%v out=%s words=%v cnt=%d (req=%s)", err, outFwd, wordsFwd, cntFwd, operator.String())
	}
	outRev, wordsRev, _, err := VerifyVRFProof(1, "loot-box-77", operator.String(), 100, 3, vrfProofReverse)
	if err != nil || outRev != outFwd || wordsRev[0] != wordsFwd[0] {
		t.Fatalf("reversed order altered deterministic output: rev=%s fwd=%s", outRev, outFwd)
	}

	// Duplicate, insufficient, tampered proofs rejected
	firstEntry := strings.Split(vrfProofForward, ";")[0]
	assertPanics(t, func() {
		FulfillRandomWords(cross(cur), 1, firstEntry+";"+firstEntry+";"+firstEntry)
	}, "duplicate signer")
	assertPanics(t, func() {
		FulfillRandomWords(cross(cur), 1, firstEntry)
	}, "insufficient quorum")
	assertPanics(t, func() {
		FulfillRandomWords(cross(cur), 1, strings.Replace(vrfProofForward, "7051b3", "000000", 1))
	}, "tampered signature")

	// Fulfill cleanly (even with reversed proof order) -> active queue empties, output deterministic
	fulfilledHex := FulfillRandomWords(cross(cur), 1, vrfProofReverse)
	if fulfilledHex != expectedOutHex || len(activeReqs) != 0 || fulfilledCount != 1 {
		t.Fatalf("fulfill state unexpected: hex=%s active=%d fulfilled=%d", fulfilledHex, len(activeReqs), fulfilledCount)
	}

	// Double fulfill fails
	assertPanics(t, func() {
		FulfillRandomWords(cross(cur), 1, vrfProofForward)
	}, "double fulfill")

	// Pause RBAC blocks new requests
	adminAddr := oracle_v2.Admin()
	setCtx(operator, 102, 1700000110)
	assertPanics(t, func() {
		EmergencyPause(cross(cur))
	}, "non-guardian pause")

	setCtx(adminAddr, 102, 1700000110)
	EmergencyPause(cross(cur))
	setCtx(operator, 103, 1700000115)
	assertPanics(t, func() {
		RequestRandomWords(cross(cur), "paused-seed", 1, "test")
	}, "request while paused")

	setCtx(adminAddr, 103, 1700000115)
	SetPaused(cross(cur), false)

	// Queue request #2, let it expire past height 104 + 300, then CancelExpiredRequest
	setCtx(operator, 104, 1700000120)
	id2 := RequestRandomWords(cross(cur), "raffle-99", 2, "Raffle")
	assertPanics(t, func() {
		CancelExpiredRequest(cross(cur), id2)
	}, "cancel before expiry by user")

	setCtx(operator, 410, 1700003000)
	assertPanics(t, func() {
		FulfillRandomWords(cross(cur), id2, vrfProofForward)
	}, "fulfill after expiry")
	CancelExpiredRequest(cross(cur), id2)
	if cancelledCount != 1 || len(activeReqs) != 0 {
		t.Fatalf("expected cancelled=1 active=0, got %d / %d", cancelledCount, len(activeReqs))
	}

	jsonOut := ExportVRFJSON()
	if !strings.Contains(jsonOut, expectedOutHex) || !strings.Contains(jsonOut, `"16821045462363820990"`) {
		t.Fatalf("unexpected ExportVRFJSON: %s", jsonOut)
	}
	req1JSON := GetRequestJSON(1)
	if !strings.Contains(req1JSON, `"status":"FULFILLED"`) {
		t.Fatalf("unexpected GetRequestJSON(1): %s", req1JSON)
	}
	rendered := Render("")
	if !strings.Contains(rendered, "Astro VRF") || !strings.Contains(rendered, "16821045462363820990") {
		t.Fatalf("unexpected Render: %s", rendered)
	}
}

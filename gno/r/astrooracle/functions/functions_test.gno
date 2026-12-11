package functions

import (
	"chain"
	"strings"
	"testing"
	"time"

	"gno.land/r/astrooracle/oracle_v2"
)

const (
	fnPub1 = "ef3ea9e7c55bc505a55f911337f6491b8451002c8ba58a54023c49082d3a101a"
	fnPub2 = "795bbf13af8abddbeb3cbaba5e6d214555b75954fc4375a0365656914d7474c2"
	fnPub3 = "af78c98afc844b7f5630a1a57fd4c088b523f129b71b6f677498672524f660ba"

	funcPackedValid = "1700000200,ef3ea9e7c55bc505a55f911337f6491b8451002c8ba58a54023c49082d3a101a,d74007972331d7eb56c84c976412437ebdc82867005faa72ccf91832a2641680e09674e2e2f2141994272fb3cefd4b1df9d5c7ba3d08c550a8d4af9ff091db07;1700000201,795bbf13af8abddbeb3cbaba5e6d214555b75954fc4375a0365656914d7474c2,bf923901b9a9bfa87329d6ebb0726c10c98d2bbf3011881b92686bf57bdf6fe55f3e5ae4d03f07ef371851652c949c50294c609e9f114218ee33298ad309250b;1700000202,af78c98afc844b7f5630a1a57fd4c088b523f129b71b6f677498672524f660ba,1c8c7158bf5dcb154d42e1bf42be4bedf845b9b18277febb2eff337c1a03107c5683bc8c8e0c050cdf501c8f3f72a4d1c53fd6c4ec78deae7d14d3316f681008"
	funcPackedSpread = "1700000100,ef3ea9e7c55bc505a55f911337f6491b8451002c8ba58a54023c49082d3a101a,85a2c91336376bb0a2b69205b17acc07f87f721c811692ea220ff14ed7eb430201ca187ab50c9f3f44d9976b114106004a44945e71e505451c2c28f7f3b6be0e;1700000101,795bbf13af8abddbeb3cbaba5e6d214555b75954fc4375a0365656914d7474c2,7d8d6386217b42e5a3e384c87fe7cfc71ffa74b01455104d5c3b9c137f1dd6f5313e6cf960ff0e2a9197ca07a95f06efae51f1ddb0825bf5e103f46cb348ed09;1700000200,af78c98afc844b7f5630a1a57fd4c088b523f129b71b6f677498672524f660ba,f310409c2cf719db7df025dfa98f7ba35c12fb1f397a3d62ace8c6b06aa7529f1810930ce77fac4272a7a64924356b663a282cc4f6707f0826d59d65c74e870a"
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

func setupOracleSignersForFunc(cur realm) {
	setCtx(oracle_v2.Admin(), 90, 1700000000)
	existing := make(map[string]bool)
	for _, s := range oracle_v2.ListSigners() {
		existing[s.PubKeyHex] = true
	}
	if !existing[fnPub1] {
		oracle_v2.AddSigner(cross(cur), fnPub1, "fn-test-1")
	}
	if !existing[fnPub2] {
		oracle_v2.AddSigner(cross(cur), fnPub2, "fn-test-2")
	}
	if !existing[fnPub3] {
		oracle_v2.AddSigner(cross(cur), fnPub3, "fn-test-3")
	}
	oracle_v2.SetThreshold(cross(cur), 3)
	oracle_v2.SetPaused(cross(cur), false)
}

func resetFuncState() {
	selfPkgPath = "gno.land/r/astrooracle/functions"
	paused = false
	maxAgeSec = DefaultMaxAgeSec
	maxFutureSkewSec = DefaultMaxFutureSkewSec
	maxSpreadSec = DefaultMaxSpreadSec
	maxFulfillBlocks = DefaultMaxFulfillBlocks
	nextRequestID = 0
	fulfilledCount = 0
	cancelledCount = 0
	activeOrder = nil
	activeReqs = make(map[uint64]*FunctionRequest)
	recentReqs = nil
	byID = make(map[uint64]*FunctionRequest)
}

func TestFunctionsAttestVerifyTypesSpreadAndCancel(cur realm, t *testing.T) {
	resetFuncState()
	setupOracleSignersForFunc(cur)

	operator := chain.PackageAddress("gno.land/r/test/operator")
	setCtx(operator, 100, 1700000180)

	// Reject non-https URL and invalid valueType
	assertPanics(t, func() {
		SendRequest(cross(cur), "http://insecure.example.com/api", "$.x", "STRING", "")
	}, "non-https url")
	assertPanics(t, func() {
		SendRequest(cross(cur), "https://api.example.com/v1/price", "$.x", "FLOAT", "")
	}, "invalid value type")

	// Queue request #1
	reqID := SendRequest(cross(cur), "https://api.example.com/v1/price", "$.data.tag", "STRING", "Treasury Tag")
	if reqID != 1 {
		t.Fatalf("expected requestID 1, got %d", reqID)
	}

	// Timestamp spread > 60 rejected (1700000200 - 1700000100 = 100s)
	setCtx(operator, 101, 1700000205)
	assertPanics(t, func() {
		FulfillRequest(cross(cur), 1, 200, "a,b;c", funcPackedSpread)
	}, "spread > 60")

	// Stale age rejected when nowSec moves past 1700000200 + 120 = 1700000320
	setCtx(operator, 101, 1700000360)
	assertPanics(t, func() {
		FulfillRequest(cross(cur), 1, 200, "a,b;c", funcPackedValid)
	}, "stale age > 120s")

	// Back inside window at 1700000205: tampered resultValue rejected, duplicate signer rejected
	setCtx(operator, 101, 1700000205)
	assertPanics(t, func() {
		FulfillRequest(cross(cur), 1, 200, "tampered", funcPackedValid)
	}, "result mismatch")
	firstAtt := strings.Split(funcPackedValid, ";")[0]
	assertPanics(t, func() {
		FulfillRequest(cross(cur), 1, 200, "a,b;c", firstAtt+";"+firstAtt+";"+firstAtt)
	}, "duplicate signer")

	// Valid fulfillment with delimiter characters (",", ";") inside resultValue succeeds & clears active queue
	FulfillRequest(cross(cur), 1, 200, "a,b;c", funcPackedValid)
	if len(activeReqs) != 0 || fulfilledCount != 1 {
		t.Fatalf("expected active=0 fulfilled=1, got %d / %d", len(activeReqs), fulfilledCount)
	}

	// Typed result check rejects UINT64 with non-numeric "abc"
	if err := validateTypedResult("UINT64", "abc"); err == nil {
		t.Fatalf("expected ErrInvalidResult for non-uint64")
	}
	if err := validateTypedResult("BOOL", "true"); err != nil {
		t.Fatalf("unexpected error for BOOL true: %v", err)
	}

	// Pause RBAC
	adminAddr := oracle_v2.Admin()
	setCtx(operator, 102, 1700000210)
	assertPanics(t, func() {
		EmergencyPause(cross(cur))
	}, "non-guardian pause")
	setCtx(adminAddr, 102, 1700000210)
	EmergencyPause(cross(cur))
	setCtx(operator, 103, 1700000215)
	assertPanics(t, func() {
		SendRequest(cross(cur), "https://api.example.com/ok", "$.a", "UINT64", "")
	}, "send while paused")
	setCtx(adminAddr, 103, 1700000215)
	SetPaused(cross(cur), false)

	// Expiration cancel flow
	setCtx(operator, 104, 1700000220)
	id2 := SendRequest(cross(cur), "https://api.example.com/v2", "$.val", "UINT64", "TVL")
	setCtx(operator, 410, 1700003000)
	assertPanics(t, func() {
		FulfillRequest(cross(cur), id2, 200, "42", funcPackedValid)
	}, "fulfill after expiry")
	CancelExpiredRequest(cross(cur), id2)
	if cancelledCount != 1 || len(activeReqs) != 0 {
		t.Fatalf("expected cancelled=1 active=0, got %d / %d", cancelledCount, len(activeReqs))
	}

	jsonOut := ExportFunctionsJSON()
	if !strings.Contains(jsonOut, `"result_value":"a,b;c"`) || !strings.Contains(jsonOut, `"fulfilled_count":1`) {
		t.Fatalf("unexpected ExportFunctionsJSON: %s", jsonOut)
	}
	r1JSON := GetResultJSON(1)
	if !strings.Contains(r1JSON, `"status":"FULFILLED"`) {
		t.Fatalf("unexpected GetResultJSON(1): %s", r1JSON)
	}
	rendered := Render("")
	if !strings.Contains(rendered, "Astro Functions") || !strings.Contains(rendered, "a,b;c") {
		t.Fatalf("unexpected Render: %s", rendered)
	}
}

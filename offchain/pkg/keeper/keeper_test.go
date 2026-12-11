package keeper

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

type recordedCall struct {
	realm string
	fn    string
	args  []string
}

type mockCaller struct {
	calls []recordedCall
}

func (m *mockCaller) Call(_ context.Context, realmPath, funcName string, args []string, _ uint64, _, _ string) (string, error) {
	cp := append([]string(nil), args...)
	m.calls = append(m.calls, recordedCall{realm: realmPath, fn: funcName, args: cp})
	return "tx-" + funcName, nil
}

func wrapQEvalStr(jsonStr string) string {
	b, _ := json.Marshal(jsonStr)
	val := "(" + string(b) + " string)"
	resp := map[string]any{
		"jsonrpc": "2.0",
		"id":      1,
		"result": map[string]any{
			"response": map[string]any{
				"Data": base64.StdEncoding.EncodeToString([]byte(val)),
			},
		},
	}
	raw, _ := json.Marshal(resp)
	return string(raw)
}

func TestKeeperVRFConfirmDelayFulfillAndCancel(t *testing.T) {
	heightStr := "100"
	vrfStateJSON := `{"chain_id":"onyx-1","realm_path":"gno.land/r/test/vrf","paused":false,"min_confirm_blocks":2,"max_fulfill_blocks":50,"threshold":3,"signer_count":3,"active_requests":[{"id":1,"requester":"g1u1","seed":"s1","num_words":3,"request_height":99,"request_time":1700,"status":"PENDING"},{"id":2,"requester":"g1u2","seed":"s2","num_words":2,"request_height":40,"request_time":1600,"status":"PENDING"}],"recent_requests":[]}`
	fnStateJSON := `{"chain_id":"onyx-1","realm_path":"gno.land/r/test/functions","paused":false,"max_age_sec":120,"max_spread_sec":60,"max_fulfill_blocks":50,"threshold":3,"signer_count":3,"active_requests":[{"id":7,"requester":"g1u3","url":"https://www.astroteam.site/api/pull/health","json_path":"status","value_type":"STRING","request_height":98,"request_time":1700,"status":"PENDING"}],"recent_requests":[]}`

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/rpc/status":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"result": map[string]any{
					"sync_info": map[string]any{"latest_block_height": heightStr},
				},
			})
		case r.Method == http.MethodPost && r.URL.Path == "/rpc/":
			var rpcReq struct {
				Params struct {
					Data string `json:"data"`
				} `json:"params"`
			}
			_ = json.NewDecoder(r.Body).Decode(&rpcReq)
			exprBytes, _ := base64.StdEncoding.DecodeString(rpcReq.Params.Data)
			expr := string(exprBytes)
			if strings.Contains(expr, "ExportVRFJSON") {
				_, _ = w.Write([]byte(wrapQEvalStr(vrfStateJSON)))
			} else {
				_, _ = w.Write([]byte(wrapQEvalStr(fnStateJSON)))
			}
		case r.Method == http.MethodPost && r.URL.Path == "/api/vrf/v1/prove":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"request_id":    "1",
				"signer_count":  3,
				"threshold":     3,
				"quorum_met":    true,
				"packed_proofs": "pk1,sig1;pk2,sig2;pk3,sig3",
			})
		case r.Method == http.MethodPost && r.URL.Path == "/api/functions/v1/execute":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"request_id":          "7",
				"http_status":         200,
				"result_value":        "ok",
				"signer_count":        3,
				"threshold":           3,
				"quorum_met":          true,
				"packed_attestations": "1700,pk1,sig1;1700,pk2,sig2;1700,pk3,sig3",
			})
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	caller := &mockCaller{}
	k, err := New(Config{
		RPCURL:          srv.URL + "/rpc",
		VRFRealm:        "gno.land/r/test/vrf",
		VRFAPIURL:       srv.URL + "/api/vrf",
		FunctionsRealm:  "gno.land/r/test/functions",
		FunctionsAPIURL: srv.URL + "/api/functions",
		AutoCancel:      true,
	}, caller)
	if err != nil {
		t.Fatalf("New keeper: %v", err)
	}

	// Height 100: VRF #1 needs 99+2=101 (skip), VRF #2 expired (100 > 40+50 -> cancel), Fn #7 fulfill
	s1 := k.Step(context.Background())
	if s1.VRFFulfilled != 0 || s1.VRFCancelled != 1 || s1.FunctionsFulfilled != 1 {
		t.Fatalf("unexpected step1 summary: %+v", s1)
	}
	if len(caller.calls) != 2 {
		t.Fatalf("expected 2 calls on step1, got %d", len(caller.calls))
	}
	if caller.calls[0].fn != "CancelExpiredRequest" || len(caller.calls[0].args) != 1 || caller.calls[0].args[0] != "2" {
		t.Fatalf("unexpected VRF cancel call: %+v", caller.calls[0])
	}
	if caller.calls[1].fn != "FulfillRequest" || len(caller.calls[1].args) != 4 || caller.calls[1].args[0] != "7" || caller.calls[1].args[1] != "200" || caller.calls[1].args[2] != "ok" {
		t.Fatalf("unexpected Functions fulfill call: %+v", caller.calls[1])
	}

	// Height 101: VRF #1 reaches minConfirmBlocks (99+2=101 -> fulfill with 2 args)
	heightStr = "101"
	s2 := k.Step(context.Background())
	if s2.VRFFulfilled != 1 {
		t.Fatalf("expected VRF #1 fulfilled at height 101, got %+v", s2)
	}
	vrfCall := caller.calls[2]
	if vrfCall.fn != "FulfillRandomWords" || len(vrfCall.args) != 2 || vrfCall.args[0] != "1" {
		t.Fatalf("unexpected VRF fulfill call: %+v", vrfCall)
	}
}

func TestKeeperSSRFClientErrorLongBackoff(t *testing.T) {
	execCalls := 0
	fnStateJSON := `{"chain_id":"onyx-1","realm_path":"gno.land/r/test/functions","paused":false,"max_age_sec":120,"max_spread_sec":60,"max_fulfill_blocks":500,"threshold":3,"signer_count":3,"active_requests":[{"id":9,"requester":"g1u3","url":"https://127.0.0.1/bad","json_path":"status","value_type":"STRING","request_height":100,"request_time":1700,"status":"PENDING"}],"recent_requests":[]}`

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/rpc/status":
			_ = json.NewEncoder(w).Encode(map[string]any{"result": map[string]any{"sync_info": map[string]any{"latest_block_height": "105"}}})
		case r.Method == http.MethodPost && r.URL.Path == "/rpc/":
			_, _ = w.Write([]byte(wrapQEvalStr(fnStateJSON)))
		case r.Method == http.MethodPost && r.URL.Path == "/api/functions/v1/execute":
			execCalls++
			w.WriteHeader(http.StatusForbidden)
			_, _ = w.Write([]byte(`{"error":"blocked private/IP host"}`))
		}
	}))
	defer srv.Close()

	now := time.Unix(1_700_000_000, 0)
	k, err := New(Config{
		RPCURL:          srv.URL + "/rpc",
		FunctionsRealm:  "gno.land/r/test/functions",
		FunctionsAPIURL: srv.URL + "/api/functions",
	}, &mockCaller{})
	if err != nil {
		t.Fatalf("New: %v", err)
	}
	k.nowFn = func() time.Time { return now }

	s1 := k.Step(context.Background())
	if len(s1.Errors) != 1 || execCalls != 1 {
		t.Fatalf("expected 1 error & 1 exec call, got errors=%v execCalls=%d", s1.Errors, execCalls)
	}

	// 5m later still inside 10m HTTP 403 cooldown
	now = now.Add(5 * time.Minute)
	s2 := k.Step(context.Background())
	if execCalls != 1 || len(s2.Errors) != 0 {
		t.Fatalf("expected request skipped during 10m cooldown, got execCalls=%d errors=%v", execCalls, s2.Errors)
	}

	// 11m later cooldown expires and retries
	now = now.Add(6 * time.Minute)
	_ = k.Step(context.Background())
	if execCalls != 2 {
		t.Fatalf("expected retry after 10m cooldown expired, got execCalls=%d", execCalls)
	}
}

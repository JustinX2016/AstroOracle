package client

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func wrapQEvalRPCResponse(jsonBody string) string {
	gnoVal := "(" + func() string {
		b, _ := json.Marshal(jsonBody)
		return string(b)
	}() + " string)"
	resp := map[string]any{
		"jsonrpc": "2.0",
		"id":      1,
		"result": map[string]any{
			"response": map[string]any{
				"Data": base64.StdEncoding.EncodeToString([]byte(gnoVal)),
			},
		},
	}
	raw, _ := json.Marshal(resp)
	return string(raw)
}

func TestPhaseHJVRFAndFunctionsHTTPAndABCI(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodPost && r.URL.Path == "/api/vrf/v1/prove":
			_ = json.NewEncoder(w).Encode(VRFProveResponse{
				Domain:        "ASTRO_VRF_V1",
				ChainID:       "onyx-1",
				VRFRealm:      "gno.land/r/test/vrf",
				RequestID:     "1",
				RequestHeight: "1780500",
				NumWords:      4,
				OutputHex:     "abcd",
				Words:         []string{"11", "22", "33", "44"},
				Threshold:     3,
				SignerCount:   3,
				QuorumMet:     true,
				PackedProofs:  "pk1,sig1;pk2,sig2;pk3,sig3",
			})
		case r.Method == http.MethodPost && r.URL.Path == "/api/vrf/v1/verify":
			_ = json.NewEncoder(w).Encode(VRFVerifyResponse{
				Valid:         true,
				QuorumMet:     true,
				OutputMatched: true,
				VerifiedCount: 3,
				Threshold:     3,
			})
		case r.Method == http.MethodPost && r.URL.Path == "/api/functions/v1/execute":
			_ = json.NewEncoder(w).Encode(FunctionExecuteResponse{
				Domain:             "ASTRO_FUNC_V1",
				RequestID:          "1",
				URL:                "https://www.astroteam.site/api/pull/health",
				JSONPath:           "$.status",
				ValueType:          "STRING",
				HTTPStatus:         200,
				ResultValue:        "ok",
				Timestamp:          1796985000,
				Threshold:          3,
				SignerCount:        3,
				QuorumMet:          true,
				PackedAttestations: "1796985000,pk1,sig1;1796985000,pk2,sig2;1796985000,pk3,sig3",
			})
		case r.Method == http.MethodPost && r.URL.Path == "/rpc/":
			var rpcReq struct {
				Params struct {
					Data string `json:"data"`
				} `json:"params"`
			}
			_ = json.NewDecoder(r.Body).Decode(&rpcReq)
			rawExpr, _ := base64.StdEncoding.DecodeString(rpcReq.Params.Data)
			expr := string(rawExpr)
			w.Header().Set("Content-Type", "application/json")
			switch {
			case strings.Contains(expr, "ExportVRFJSON"):
				_, _ = w.Write([]byte(wrapQEvalRPCResponse(`{"chain_id":"onyx-1","realm_path":"gno.land/r/test/vrf","min_confirm_blocks":1,"max_fulfill_blocks":300,"threshold":3,"signer_count":4,"total_requests":1,"active_count":1,"active_requests":[{"id":1,"requester":"g1aaa","seed":"s1","num_words":4,"request_height":1780500,"request_time":1796985000,"status":"PENDING"}],"recent_requests":[]}`)))
			case strings.Contains(expr, "ExportFunctionsJSON"):
				_, _ = w.Write([]byte(wrapQEvalRPCResponse(`{"chain_id":"onyx-1","realm_path":"gno.land/r/test/functions","max_age_sec":120,"max_spread_sec":60,"max_fulfill_blocks":300,"threshold":3,"signer_count":4,"total_requests":1,"active_count":1,"active_requests":[{"id":1,"requester":"g1aaa","url":"https://www.astroteam.site/api/pull/health","json_path":"status","value_type":"STRING","request_height":1780501,"request_time":1796985001,"status":"PENDING"}],"recent_requests":[]}`)))
			case strings.Contains(expr, "ExportApplicationsJSON"):
				_, _ = w.Write([]byte(wrapQEvalRPCResponse(`{"total_applications":1,"admin":"g1admin","oracle_threshold":3,"active_oracle_signers":4,"target_stage":"3-of-5","applications":[{"id":1,"applicant":"g1op","pub_key_hex":"aa","moniker":"op1","organization":"org","region":"ap-southeast","contact":"gh","infra_spec":"4vcpu","endpoint_url":"https://op1.example.com","status":"PENDING","applied_height":1780210,"applied_time":1796984000}]}`)))
			default:
				http.Error(w, "unknown expr", http.StatusBadRequest)
			}
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	c, err := New(srv.URL + "/api/pull")
	if err != nil {
		t.Fatalf("New client: %v", err)
	}
	ctx := context.Background()

	prove, err := c.ProveVRF(ctx, srv.URL+"/api/vrf", VRFProveRequest{
		RequestID:     1,
		Seed:          "s1",
		Requester:     "g1aaa",
		RequestHeight: 1780500,
		NumWords:      4,
	})
	if err != nil || !prove.QuorumMet || len(prove.Words) != 4 {
		t.Fatalf("ProveVRF unexpected: err=%v resp=%+v", err, prove)
	}

	ver, err := c.VerifyVRF(ctx, srv.URL+"/api/vrf", prove)
	if err != nil || !ver.Valid || !ver.OutputMatched {
		t.Fatalf("VerifyVRF unexpected: err=%v resp=%+v", err, ver)
	}

	fnRes, err := c.ExecuteFunction(ctx, srv.URL+"/api/functions", FunctionExecuteRequest{
		RequestID: 1,
		URL:       "https://www.astroteam.site/api/pull/health",
		JSONPath:  "$.status",
		ValueType: "STRING",
	})
	if err != nil || fnRes.ResultValue != "ok" || fnRes.HTTPStatus != 200 {
		t.Fatalf("ExecuteFunction unexpected: err=%v resp=%+v", err, fnRes)
	}

	vrfState, err := c.FetchVRFState(ctx, srv.URL+"/rpc", "gno.land/r/test/vrf")
	if err != nil || len(vrfState.ActiveRequests) != 1 || vrfState.ActiveRequests[0].ID != 1 {
		t.Fatalf("FetchVRFState unexpected: err=%v state=%+v", err, vrfState)
	}

	fnState, err := c.FetchFunctionsState(ctx, srv.URL+"/rpc", "gno.land/r/test/functions")
	if err != nil || len(fnState.ActiveRequests) != 1 || fnState.ActiveRequests[0].ValueType != "STRING" {
		t.Fatalf("FetchFunctionsState unexpected: err=%v state=%+v", err, fnState)
	}

	regState, err := c.FetchRegistryState(ctx, srv.URL+"/rpc", "gno.land/r/test/registry_v2")
	if err != nil || regState.TargetStage != "3-of-5" || len(regState.Applications) != 1 {
		t.Fatalf("FetchRegistryState unexpected: err=%v state=%+v", err, regState)
	}
}

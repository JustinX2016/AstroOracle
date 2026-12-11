package protocol

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestFetchOnChainCommitteeFormatsAndFailover(t *testing.T) {
	pub1 := strings.Repeat("aa", 32)
	pub2 := strings.Repeat("bb", 32)
	pubRevoked := strings.Repeat("cc", 32)

	statePayload, _ := json.Marshal(CommitteeState{
		ChainID:     "onyx-1",
		Threshold:   2,
		SignerCount: 3,
		Signers: []CommitteeSigner{
			{PubKeyHex: "0x" + strings.ToUpper(pub2), Label: "node-2", Active: true},
			{PubKeyHex: pubRevoked, Label: "revoked", Active: false},
			{PubKeyHex: pub1, Label: "node-1", Active: true},
			{PubKeyHex: "badhex", Label: "corrupt", Active: true},
		},
	})

	wrappedQEval := "(" + strconvQuote(string(statePayload)) + " string)"
	b64Wrapped := base64.StdEncoding.EncodeToString([]byte(wrappedQEval))
	b64Flat := base64.StdEncoding.EncodeToString(statePayload)

	brokenRPC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "upstream down", http.StatusBadGateway)
	}))
	defer brokenRPC.Close()

	wrappedRPC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"jsonrpc":"2.0","id":1,"result":{"response":{"ResponseBase":{"Error":null,"Data":"` + b64Wrapped + `","Log":""}}}}`))
	}))
	defer wrappedRPC.Close()

	flatRPC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"jsonrpc":"2.0","id":1,"result":{"response":{"Error":null,"Data":"` + b64Flat + `"}}}`))
	}))
	defer flatRPC.Close()

	// Multi-RPC failover from broken #1 to wrapped #2
	st, err := FetchOnChainCommitteeMultiRPC(context.Background(), nil, []string{brokenRPC.URL, wrappedRPC.URL}, "gno.land/r/test/oracle_v2")
	if err != nil {
		t.Fatalf("FetchOnChainCommitteeMultiRPC error = %v", err)
	}
	if st.Threshold != 2 || st.SignerCount != 2 || st.Signers[0].PubKeyHex != pub1 || st.Signers[1].PubKeyHex != pub2 {
		t.Fatalf("unexpected committee state: %+v", st)
	}

	// Flat response format also works
	stFlat, err := FetchOnChainCommittee(context.Background(), nil, flatRPC.URL, "gno.land/r/test/oracle_v2")
	if err != nil || stFlat.SignerCount != 2 {
		t.Fatalf("flat response failed: err=%v state=%+v", err, stFlat)
	}

	// Fail closed on zero active signers or invalid threshold
	emptyPayload, _ := json.Marshal(CommitteeState{ChainID: "onyx-1", Threshold: 1, Signers: nil})
	emptyB64 := base64.StdEncoding.EncodeToString(emptyPayload)
	emptyRPC := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"jsonrpc":"2.0","id":1,"result":{"response":{"Data":"` + emptyB64 + `"}}}`))
	}))
	defer emptyRPC.Close()
	if _, err := FetchOnChainCommittee(context.Background(), nil, emptyRPC.URL, "gno.land/r/test/oracle_v2"); err == nil {
		t.Fatalf("expected error on zero active signers")
	}
}

func strconvQuote(s string) string {
	b, _ := json.Marshal(s)
	return string(b)
}

package relayer

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/astrooracle/offchain/pkg/aggregator"
	"github.com/astrooracle/offchain/pkg/protocol"
)

func TestShouldPushRules(t *testing.T) {
	rule := FeedRule{FeedID: "GNOT/USD", HeartbeatSec: 120, DeviationBps: 50}
	bundle := aggregator.PriceBundle{
		FeedID:          "GNOT/USD",
		MedianPrice:     100_00000000,
		MedianTimestamp: 1000,
		QuorumMet:       true,
		Observations:    []protocol.SignedObservation{{Price: 100_00000000, Timestamp: 1000, PubKeyHex: "aa", SignatureHex: "bb"}},
	}

	// Initial push
	if ok, reason := ShouldPush(rule, bundle, LastPushed{}, false, 1005); !ok || reason != "initial" {
		t.Fatalf("expected initial push, got (%v, %s)", ok, reason)
	}

	// Within bounds (+0.20% < 0.50%, age 30s < 120s)
	bSmall := bundle
	bSmall.MedianPrice = 100_20000000
	bSmall.MedianTimestamp = 1030
	if ok, reason := ShouldPush(rule, bSmall, LastPushed{Price: 100_00000000, Timestamp: 1000}, true, 1030); ok {
		t.Fatalf("expected skip within bounds, got (%v, %s)", ok, reason)
	}

	// Deviation trigger (+0.60% >= 0.50%)
	bDev := bundle
	bDev.MedianPrice = 100_60000000
	bDev.MedianTimestamp = 1030
	if ok, reason := ShouldPush(rule, bDev, LastPushed{Price: 100_00000000, Timestamp: 1000}, true, 1030); !ok || reason != "deviation" {
		t.Fatalf("expected deviation trigger, got (%v, %s)", ok, reason)
	}

	// Heartbeat trigger (age 125s >= 120s)
	bHB := bundle
	bHB.MedianTimestamp = 1125
	if ok, reason := ShouldPush(rule, bHB, LastPushed{Price: 100_00000000, Timestamp: 1000}, true, 1125); !ok || reason != "heartbeat" {
		t.Fatalf("expected heartbeat trigger, got (%v, %s)", ok, reason)
	}
}

func TestFailoverBroadcasterAndRelayerStep(t *testing.T) {
	pub := "201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b"
	sig := "e1f698d2fdbe2b07b14f4522be3308b8448c61404219078652cc8df99aaba41af9eddfc0f32430bf24ef9370cd97cc4575f09ef21554c916358a8ee5fffdbc01"

	aggSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"feeds": []aggregator.PriceBundle{
				{
					FeedID:          "GNOT/USD",
					Decimals:        8,
					MedianPrice:     151000000,
					MedianTimestamp: 1700000100,
					QuorumMet:       true,
					Observations: []protocol.SignedObservation{
						{Price: 151000000, Timestamp: 1700000100, PubKeyHex: pub, SignatureHex: sig},
					},
				},
			},
		})
	}))
	defer aggSrv.Close()

	primary := &GnokeyBroadcaster{
		KeyName:    "relayer",
		ChainID:    "dev",
		Remote:     "http://primary:26657",
		RealmPath:  "gno.land/r/astrooracle/oracle",
		MaxRetries: -1,
		Runner: func(_ context.Context, _ string, _ ...string) ([]byte, error) {
			return []byte("rpc timeout"), errors.New("exit status 1")
		},
	}
	secondary := &GnokeyBroadcaster{
		KeyName:   "relayer",
		ChainID:   "dev",
		Remote:    "http://secondary:26657",
		RealmPath: "gno.land/r/astrooracle/oracle",
		Runner: func(_ context.Context, _ string, args ...string) ([]byte, error) {
			return []byte("GAS USED:   31000000\nTX HASH:    ABC123"), nil
		},
	}

	fb, err := NewFailoverBroadcaster(primary, secondary)
	if err != nil {
		t.Fatal(err)
	}

	rel := NewRelayer(aggSrv.URL, []FeedRule{{FeedID: "GNOT/USD", HeartbeatSec: 120, DeviationBps: 50}}, fb)
	rel.nowFn = func() time.Time { return time.Unix(1700000105, 0) }

	txHash, pushed, err := rel.Step(context.Background())
	if err != nil {
		t.Fatalf("Step error = %v", err)
	}
	if txHash != "ABC123" || len(pushed) != 1 || pushed[0] != "GNOT/USD" {
		t.Fatalf("unexpected Step result: tx=%s pushed=%v", txHash, pushed)
	}
	if fb.LastGasUsed() != 31000000 {
		t.Fatalf("expected LastGasUsed=31000000, got %d", fb.LastGasUsed())
	}

	// Second step with unchanged timestamp should be skipped
	txHash2, pushed2, err := rel.Step(context.Background())
	if err != nil || txHash2 != "" || len(pushed2) != 0 {
		t.Fatalf("expected no-op second step, got tx=%q pushed=%v err=%v", txHash2, pushed2, err)
	}
}

func TestGnokeyBroadcasterArgsAndStdinFlag(t *testing.T) {
	pub := "201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b"
	sig := "e1f698d2fdbe2b07b14f4522be3308b8448c61404219078652cc8df99aaba41af9eddfc0f32430bf24ef9370cd97cc4575f09ef21554c916358a8ee5fffdbc01"

	var capturedArgs []string
	gb := &GnokeyBroadcaster{
		HomeDir:          "/tmp/gnohome",
		KeyName:          "onyx-relayer",
		ChainID:          "onyx-1",
		Remote:           "https://rpc.onyx.testnets.gno.land:443",
		RealmPath:        "gno.land/r/alice/astrooracle/oracle",
		GasFee:           "1000000ugnot",
		GasWanted:        "20000000",
		MaxDeposit:       "10000000ugnot",
		Password:         "secret",
		UseStdinPassword: true,
		Runner: func(_ context.Context, _ string, args ...string) ([]byte, error) {
			capturedArgs = append([]string(nil), args...)
			return []byte("ok"), nil
		},
	}

	updates := []protocol.BatchFeedUpdate{
		{FeedID: "GNOT/USD", Observations: []protocol.SignedObservation{{Price: 151000000, Timestamp: 1700000100, PubKeyHex: pub, SignatureHex: sig}}},
		{FeedID: "BTC/USD", Observations: []protocol.SignedObservation{{Price: 9500000000000, Timestamp: 1700000100, PubKeyHex: pub, SignatureHex: sig}}},
	}
	if _, err := gb.BroadcastBatch(context.Background(), updates); err != nil {
		t.Fatalf("BroadcastBatch error = %v", err)
	}

	joined := make(map[string]bool)
	for _, a := range capturedArgs {
		joined[a] = true
	}
	for _, want := range []string{"UpdatePricesBatchPacked", "-broadcast=true", "-insecure-password-stdin=true", "/tmp/gnohome", "onyx-1", "10000000ugnot", "onyx-relayer"} {
		if !joined[want] {
			t.Fatalf("expected arg %q in %v", want, capturedArgs)
		}
	}
}

func TestEstimateGasAndAutoFeeScaling(t *testing.T) {
	gb := &GnokeyBroadcaster{}
	obs := protocol.SignedObservation{Price: 1, Timestamp: 1, PubKeyHex: "aa", SignatureHex: "bb"}

	// 1 feed * 3 signers -> 10M + 3*11.5M = 44.5M gasWanted, fee = 89000ugnot
	gw1, fee1 := gb.EstimateGas([]protocol.BatchFeedUpdate{
		{FeedID: "GNOT/USD", Observations: []protocol.SignedObservation{obs, obs, obs}},
	})
	if gw1 != 44_500_000 || fee1 != 89_000 {
		t.Fatalf("unexpected 1-feed estimate: gasWanted=%d fee=%d", gw1, fee1)
	}

	// 5 feeds * 3 signers -> 10M + 15*11.5M = 182.5M gasWanted, fee = 365000ugnot
	fiveFeeds := make([]protocol.BatchFeedUpdate, 5)
	for i := range fiveFeeds {
		fiveFeeds[i] = protocol.BatchFeedUpdate{
			FeedID:       "F",
			Observations: []protocol.SignedObservation{obs, obs, obs},
		}
	}
	gw5, fee5 := gb.EstimateGas(fiveFeeds)
	if gw5 != 182_500_000 || fee5 != 365_000 {
		t.Fatalf("unexpected 5-feed estimate: gasWanted=%d fee=%d", gw5, fee5)
	}
}

func TestGnokeyBroadcasterTransientRetryAndOutputParsing(t *testing.T) {
	pub := "201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b"
	sig := "e1f698d2fdbe2b07b14f4522be3308b8448c61404219078652cc8df99aaba41af9eddfc0f32430bf24ef9370cd97cc4575f09ef21554c916358a8ee5fffdbc01"

	var attempts atomic.Int32
	var seenGasWanted, seenGasFee string

	gb := &GnokeyBroadcaster{
		KeyName:    "astro_onyx",
		ChainID:    "onyx-1",
		Remote:     "https://rpc.onyx.testnets.gno.land:443",
		RealmPath:  "gno.land/r/g1abc/astrooracle/oracle",
		GasWanted:  "auto",
		GasFee:     "auto",
		MaxRetries: 3,
		RetryDelay: time.Millisecond,
		SleepFn:    func(time.Duration) {},
		Runner: func(_ context.Context, _ string, args ...string) ([]byte, error) {
			for i := 0; i+1 < len(args); i++ {
				if args[i] == "-gas-wanted" {
					seenGasWanted = args[i+1]
				}
				if args[i] == "-gas-fee" {
					seenGasFee = args[i+1]
				}
			}
			if attempts.Add(1) == 1 {
				return []byte("deliver failed: unexpected node with location"), errors.New("exit status 1")
			}
			return []byte("OK!\nGAS WANTED: 44500000\nGAS USED:   30995289\nTX HASH:    SpHad8zLv1HgPGVF6Fo1F6xOSnTWgFj7r1vHQ997lNg="), nil
		},
	}

	txHash, err := gb.BroadcastBatch(context.Background(), []protocol.BatchFeedUpdate{
		{
			FeedID: "GNOT/USD",
			Observations: []protocol.SignedObservation{
				{Price: 3782500, Timestamp: 1796640104, PubKeyHex: pub, SignatureHex: sig},
				{Price: 3782500, Timestamp: 1796640104, PubKeyHex: pub, SignatureHex: sig},
				{Price: 3782500, Timestamp: 1796640104, PubKeyHex: pub, SignatureHex: sig},
			},
		},
	})
	if err != nil {
		t.Fatalf("expected retry success, got %v", err)
	}
	if attempts.Load() != 2 {
		t.Fatalf("expected 2 attempts, got %d", attempts.Load())
	}
	if txHash != "SpHad8zLv1HgPGVF6Fo1F6xOSnTWgFj7r1vHQ997lNg=" {
		t.Fatalf("unexpected txHash %q", txHash)
	}
	if gb.LastGasUsed() != 30995289 {
		t.Fatalf("expected gas used 30995289, got %d", gb.LastGasUsed())
	}
	if seenGasWanted != "44500000" || seenGasFee != "89000ugnot" {
		t.Fatalf("expected auto gas 44500000/89000ugnot, got %s/%s", seenGasWanted, seenGasFee)
	}
}

func TestQueryBalanceUgnot(t *testing.T) {
	encoded := base64.StdEncoding.EncodeToString([]byte(`"104759767ugnot"`))
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Method string `json:"method"`
			Params struct {
				Path string `json:"path"`
			} `json:"params"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		if body.Method != "abci_query" || !strings.HasPrefix(body.Params.Path, "bank/balances/g1") {
			t.Fatalf("unexpected RPC request: %+v", body)
		}
		_ = json.NewEncoder(w).Encode(map[string]any{
			"jsonrpc": "2.0",
			"id":      1,
			"result": map[string]any{
				"response": map[string]any{
					"ResponseBase": map[string]any{
						"Data": encoded,
					},
				},
			},
		})
	}))
	defer srv.Close()

	bal, err := QueryBalanceUgnot(context.Background(), srv.Client(), srv.URL, "g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x")
	if err != nil {
		t.Fatalf("QueryBalanceUgnot error = %v", err)
	}
	if bal != 104759767 {
		t.Fatalf("expected 104759767ugnot, got %d", bal)
	}
}

func TestRelayerMetricsHealthAndWebhookAlerts(t *testing.T) {
	var webhookCalls atomic.Int32
	webhookSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		webhookCalls.Add(1)
		w.WriteHeader(http.StatusNoContent)
	}))
	defer webhookSrv.Close()

	encodedBal := base64.StdEncoding.EncodeToString([]byte(`"5000000ugnot"`))
	rpcSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"result": map[string]any{
				"response": map[string]any{
					"ResponseBase": map[string]any{"Data": encodedBal},
				},
			},
		})
	}))
	defer rpcSrv.Close()

	pub := "201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b"
	sig := "e1f698d2fdbe2b07b14f4522be3308b8448c61404219078652cc8df99aaba41af9eddfc0f32430bf24ef9370cd97cc4575f09ef21554c916358a8ee5fffdbc01"
	aggSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{
			"feeds": []aggregator.PriceBundle{
				{
					FeedID:          "GNOT/USD",
					Decimals:        8,
					MedianPrice:     3782500,
					MedianTimestamp: 1796640104,
					QuorumMet:       true,
					Observations:    []protocol.SignedObservation{{Price: 3782500, Timestamp: 1796640104, PubKeyHex: pub, SignatureHex: sig}},
				},
			},
		})
	}))
	defer aggSrv.Close()

	rel := NewRelayer(aggSrv.URL, []FeedRule{{FeedID: "GNOT/USD", HeartbeatSec: 300, DeviationBps: 50}}, &DryRunBroadcaster{})
	rel.nowFn = func() time.Time { return time.Unix(1796640110, 0) }
	rel.SetMinBalanceUgnot(10_000_000)
	rel.SetNotifier(NewWebhookNotifier(webhookSrv.URL, 5*time.Minute))

	// First low-balance check should trigger webhook once; immediate second check is deduplicated
	if _, err := rel.CheckBalance(context.Background(), rpcSrv.URL, "g1test"); err != nil {
		t.Fatalf("CheckBalance error = %v", err)
	}
	if _, err := rel.CheckBalance(context.Background(), rpcSrv.URL, "g1test"); err != nil {
		t.Fatalf("CheckBalance 2 error = %v", err)
	}
	if webhookCalls.Load() != 1 {
		t.Fatalf("expected 1 webhook call with cooldown dedup, got %d", webhookCalls.Load())
	}

	if _, _, err := rel.Step(context.Background()); err != nil {
		t.Fatalf("Step error = %v", err)
	}

	h := rel.Handler()
	reqHealth := httptest.NewRequest(http.MethodGet, "/health", nil)
	recHealth := httptest.NewRecorder()
	h.ServeHTTP(recHealth, reqHealth)
	if recHealth.Code != http.StatusOK || !strings.Contains(recHealth.Body.String(), `"balance_ugnot":5000000`) {
		t.Fatalf("unexpected /health response: %d %s", recHealth.Code, recHealth.Body.String())
	}

	reqMetrics := httptest.NewRequest(http.MethodGet, "/metrics", nil)
	recMetrics := httptest.NewRecorder()
	h.ServeHTTP(recMetrics, reqMetrics)
	body := recMetrics.Body.String()
	for _, metric := range []string{
		"astro_relayer_pushes_total 1",
		"astro_relayer_balance_ugnot 5000000",
		`astro_relayer_feed_last_price{feed="GNOT/USD"} 3782500`,
	} {
		if !strings.Contains(body, metric) {
			t.Fatalf("expected metric %q in:\n%s", metric, body)
		}
	}
}

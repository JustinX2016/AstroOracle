package registry_v2

import (
	"chain"
	"encoding/hex"
	"strconv"
	"strings"
	"testing"
	"time"

	"gno.land/r/astrooracle/oracle_v2"
)

const (
	pubKeyA = "1111111111111111111111111111111111111111111111111111111111111111"
	pubKeyB = "2222222222222222222222222222222222222222222222222222222222222222"
	pubKeyC = "3333333333333333333333333333333333333333333333333333333333333333"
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

func resetRegistryState() {
	nextAppID = 0
	appOrder = nil
	appsByPubKey = make(map[string]*SignerApplication)
}

func assertPanics(t *testing.T, fn func(), msg string) {
	t.Helper()
	if r := revive(fn); r == nil {
		t.Fatalf("expected panic: %s", msg)
	}
}

func makePubHex(n int) string {
	var b [32]byte
	b[0] = byte(n >> 8)
	b[1] = byte(n & 0xff)
	b[31] = 0xab
	return hex.EncodeToString(b[:])
}

func TestApplyUpdateWithdrawAndReview(cur realm, t *testing.T) {
	resetRegistryState()
	adminAddr := oracle_v2.Admin()
	operator := chain.PackageAddress("gno.land/r/test/operator_a")
	otherUser := chain.PackageAddress("gno.land/r/test/other")

	setCtx(operator, 100, 1700001000)

	// Invalid pubkey & http:// endpoint must panic
	assertPanics(t, func() {
		ApplyAsSigner(cross(cur), "deadbeef", "node-a", "Team", "Singapore", "gh", "4 vCPU", "")
	}, "short pubkey")

	assertPanics(t, func() {
		ApplyAsSigner(cross(cur), pubKeyA, "node-a", "Team", "Singapore", "gh", "4 vCPU", "http://insecure.example.com")
	}, "non-https endpoint")

	// Valid apply with canonical region normalization
	id := ApplyAsSigner(
		cross(cur),
		pubKeyA,
		"sg-node-01",
		"AstroStake\nLab",
		"Singapore (ap-southeast-1)",
		"github.com/op",
		"4 vCPU · 8 GB RAM",
		"https://signer1.example.com",
	)
	if id != 1 {
		t.Fatalf("expected id 1, got %d", id)
	}

	// Duplicate active/pending pubkey rejected
	assertPanics(t, func() {
		ApplyAsSigner(cross(cur), pubKeyA, "dup", "Org", "Tokyo", "c", "spec", "")
	}, "duplicate pending")

	// Unauthorized update / withdraw rejected
	setCtx(otherUser, 101, 1700001005)
	assertPanics(t, func() {
		UpdateApplicationMetadata(cross(cur), pubKeyA, "Tokyo", "c", "8 vCPU", "")
	}, "unauthorized update")
	assertPanics(t, func() {
		WithdrawApplication(cross(cur), pubKeyA)
	}, "unauthorized withdraw")

	// Owner updates metadata
	setCtx(operator, 102, 1700001010)
	UpdateApplicationMetadata(cross(cur), pubKeyA, "Frankfurt (eu-central-1)", "github.com/op2", "8 vCPU · TPM2", "https://eu.example.com")
	if appsByPubKey[pubKeyA].Region != "eu-central" {
		t.Fatalf("expected eu-central region, got %s", appsByPubKey[pubKeyA].Region)
	}

	// Withdraw and re-apply reuses slot with new ID
	WithdrawApplication(cross(cur), pubKeyA)
	if appsByPubKey[pubKeyA].Status != "WITHDRAWN" {
		t.Fatalf("expected WITHDRAWN status")
	}
	id2 := ApplyAsSigner(cross(cur), pubKeyA, "sg-node-01-reapply", "AstroStake\nLab", "Tokyo", "gh", "4 vCPU", "")
	if id2 != 2 || appsByPubKey[pubKeyA].Status != "PENDING" || appsByPubKey[pubKeyA].Region != "ap-northeast" {
		t.Fatalf("unexpected reapply state: id=%d status=%s region=%s", id2, appsByPubKey[pubKeyA].Status, appsByPubKey[pubKeyA].Region)
	}

	// Non-admin review panics
	assertPanics(t, func() {
		ReviewApplication(cross(cur), pubKeyA, "APPROVED", "self approve")
	}, "non-admin review")

	// Admin review succeeds & export/render work
	setCtx(adminAddr, 105, 1700001020)
	ReviewApplication(cross(cur), pubKeyA, "APPROVED", "Verified latency")

	jsonOut := ExportApplicationsJSON()
	if !strings.Contains(jsonOut, `"status":"APPROVED"`) ||
		!strings.Contains(jsonOut, `"target_stage":"3-of-5"`) ||
		!strings.Contains(jsonOut, `"ap-northeast":1`) ||
		!strings.Contains(jsonOut, `"AstroStake\nLab"`) {
		t.Fatalf("unexpected ExportApplicationsJSON: %s", jsonOut)
	}

	// Add pubKeyB directly to oracle_v2 -> ApplyAsSigner must reject ErrAlreadyActive
	oracle_v2.AddSigner(cross(cur), pubKeyB, "existing-active")
	setCtx(operator, 106, 1700001025)
	assertPanics(t, func() {
		ApplyAsSigner(cross(cur), pubKeyB, "node-b", "Org", "London", "gh", "4 vCPU", "")
	}, "already active in oracle_v2")

	// Updating/withdrawing APPROVED app panics ErrNotPending
	assertPanics(t, func() {
		WithdrawApplication(cross(cur), pubKeyA)
	}, "withdraw after approved")

	rendered := Render("")
	if !strings.Contains(rendered, "sg-node-01-reapply") || !strings.Contains(rendered, "ap-northeast") {
		t.Fatalf("unexpected Render output: %s", rendered)
	}
}

func TestEvictionPreservesPendingAndApproved(cur realm, t *testing.T) {
	resetRegistryState()
	adminAddr := oracle_v2.Admin()
	operator := chain.PackageAddress("gno.land/r/test/operator_cap")

	// Fill all 64 slots with PENDING
	setCtx(operator, 200, 1700002000)
	for i := 1; i <= MaxApplications; i++ {
		pub := makePubHex(i)
		ApplyAsSigner(cross(cur), pub, "node-"+strconv.Itoa(i), "Org", "us-east", "c", "4 vCPU", "")
	}

	// 65th brand-new PENDING must panic ErrRegistryFull rather than evicting PENDING records
	assertPanics(t, func() {
		ApplyAsSigner(cross(cur), pubKeyC, "overflow", "Org", "us-east", "c", "4 vCPU", "")
	}, "registry full of pending")

	// Reject entry #1, then 65th application must evict only the rejected entry and succeed
	setCtx(adminAddr, 201, 1700002010)
	firstPub := makePubHex(1)
	ReviewApplication(cross(cur), firstPub, "REJECTED", "low uptime")

	setCtx(operator, 202, 1700002020)
	newID := ApplyAsSigner(cross(cur), pubKeyC, "replacement-node", "Org", "us-west", "c", "4 vCPU", "https://usw.example.com")
	if newID == 0 || len(appOrder) != MaxApplications {
		t.Fatalf("expected eviction replacement keeping len=%d, got len=%d id=%d", MaxApplications, len(appOrder), newID)
	}
	if _, stillHasRejected := appsByPubKey[firstPub]; stillHasRejected {
		t.Fatalf("expected rejected key %s to be evicted", firstPub)
	}
	if _, hasPending2 := appsByPubKey[makePubHex(2)]; !hasPending2 {
		t.Fatalf("expected pending key #2 to be preserved")
	}
}

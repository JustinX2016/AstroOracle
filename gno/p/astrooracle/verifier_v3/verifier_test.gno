package verifier_v3

import (
	"bytes"
	"encoding/hex"
	"testing"

	"gno.land/p/astrooracle/codec_v3"
)

func TestCrossLanguageBatchAndPullVerification(t *testing.T) {
	cm := buildCommittee(3, 5)
	if cm.CurrentEpoch() != 6 || cm.PreviousEpoch() != 5 || cm.ActiveCount() != 5 {
		t.Fatalf("unexpected committee epochs: cur=%d prev=%d active=%d", cm.CurrentEpoch(), cm.PreviousEpoch(), cm.ActiveCount())
	}

	// Verify 5-feed batch across Go -> GnoVM boundary.
	batchRes, err := cm.VerifyBatchEnvelopeBase64(vecChainID, vecRealmPath, vecBatch5Feeds3of5Ep6B64, vecNow, 60, 15)
	if err != nil {
		t.Fatalf("VerifyBatchEnvelopeBase64 err=%v", err)
	}
	if len(batchRes.Feeds) != 5 || batchRes.Feeds[1].Price != 4683205500000 {
		t.Fatalf("unexpected batch feeds: %+v", batchRes.Feeds)
	}
	if batchRes.Meta.SignerCount != 3 || batchRes.Meta.SignerMask[0] != 0b111 {
		t.Fatalf("unexpected signer mask: %+v", batchRes.Meta)
	}
	wantRoot, _ := hex.DecodeString(vecRoot5Hex)
	if !bytes.Equal(batchRes.Meta.MerkleRoot[:], wantRoot) {
		t.Fatalf("MerkleRoot mismatch between Go and Gno: got %x want %x", batchRes.Meta.MerkleRoot, wantRoot)
	}

	// Verify 1-feed Pull Merkle inclusion proof across Go -> GnoVM boundary.
	pullRes, err := cm.VerifyPullEnvelopeBase64(vecChainID, vecRealmPath, vecPull1From53of5Ep6B64, vecNow, 60, 15)
	if err != nil {
		t.Fatalf("VerifyPullEnvelopeBase64 err=%v", err)
	}
	if pullRes.Leaf.FeedID != 2 || pullRes.Leaf.Price != 4683205500000 || pullRes.LeafIndex != 1 || pullRes.TotalLeaves != 5 {
		t.Fatalf("unexpected pull result: %+v", pullRes)
	}
}

func TestTwoEpochRotationBufferAndRemovedSigner(t *testing.T) {
	cm := buildCommittee(3, 5)
	// Rotate from epoch 6 -> epoch 7 (previous becomes epoch 6, epoch 5 falls out).
	if _, err := cm.AddSigner(mustDecodePub(vecPubHexes[5]), "signer-6", "OrgF", "us-west"); err != nil {
		t.Fatalf("AddSigner err=%v", err)
	}

	// In-flight report signed under buffered previous epoch 6 still passes.
	if _, err := cm.VerifyBatchEnvelopeBase64(vecChainID, vecRealmPath, vecBatch5Feeds3of5Ep6B64, vecNow, 60, 15); err != nil {
		t.Fatalf("buffered previous epoch 6 failed: %v", err)
	}

	// Epoch 5 (epoch - 2) is evicted from buffer and rejected.
	if _, err := cm.VerifyBatchEnvelopeBase64(vecChainID, vecRealmPath, vecBatch5Feeds3of5Ep5B64, vecNow, 60, 15); err != ErrUnknownEpoch {
		t.Fatalf("expected ErrUnknownEpoch for evicted epoch 5, got %v", err)
	}

	// Deactivate signer ID 2 -> pushes epoch 8 (previous=7, current=8),
	// and verifying directly against current snapshot with signer 2 must reject.
	if err := cm.RemoveSigner(2); err != nil {
		t.Fatalf("RemoveSigner(2) err=%v", err)
	}
	report, proofBytes, err := codec_v3.DecodeBatchEnvelope(benchV3Batch5Feeds3of5)
	if err != nil {
		t.Fatal(err)
	}
	// Fake header to epoch 8 fails either signature or unauthorized signer; test VerifyReportBytes on epoch 6 fails now.
	if _, err := cm.VerifyReportBytes(vecChainID, vecRealmPath, 6, report.Timestamp, report.MerkleRoot, report.Scheme, proofBytes, vecNow, 60, 15); err != ErrUnknownEpoch {
		t.Fatalf("expected ErrUnknownEpoch after 2 rotations, got %v", err)
	}
	// Check active check on current epoch 8 cleanly using valid fresh report structure at epoch 8 with old sig bytes -> ErrUnauthorizedSigner fires BEFORE signature check.
	if _, err := cm.VerifyReportBytes(vecChainID, vecRealmPath, cm.CurrentEpoch(), report.Timestamp, report.MerkleRoot, report.Scheme, proofBytes, vecNow, 60, 15); err != ErrUnauthorizedSigner {
		t.Fatalf("expected ErrUnauthorizedSigner when removed signer 2 is included, got %v", err)
	}
}

func TestSecurityGuardsQuorumDuplicatesTamperFreshnessAndScheme(t *testing.T) {
	cm := buildCommittee(3, 5)
	report, proofBytes, err := codec_v3.DecodeBatchEnvelope(benchV3Batch5Feeds3of5)
	if err != nil {
		t.Fatal(err)
	}

	// Unsorted / duplicate SignerIDs rejected.
	entries, err := codec_v3.DecodeEd25519Proof(proofBytes)
	if err != nil {
		t.Fatal(err)
	}
	swappedProof, _ := codec_v3.EncodeEd25519Proof([]codec_v3.Ed25519SigEntry{entries[1], entries[0], entries[2]})
	if _, err := cm.VerifyReportBytes(vecChainID, vecRealmPath, report.CommitteeEpoch, report.Timestamp, report.MerkleRoot, codec_v3.SchemeEd25519Bitmask, swappedProof, vecNow, 60, 15); err != ErrDuplicateOrUnsortedSigner {
		t.Fatalf("expected ErrDuplicateOrUnsortedSigner on unsorted IDs, got %v", err)
	}

	// Duplicate SignerID rejected.
	dupProof, _ := codec_v3.EncodeEd25519Proof([]codec_v3.Ed25519SigEntry{entries[0], entries[0], entries[2]})
	if _, err := cm.VerifyReportBytes(vecChainID, vecRealmPath, report.CommitteeEpoch, report.Timestamp, report.MerkleRoot, codec_v3.SchemeEd25519Bitmask, dupProof, vecNow, 60, 15); err != ErrDuplicateOrUnsortedSigner {
		t.Fatalf("expected ErrDuplicateOrUnsortedSigner on duplicate ID, got %v", err)
	}

	// Insufficient quorum rejected (2 < threshold 3).
	shortProof, _ := codec_v3.EncodeEd25519Proof(entries[:2])
	if _, err := cm.VerifyReportBytes(vecChainID, vecRealmPath, report.CommitteeEpoch, report.Timestamp, report.MerkleRoot, codec_v3.SchemeEd25519Bitmask, shortProof, vecNow, 60, 15); err != ErrInsufficientQuorum {
		t.Fatalf("expected ErrInsufficientQuorum, got %v", err)
	}

	// Tampered signature rejected.
	tamperedSig := append([]byte(nil), entries[0].Signature...)
	tamperedSig[10] ^= 0x01
	badSigProof, _ := codec_v3.EncodeEd25519Proof([]codec_v3.Ed25519SigEntry{
		{SignerID: entries[0].SignerID, Signature: tamperedSig},
		entries[1],
		entries[2],
	})
	if _, err := cm.VerifyReportBytes(vecChainID, vecRealmPath, report.CommitteeEpoch, report.Timestamp, report.MerkleRoot, codec_v3.SchemeEd25519Bitmask, badSigProof, vecNow, 60, 15); err != ErrInvalidSignature {
		t.Fatalf("expected ErrInvalidSignature, got %v", err)
	}

	// Stale and future timestamps rejected.
	if _, err := cm.VerifyBatchEnvelope(vecChainID, vecRealmPath, benchV3Batch5Feeds3of5, vecTs+61, 60, 15); err != ErrStaleReport {
		t.Fatalf("expected ErrStaleReport, got %v", err)
	}
	if _, err := cm.VerifyBatchEnvelope(vecChainID, vecRealmPath, benchV3Batch5Feeds3of5, vecTs-16, 60, 15); err != ErrFutureReport {
		t.Fatalf("expected ErrFutureReport, got %v", err)
	}

	// BLS BN254 Stage 3 hook returns ErrSchemeNotEnabled cleanly.
	if _, err := cm.VerifyReportBytes(vecChainID, vecRealmPath, report.CommitteeEpoch, report.Timestamp, report.MerkleRoot, codec_v3.SchemeBLSBN254Agg, proofBytes, vecNow, 60, 15); err != ErrSchemeNotEnabled {
		t.Fatalf("expected ErrSchemeNotEnabled for BLS BN254 hook, got %v", err)
	}

	// List() returns value copies that do not mutate internal committee state.
	listed := cm.List()
	listed[0].PubKey[0] ^= 0xff
	if cm.List()[0].PubKey[0] == listed[0].PubKey[0] {
		t.Fatalf("List() leaked mutable PubKey state")
	}
}

func TestConcentrationCapsAntiCartel(t *testing.T) {
	cm := NewCommitteeManager(3)
	cm.SetConcentrationCaps(2500, 2500) // Max 25% org & 25% region when active >= 4.

	if _, err := cm.AddSigner(mustDecodePub(vecPubHexes[0]), "s0", "OrgA", "ap-southeast"); err != nil {
		t.Fatal(err)
	}
	if _, err := cm.AddSigner(mustDecodePub(vecPubHexes[1]), "s1", "OrgB", "eu-central"); err != nil {
		t.Fatal(err)
	}
	if _, err := cm.AddSigner(mustDecodePub(vecPubHexes[2]), "s2", "OrgC", "us-east"); err != nil {
		t.Fatal(err)
	}

	// 4th signer sharing OrgA violates 25% (2/4 = 50% > 25%).
	if _, err := cm.AddSigner(mustDecodePub(vecPubHexes[3]), "s3-dup-org", "orgA", "us-west"); err != ErrOrgCapExceeded {
		t.Fatalf("expected ErrOrgCapExceeded, got %v", err)
	}
	// 4th signer with distinct org but sharing ap-southeast violates 25%.
	if _, err := cm.AddSigner(mustDecodePub(vecPubHexes[3]), "s3-dup-reg", "OrgD", "AP-SOUTHEAST"); err != ErrRegionCapExceeded {
		t.Fatalf("expected ErrRegionCapExceeded, got %v", err)
	}
	// 4th signer with distinct org and distinct region passes cleanly.
	if _, err := cm.AddSigner(mustDecodePub(vecPubHexes[3]), "s3-ok", "OrgD", "us-west"); err != nil {
		t.Fatalf("expected valid diverse 4th signer to pass, got %v", err)
	}
}

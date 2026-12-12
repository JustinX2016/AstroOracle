package codec_v3

import (
	"bytes"
	"crypto/merkle"
	"encoding/binary"
	"testing"
)

func makeTestLeaves(n int) []FeedLeaf {
	out := make([]FeedLeaf, n)
	for i := 0; i < n; i++ {
		out[i] = FeedLeaf{
			FeedID:   uint16(i + 1),
			Price:    uint64(100_000_000) * uint64(i+1),
			Decimals: 8,
			Flags:    uint8(i % 2),
		}
	}
	return out
}

func TestLeafEncodeDecodeAndReservedByteCheck(t *testing.T) {
	leaf := FeedLeaf{FeedID: 42, Price: 4683205500000, Decimals: 8, Flags: 1}
	var buf [FeedLeafSize]byte
	if err := EncodeFeedLeaf(buf[:], leaf); err != nil {
		t.Fatalf("EncodeFeedLeaf err=%v", err)
	}
	got, err := DecodeFeedLeaf(buf[:])
	if err != nil {
		t.Fatalf("DecodeFeedLeaf err=%v", err)
	}
	if got != leaf {
		t.Fatalf("leaf mismatch: got %+v want %+v", got, leaf)
	}

	buf[15] = 0x01
	if _, err := DecodeFeedLeaf(buf[:]); err != ErrInvalidFeedLeaf {
		t.Fatalf("expected ErrInvalidFeedLeaf on non-zero reserved byte, got %v", err)
	}

	zeroPrice := FeedLeaf{FeedID: 1, Price: 0, Decimals: 8}
	if err := EncodeFeedLeaf(buf[:], zeroPrice); err != ErrInvalidFeedLeaf {
		t.Fatalf("expected ErrInvalidFeedLeaf on zero price, got %v", err)
	}
}

func TestBatchEnvelopeAndBase64RoundTrip(t *testing.T) {
	leaves5 := makeTestLeaves(5)
	root5, err := ComputeFeedsMerkleRoot(leaves5)
	if err != nil {
		t.Fatalf("ComputeFeedsMerkleRoot(5) err=%v", err)
	}

	leaves20 := makeTestLeaves(20)
	if _, err := ComputeFeedsMerkleRoot(leaves20); err != nil {
		t.Fatalf("ComputeFeedsMerkleRoot(20) err=%v", err)
	}

	proofPayload, err := EncodeEd25519Proof([]Ed25519SigEntry{
		{SignerID: 0, Signature: bytes.Repeat([]byte{0x11}, 64)},
		{SignerID: 2, Signature: bytes.Repeat([]byte{0x22}, 64)},
	})
	if err != nil {
		t.Fatalf("EncodeEd25519Proof err=%v", err)
	}

	report := BatchReport{
		Version:        CodecVersion1,
		Scheme:         SchemeEd25519Bitmask,
		CommitteeEpoch: 7,
		Timestamp:      1797040000,
		MerkleRoot:     root5,
		Feeds:          leaves5,
	}
	raw, err := EncodeBatchEnvelope(report, proofPayload)
	if err != nil {
		t.Fatalf("EncodeBatchEnvelope err=%v", err)
	}

	decoded, gotProof, err := DecodeBatchEnvelopeBase64(EncodeBase64(raw))
	if err != nil {
		t.Fatalf("DecodeBatchEnvelopeBase64 err=%v", err)
	}
	if decoded.CommitteeEpoch != 7 || decoded.Timestamp != 1797040000 || len(decoded.Feeds) != 5 {
		t.Fatalf("unexpected decoded header: %+v", decoded)
	}
	if !bytes.Equal(gotProof, proofPayload) {
		t.Fatalf("proof bytes mismatch")
	}

	// Unsorted feed IDs rejected cleanly.
	badOrder := BatchReport{
		Version:        CodecVersion1,
		Scheme:         SchemeEd25519Bitmask,
		CommitteeEpoch: 1,
		Timestamp:      1797040000,
		Feeds:          []FeedLeaf{{FeedID: 2, Price: 100, Decimals: 8}, {FeedID: 1, Price: 200, Decimals: 8}},
	}
	if badRoot, rerr := ComputeFeedsMerkleRoot(badOrder.Feeds); rerr == nil {
		badOrder.MerkleRoot = badRoot
		if _, err := EncodeBatchEnvelope(badOrder, proofPayload); err != ErrDuplicateOrUnsortedFeed {
			t.Fatalf("expected ErrDuplicateOrUnsortedFeed, got %v", err)
		}
	}

	// Trailing garbage byte rejected.
	trailing := append(append([]byte(nil), raw...), 0xaa)
	if _, _, err := DecodeBatchEnvelope(trailing); err != ErrInvalidEnvelope {
		t.Fatalf("expected ErrInvalidEnvelope on trailing byte, got %v", err)
	}
}

func TestPullEnvelopeEveryIndexInFiveLeafTree(t *testing.T) {
	leaves := makeTestLeaves(5)
	root, err := ComputeFeedsMerkleRoot(leaves)
	if err != nil {
		t.Fatalf("ComputeFeedsMerkleRoot err=%v", err)
	}

	leafHashes := make([][]byte, 5)
	for i := 0; i < 5; i++ {
		var buf [FeedLeafSize]byte
		_ = EncodeFeedLeaf(buf[:], leaves[i])
		leafHashes[i] = merkle.LeafHash(buf[:])
	}
	// Tendermint split(5) = 4: left [0..3], right [4]
	n01 := merkle.InnerHash(leafHashes[0], leafHashes[1])
	n23 := merkle.InnerHash(leafHashes[2], leafHashes[3])
	leftRoot := merkle.InnerHash(n01, n23)
	rightRoot := leafHashes[4]
	manualRoot := merkle.InnerHash(leftRoot, rightRoot)
	if !bytes.Equal(manualRoot, root[:]) {
		t.Fatalf("manual tendermint root mismatch: got %x want %x", manualRoot, root)
	}

	auntsByIndex := [][]byte{
		append(append(append([]byte(nil), leafHashes[1]...), n23...), rightRoot...),
		append(append(append([]byte(nil), leafHashes[0]...), n23...), rightRoot...),
		append(append(append([]byte(nil), leafHashes[3]...), n01...), rightRoot...),
		append(append(append([]byte(nil), leafHashes[2]...), n01...), rightRoot...),
		append([]byte(nil), leftRoot...),
	}

	dummyProof, _ := EncodeEd25519Proof([]Ed25519SigEntry{
		{SignerID: 0, Signature: bytes.Repeat([]byte{0x33}, 64)},
	})

	for idx := 0; idx < 5; idx++ {
		claim := SingleFeedProof{
			Version:        CodecVersion1,
			Scheme:         SchemeEd25519Bitmask,
			CommitteeEpoch: 3,
			Timestamp:      1797040005,
			TotalLeaves:    5,
			MerkleRoot:     root,
			Leaf:           leaves[idx],
			LeafIndex:      uint16(idx),
			Aunts:          auntsByIndex[idx],
		}
		raw, err := EncodePullEnvelope(claim, dummyProof)
		if err != nil {
			t.Fatalf("EncodePullEnvelope(idx=%d) err=%v", idx, err)
		}
		got, _, err := DecodePullEnvelopeBase64(EncodeBase64(raw))
		if err != nil {
			t.Fatalf("DecodePullEnvelopeBase64(idx=%d) err=%v", idx, err)
		}
		if got.Leaf != leaves[idx] || got.LeafIndex != uint16(idx) {
			t.Fatalf("pull mismatch idx=%d: %+v", idx, got)
		}

		// Tamper price byte inside pull envelope.
		tampered := append([]byte(nil), raw...)
		tampered[ReportHeaderSize+9] ^= 0x01
		if _, _, err := DecodePullEnvelope(tampered); err != ErrInvalidMerkleProof {
			t.Fatalf("expected ErrInvalidMerkleProof on tampered leaf, got %v", err)
		}

		// Tamper aunt byte.
		tamperedAunt := append([]byte(nil), raw...)
		tamperedAunt[ReportHeaderSize+FeedLeafSize+5] ^= 0xff
		if _, _, err := DecodePullEnvelope(tamperedAunt); err != ErrInvalidMerkleProof {
			t.Fatalf("expected ErrInvalidMerkleProof on tampered aunt, got %v", err)
		}
	}

	// Wrong leaf index rejected.
	badIndex := make([]byte, ReportHeaderSize+FeedLeafSize+5+len(auntsByIndex[0])+2+len(dummyProof))
	raw0, _ := EncodePullEnvelope(SingleFeedProof{
		Version:        CodecVersion1,
		Scheme:         SchemeEd25519Bitmask,
		CommitteeEpoch: 3,
		Timestamp:      1797040005,
		TotalLeaves:    5,
		MerkleRoot:     root,
		Leaf:           leaves[0],
		LeafIndex:      0,
		Aunts:          auntsByIndex[0],
	}, dummyProof)
	copy(badIndex, raw0)
	binary.BigEndian.PutUint16(badIndex[ReportHeaderSize+FeedLeafSize:ReportHeaderSize+FeedLeafSize+2], 1)
	if _, _, err := DecodePullEnvelope(badIndex); err != ErrInvalidMerkleProof {
		t.Fatalf("expected ErrInvalidMerkleProof on swapped index, got %v", err)
	}
}

func TestEd25519ProofRoundTripAndDigestDeterminism(t *testing.T) {
	sig0 := bytes.Repeat([]byte{0x01}, 64)
	sig1 := bytes.Repeat([]byte{0x02}, 64)
	raw, err := EncodeEd25519Proof([]Ed25519SigEntry{
		{SignerID: 1, Signature: sig0},
		{SignerID: 4, Signature: sig1},
	})
	if err != nil {
		t.Fatalf("EncodeEd25519Proof err=%v", err)
	}
	entries, err := DecodeEd25519Proof(raw)
	if err != nil {
		t.Fatalf("DecodeEd25519Proof err=%v", err)
	}
	if len(entries) != 2 || entries[0].SignerID != 1 || entries[1].SignerID != 4 || !bytes.Equal(entries[1].Signature, sig1) {
		t.Fatalf("unexpected decoded entries: %+v", entries)
	}

	var root [32]byte
	root[0] = 0xab
	d1 := ReportSigningDigest("onyx-1", "gno.land/r/astrooracle/oracle_v3", 1, 1797040000, root)
	d2 := ReportSigningDigest("onyx-1", "gno.land/r/astrooracle/oracle_v3", 2, 1797040000, root)
	if bytes.Equal(d1[:], d2[:]) {
		t.Fatalf("ReportSigningDigest must bind committeeEpoch")
	}
}

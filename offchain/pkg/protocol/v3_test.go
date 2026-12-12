package protocol

import (
	"bytes"
	"crypto/ed25519"
	"encoding/hex"
	"fmt"
	"strings"
	"testing"
)

func deterministicV3Signer(seedByte byte) (ed25519.PublicKey, ed25519.PrivateKey) {
	seed := bytes.Repeat([]byte{seedByte}, ed25519.SeedSize)
	priv := ed25519.NewKeyFromSeed(seed)
	pub := priv.Public().(ed25519.PublicKey)
	return pub, priv
}

func makeV3TestFeeds(count int) []FeedLeaf {
	basePrices := []uint64{
		100405000,     // ATOM/USD
		4683205500000, // BTC/USD
		144797500000,  // ETH/USD
		4462000,       // GNOT/USD
		100060000,     // USDC/USD
	}
	feeds := make([]FeedLeaf, count)
	for i := 0; i < count; i++ {
		price := uint64(100_000_000) * uint64(i+1)
		if i < len(basePrices) {
			price = basePrices[i]
		}
		feeds[i] = FeedLeaf{
			FeedID:   uint16(i + 1),
			Price:    price,
			Decimals: DefaultDecimals,
			Flags:    0,
		}
	}
	return feeds
}

func TestV3MerkleTreeAllSizesAndIndices(t *testing.T) {
	for _, n := range []int{1, 2, 3, 5, 7, 20} {
		feeds := makeV3TestFeeds(n)
		root, auntsByIdx, err := ComputeFeedsMerkleTree(feeds)
		if err != nil {
			t.Fatalf("ComputeFeedsMerkleTree(%d) err=%v", n, err)
		}
		if len(auntsByIdx) != n {
			t.Fatalf("expected %d aunt slices, got %d", n, len(auntsByIdx))
		}
		for idx := 0; idx < n; idx++ {
			if !VerifyFeedInclusion(root, feeds[idx], idx, n, auntsByIdx[idx]) {
				t.Fatalf("VerifyFeedInclusion failed for n=%d idx=%d", n, idx)
			}
			tampered := feeds[idx]
			tampered.Price += 1
			if VerifyFeedInclusion(root, tampered, idx, n, auntsByIdx[idx]) {
				t.Fatalf("tampered leaf unexpectedly verified for n=%d idx=%d", n, idx)
			}
		}
	}
}

func TestV3BatchAndPullRoundTripWithRealSignatures(t *testing.T) {
	const (
		chainID   = "onyx-1"
		realmPath = "gno.land/r/astrooracle/oracle_v3"
		epoch     = uint64(2)
		ts        = int64(1797040000)
	)
	feeds := makeV3TestFeeds(5)
	root, auntsByIdx, err := ComputeFeedsMerkleTree(feeds)
	if err != nil {
		t.Fatalf("ComputeFeedsMerkleTree err=%v", err)
	}

	sigs := make([]Ed25519SigEntry, 3)
	for i := 0; i < 3; i++ {
		_, priv := deterministicV3Signer(byte(i + 1))
		sigs[i] = SignReportV3(priv, uint16(i), chainID, realmPath, epoch, ts, root)
	}
	proofBytes, err := EncodeEd25519Proof(sigs)
	if err != nil {
		t.Fatalf("EncodeEd25519Proof err=%v", err)
	}

	batchRaw, err := EncodeBatchEnvelope(BatchReport{
		Version:        CodecVersion1,
		Scheme:         SchemeEd25519Bitmask,
		CommitteeEpoch: epoch,
		Timestamp:      ts,
		MerkleRoot:     root,
		Feeds:          feeds,
	}, proofBytes)
	if err != nil {
		t.Fatalf("EncodeBatchEnvelope err=%v", err)
	}
	decBatch, decBatchProof, err := DecodeBatchEnvelopeBase64(EncodeBase64V3(batchRaw))
	if err != nil {
		t.Fatalf("DecodeBatchEnvelopeBase64 err=%v", err)
	}
	if decBatch.MerkleRoot != root || len(decBatch.Feeds) != 5 || !bytes.Equal(decBatchProof, proofBytes) {
		t.Fatalf("unexpected decoded batch: %+v", decBatch)
	}

	pullRaw, err := EncodePullEnvelope(SingleFeedProof{
		Version:        CodecVersion1,
		Scheme:         SchemeEd25519Bitmask,
		CommitteeEpoch: epoch,
		Timestamp:      ts,
		TotalLeaves:    5,
		MerkleRoot:     root,
		Leaf:           feeds[1],
		LeafIndex:      1,
		Aunts:          auntsByIdx[1],
	}, proofBytes)
	if err != nil {
		t.Fatalf("EncodePullEnvelope err=%v", err)
	}
	decPull, decPullProof, err := DecodePullEnvelopeBase64(EncodeBase64V3(pullRaw))
	if err != nil {
		t.Fatalf("DecodePullEnvelopeBase64 err=%v", err)
	}
	if decPull.Leaf != feeds[1] || decPull.LeafIndex != 1 || !bytes.Equal(decPullProof, proofBytes) {
		t.Fatalf("unexpected decoded pull: %+v", decPull)
	}
}

func TestV3DumpCrossLanguageFixtures(t *testing.T) {
	const (
		chainID   = "onyx-1"
		realmPath = "gno.land/r/astrooracle/oracle_v3"
		ts        = int64(1797040000)
	)
	var pubHexes []string
	var privs []ed25519.PrivateKey
	for i := 1; i <= 9; i++ {
		pub, priv := deterministicV3Signer(byte(i))
		pubHexes = append(pubHexes, hex.EncodeToString(pub))
		privs = append(privs, priv)
	}

	buildBatch := func(feedCount int, epoch uint64, signerIDs []uint16) string {
		feeds := makeV3TestFeeds(feedCount)
		root, _, err := ComputeFeedsMerkleTree(feeds)
		if err != nil {
			t.Fatal(err)
		}
		entries := make([]Ed25519SigEntry, len(signerIDs))
		for i, id := range signerIDs {
			entries[i] = SignReportV3(privs[id], id, chainID, realmPath, epoch, ts, root)
		}
		proof, err := EncodeEd25519Proof(entries)
		if err != nil {
			t.Fatal(err)
		}
		raw, err := EncodeBatchEnvelope(BatchReport{
			Version:        CodecVersion1,
			Scheme:         SchemeEd25519Bitmask,
			CommitteeEpoch: epoch,
			Timestamp:      ts,
			MerkleRoot:     root,
			Feeds:          feeds,
		}, proof)
		if err != nil {
			t.Fatal(err)
		}
		return EncodeBase64V3(raw)
	}

	feeds5 := makeV3TestFeeds(5)
	root5, aunts5, err := ComputeFeedsMerkleTree(feeds5)
	if err != nil {
		t.Fatal(err)
	}
	// Epoch 10 matches 9 signers (epoch 1 + 9 AddSigner calls = epoch 10);
	// epoch 6 matches 5 signers (epoch 1 + 5 AddSigner calls = epoch 6).
	pullSigs5 := make([]Ed25519SigEntry, 3)
	for i, id := range []uint16{0, 1, 2} {
		pullSigs5[i] = SignReportV3(privs[id], id, chainID, realmPath, 6, ts, root5)
	}
	pullProof5, _ := EncodeEd25519Proof(pullSigs5)
	pullRaw, err := EncodePullEnvelope(SingleFeedProof{
		Version:        CodecVersion1,
		Scheme:         SchemeEd25519Bitmask,
		CommitteeEpoch: 6,
		Timestamp:      ts,
		TotalLeaves:    5,
		MerkleRoot:     root5,
		Leaf:           feeds5[1],
		LeafIndex:      1,
		Aunts:          aunts5[1],
	}, pullProof5)
	if err != nil {
		t.Fatal(err)
	}

	// Build equivalent v2 packed payloads for apples-to-apples benchmark.
	feedNames := []string{"ATOM/USD", "BTC/USD", "ETH/USD", "GNOT/USD", "USDC/USD"}
	var v2FeedLines []string
	for fi, fName := range feedNames {
		var parts []string
		for si := 0; si < 3; si++ {
			so, serr := SignObservation(privs[si], chainID, realmPath, fName, feeds5[fi].Price, DefaultDecimals, ts)
			if serr != nil {
				t.Fatal(serr)
			}
			parts = append(parts, fmt.Sprintf("%d,%d,%s,%s", so.Price, so.Timestamp, so.PubKeyHex, so.SignatureHex))
		}
		v2FeedLines = append(v2FeedLines, fName+"|"+strings.Join(parts, ";"))
	}

	t.Logf("PUBKEYS=%q", pubHexes)
	t.Logf("ROOT5_HEX=%s", hex.EncodeToString(root5[:]))
	t.Logf("V3_BATCH_5FEEDS_3OF5_EP6=%s", buildBatch(5, 6, []uint16{0, 1, 2}))
	t.Logf("V3_BATCH_5FEEDS_3OF5_EP5=%s", buildBatch(5, 5, []uint16{0, 1, 2}))
	t.Logf("V3_BATCH_5FEEDS_5OF9_EP10=%s", buildBatch(5, 10, []uint16{0, 1, 2, 3, 4}))
	t.Logf("V3_BATCH_20FEEDS_9OF9_EP10=%s", buildBatch(20, 10, []uint16{0, 1, 2, 3, 4, 5, 6, 7, 8}))
	t.Logf("V3_PULL_1FROM5_3OF5_EP6=%s", EncodeBase64V3(pullRaw))
	t.Logf("V2_1FEED_3SIGS=%s", strings.SplitN(v2FeedLines[0], "|", 2)[1])
	t.Logf("V2_5FEEDS_3SIGS=%s", strings.ReplaceAll(strings.Join(v2FeedLines, "\n"), "\n", "\\n"))
}

func FuzzDecodeBatchEnvelopeV3(f *testing.F) {
	feeds := makeV3TestFeeds(3)
	root, _, _ := ComputeFeedsMerkleTree(feeds)
	_, priv := deterministicV3Signer(1)
	proof, _ := EncodeEd25519Proof([]Ed25519SigEntry{
		SignReportV3(priv, 0, "onyx-1", "gno.land/r/astrooracle/oracle_v3", 1, 1797040000, root),
	})
	raw, _ := EncodeBatchEnvelope(BatchReport{
		Version:        CodecVersion1,
		Scheme:         SchemeEd25519Bitmask,
		CommitteeEpoch: 1,
		Timestamp:      1797040000,
		MerkleRoot:     root,
		Feeds:          feeds,
	}, proof)
	f.Add(raw)

	f.Fuzz(func(t *testing.T, data []byte) {
		report, gotProof, err := DecodeBatchEnvelope(data)
		if err != nil {
			return
		}
		reencoded, err := EncodeBatchEnvelope(report, gotProof)
		if err != nil {
			t.Fatalf("valid decoded batch failed re-encode: %v", err)
		}
		if !bytes.Equal(reencoded, data) {
			t.Fatalf("round-trip mismatch")
		}
	})
}

func FuzzDecodePullEnvelopeV3(f *testing.F) {
	feeds := makeV3TestFeeds(5)
	root, aunts, _ := ComputeFeedsMerkleTree(feeds)
	_, priv := deterministicV3Signer(1)
	proof, _ := EncodeEd25519Proof([]Ed25519SigEntry{
		SignReportV3(priv, 0, "onyx-1", "gno.land/r/astrooracle/oracle_v3", 1, 1797040000, root),
	})
	raw, _ := EncodePullEnvelope(SingleFeedProof{
		Version:        CodecVersion1,
		Scheme:         SchemeEd25519Bitmask,
		CommitteeEpoch: 1,
		Timestamp:      1797040000,
		TotalLeaves:    5,
		MerkleRoot:     root,
		Leaf:           feeds[2],
		LeafIndex:      2,
		Aunts:          aunts[2],
	}, proof)
	f.Add(raw)

	f.Fuzz(func(t *testing.T, data []byte) {
		claim, gotProof, err := DecodePullEnvelope(data)
		if err != nil {
			return
		}
		reencoded, err := EncodePullEnvelope(claim, gotProof)
		if err != nil {
			t.Fatalf("valid decoded pull failed re-encode: %v", err)
		}
		if !bytes.Equal(reencoded, data) {
			t.Fatalf("round-trip mismatch")
		}
	})
}

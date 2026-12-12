package protocol

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"math/bits"
)

const (
	DomainV3            = "ASTRO_ORACLE_V3"
	CodecVersion1 uint8 = 1

	SchemeEd25519Bitmask uint8 = 1
	SchemeBLSBN254Agg    uint8 = 2

	FeedLeafSize        = 18
	ReportHeaderSize    = 52
	Ed25519SigEntrySize = 66

	MaxFeedsPerReport = 256
	MaxSignersV3      = 256
	MaxMerkleAunts    = 16
)

var (
	ErrInvalidVersionV3          = errors.New("astrooracle/v3: unsupported codec version")
	ErrInvalidSchemeV3           = errors.New("astrooracle/v3: unsupported signature scheme")
	ErrInvalidEnvelopeV3         = errors.New("astrooracle/v3: malformed binary envelope")
	ErrInvalidFeedLeafV3         = errors.New("astrooracle/v3: malformed feed leaf")
	ErrDuplicateOrUnsortedFeedV3 = errors.New("astrooracle/v3: feed IDs must be strictly ascending")
	ErrInvalidMerkleRootV3       = errors.New("astrooracle/v3: merkle root mismatch")
	ErrInvalidMerkleProofV3      = errors.New("astrooracle/v3: invalid merkle inclusion proof")
	ErrInvalidProofBytesV3       = errors.New("astrooracle/v3: malformed signature proof payload")
	ErrInvalidBase64V3           = errors.New("astrooracle/v3: invalid base64 payload")
)

// FeedLeaf holds one canonical fixed-point asset observation inside a consensus batch.
type FeedLeaf struct {
	FeedID   uint16 `json:"feed_id"`
	Price    uint64 `json:"price"`
	Decimals uint8  `json:"decimals"`
	Flags    uint8  `json:"flags"`
}

// BatchReport represents a v3 multi-feed consensus batch report.
type BatchReport struct {
	Version        uint8      `json:"version"`
	Scheme         uint8      `json:"scheme"`
	CommitteeEpoch uint64     `json:"committee_epoch"`
	Timestamp      int64      `json:"timestamp"`
	MerkleRoot     [32]byte   `json:"merkle_root"`
	Feeds          []FeedLeaf `json:"feeds"`
}

// SingleFeedProof proves inclusion of one FeedLeaf against a BatchReport MerkleRoot.
type SingleFeedProof struct {
	Version        uint8    `json:"version"`
	Scheme         uint8    `json:"scheme"`
	CommitteeEpoch uint64   `json:"committee_epoch"`
	Timestamp      int64    `json:"timestamp"`
	TotalLeaves    uint16   `json:"total_leaves"`
	MerkleRoot     [32]byte `json:"merkle_root"`
	Leaf           FeedLeaf `json:"leaf"`
	LeafIndex      uint16   `json:"leaf_index"`
	Aunts          []byte   `json:"aunts"`
}

// Ed25519SigEntry stores one indexed Ed25519 signature inside SchemeEd25519Bitmask proofs.
type Ed25519SigEntry struct {
	SignerID  uint16 `json:"signer_id"`
	Signature []byte `json:"signature"`
}

func isValidSchemeV3(scheme uint8) bool {
	return scheme == SchemeEd25519Bitmask || scheme == SchemeBLSBN254Agg
}

func leafHashV3(leaf []byte) [32]byte {
	buf := make([]byte, 1+len(leaf))
	buf[0] = 0x00
	copy(buf[1:], leaf)
	return sha256.Sum256(buf)
}

func innerHashV3(left, right [32]byte) [32]byte {
	var buf [1 + 32 + 32]byte
	buf[0] = 0x01
	copy(buf[1:33], left[:])
	copy(buf[33:65], right[:])
	return sha256.Sum256(buf[:])
}

func getSplitPoint(length int) int {
	if length < 1 {
		panic("astrooracle/v3: cannot split empty merkle range")
	}
	uLen := uint(length)
	bitlen := bits.Len(uLen)
	k := 1 << uint(bitlen-1)
	if k == length {
		k >>= 1
	}
	return k
}

func simpleRootAndProofs(items [][]byte) ([32]byte, [][]byte) {
	n := len(items)
	if n == 1 {
		root := leafHashV3(items[0])
		return root, [][]byte{nil}
	}
	k := getSplitPoint(n)
	leftRoot, leftAunts := simpleRootAndProofs(items[:k])
	rightRoot, rightAunts := simpleRootAndProofs(items[k:])

	aunts := make([][]byte, n)
	for i := 0; i < k; i++ {
		buf := make([]byte, len(leftAunts[i])+32)
		copy(buf, leftAunts[i])
		copy(buf[len(leftAunts[i]):], rightRoot[:])
		aunts[i] = buf
	}
	for i := 0; i < n-k; i++ {
		buf := make([]byte, len(rightAunts[i])+32)
		copy(buf, rightAunts[i])
		copy(buf[len(rightAunts[i]):], leftRoot[:])
		aunts[k+i] = buf
	}
	return innerHashV3(leftRoot, rightRoot), aunts
}

// SimpleMerkleRoot computes the Tendermint SimpleHashFromByteSlices root.
func SimpleMerkleRoot(items [][]byte) [32]byte {
	if len(items) == 0 {
		return [32]byte{}
	}
	root, _ := simpleRootAndProofs(items)
	return root
}

// SimpleMerkleProofs computes the Tendermint SimpleMerkle root and flat bottom-up aunts per leaf index.
func SimpleMerkleProofs(items [][]byte) ([32]byte, [][]byte) {
	if len(items) == 0 {
		return [32]byte{}, nil
	}
	return simpleRootAndProofs(items)
}

func verifySimpleProof(rootHash [32]byte, leaf []byte, index, total int, aunts []byte) bool {
	if index < 0 || total <= 0 || index >= total || len(aunts)%32 != 0 {
		return false
	}
	auntCount := len(aunts) / 32
	if total == 1 {
		if auntCount != 0 {
			return false
		}
		return leafHashV3(leaf) == rootHash
	}

	cur, rest, ok := computeHashFromFlatAunts(index, total, leafHashV3(leaf), aunts)
	if !ok || len(rest) != 0 {
		return false
	}
	return cur == rootHash
}

func computeHashFromFlatAunts(index, total int, leaf [32]byte, aunts []byte) ([32]byte, []byte, bool) {
	if total == 1 {
		return leaf, aunts, true
	}
	if len(aunts) < 32 {
		return [32]byte{}, nil, false
	}
	k := getSplitPoint(total)
	if index < k {
		leftHash, rem, ok := computeHashFromFlatAunts(index, k, leaf, aunts)
		if !ok || len(rem) < 32 {
			return [32]byte{}, nil, false
		}
		var sibling [32]byte
		copy(sibling[:], rem[:32])
		return innerHashV3(leftHash, sibling), rem[32:], true
	}
	rightHash, rem, ok := computeHashFromFlatAunts(index-k, total-k, leaf, aunts)
	if !ok || len(rem) < 32 {
		return [32]byte{}, nil, false
	}
	var sibling [32]byte
	copy(sibling[:], rem[:32])
	return innerHashV3(sibling, rightHash), rem[32:], true
}

// ReportSigningDigest produces the SHA-256 signing digest matching gno/p/astrooracle/codec_v3.ReportSigningDigest.
func ReportSigningDigest(chainID, realmPath string, committeeEpoch uint64, timestamp int64, merkleRoot [32]byte) [32]byte {
	total := len(DomainV3) + 2 + len(chainID) + 2 + len(realmPath) + 8 + 8 + 32
	buf := make([]byte, 0, total)
	buf = append(buf, DomainV3...)
	buf = appendLenPrefixed(buf, chainID)
	buf = appendLenPrefixed(buf, realmPath)
	var num [8]byte
	binary.BigEndian.PutUint64(num[:], committeeEpoch)
	buf = append(buf, num[:]...)
	binary.BigEndian.PutUint64(num[:], uint64(timestamp))
	buf = append(buf, num[:]...)
	buf = append(buf, merkleRoot[:]...)
	return sha256.Sum256(buf)
}

// SignReportV3 signs a consensus MerkleRoot for signerID using Ed25519.
func SignReportV3(
	priv ed25519.PrivateKey,
	signerID uint16,
	chainID, realmPath string,
	committeeEpoch uint64,
	timestamp int64,
	merkleRoot [32]byte,
) Ed25519SigEntry {
	digest := ReportSigningDigest(chainID, realmPath, committeeEpoch, timestamp, merkleRoot)
	sig := ed25519.Sign(priv, digest[:])
	return Ed25519SigEntry{
		SignerID:  signerID,
		Signature: sig,
	}
}

// EncodeFeedLeaf serializes one canonical 18-byte FeedLeaf.
func EncodeFeedLeaf(dst []byte, leaf FeedLeaf) error {
	if len(dst) < FeedLeafSize || leaf.Price == 0 {
		return ErrInvalidFeedLeafV3
	}
	binary.BigEndian.PutUint16(dst[0:2], leaf.FeedID)
	binary.BigEndian.PutUint64(dst[2:10], leaf.Price)
	dst[10] = leaf.Decimals
	dst[11] = leaf.Flags
	for i := 12; i < FeedLeafSize; i++ {
		dst[i] = 0
	}
	return nil
}

// DecodeFeedLeaf decodes one fixed 18-byte FeedLeaf while enforcing Price > 0 and zero reserved bytes.
func DecodeFeedLeaf(b []byte) (FeedLeaf, error) {
	if len(b) != FeedLeafSize {
		return FeedLeaf{}, ErrInvalidFeedLeafV3
	}
	price := binary.BigEndian.Uint64(b[2:10])
	if price == 0 {
		return FeedLeaf{}, ErrInvalidFeedLeafV3
	}
	for i := 12; i < FeedLeafSize; i++ {
		if b[i] != 0 {
			return FeedLeaf{}, ErrInvalidFeedLeafV3
		}
	}
	return FeedLeaf{
		FeedID:   binary.BigEndian.Uint16(b[0:2]),
		Price:    price,
		Decimals: b[10],
		Flags:    b[11],
	}, nil
}

// ComputeFeedsMerkleRoot computes the Tendermint SimpleMerkle root over encoded FeedLeaves.
func ComputeFeedsMerkleRoot(feeds []FeedLeaf) ([32]byte, error) {
	root, _, err := ComputeFeedsMerkleTree(feeds)
	return root, err
}

// ComputeFeedsMerkleTree returns the Merkle root and per-index flat sibling aunts matching crypto/merkle.
func ComputeFeedsMerkleTree(feeds []FeedLeaf) ([32]byte, [][]byte, error) {
	n := len(feeds)
	if n == 0 || n > MaxFeedsPerReport {
		return [32]byte{}, nil, ErrInvalidEnvelopeV3
	}
	items := make([][]byte, n)
	for i := 0; i < n; i++ {
		buf := make([]byte, FeedLeafSize)
		if err := EncodeFeedLeaf(buf, feeds[i]); err != nil {
			return [32]byte{}, nil, err
		}
		items[i] = buf
	}
	root, aunts := SimpleMerkleProofs(items)
	return root, aunts, nil
}

// VerifyFeedInclusion validates a Tendermint SimpleProof against root for one FeedLeaf.
func VerifyFeedInclusion(root [32]byte, leaf FeedLeaf, index, total int, aunts []byte) bool {
	if index < 0 || total <= 0 || total > MaxFeedsPerReport || index >= total {
		return false
	}
	if len(aunts)%32 != 0 || len(aunts)/32 > MaxMerkleAunts {
		return false
	}
	var leafBuf [FeedLeafSize]byte
	if err := EncodeFeedLeaf(leafBuf[:], leaf); err != nil {
		return false
	}
	return verifySimpleProof(root, leafBuf[:], index, total, aunts)
}

func encodeHeaderV3(dst []byte, version, scheme uint8, epoch uint64, ts int64, feedCount uint16, root [32]byte) {
	dst[0] = version
	dst[1] = scheme
	binary.BigEndian.PutUint64(dst[2:10], epoch)
	binary.BigEndian.PutUint64(dst[10:18], uint64(ts))
	binary.BigEndian.PutUint16(dst[18:20], feedCount)
	copy(dst[20:52], root[:])
}

func decodeHeaderV3(b []byte) (version, scheme uint8, epoch uint64, ts int64, feedCount uint16, root [32]byte, err error) {
	if len(b) < ReportHeaderSize {
		err = ErrInvalidEnvelopeV3
		return
	}
	version = b[0]
	if version != CodecVersion1 {
		err = ErrInvalidVersionV3
		return
	}
	scheme = b[1]
	if !isValidSchemeV3(scheme) {
		err = ErrInvalidSchemeV3
		return
	}
	epoch = binary.BigEndian.Uint64(b[2:10])
	ts = int64(binary.BigEndian.Uint64(b[10:18]))
	if ts <= 0 {
		err = ErrInvalidEnvelopeV3
		return
	}
	feedCount = binary.BigEndian.Uint16(b[18:20])
	if feedCount == 0 || int(feedCount) > MaxFeedsPerReport {
		err = ErrInvalidEnvelopeV3
		return
	}
	copy(root[:], b[20:52])
	return
}

// EncodeEd25519Proof packs indexed Ed25519 signatures as [1B count][count * 66B].
func EncodeEd25519Proof(entries []Ed25519SigEntry) ([]byte, error) {
	n := len(entries)
	if n == 0 || n > MaxSignersV3 {
		return nil, ErrInvalidProofBytesV3
	}
	out := make([]byte, 1+n*Ed25519SigEntrySize)
	out[0] = uint8(n)
	for i := 0; i < n; i++ {
		if len(entries[i].Signature) != ed25519.SignatureSize || int(entries[i].SignerID) >= MaxSignersV3 {
			return nil, ErrInvalidProofBytesV3
		}
		off := 1 + i*Ed25519SigEntrySize
		binary.BigEndian.PutUint16(out[off:off+2], entries[i].SignerID)
		copy(out[off+2:off+Ed25519SigEntrySize], entries[i].Signature)
	}
	return out, nil
}

// DecodeEd25519Proof parses [1B count][count * 66B].
func DecodeEd25519Proof(raw []byte) ([]Ed25519SigEntry, error) {
	if len(raw) < 1+Ed25519SigEntrySize {
		return nil, ErrInvalidProofBytesV3
	}
	count := int(raw[0])
	if count == 0 || len(raw) != 1+count*Ed25519SigEntrySize {
		return nil, ErrInvalidProofBytesV3
	}
	entries := make([]Ed25519SigEntry, count)
	for i := 0; i < count; i++ {
		off := 1 + i*Ed25519SigEntrySize
		sig := make([]byte, ed25519.SignatureSize)
		copy(sig, raw[off+2:off+Ed25519SigEntrySize])
		entries[i] = Ed25519SigEntry{
			SignerID:  binary.BigEndian.Uint16(raw[off : off+2]),
			Signature: sig,
		}
	}
	return entries, nil
}

// EncodeBatchEnvelope serializes a sorted BatchReport and opaque verifier proof bytes.
func EncodeBatchEnvelope(report BatchReport, proofBytes []byte) ([]byte, error) {
	if report.Version == 0 {
		report.Version = CodecVersion1
	}
	if report.Version != CodecVersion1 {
		return nil, ErrInvalidVersionV3
	}
	if !isValidSchemeV3(report.Scheme) {
		return nil, ErrInvalidSchemeV3
	}
	n := len(report.Feeds)
	if report.Timestamp <= 0 || n == 0 || n > MaxFeedsPerReport || len(proofBytes) > 0xffff {
		return nil, ErrInvalidEnvelopeV3
	}
	for i := 1; i < n; i++ {
		if report.Feeds[i].FeedID <= report.Feeds[i-1].FeedID {
			return nil, ErrDuplicateOrUnsortedFeedV3
		}
	}
	computedRoot, err := ComputeFeedsMerkleRoot(report.Feeds)
	if err != nil {
		return nil, err
	}
	if report.MerkleRoot != computedRoot {
		return nil, ErrInvalidMerkleRootV3
	}

	totalLen := ReportHeaderSize + n*FeedLeafSize + 2 + len(proofBytes)
	out := make([]byte, totalLen)
	encodeHeaderV3(out[:ReportHeaderSize], report.Version, report.Scheme, report.CommitteeEpoch, report.Timestamp, uint16(n), report.MerkleRoot)
	for i := 0; i < n; i++ {
		off := ReportHeaderSize + i*FeedLeafSize
		if err := EncodeFeedLeaf(out[off:off+FeedLeafSize], report.Feeds[i]); err != nil {
			return nil, err
		}
	}
	proofLenOff := ReportHeaderSize + n*FeedLeafSize
	binary.BigEndian.PutUint16(out[proofLenOff:proofLenOff+2], uint16(len(proofBytes)))
	copy(out[proofLenOff+2:], proofBytes)
	return out, nil
}

// DecodeBatchEnvelope decodes raw batch envelope bytes, enforcing sorted FeedIDs and MerkleRoot match.
func DecodeBatchEnvelope(raw []byte) (BatchReport, []byte, error) {
	version, scheme, epoch, ts, feedCount, root, err := decodeHeaderV3(raw)
	if err != nil {
		return BatchReport{}, nil, err
	}
	n := int(feedCount)
	minLen := ReportHeaderSize + n*FeedLeafSize + 2
	if len(raw) < minLen {
		return BatchReport{}, nil, ErrInvalidEnvelopeV3
	}
	proofLenOff := ReportHeaderSize + n*FeedLeafSize
	proofLen := int(binary.BigEndian.Uint16(raw[proofLenOff : proofLenOff+2]))
	if len(raw) != proofLenOff+2+proofLen {
		return BatchReport{}, nil, ErrInvalidEnvelopeV3
	}

	feeds := make([]FeedLeaf, n)
	for i := 0; i < n; i++ {
		off := ReportHeaderSize + i*FeedLeafSize
		leaf, err := DecodeFeedLeaf(raw[off : off+FeedLeafSize])
		if err != nil {
			return BatchReport{}, nil, err
		}
		if i > 0 && leaf.FeedID <= feeds[i-1].FeedID {
			return BatchReport{}, nil, ErrDuplicateOrUnsortedFeedV3
		}
		feeds[i] = leaf
	}
	computedRoot, err := ComputeFeedsMerkleRoot(feeds)
	if err != nil {
		return BatchReport{}, nil, err
	}
	if computedRoot != root {
		return BatchReport{}, nil, ErrInvalidMerkleRootV3
	}

	proofCopy := make([]byte, proofLen)
	copy(proofCopy, raw[proofLenOff+2:])
	return BatchReport{
		Version:        version,
		Scheme:         scheme,
		CommitteeEpoch: epoch,
		Timestamp:      ts,
		MerkleRoot:     root,
		Feeds:          feeds,
	}, proofCopy, nil
}

// EncodePullEnvelope serializes a single-feed Merkle inclusion proof envelope.
func EncodePullEnvelope(p SingleFeedProof, proofBytes []byte) ([]byte, error) {
	if p.Version == 0 {
		p.Version = CodecVersion1
	}
	if p.Version != CodecVersion1 {
		return nil, ErrInvalidVersionV3
	}
	if !isValidSchemeV3(p.Scheme) {
		return nil, ErrInvalidSchemeV3
	}
	if p.Timestamp <= 0 || p.TotalLeaves == 0 || int(p.TotalLeaves) > MaxFeedsPerReport || p.LeafIndex >= p.TotalLeaves {
		return nil, ErrInvalidEnvelopeV3
	}
	if len(p.Aunts)%32 != 0 || len(p.Aunts)/32 > MaxMerkleAunts || len(proofBytes) > 0xffff {
		return nil, ErrInvalidMerkleProofV3
	}
	if !VerifyFeedInclusion(p.MerkleRoot, p.Leaf, int(p.LeafIndex), int(p.TotalLeaves), p.Aunts) {
		return nil, ErrInvalidMerkleProofV3
	}

	auntCount := len(p.Aunts) / 32
	totalLen := ReportHeaderSize + FeedLeafSize + 5 + len(p.Aunts) + 2 + len(proofBytes)
	out := make([]byte, totalLen)
	encodeHeaderV3(out[:ReportHeaderSize], p.Version, p.Scheme, p.CommitteeEpoch, p.Timestamp, p.TotalLeaves, p.MerkleRoot)
	if err := EncodeFeedLeaf(out[ReportHeaderSize:ReportHeaderSize+FeedLeafSize], p.Leaf); err != nil {
		return nil, err
	}
	metaOff := ReportHeaderSize + FeedLeafSize
	binary.BigEndian.PutUint16(out[metaOff:metaOff+2], p.LeafIndex)
	binary.BigEndian.PutUint16(out[metaOff+2:metaOff+4], p.TotalLeaves)
	out[metaOff+4] = uint8(auntCount)
	copy(out[metaOff+5:metaOff+5+len(p.Aunts)], p.Aunts)
	proofLenOff := metaOff + 5 + len(p.Aunts)
	binary.BigEndian.PutUint16(out[proofLenOff:proofLenOff+2], uint16(len(proofBytes)))
	copy(out[proofLenOff+2:], proofBytes)
	return out, nil
}

// DecodePullEnvelope decodes raw pull inclusion proof bytes and verifies Merkle inclusion.
func DecodePullEnvelope(raw []byte) (SingleFeedProof, []byte, error) {
	version, scheme, epoch, ts, feedCount, root, err := decodeHeaderV3(raw)
	if err != nil {
		return SingleFeedProof{}, nil, err
	}
	metaOff := ReportHeaderSize + FeedLeafSize
	if len(raw) < metaOff+5+2 {
		return SingleFeedProof{}, nil, ErrInvalidEnvelopeV3
	}
	leaf, err := DecodeFeedLeaf(raw[ReportHeaderSize:metaOff])
	if err != nil {
		return SingleFeedProof{}, nil, err
	}
	leafIndex := binary.BigEndian.Uint16(raw[metaOff : metaOff+2])
	totalLeaves := binary.BigEndian.Uint16(raw[metaOff+2 : metaOff+4])
	auntCount := int(raw[metaOff+4])
	if totalLeaves != feedCount || leafIndex >= totalLeaves || auntCount > MaxMerkleAunts {
		return SingleFeedProof{}, nil, ErrInvalidMerkleProofV3
	}
	auntsBytesLen := auntCount * 32
	proofLenOff := metaOff + 5 + auntsBytesLen
	if len(raw) < proofLenOff+2 {
		return SingleFeedProof{}, nil, ErrInvalidEnvelopeV3
	}
	proofLen := int(binary.BigEndian.Uint16(raw[proofLenOff : proofLenOff+2]))
	if len(raw) != proofLenOff+2+proofLen {
		return SingleFeedProof{}, nil, ErrInvalidEnvelopeV3
	}
	aunts := make([]byte, auntsBytesLen)
	copy(aunts, raw[metaOff+5:proofLenOff])
	if !VerifyFeedInclusion(root, leaf, int(leafIndex), int(totalLeaves), aunts) {
		return SingleFeedProof{}, nil, ErrInvalidMerkleProofV3
	}

	proofCopy := make([]byte, proofLen)
	copy(proofCopy, raw[proofLenOff+2:])
	return SingleFeedProof{
		Version:        version,
		Scheme:         scheme,
		CommitteeEpoch: epoch,
		Timestamp:      ts,
		TotalLeaves:    totalLeaves,
		MerkleRoot:     root,
		Leaf:           leaf,
		LeafIndex:      leafIndex,
		Aunts:          aunts,
	}, proofCopy, nil
}

// EncodeBase64V3 encodes envelope bytes with unpadded standard base64 matching codec_v3.EncodeBase64.
func EncodeBase64V3(raw []byte) string {
	return base64.RawStdEncoding.EncodeToString(raw)
}

// DecodeBase64V3 decodes unpadded standard base64 into envelope bytes.
func DecodeBase64V3(s string) ([]byte, error) {
	b, err := base64.RawStdEncoding.DecodeString(s)
	if err != nil {
		return nil, ErrInvalidBase64V3
	}
	return b, nil
}

// DecodeBatchEnvelopeBase64 decodes base64.RawStdEncoding batch envelope bytes.
func DecodeBatchEnvelopeBase64(encoded string) (BatchReport, []byte, error) {
	raw, err := DecodeBase64V3(encoded)
	if err != nil {
		return BatchReport{}, nil, err
	}
	return DecodeBatchEnvelope(raw)
}

// DecodePullEnvelopeBase64 decodes base64.RawStdEncoding pull envelope bytes.
func DecodePullEnvelopeBase64(encoded string) (SingleFeedProof, []byte, error) {
	raw, err := DecodeBase64V3(encoded)
	if err != nil {
		return SingleFeedProof{}, nil, err
	}
	return DecodePullEnvelope(raw)
}

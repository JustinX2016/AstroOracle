export const CODEC_VERSION_1 = 1;
export const SCHEME_ED25519_BITMASK = 1;
export const SCHEME_BLS_BN254_AGG = 2;
export const DOMAIN_V3 = "ASTRO_ORACLE_V3";
export const MAX_FEEDS_PER_REPORT_V3 = 128;
export const MAX_SIGNERS_V3 = 256;
export const MAX_MERKLE_AUNTS_V3 = 16;
export const FEED_LEAF_SIZE_V3 = 18;
export const REPORT_HEADER_SIZE_V3 = 52;
export const ED25519_SIG_ENTRY_SIZE_V3 = 66;

export const DEFAULT_FEED_IDS_V3: Record<string, number> = {
  "ATOM/USD": 1,
  "BTC/USD": 2,
  "ETH/USD": 3,
  "GNOT/USD": 4,
  "USDC/USD": 5,
};

export interface FeedLeafV3 {
  feedId: number;
  price: bigint;
  decimals: number;
  flags: number;
}

export interface Ed25519SigEntryV3 {
  signerId: number;
  signature: Uint8Array<ArrayBuffer>;
}

export interface BatchReportV3 {
  version: number;
  scheme: number;
  committeeEpoch: bigint;
  timestamp: bigint;
  merkleRoot: Uint8Array<ArrayBuffer>;
  feeds: FeedLeafV3[];
  proofBytes: Uint8Array<ArrayBuffer>;
}

export interface SingleFeedProofV3 {
  version: number;
  scheme: number;
  committeeEpoch: bigint;
  timestamp: bigint;
  totalLeaves: number;
  merkleRoot: Uint8Array<ArrayBuffer>;
  leaf: FeedLeafV3;
  leafIndex: number;
  aunts: Uint8Array<ArrayBuffer>;
  proofBytes: Uint8Array<ArrayBuffer>;
}

export interface VerifyReportV3SignatureParams {
  chainId: string;
  realmPath: string;
  committeeEpoch: bigint | number;
  timestamp: bigint | number;
  merkleRoot: Uint8Array<ArrayBuffer>;
  pubKeyHex: string;
  signature: Uint8Array<ArrayBuffer>;
}

const SPKI_ED25519_PREFIX = Uint8Array.from([
  0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
]);

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const SHA256_IV = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

const textEncoder = new TextEncoder();

/** Pure-TS synchronous SHA-256 (FIPS 180-4) for universal browser + Node execution. */
export function sha256Sync(data: Uint8Array): Uint8Array<ArrayBuffer> {
  const bitLen = BigInt(data.length) * 8n;
  const rem = (data.length + 1 + 8) % 64;
  const padZero = rem === 0 ? 0 : 64 - rem;
  const padded = new Uint8Array(data.length + 1 + padZero + 8);
  padded.set(data, 0);
  padded[data.length] = 0x80;
  const pView = new DataView(padded.buffer);
  pView.setBigUint64(padded.length - 8, bitLen, false);

  const h = new Uint32Array(SHA256_IV);
  const w = new Uint32Array(64);
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = pView.getUint32(off + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  const out = new Uint8Array(new ArrayBuffer(32));
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) {
    outView.setUint32(i * 4, h[i], false);
  }
  return out;
}

export function bytesToHexV3(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export function hexToBytesV3(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim().toLowerCase().replace(/^0x/, "");
  if (clean.length % 2 !== 0 || !/^[0-9a-f]*$/.test(clean)) {
    throw new Error("codecV3: invalid hex string");
  }
  const out = new Uint8Array(new ArrayBuffer(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function encodeBase64RawV3(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/=+$/, "");
}

export function decodeBase64RawV3(encoded: string): Uint8Array<ArrayBuffer> {
  const clean = encoded.trim();
  if (!clean || !/^[A-Za-z0-9+/]+={0,2}$/.test(clean)) {
    throw new Error("codecV3: invalid base64 string");
  }
  const pad = (4 - (clean.length % 4)) % 4;
  const bin = atob(clean + "=".repeat(pad));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function leafHashV3(item: Uint8Array): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(1 + item.length);
  buf[0] = 0x00;
  buf.set(item, 1);
  return sha256Sync(buf);
}

function innerHashV3(left: Uint8Array, right: Uint8Array): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(1 + left.length + right.length);
  buf[0] = 0x01;
  buf.set(left, 1);
  buf.set(right, 1 + left.length);
  return sha256Sync(buf);
}

function getSplitPointV3(length: number): number {
  let k = 1;
  while (k * 2 < length) {
    k *= 2;
  }
  return k;
}

export function encodeFeedLeafV3(leaf: FeedLeafV3): Uint8Array<ArrayBuffer> {
  if (!Number.isInteger(leaf.feedId) || leaf.feedId < 0 || leaf.feedId > 0xffff) {
    throw new Error("codecV3: invalid feedId");
  }
  if (leaf.price <= 0n || leaf.price > 0xffffffffffffffffn) {
    throw new Error("codecV3: feed price must be positive uint64");
  }
  const out = new Uint8Array(new ArrayBuffer(FEED_LEAF_SIZE_V3));
  const view = new DataView(out.buffer);
  view.setUint16(0, leaf.feedId, false);
  view.setBigUint64(2, leaf.price, false);
  view.setUint8(10, leaf.decimals & 0xff);
  view.setUint8(11, leaf.flags & 0xff);
  return out;
}

export function decodeFeedLeafV3(bytes: Uint8Array): FeedLeafV3 {
  if (bytes.length !== FEED_LEAF_SIZE_V3) {
    throw new Error("codecV3: invalid FeedLeaf length");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const price = view.getBigUint64(2, false);
  if (price <= 0n) {
    throw new Error("codecV3: zero FeedLeaf price");
  }
  for (let i = 12; i < FEED_LEAF_SIZE_V3; i++) {
    if (bytes[i] !== 0) {
      throw new Error("codecV3: non-zero reserved leaf bytes");
    }
  }
  return {
    feedId: view.getUint16(0, false),
    price,
    decimals: bytes[10],
    flags: bytes[11],
  };
}

function buildTrails(itemBytes: Uint8Array[]): { root: Uint8Array<ArrayBuffer>; aunts: Uint8Array<ArrayBuffer>[] } {
  if (itemBytes.length === 1) {
    return {
      root: leafHashV3(itemBytes[0]),
      aunts: [new Uint8Array(new ArrayBuffer(0))],
    };
  }
  const k = getSplitPointV3(itemBytes.length);
  const left = buildTrails(itemBytes.slice(0, k));
  const right = buildTrails(itemBytes.slice(k));
  const root = innerHashV3(left.root, right.root);

  const aunts: Uint8Array<ArrayBuffer>[] = [];
  for (const la of left.aunts) {
    const merged = new Uint8Array(new ArrayBuffer(la.length + 32));
    merged.set(la, 0);
    merged.set(right.root, la.length);
    aunts.push(merged);
  }
  for (const ra of right.aunts) {
    const merged = new Uint8Array(new ArrayBuffer(ra.length + 32));
    merged.set(ra, 0);
    merged.set(left.root, ra.length);
    aunts.push(merged);
  }
  return { root, aunts };
}

export function computeFeedsMerkleTreeV3(feeds: FeedLeafV3[]): {
  root: Uint8Array<ArrayBuffer>;
  rootHex: string;
  auntsByIndex: Uint8Array<ArrayBuffer>[];
} {
  if (feeds.length === 0 || feeds.length > MAX_FEEDS_PER_REPORT_V3) {
    throw new Error(`codecV3: feed count ${feeds.length} out of bounds`);
  }
  const items = feeds.map((f) => encodeFeedLeafV3(f));
  const { root, aunts } = buildTrails(items);
  return { root, rootHex: bytesToHexV3(root), auntsByIndex: aunts };
}

function computeHashFromFlatAunts(
  index: number,
  total: number,
  leafHash: Uint8Array<ArrayBuffer>,
  aunts: Uint8Array
): { hash: Uint8Array<ArrayBuffer>; rem: Uint8Array; ok: boolean } {
  if (total === 1) {
    if (index !== 0) return { hash: new Uint8Array(new ArrayBuffer(0)), rem: aunts, ok: false };
    return { hash: leafHash, rem: aunts, ok: true };
  }
  const k = getSplitPointV3(total);
  if (index < k) {
    const left = computeHashFromFlatAunts(index, k, leafHash, aunts);
    if (!left.ok || left.rem.length < 32) {
      return { hash: new Uint8Array(new ArrayBuffer(0)), rem: aunts, ok: false };
    }
    const sibling = left.rem.subarray(0, 32);
    return { hash: innerHashV3(left.hash, sibling), rem: left.rem.subarray(32), ok: true };
  }
  const right = computeHashFromFlatAunts(index - k, total - k, leafHash, aunts);
  if (!right.ok || right.rem.length < 32) {
    return { hash: new Uint8Array(new ArrayBuffer(0)), rem: aunts, ok: false };
  }
  const sibling = right.rem.subarray(0, 32);
  return { hash: innerHashV3(sibling, right.hash), rem: right.rem.subarray(32), ok: true };
}

export function verifyFeedInclusionV3(
  root: Uint8Array,
  leaf: FeedLeafV3,
  leafIndex: number,
  totalLeaves: number,
  aunts: Uint8Array
): boolean {
  if (
    root.length !== 32 ||
    leafIndex < 0 ||
    totalLeaves <= 0 ||
    totalLeaves > MAX_FEEDS_PER_REPORT_V3 ||
    leafIndex >= totalLeaves ||
    aunts.length % 32 !== 0 ||
    aunts.length / 32 > MAX_MERKLE_AUNTS_V3
  ) {
    return false;
  }
  let leafBuf: Uint8Array;
  try {
    leafBuf = encodeFeedLeafV3(leaf);
  } catch {
    return false;
  }
  const res = computeHashFromFlatAunts(leafIndex, totalLeaves, leafHashV3(leafBuf), aunts);
  return res.ok && res.rem.length === 0 && bytesEqual(res.hash, root);
}

export function encodeEd25519ProofV3(entries: Ed25519SigEntryV3[]): Uint8Array<ArrayBuffer> {
  if (entries.length === 0 || entries.length > MAX_SIGNERS_V3) {
    throw new Error("codecV3: invalid Ed25519 signature count");
  }
  const out = new Uint8Array(new ArrayBuffer(1 + entries.length * ED25519_SIG_ENTRY_SIZE_V3));
  const view = new DataView(out.buffer);
  out[0] = entries.length & 0xff;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    if (e.signature.length !== 64 || e.signerId < 0 || e.signerId >= MAX_SIGNERS_V3) {
      throw new Error("codecV3: invalid Ed25519 signature entry");
    }
    const off = 1 + i * ED25519_SIG_ENTRY_SIZE_V3;
    view.setUint16(off, e.signerId, false);
    out.set(e.signature, off + 2);
  }
  return out;
}

export function decodeEd25519ProofV3(raw: Uint8Array): Ed25519SigEntryV3[] {
  if (raw.length < 1 + ED25519_SIG_ENTRY_SIZE_V3) {
    throw new Error("codecV3: invalid proof bytes length");
  }
  const count = raw[0];
  if (count === 0 || raw.length !== 1 + count * ED25519_SIG_ENTRY_SIZE_V3) {
    throw new Error("codecV3: mismatched proof length");
  }
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const out: Ed25519SigEntryV3[] = [];
  for (let i = 0; i < count; i++) {
    const off = 1 + i * ED25519_SIG_ENTRY_SIZE_V3;
    const sig = new Uint8Array(new ArrayBuffer(64));
    sig.set(raw.subarray(off + 2, off + ED25519_SIG_ENTRY_SIZE_V3));
    out.push({
      signerId: view.getUint16(off, false),
      signature: sig,
    });
  }
  return out;
}

function encodeHeaderV3(
  dst: Uint8Array,
  version: number,
  scheme: number,
  committeeEpoch: bigint,
  timestamp: bigint,
  feedCount: number,
  root: Uint8Array
): void {
  const view = new DataView(dst.buffer, dst.byteOffset, REPORT_HEADER_SIZE_V3);
  dst[0] = version & 0xff;
  dst[1] = scheme & 0xff;
  view.setBigUint64(2, committeeEpoch, false);
  view.setBigInt64(10, timestamp, false);
  view.setUint16(18, feedCount, false);
  dst.set(root, 20);
}

function decodeHeaderV3(raw: Uint8Array) {
  if (raw.length < REPORT_HEADER_SIZE_V3) {
    throw new Error("codecV3: envelope too short");
  }
  const version = raw[0];
  if (version !== CODEC_VERSION_1) {
    throw new Error(`codecV3: unsupported version ${version}`);
  }
  const scheme = raw[1];
  if (scheme !== SCHEME_ED25519_BITMASK && scheme !== SCHEME_BLS_BN254_AGG) {
    throw new Error(`codecV3: unsupported scheme ${scheme}`);
  }
  const view = new DataView(raw.buffer, raw.byteOffset, REPORT_HEADER_SIZE_V3);
  const committeeEpoch = view.getBigUint64(2, false);
  const timestamp = view.getBigInt64(10, false);
  const feedCount = view.getUint16(18, false);
  if (timestamp <= 0n || feedCount === 0 || feedCount > MAX_FEEDS_PER_REPORT_V3) {
    throw new Error("codecV3: invalid report header metadata");
  }
  const merkleRoot = new Uint8Array(new ArrayBuffer(32));
  merkleRoot.set(raw.subarray(20, 52));
  return { version, scheme, committeeEpoch, timestamp, feedCount, merkleRoot };
}

export function encodeBatchEnvelopeV3(report: BatchReportV3): Uint8Array<ArrayBuffer> {
  const version = report.version || CODEC_VERSION_1;
  if (version !== CODEC_VERSION_1) throw new Error("codecV3: invalid version");
  if (report.scheme !== SCHEME_ED25519_BITMASK && report.scheme !== SCHEME_BLS_BN254_AGG) {
    throw new Error("codecV3: invalid scheme");
  }
  const n = report.feeds.length;
  if (report.timestamp <= 0n || n === 0 || n > MAX_FEEDS_PER_REPORT_V3 || report.proofBytes.length > 0xffff) {
    throw new Error("codecV3: invalid batch report bounds");
  }
  for (let i = 1; i < n; i++) {
    if (report.feeds[i].feedId <= report.feeds[i - 1].feedId) {
      throw new Error("codecV3: feeds must have strictly ascending feedId");
    }
  }
  const tree = computeFeedsMerkleTreeV3(report.feeds);
  if (!bytesEqual(tree.root, report.merkleRoot)) {
    throw new Error("codecV3: MerkleRoot mismatch");
  }

  const totalLen = REPORT_HEADER_SIZE_V3 + n * FEED_LEAF_SIZE_V3 + 2 + report.proofBytes.length;
  const out = new Uint8Array(new ArrayBuffer(totalLen));
  const view = new DataView(out.buffer);
  encodeHeaderV3(out, version, report.scheme, report.committeeEpoch, report.timestamp, n, report.merkleRoot);
  for (let i = 0; i < n; i++) {
    out.set(encodeFeedLeafV3(report.feeds[i]), REPORT_HEADER_SIZE_V3 + i * FEED_LEAF_SIZE_V3);
  }
  const proofLenOff = REPORT_HEADER_SIZE_V3 + n * FEED_LEAF_SIZE_V3;
  view.setUint16(proofLenOff, report.proofBytes.length, false);
  out.set(report.proofBytes, proofLenOff + 2);
  return out;
}

export function decodeBatchEnvelopeV3(raw: Uint8Array): BatchReportV3 {
  const hdr = decodeHeaderV3(raw);
  const n = hdr.feedCount;
  const proofLenOff = REPORT_HEADER_SIZE_V3 + n * FEED_LEAF_SIZE_V3;
  if (raw.length < proofLenOff + 2) {
    throw new Error("codecV3: truncated batch envelope");
  }
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const proofLen = view.getUint16(proofLenOff, false);
  if (raw.length !== proofLenOff + 2 + proofLen) {
    throw new Error("codecV3: trailing bytes in batch envelope");
  }

  const feeds: FeedLeafV3[] = [];
  for (let i = 0; i < n; i++) {
    const off = REPORT_HEADER_SIZE_V3 + i * FEED_LEAF_SIZE_V3;
    const leaf = decodeFeedLeafV3(raw.subarray(off, off + FEED_LEAF_SIZE_V3));
    if (i > 0 && leaf.feedId <= feeds[i - 1].feedId) {
      throw new Error("codecV3: unsorted or duplicate feedId");
    }
    feeds.push(leaf);
  }

  const tree = computeFeedsMerkleTreeV3(feeds);
  if (!bytesEqual(tree.root, hdr.merkleRoot)) {
    throw new Error("codecV3: computed MerkleRoot mismatch");
  }

  const proofBytes = new Uint8Array(new ArrayBuffer(proofLen));
  proofBytes.set(raw.subarray(proofLenOff + 2));
  return {
    version: hdr.version,
    scheme: hdr.scheme,
    committeeEpoch: hdr.committeeEpoch,
    timestamp: hdr.timestamp,
    merkleRoot: hdr.merkleRoot,
    feeds,
    proofBytes,
  };
}

export function decodeBatchEnvelopeBase64V3(encoded: string): BatchReportV3 {
  return decodeBatchEnvelopeV3(decodeBase64RawV3(encoded));
}

export function decodePullEnvelopeV3(raw: Uint8Array): SingleFeedProofV3 {
  const hdr = decodeHeaderV3(raw);
  const metaOff = REPORT_HEADER_SIZE_V3 + FEED_LEAF_SIZE_V3;
  if (raw.length < metaOff + 5 + 2) {
    throw new Error("codecV3: truncated pull envelope");
  }
  const leaf = decodeFeedLeafV3(raw.subarray(REPORT_HEADER_SIZE_V3, metaOff));
  const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const leafIndex = view.getUint16(metaOff, false);
  const totalLeaves = view.getUint16(metaOff + 2, false);
  const auntCount = raw[metaOff + 4];
  if (totalLeaves !== hdr.feedCount || leafIndex >= totalLeaves || auntCount > MAX_MERKLE_AUNTS_V3) {
    throw new Error("codecV3: invalid pull proof metadata");
  }
  const auntsLen = auntCount * 32;
  const proofLenOff = metaOff + 5 + auntsLen;
  if (raw.length < proofLenOff + 2) {
    throw new Error("codecV3: truncated pull proof aunts");
  }
  const proofLen = view.getUint16(proofLenOff, false);
  if (raw.length !== proofLenOff + 2 + proofLen) {
    throw new Error("codecV3: invalid pull envelope trailing bytes");
  }
  const aunts = new Uint8Array(new ArrayBuffer(auntsLen));
  aunts.set(raw.subarray(metaOff + 5, proofLenOff));
  if (!verifyFeedInclusionV3(hdr.merkleRoot, leaf, leafIndex, totalLeaves, aunts)) {
    throw new Error("codecV3: Merkle inclusion verification failed");
  }
  const proofBytes = new Uint8Array(new ArrayBuffer(proofLen));
  proofBytes.set(raw.subarray(proofLenOff + 2));

  return {
    version: hdr.version,
    scheme: hdr.scheme,
    committeeEpoch: hdr.committeeEpoch,
    timestamp: hdr.timestamp,
    totalLeaves,
    merkleRoot: hdr.merkleRoot,
    leaf,
    leafIndex,
    aunts,
    proofBytes,
  };
}

export function decodePullEnvelopeBase64V3(encoded: string): SingleFeedProofV3 {
  return decodePullEnvelopeV3(decodeBase64RawV3(encoded));
}

export function encodeReportSigningPayloadV3(params: {
  chainId: string;
  realmPath: string;
  committeeEpoch: bigint | number;
  timestamp: bigint | number;
  merkleRoot: Uint8Array;
}): Uint8Array<ArrayBuffer> {
  if (params.merkleRoot.length !== 32) {
    throw new Error("codecV3: merkleRoot must be 32 bytes");
  }
  const domainBytes = textEncoder.encode(DOMAIN_V3);
  const chainBytes = textEncoder.encode(params.chainId);
  const realmBytes = textEncoder.encode(params.realmPath);
  const total = domainBytes.length + 2 + chainBytes.length + 2 + realmBytes.length + 8 + 8 + 32;
  const out = new Uint8Array(new ArrayBuffer(total));
  const view = new DataView(out.buffer);
  let off = 0;

  out.set(domainBytes, off);
  off += domainBytes.length;
  view.setUint16(off, chainBytes.length, false);
  off += 2;
  out.set(chainBytes, off);
  off += chainBytes.length;
  view.setUint16(off, realmBytes.length, false);
  off += 2;
  out.set(realmBytes, off);
  off += realmBytes.length;
  view.setBigUint64(off, BigInt(params.committeeEpoch), false);
  off += 8;
  view.setBigInt64(off, BigInt(params.timestamp), false);
  off += 8;
  out.set(params.merkleRoot, off);
  return out;
}

export function computeReportSigningDigestV3(params: {
  chainId: string;
  realmPath: string;
  committeeEpoch: bigint | number;
  timestamp: bigint | number;
  merkleRoot: Uint8Array;
}): Uint8Array<ArrayBuffer> {
  return sha256Sync(encodeReportSigningPayloadV3(params));
}

export async function verifyReportSignatureV3(params: VerifyReportV3SignatureParams): Promise<boolean> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto SubtleCrypto API is required for Ed25519 verification");
  }
  try {
    const pubBytes = hexToBytesV3(params.pubKeyHex);
    if (pubBytes.length !== 32 || params.signature.length !== 64) {
      return false;
    }
    const digest = computeReportSigningDigestV3({
      chainId: params.chainId,
      realmPath: params.realmPath,
      committeeEpoch: params.committeeEpoch,
      timestamp: params.timestamp,
      merkleRoot: params.merkleRoot,
    });
    const spki = new Uint8Array(new ArrayBuffer(SPKI_ED25519_PREFIX.length + 32));
    spki.set(SPKI_ED25519_PREFIX, 0);
    spki.set(pubBytes, SPKI_ED25519_PREFIX.length);
    const key = await subtle.importKey("spki", spki, { name: "Ed25519" }, false, ["verify"]);
    return await subtle.verify("Ed25519", key, params.signature, digest);
  } catch {
    return false;
  }
}

export async function verifyEnvelopeProofSignaturesV3(params: {
  chainId: string;
  realmPath: string;
  committeeEpoch: bigint | number;
  timestamp: bigint | number;
  merkleRoot: Uint8Array<ArrayBuffer>;
  proofBytes: Uint8Array<ArrayBuffer>;
  signersBySlotId: Record<number, string> | string[];
  threshold?: number;
}): Promise<{ validSigners: number[]; count: number }> {
  const entries = decodeEd25519ProofV3(params.proofBytes);
  const seen = new Set<number>();
  const validSigners: number[] = [];
  for (const e of entries) {
    if (seen.has(e.signerId)) {
      throw new Error(`codecV3: duplicate signerId ${e.signerId}`);
    }
    seen.add(e.signerId);
    const pubHex = Array.isArray(params.signersBySlotId)
      ? params.signersBySlotId[e.signerId]
      : params.signersBySlotId[e.signerId];
    if (!pubHex) {
      throw new Error(`codecV3: unknown signerId ${e.signerId}`);
    }
    const ok = await verifyReportSignatureV3({
      chainId: params.chainId,
      realmPath: params.realmPath,
      committeeEpoch: params.committeeEpoch,
      timestamp: params.timestamp,
      merkleRoot: params.merkleRoot,
      pubKeyHex: pubHex,
      signature: e.signature,
    });
    if (!ok) {
      throw new Error(`codecV3: invalid signature for signerId ${e.signerId}`);
    }
    validSigners.push(e.signerId);
  }
  const minThreshold = params.threshold ?? 1;
  if (validSigners.length < minThreshold) {
    throw new Error(`codecV3: insufficient quorum ${validSigners.length}/${minThreshold}`);
  }
  return { validSigners, count: validSigners.length };
}

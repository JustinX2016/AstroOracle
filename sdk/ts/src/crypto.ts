import type { PriceBundle, SignedObservation, VerifiedBundleResult, VerifyBundleOptions } from "./types.js";

export const DOMAIN_V1 = "ASTRO_ORACLE_V1";

const SPKI_ED25519_PREFIX = Uint8Array.from([
  0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
]);

const textEncoder = new TextEncoder();

export function normalizeHex(raw: string): string {
  return raw.trim().toLowerCase().replace(/^0x/, "");
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function toUint64BigInt(v: bigint | number, name: string): bigint {
  const b = typeof v === "bigint" ? v : BigInt(Math.trunc(v));
  if (typeof v === "number" && (!Number.isSafeInteger(v) || v <= 0)) {
    throw new Error(`${name} must be a positive safe integer`);
  }
  if (b <= 0n) {
    throw new Error(`${name} must be positive`);
  }
  return b;
}

/** Encodes the canonical binary signing payload matching gno/p/astrooracle/types byte-for-byte. */
export function encodeSigningPayload(params: {
  chainId: string;
  realmPath: string;
  feedId: string;
  price: bigint | number;
  decimals: number;
  timestamp: bigint | number;
}): Uint8Array<ArrayBuffer> {
  const domainBytes = textEncoder.encode(DOMAIN_V1);
  const chainBytes = textEncoder.encode(params.chainId);
  const realmBytes = textEncoder.encode(params.realmPath);
  const feedBytes = textEncoder.encode(params.feedId);

  if (chainBytes.length > 0xffff || realmBytes.length > 0xffff || feedBytes.length > 0xffff) {
    throw new Error("Signing payload string field exceeds uint16 length prefix");
  }

  const price = toUint64BigInt(params.price, "price");
  const timestamp = toUint64BigInt(params.timestamp, "timestamp");

  const totalLen =
    domainBytes.length +
    2 +
    chainBytes.length +
    2 +
    realmBytes.length +
    2 +
    feedBytes.length +
    8 +
    1 +
    8;
  const out = new Uint8Array(new ArrayBuffer(totalLen));
  const view = new DataView(out.buffer);
  let offset = 0;

  out.set(domainBytes, offset);
  offset += domainBytes.length;

  view.setUint16(offset, chainBytes.length, false);
  offset += 2;
  out.set(chainBytes, offset);
  offset += chainBytes.length;

  view.setUint16(offset, realmBytes.length, false);
  offset += 2;
  out.set(realmBytes, offset);
  offset += realmBytes.length;

  view.setUint16(offset, feedBytes.length, false);
  offset += 2;
  out.set(feedBytes, offset);
  offset += feedBytes.length;

  view.setBigUint64(offset, price, false);
  offset += 8;
  view.setUint8(offset, params.decimals & 0xff);
  offset += 1;
  view.setBigInt64(offset, timestamp, false);

  return out;
}

/** Verifies one SignedObservation's SHA-256 + Ed25519 signature via standard Web Crypto API. */
export async function verifyObservationSignature(params: {
  chainId: string;
  realmPath: string;
  feedId: string;
  decimals: number;
  observation: SignedObservation;
}): Promise<boolean> {
  const obs = params.observation;
  if (
    !obs ||
    !Number.isSafeInteger(obs.price) ||
    obs.price <= 0 ||
    !Number.isSafeInteger(obs.timestamp) ||
    obs.timestamp <= 0
  ) {
    return false;
  }

  const pubHex = normalizeHex(obs.pub_key_hex || "");
  const sigHex = normalizeHex(obs.signature_hex || "");
  if (!/^[0-9a-f]{64}$/.test(pubHex) || !/^[0-9a-f]{128}$/.test(sigHex)) {
    return false;
  }

  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto SubtleCrypto API is required for Ed25519 verification");
  }

  try {
    const payload = encodeSigningPayload({
      chainId: params.chainId,
      realmPath: params.realmPath,
      feedId: params.feedId,
      price: obs.price,
      decimals: params.decimals,
      timestamp: obs.timestamp,
    });
    const digest = await subtle.digest("SHA-256", payload);

    const pubBytes = hexToBytes(pubHex);
    const spki = new Uint8Array(new ArrayBuffer(SPKI_ED25519_PREFIX.length + pubBytes.length));
    spki.set(SPKI_ED25519_PREFIX, 0);
    spki.set(pubBytes, SPKI_ED25519_PREFIX.length);

    const key = await subtle.importKey("spki", spki, { name: "Ed25519" }, false, ["verify"]);
    const sigBytes = hexToBytes(sigHex);
    return await subtle.verify("Ed25519", key, sigBytes, digest);
  } catch {
    return false;
  }
}

/** Cryptographically verifies a PriceBundle's M-of-N Ed25519 quorum, feed binding, uniqueness, and freshness. */
export async function verifyPriceBundle(
  bundle: PriceBundle,
  opts: VerifyBundleOptions
): Promise<VerifiedBundleResult> {
  if (!bundle || !bundle.feed_id) {
    throw new Error("Invalid PriceBundle: missing feed_id");
  }
  if (
    opts.expectedFeedId &&
    bundle.feed_id.trim().toUpperCase() !== opts.expectedFeedId.trim().toUpperCase()
  ) {
    throw new Error(
      `Bundle feed mismatch: expected ${opts.expectedFeedId}, got ${bundle.feed_id}`
    );
  }
  if (!Array.isArray(bundle.observations) || bundle.observations.length === 0) {
    throw new Error(`Bundle ${bundle.feed_id} contains no signed observations`);
  }

  const minSigners = opts.minSigners ?? bundle.threshold ?? 1;
  if (bundle.observations.length < minSigners) {
    throw new Error(
      `Bundle ${bundle.feed_id} below quorum: ${bundle.observations.length}/${minSigners}`
    );
  }

  const allowedSet =
    opts.allowedSigners && opts.allowedSigners.length > 0
      ? new Set(opts.allowedSigners.map((s) => normalizeHex(s)))
      : null;

  const nowSec = opts.nowUnixSec ?? Math.floor(Date.now() / 1000);
  const maxAgeSec = opts.maxAgeSec ?? 60;
  const maxFutureSkewSec = opts.maxFutureSkewSec ?? 15;
  const maxSpreadSec = opts.maxSpreadSec ?? 30;

  const seen = new Set<string>();
  const prices: bigint[] = [];
  const timestamps: number[] = [];
  let minTs = Number.POSITIVE_INFINITY;
  let maxTs = Number.NEGATIVE_INFINITY;

  for (const obs of bundle.observations) {
    const pubHex = normalizeHex(obs.pub_key_hex || "");
    if (seen.has(pubHex)) {
      throw new Error(`Duplicate signer ${pubHex} in bundle ${bundle.feed_id}`);
    }
    if (allowedSet && !allowedSet.has(pubHex)) {
      throw new Error(`Unauthorized signer ${pubHex} in bundle ${bundle.feed_id}`);
    }
    if (obs.timestamp > nowSec + maxFutureSkewSec) {
      throw new Error(
        `Observation timestamp ${obs.timestamp} exceeds future skew for ${bundle.feed_id}`
      );
    }
    if (maxAgeSec > 0 && nowSec - obs.timestamp > maxAgeSec) {
      throw new Error(
        `Observation stale for ${bundle.feed_id}: age=${nowSec - obs.timestamp}s > ${maxAgeSec}s`
      );
    }

    const ok = await verifyObservationSignature({
      chainId: opts.chainId,
      realmPath: opts.realmPath,
      feedId: bundle.feed_id,
      decimals: bundle.decimals,
      observation: obs,
    });
    if (!ok) {
      throw new Error(`Invalid Ed25519 signature from signer ${pubHex} for ${bundle.feed_id}`);
    }

    seen.add(pubHex);
    prices.push(BigInt(obs.price));
    timestamps.push(obs.timestamp);
    if (obs.timestamp < minTs) minTs = obs.timestamp;
    if (obs.timestamp > maxTs) maxTs = obs.timestamp;
  }

  if (seen.size < minSigners) {
    throw new Error(`Insufficient verified signers for ${bundle.feed_id}: ${seen.size}/${minSigners}`);
  }
  if (maxSpreadSec > 0 && maxTs - minTs > maxSpreadSec) {
    throw new Error(
      `Observation timestamp spread ${maxTs - minTs}s exceeds max ${maxSpreadSec}s for ${bundle.feed_id}`
    );
  }

  prices.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  timestamps.sort((a, b) => a - b);

  const mid = Math.floor(prices.length / 2);
  const medianPrice =
    prices.length % 2 === 1 ? prices[mid] : prices[mid - 1] + (prices[mid] - prices[mid - 1]) / 2n;
  const medianTimestamp =
    timestamps.length % 2 === 1
      ? timestamps[mid]
      : timestamps[mid - 1] + Math.floor((timestamps[mid] - timestamps[mid - 1]) / 2);

  return {
    feedId: bundle.feed_id,
    validSigners: Array.from(seen).sort(),
    medianPrice,
    medianTimestamp,
    minTimestamp: minTs,
    maxTimestamp: maxTs,
  };
}

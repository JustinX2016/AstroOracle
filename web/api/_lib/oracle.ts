import crypto from "node:crypto";
import { getCache } from "@vercel/functions";

export const DOMAIN_V1 = "ASTRO_ORACLE_V1";
export const DEFAULT_DECIMALS = 8;
export const DEFAULT_FEEDS = ["ATOM/USD", "BTC/USD", "ETH/USD", "GNOT/USD", "USDC/USD"];
export const DEFAULT_CACHE_TTL_SEC = 4;
const COMMITTEE_CACHE_TTL_MS = 60_000;
const PUSH_MAX_AGE_SEC = 60;

const PKCS8_ED25519_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const SPKI_ED25519_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

const DEFAULT_KNOWN_VALIDATORS: Record<
  string,
  { label?: string; region?: string; endpointHost?: string }
> = {
  b71595b6ea5db1b742bf87acfb38dc71cb85e9e49f875067c2e714673d2c3a2a: {
    label: "AstroTeam",
    region: "ap-southeast",
    endpointHost: "pull.astroteam.site",
  },
};

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export interface OracleEnvConfig {
  chainId: string;
  realmPath: string;
  gnoRpcUrl: string;
  gnoRpcUrls: string[];
  threshold: number;
  feeds: string[];
  externalSignerUrls: string[];
  allowedExternalSigners: string[];
  submitToken: string;
  region: string;
}

export interface SignerKey {
  pubKeyHex: string;
  privateKey: crypto.KeyObject;
}

export interface SignedObservation {
  price: number;
  timestamp: number;
  pub_key_hex: string;
  signature_hex: string;
}

export interface PriceBundle {
  feed_id: string;
  decimals: number;
  median_price: number;
  median_timestamp: number;
  signer_count: number;
  threshold: number;
  quorum_met: boolean;
  observations: SignedObservation[];
  packed_observations: string;
}

export interface OnChainFeedState {
  feed_id: string;
  decimals: number;
  heartbeat_sec: number;
  max_deviation_bps: number;
  max_deviation_ceiling_bps?: number;
  deviation_step_bps_per_hour?: number;
  effective_max_deviation_bps?: number;
  max_publish_age_sec: number;
  max_future_skew_sec: number;
  max_spread_sec: number;
  paused: boolean;
  has_price: boolean;
  price: number;
  timestamp: number;
  block_height: number;
  round_id: number;
}

export interface OnChainOracleState {
  chain_id: string;
  block_height: number;
  block_time: number;
  global_paused: boolean;
  threshold: number;
  signer_count: number;
  signers?: Array<{ pub_key_hex: string; label?: string; active: boolean }>;
  feeds: OnChainFeedState[];
}

export interface SignedPriceSnapshot {
  chain_id: string;
  realm_path: string;
  threshold: number;
  allowed_signers: string[];
  feeds: PriceBundle[];
  generated_at: number;
  sources_used: Record<string, string[]>;
  cache_hit: boolean;
}

export type ValidatorSource = "hosted-quorum" | "federated-push" | "federated-pull";

export interface ValidatorTelemetryEntry {
  pub_key_hex: string;
  label: string;
  moniker?: string;
  region: string;
  source: ValidatorSource;
  endpoint_host?: string;
  online: boolean;
  on_chain_active: boolean;
  accepted_count: number;
  rejected_count: number;
  last_seen_ts: number;
  age_sec: number;
  uptime_pct: number;
  avg_dev_bps: number;
  max_dev_bps: number;
  last_dev_bps: number;
  last_skew_sec: number;
  reputation_score: number;
}

export interface ValidatorsReport {
  status: string;
  chain_id: string;
  realm_path: string;
  region: string;
  generated_at: number;
  threshold: number;
  allowed_count: number;
  online_count: number;
  independent_online: number;
  fault_tolerance: number;
  push_ingest_enabled: boolean;
  external_signer_urls: number;
  region_distribution: Record<string, number>;
  expansion: {
    current_stage: string;
    next_stage: string;
    stages: Array<{ name: string; threshold: number; target_n: number; met: boolean }>;
  };
  validators: ValidatorTelemetryEntry[];
}

interface InternalSignerStats {
  pubKeyHex: string;
  label: string;
  moniker?: string;
  region: string;
  source: ValidatorSource;
  endpointHost?: string;
  acceptedCount: number;
  rejectedCount: number;
  startedAtSec: number;
  firstSeenTs: number;
  lastSeenTs: number;
  devSumBps: number;
  devSamples: number;
  maxDevBps: number;
  lastDevBps: number;
  skewAbsSumSec: number;
  skewSamples: number;
  lastSkewSec: number;
  minuteBuckets: number[];
}

interface ExternalObsResult {
  observationsByFeed: Map<string, SignedObservation[]>;
  metaByPub: Map<string, { moniker?: string; region?: string; endpointHost?: string }>;
}

interface CachedCommittee {
  fetchedAtMs: number;
  threshold?: number;
  signers: Map<string, string>; // pubKeyHex -> label
}

let ephemeralSnapshot: SignedPriceSnapshot | null = null;
let inflightSnapshot: Promise<SignedPriceSnapshot> | null = null;
let lastFreshMs = 0;
const MIN_FRESH_COOLDOWN_MS = 2000;

let cachedCommittee: CachedCommittee | null = null;
const pushedByFeed = new Map<string, Map<string, SignedObservation>>();
const signerTelemetryMap = new Map<string, InternalSignerStats>();
let totalAcceptedSubmissions = 0;
let totalRejectedSubmissions = 0;

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== "string") return "";
  let out = "";
  for (const ch of raw.trim()) {
    const code = ch.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) continue;
    out += ch;
    if (out.length >= maxLen) break;
  }
  return out.trim();
}

export function normalizeRegionCode(raw?: string): string {
  const clean = sanitizeText(raw, 48).toLowerCase();
  if (!clean) return "";
  if (clean.includes("ap-southeast") || clean.includes("singapore")) return "ap-southeast";
  if (clean.includes("ap-northeast") || clean.includes("tokyo")) return "ap-northeast";
  if (clean.includes("eu-central") || clean.includes("frankfurt") || clean.includes("zurich")) return "eu-central";
  if (clean.includes("eu-west") || clean.includes("london") || clean.includes("dublin")) return "eu-west";
  if (clean.includes("us-east") || clean.includes("virginia")) return "us-east";
  if (clean.includes("us-west") || clean.includes("oregon")) return "us-west";
  return sanitizeText(clean, 32);
}

export function calcDeviationBpsBigInt(oldPrice: number, newPrice: number): number {
  if (!Number.isFinite(oldPrice) || !Number.isFinite(newPrice) || oldPrice <= 0 || newPrice <= 0) {
    return 0;
  }
  const oldBig = BigInt(Math.round(oldPrice));
  const newBig = BigInt(Math.round(newPrice));
  if (oldBig <= 0n || oldBig === newBig) {
    return 0;
  }
  const diff = oldBig >= newBig ? oldBig - newBig : newBig - oldBig;
  return Number((diff * 10000n) / oldBig);
}

export function getOracleEnvConfig(): OracleEnvConfig {
  const chainId = (process.env.ASTRO_CHAIN_ID || "onyx-1").trim();
  const realmPath = (
    process.env.ASTRO_REALM_PATH ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2"
  ).trim();
  const gnoRpcUrl = (process.env.ASTRO_GNO_RPC || "https://rpc.onyx.testnets.gno.land:443")
    .trim()
    .replace(/\/+$/, "");

  const extraRpcs = (process.env.ASTRO_GNO_RPC_URLS || "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter((s) => /^https?:\/\//i.test(s));
  const gnoRpcUrls = Array.from(
    new Set([gnoRpcUrl, ...extraRpcs].filter((s) => /^https?:\/\//i.test(s)))
  );

  const parsedThreshold = Number.parseInt((process.env.ASTRO_THRESHOLD || "3").trim(), 10);
  const threshold = Number.isFinite(parsedThreshold) && parsedThreshold > 0 ? parsedThreshold : 3;
  const rawFeeds = (process.env.ASTRO_FEEDS || DEFAULT_FEEDS.join(",")).trim();
  const feeds = Array.from(
    new Set(
      rawFeeds
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
    )
  ).sort();

  const rawExternal = (process.env.ASTRO_EXTERNAL_SIGNER_URLS || "").trim();
  const externalSignerUrls = Array.from(
    new Set(
      rawExternal
        .split(",")
        .map((s) => s.trim().replace(/\/+$/, ""))
        .filter((s) => /^https?:\/\//i.test(s))
    )
  );

  const allowedExternalSigners = Array.from(
    new Set(
      (process.env.ASTRO_ALLOWED_EXTERNAL_SIGNERS || "")
        .split(",")
        .map((s) => normalizeHex(s))
        .filter((s) => /^[0-9a-f]{64}$/.test(s))
    )
  ).sort();

  const submitToken = (process.env.ASTRO_SUBMIT_TOKEN || "").trim();
  const region = normalizeRegionCode(process.env.ASTRO_REGION || "ap-southeast") || "ap-southeast";

  return {
    chainId,
    realmPath,
    gnoRpcUrl,
    gnoRpcUrls,
    threshold,
    feeds: feeds.length > 0 ? feeds : [...DEFAULT_FEEDS],
    externalSignerUrls,
    allowedExternalSigners,
    submitToken,
    region,
  };
}

export function normalizeHex(raw: string): string {
  return raw.trim().toLowerCase().replace(/^0x/, "");
}

export function loadSignersFromHexString(
  rawInput: string,
  envName = "ASTRO_SIGNER_SEEDS_HEX"
): SignerKey[] {
  const raw = rawInput.trim();
  if (!raw) {
    throw new ConfigError(`${envName} is not configured`);
  }

  const byPub = new Map<string, SignerKey>();
  const items = raw
    .split(",")
    .map((s) => normalizeHex(s))
    .filter(Boolean);

  for (const hex of items) {
    if (!/^[0-9a-f]+$/.test(hex)) {
      throw new ConfigError(`${envName} contains non-hex characters`);
    }
    if (hex.length !== 64 && hex.length !== 128) {
      throw new ConfigError(`Invalid signer seed/key hex length ${hex.length} (expected 64 or 128)`);
    }
    const seed = Buffer.from(hex.slice(0, 64), "hex");
    const pkcs8 = Buffer.concat([PKCS8_ED25519_PREFIX, seed]);
    const privateKey = crypto.createPrivateKey({ key: pkcs8, format: "der", type: "pkcs8" });
    const spki = crypto.createPublicKey(privateKey).export({ format: "der", type: "spki" });
    const pubKeyHex = Buffer.from(spki).subarray(-32).toString("hex").toLowerCase();
    byPub.set(pubKeyHex, { pubKeyHex, privateKey });
  }

  if (byPub.size === 0) {
    throw new ConfigError(`No valid Ed25519 signer keys found in ${envName}`);
  }

  return Array.from(byPub.values()).sort((a, b) => a.pubKeyHex.localeCompare(b.pubKeyHex));
}

export function loadSignersFromEnv(): SignerKey[] {
  return loadSignersFromHexString(process.env.ASTRO_SIGNER_SEEDS_HEX || "", "ASTRO_SIGNER_SEEDS_HEX");
}

export function loadOptionalLocalSignersFromEnv(): SignerKey[] {
  const raw = (process.env.ASTRO_SIGNER_SEEDS_HEX || "").trim();
  if (!raw) return [];
  return loadSignersFromHexString(raw, "ASTRO_SIGNER_SEEDS_HEX");
}

function appendLenPrefixed(str: string): Buffer {
  const strBuf = Buffer.from(str, "utf8");
  if (strBuf.length > 0xffff) {
    throw new Error(`String exceeds uint16 length prefix: ${strBuf.length}`);
  }
  const lenBuf = Buffer.allocUnsafe(2);
  lenBuf.writeUInt16BE(strBuf.length, 0);
  return Buffer.concat([lenBuf, strBuf]);
}

export function encodeSigningPayload(
  chainID: string,
  realmPath: string,
  feedID: string,
  price: number,
  decimals: number,
  timestamp: number
): Buffer {
  const domainBuf = Buffer.from(DOMAIN_V1, "ascii");
  const chainPart = appendLenPrefixed(chainID);
  const realmPart = appendLenPrefixed(realmPath);
  const feedPart = appendLenPrefixed(feedID);
  const tail = Buffer.allocUnsafe(17);
  tail.writeBigUInt64BE(BigInt(price), 0);
  tail.writeUInt8(decimals & 0xff, 8);
  tail.writeBigInt64BE(BigInt(timestamp), 9);
  return Buffer.concat([domainBuf, chainPart, realmPart, feedPart, tail]);
}

export function signObservation(
  signer: SignerKey,
  chainID: string,
  realmPath: string,
  feedID: string,
  price: number,
  decimals: number,
  timestamp: number
): SignedObservation {
  if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(timestamp) || timestamp <= 0) {
    throw new Error(`Invalid price (${price}) or timestamp (${timestamp}) for ${feedID}`);
  }
  const payload = encodeSigningPayload(chainID, realmPath, feedID, price, decimals, timestamp);
  const digest = crypto.createHash("sha256").update(payload).digest();
  const signatureHex = crypto.sign(null, digest, signer.privateKey).toString("hex").toLowerCase();
  return {
    price,
    timestamp,
    pub_key_hex: signer.pubKeyHex,
    signature_hex: signatureHex,
  };
}

export function verifyObservationSignature(
  chainID: string,
  realmPath: string,
  feedID: string,
  decimals: number,
  obs: SignedObservation
): boolean {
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
  try {
    const payload = encodeSigningPayload(
      chainID,
      realmPath,
      feedID,
      obs.price,
      decimals,
      obs.timestamp
    );
    const digest = crypto.createHash("sha256").update(payload).digest();
    const spki = Buffer.concat([SPKI_ED25519_PREFIX, Buffer.from(pubHex, "hex")]);
    const pubKey = crypto.createPublicKey({ key: spki, format: "der", type: "spki" });
    return crypto.verify(null, digest, pubKey, Buffer.from(sigHex, "hex"));
  } catch {
    return false;
  }
}

export function packObservations(observations: SignedObservation[]): string {
  if (observations.length === 0) {
    throw new Error("packObservations requires at least one observation");
  }
  return observations
    .map((o) => `${o.price},${o.timestamp},${normalizeHex(o.pub_key_hex)},${normalizeHex(o.signature_hex)}`)
    .join(";");
}

export function packBatch(bundles: Pick<PriceBundle, "feed_id" | "packed_observations">[]): string {
  if (bundles.length === 0) {
    throw new Error("packBatch requires at least one feed bundle");
  }
  return bundles.map((b) => `${b.feed_id}|${b.packed_observations}`).join("\n");
}

interface CexAdapter {
  name: string;
  buildUrl: (base: string, quote: string) => string | null;
  parsePrice: (data: unknown) => number | null;
}

const CEX_ADAPTERS: CexAdapter[] = [
  {
    name: "coinbase",
    buildUrl: (base, quote) => {
      if (base === "USDC" && quote === "USD") return null;
      return `https://api.exchange.coinbase.com/products/${base}-${quote}/ticker`;
    },
    parsePrice: (data) => {
      const p = Number((data as { price?: string })?.price);
      return Number.isFinite(p) && p > 0 ? p : null;
    },
  },
  {
    name: "kraken",
    buildUrl: (base, quote) => {
      const pairBase = base === "BTC" ? "XBT" : base;
      return `https://api.kraken.com/0/public/Ticker?pair=${pairBase}${quote}`;
    },
    parsePrice: (data) => {
      const d = data as { error?: unknown[]; result?: Record<string, { c?: string[] }> };
      if (Array.isArray(d?.error) && d.error.length > 0) return null;
      const first = d?.result ? Object.values(d.result)[0] : undefined;
      const p = Number(first?.c?.[0]);
      return Number.isFinite(p) && p > 0 ? p : null;
    },
  },
  {
    name: "binance_us",
    buildUrl: (base, quote) => `https://api.binance.us/api/v3/ticker/price?symbol=${base}${quote}`,
    parsePrice: (data) => {
      const p = Number((data as { price?: string })?.price);
      return Number.isFinite(p) && p > 0 ? p : null;
    },
  },
  {
    name: "bitstamp",
    buildUrl: (base, quote) =>
      `https://www.bitstamp.net/api/v2/ticker/${base.toLowerCase()}${quote.toLowerCase()}/`,
    parsePrice: (data) => {
      const p = Number((data as { last?: string })?.last);
      return Number.isFinite(p) && p > 0 ? p : null;
    },
  },
  {
    name: "kucoin",
    buildUrl: (base, quote) => {
      const q = quote === "USD" ? "USDT" : quote;
      return `https://api.kucoin.com/api/v1/market/orderbook/level1?symbol=${base}-${q}`;
    },
    parsePrice: (data) => {
      const d = data as { code?: string; data?: { price?: string } };
      if (d?.code && d.code !== "200000") return null;
      const p = Number(d?.data?.price);
      return Number.isFinite(p) && p > 0 ? p : null;
    },
  },
  {
    name: "okx",
    buildUrl: (base, quote) => {
      const q = quote === "USD" ? "USDT" : quote;
      return `https://www.okx.com/api/v5/market/ticker?instId=${base}-${q}`;
    },
    parsePrice: (data) => {
      const d = data as { data?: Array<{ last?: string }> };
      const p = Number(d?.data?.[0]?.last);
      return Number.isFinite(p) && p > 0 ? p : null;
    },
  },
  {
    name: "binance",
    buildUrl: (base, quote) => {
      const q = quote === "USD" ? "USDT" : quote;
      return `https://api.binance.com/api/v3/ticker/price?symbol=${base}${q}`;
    },
    parsePrice: (data) => {
      const p = Number((data as { price?: string })?.price);
      return Number.isFinite(p) && p > 0 ? p : null;
    },
  },
  {
    name: "bybit",
    buildUrl: (base, quote) => {
      const q = quote === "USD" ? "USDT" : quote;
      return `https://api.bybit.com/v5/market/tickers?category=spot&symbol=${base}${q}`;
    },
    parsePrice: (data) => {
      const d = data as { result?: { list?: Array<{ lastPrice?: string }> } };
      const p = Number(d?.result?.list?.[0]?.lastPrice);
      return Number.isFinite(p) && p > 0 ? p : null;
    },
  },
];

function scaleToFixed1e8(val: number): number | null {
  if (!Number.isFinite(val) || val <= 0) return null;
  const scaled = Math.round(val * 1e8);
  if (!Number.isSafeInteger(scaled) || scaled <= 0) return null;
  return scaled;
}

function medianSorted(sorted: number[]): number {
  const n = sorted.length;
  if (n % 2 === 1) {
    return sorted[Math.floor(n / 2)];
  }
  const a = sorted[n / 2 - 1];
  const b = sorted[n / 2];
  return a + Math.floor((b - a) / 2);
}

export async function fetchFeedPriceFromCex(
  feedID: string
): Promise<{ price: number; sources: string[] } | null> {
  const [rawBase, rawQuote] = feedID.toUpperCase().trim().split("/");
  if (!rawBase || !rawQuote) return null;

  const queries = CEX_ADAPTERS.map(async (adapter) => {
    const url = adapter.buildUrl(rawBase, rawQuote);
    if (!url) return null;
    try {
      const resp = await fetch(url, {
        headers: {
          "User-Agent": "AstroOracle-PullAPI/1.0",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(3500),
      });
      if (!resp.ok) return null;
      const json: unknown = await resp.json();
      const rawPrice = adapter.parsePrice(json);
      if (rawPrice === null) return null;
      const fixed = scaleToFixed1e8(rawPrice);
      if (fixed === null) return null;
      return { source: adapter.name, price: fixed };
    } catch {
      return null;
    }
  });

  const settled = await Promise.all(queries);
  const valid = settled.filter((r): r is { source: string; price: number } => r !== null);
  const minSources = feedID.toUpperCase() === "GNOT/USD" ? 1 : 2;
  if (valid.length < minSources) {
    return null;
  }

  valid.sort((a, b) => a.price - b.price);
  const trimmed = valid.length >= 4 ? valid.slice(1, -1) : valid;
  const prices = trimmed.map((x) => x.price);
  const median = medianSorted(prices);

  if (prices.length >= 2 && median > 0) {
    const spreadBps = calcDeviationBpsBigInt(median, median + (prices[prices.length - 1] - prices[0]));
    if (spreadBps > 300) {
      return null;
    }
  }

  return {
    price: median,
    sources: trimmed.map((x) => x.source),
  };
}

function parseQEvalString(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^\(("[\s\S]*")\s+string\)$/);
  if (match) {
    return JSON.parse(match[1]) as string;
  }
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return JSON.parse(trimmed) as string;
  }
  return trimmed;
}

export async function fetchOnChainOracleState(
  rpcUrl: string,
  realmPath: string,
  timeoutMs = 6000
): Promise<OnChainOracleState> {
  const dataStr = `${realmPath}.ExportStateJSON()`;
  const payload = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "abci_query",
    params: {
      path: "vm/qeval",
      data: Buffer.from(dataStr, "utf8").toString("base64"),
    },
  });

  const resp = await fetch(`${rpcUrl.replace(/\/+$/, "")}/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: payload,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) {
    throw new Error(`Onyx RPC returned HTTP ${resp.status}`);
  }
  const rpcJson = (await resp.json()) as {
    error?: { message?: string; data?: string };
    result?: {
      response?: {
        ResponseBase?: { Error?: unknown; Data?: string | null; Log?: string };
        Error?: unknown;
        Data?: string | null;
        Log?: string;
      };
    };
  };
  if (rpcJson.error) {
    throw new Error(rpcJson.error.data || rpcJson.error.message || "RPC error");
  }
  const base = rpcJson.result?.response?.ResponseBase ?? rpcJson.result?.response;
  if (!base || base.Error || !base.Data) {
    throw new Error(base?.Log || "Empty ABCI ExportStateJSON response");
  }
  const rawText = Buffer.from(base.Data, "base64").toString("utf8");
  const innerJson = parseQEvalString(rawText);
  return JSON.parse(innerJson) as OnChainOracleState;
}

async function refreshOnChainCommitteeCache(cfg: OracleEnvConfig): Promise<CachedCommittee> {
  const nowMs = Date.now();
  if (cachedCommittee && nowMs - cachedCommittee.fetchedAtMs <= COMMITTEE_CACHE_TTL_MS) {
    return cachedCommittee;
  }

  for (const rpcUrl of cfg.gnoRpcUrls) {
    try {
      const state = await fetchOnChainOracleState(rpcUrl, cfg.realmPath, 3500);
      const map = new Map<string, string>();
      if (Array.isArray(state.signers)) {
        for (const s of state.signers) {
          if (!s?.active) continue;
          const pub = normalizeHex(s.pub_key_hex || "");
          if (!/^[0-9a-f]{64}$/.test(pub)) continue;
          map.set(pub, sanitizeText(s.label, 64));
        }
      }
      if (map.size > 0) {
        cachedCommittee = {
          fetchedAtMs: Date.now(),
          threshold: Number.isFinite(state.threshold) && state.threshold > 0 ? state.threshold : undefined,
          signers: map,
        };
        return cachedCommittee;
      }
    } catch {
      // Try next RPC endpoint; retain stale cache on total RPC outage.
    }
  }

  if (cachedCommittee) {
    cachedCommittee.fetchedAtMs = nowMs;
    return cachedCommittee;
  }
  return { fetchedAtMs: nowMs, signers: new Map() };
}

function loadValidatorMetadataOverrides(): Record<
  string,
  { label?: string; moniker?: string; region?: string; endpointHost?: string }
> {
  const merged: Record<
    string,
    { label?: string; moniker?: string; region?: string; endpointHost?: string }
  > = {};
  for (const [k, v] of Object.entries(DEFAULT_KNOWN_VALIDATORS)) {
    merged[k] = { ...v };
  }
  const raw = (process.env.ASTRO_VALIDATOR_METADATA_JSON || "").trim();
  if (!raw) return merged;
  try {
    const parsed = JSON.parse(raw) as Record<
      string,
      { label?: unknown; moniker?: unknown; region?: unknown; endpoint_host?: unknown; endpointHost?: unknown }
    >;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed)) {
        const pub = normalizeHex(k);
        if (!/^[0-9a-f]{64}$/.test(pub) || !v || typeof v !== "object") continue;
        merged[pub] = {
          ...merged[pub],
          ...(typeof v.label === "string" ? { label: sanitizeText(v.label, 64) } : {}),
          ...(typeof v.moniker === "string" ? { moniker: sanitizeText(v.moniker, 64) } : {}),
          ...(typeof v.region === "string" ? { region: normalizeRegionCode(v.region) } : {}),
          ...(typeof (v.endpoint_host ?? v.endpointHost) === "string"
            ? { endpointHost: sanitizeText(v.endpoint_host ?? v.endpointHost, 96) }
            : {}),
        };
      }
    }
  } catch {
    // Ignore malformed JSON metadata override cleanly.
  }
  return merged;
}

function ensureSignerStats(
  pubKeyHex: string,
  defaults?: {
    label?: string;
    moniker?: string;
    region?: string;
    source?: ValidatorSource;
    endpointHost?: string;
  }
): InternalSignerStats {
  const existing = signerTelemetryMap.get(pubKeyHex);
  const nowSec = Math.floor(Date.now() / 1000);
  if (existing) {
    if (defaults?.label && !existing.label) existing.label = defaults.label;
    if (defaults?.moniker && !existing.moniker) existing.moniker = defaults.moniker;
    if (defaults?.region && (!existing.region || existing.region === "unreported")) {
      existing.region = defaults.region;
    }
    if (defaults?.endpointHost && !existing.endpointHost) {
      existing.endpointHost = defaults.endpointHost;
    }
    if (defaults?.source && existing.source === "hosted-quorum" && defaults.source !== "hosted-quorum") {
      existing.source = defaults.source;
    }
    return existing;
  }

  const created: InternalSignerStats = {
    pubKeyHex,
    label: defaults?.label || "",
    moniker: defaults?.moniker,
    region: defaults?.region || "unreported",
    source: defaults?.source || "federated-push",
    endpointHost: defaults?.endpointHost,
    acceptedCount: 0,
    rejectedCount: 0,
    startedAtSec: nowSec,
    firstSeenTs: 0,
    lastSeenTs: 0,
    devSumBps: 0,
    devSamples: 0,
    maxDevBps: 0,
    lastDevBps: 0,
    skewAbsSumSec: 0,
    skewSamples: 0,
    lastSkewSec: 0,
    minuteBuckets: new Array<number>(60).fill(0),
  };
  signerTelemetryMap.set(pubKeyHex, created);
  return created;
}

function recordTelemetrySample(params: {
  pubKeyHex: string;
  nowSec: number;
  obsTs: number;
  devBps?: number;
  source: ValidatorSource;
  label?: string;
  moniker?: string;
  region?: string;
  endpointHost?: string;
}): void {
  const st = ensureSignerStats(params.pubKeyHex, {
    label: params.label,
    moniker: params.moniker,
    region: params.region,
    source: params.source,
    endpointHost: params.endpointHost,
  });
  st.source = params.source;
  if (params.label) st.label = params.label;
  if (params.moniker) st.moniker = params.moniker;
  if (params.region) st.region = params.region;
  if (params.endpointHost) st.endpointHost = params.endpointHost;

  if (st.firstSeenTs === 0) st.firstSeenTs = params.nowSec;
  st.acceptedCount += 1;
  if (params.nowSec > st.lastSeenTs) {
    st.lastSeenTs = params.nowSec;
  }

  const nowMin = Math.floor(params.nowSec / 60);
  const slot = ((nowMin % 60) + 60) % 60;
  st.minuteBuckets[slot] = nowMin;

  const skew = params.obsTs - params.nowSec;
  st.lastSkewSec = skew;
  st.skewAbsSumSec += Math.abs(skew);
  st.skewSamples += 1;

  if (typeof params.devBps === "number" && Number.isFinite(params.devBps)) {
    st.lastDevBps = params.devBps;
    st.devSumBps += params.devBps;
    st.devSamples += 1;
    if (params.devBps > st.maxDevBps) {
      st.maxDevBps = params.devBps;
    }
  }
}

function computeStatsView(
  st: InternalSignerStats,
  nowSec: number,
  onChainActive: boolean
): ValidatorTelemetryEntry {
  const ageSec = st.lastSeenTs > 0 ? Math.max(0, nowSec - st.lastSeenTs) : -1;
  const online = ageSec >= 0 && ageSec <= PUSH_MAX_AGE_SEC;

  let uptimePct = 0;
  let avgDevBps = 0;
  let reputationScore = 0;
  if (st.acceptedCount > 0) {
    const nowMin = Math.floor(nowSec / 60);
    const cutoff = nowMin - 59;
    let activeSlots = 0;
    for (const m of st.minuteBuckets) {
      if (m >= cutoff && m <= nowMin + 1) activeSlots++;
    }
    const startRef = st.firstSeenTs > 0 ? st.firstSeenTs : st.startedAtSec;
    const elapsed = Math.min(60, Math.max(1, nowMin - Math.floor(startRef / 60) + 1));
    uptimePct = Math.min(100, Math.round(((activeSlots * 100) / elapsed) * 10) / 10);

    avgDevBps = st.devSamples > 0 ? Math.round(st.devSumBps / st.devSamples) : 0;
    const avgSkewAbs = st.skewSamples > 0 ? st.skewAbsSumSec / st.skewSamples : 0;
    const accuracy = Math.max(0, 100 - avgDevBps * 2);
    const freshness = Math.max(0, 100 - Math.max(0, avgSkewAbs - 2) * 10);
    reputationScore = Math.max(0, Math.min(100, Math.round(uptimePct * 0.5 + accuracy * 0.3 + freshness * 0.2)));
  }

  return {
    pub_key_hex: st.pubKeyHex,
    label: st.label || st.moniker || `signer-${st.pubKeyHex.slice(0, 6)}`,
    ...(st.moniker ? { moniker: st.moniker } : {}),
    region: st.region || "unreported",
    source: st.source,
    ...(st.endpointHost ? { endpoint_host: st.endpointHost } : {}),
    online,
    on_chain_active: onChainActive,
    accepted_count: st.acceptedCount,
    rejected_count: st.rejectedCount,
    last_seen_ts: st.lastSeenTs,
    age_sec: ageSec,
    uptime_pct: uptimePct,
    avg_dev_bps: avgDevBps,
    max_dev_bps: st.maxDevBps,
    last_dev_bps: st.lastDevBps,
    last_skew_sec: st.lastSkewSec,
    reputation_score: reputationScore,
  };
}

async function readRuntimeCacheSnapshot(): Promise<SignedPriceSnapshot | null> {
  try {
    const cache = getCache({ namespace: "astrooracle-pull-v1" });
    const cached = (await cache.get("latest-snapshot")) as SignedPriceSnapshot | null;
    if (cached && typeof cached.generated_at === "number") {
      return cached;
    }
  } catch {
    // Fallback to ephemeral in-process cache outside edge runtime cache
  }
  return ephemeralSnapshot;
}

async function writeRuntimeCacheSnapshot(snapshot: SignedPriceSnapshot): Promise<void> {
  ephemeralSnapshot = snapshot;
  try {
    const cache = getCache({ namespace: "astrooracle-pull-v1" });
    await cache.set("latest-snapshot", snapshot, {
      ttl: DEFAULT_CACHE_TTL_SEC,
      tags: ["pull-prices"],
      name: "astrooracle-latest-snapshot",
    });
  } catch {
    // Non-fatal outside edge runtime cache
  }
}

function medianNumber(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

async function fetchExternalSignerObservations(
  urls: string[],
  chainId: string,
  realmPath: string
): Promise<ExternalObsResult> {
  const observationsByFeed = new Map<string, SignedObservation[]>();
  const metaByPub = new Map<string, { moniker?: string; region?: string; endpointHost?: string }>();
  if (urls.length === 0) return { observationsByFeed, metaByPub };

  await Promise.allSettled(
    urls.map(async (baseUrl) => {
      let hostLabel = "";
      try {
        hostLabel = new URL(baseUrl).host;
      } catch {
        hostLabel = baseUrl;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1800);
      try {
        // 1. Try aggregator-style /v1/prices
        let resp = await fetch(`${baseUrl}/v1/prices`, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (resp.ok) {
          const data = (await resp.json()) as {
            chain_id?: string;
            realm_path?: string;
            region?: string;
            feeds?: Array<{
              feed_id?: string;
              decimals?: number;
              observations?: SignedObservation[];
            }>;
          };
          if (
            (!data.chain_id || data.chain_id === chainId) &&
            (!data.realm_path || data.realm_path === realmPath) &&
            Array.isArray(data.feeds)
          ) {
            const aggRegion = normalizeRegionCode(data.region);
            for (const f of data.feeds) {
              const feedID = (f.feed_id || "").trim().toUpperCase();
              if (!feedID || !Array.isArray(f.observations)) continue;
              const decimals = typeof f.decimals === "number" ? f.decimals : DEFAULT_DECIMALS;

              for (const rawObs of f.observations) {
                if (!verifyObservationSignature(chainId, realmPath, feedID, decimals, rawObs)) {
                  continue;
                }
                const pubHex = normalizeHex(rawObs.pub_key_hex);
                const normalized: SignedObservation = {
                  price: rawObs.price,
                  timestamp: rawObs.timestamp,
                  pub_key_hex: pubHex,
                  signature_hex: normalizeHex(rawObs.signature_hex),
                };
                const list = observationsByFeed.get(feedID) || [];
                list.push(normalized);
                observationsByFeed.set(feedID, list);
                metaByPub.set(pubHex, {
                  ...metaByPub.get(pubHex),
                  ...(aggRegion ? { region: aggRegion } : {}),
                  ...(hostLabel ? { endpointHost: hostLabel } : {}),
                });
              }
            }
            return;
          }
        }

        // 2. Fallback to raw astro-signer /v1/observations shape
        resp = await fetch(`${baseUrl}/v1/observations`, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (!resp.ok) return;
        const signerPayload = (await resp.json()) as {
          chain_id?: string;
          realm_path?: string;
          moniker?: string;
          region?: string;
          observations?: Record<string, SignedObservation>;
        };
        if (signerPayload.chain_id && signerPayload.chain_id !== chainId) return;
        if (signerPayload.realm_path && signerPayload.realm_path !== realmPath) return;
        if (!signerPayload.observations || typeof signerPayload.observations !== "object") return;

        const cleanMoniker = sanitizeText(signerPayload.moniker, 64);
        const cleanRegion = normalizeRegionCode(signerPayload.region);
        for (const [rawFeed, rawObs] of Object.entries(signerPayload.observations)) {
          const feedID = rawFeed.trim().toUpperCase();
          if (!feedID || !rawObs) continue;
          if (!verifyObservationSignature(chainId, realmPath, feedID, DEFAULT_DECIMALS, rawObs)) {
            continue;
          }
          const pubHex = normalizeHex(rawObs.pub_key_hex);
          const normalized: SignedObservation = {
            price: rawObs.price,
            timestamp: rawObs.timestamp,
            pub_key_hex: pubHex,
            signature_hex: normalizeHex(rawObs.signature_hex),
          };
          const list = observationsByFeed.get(feedID) || [];
          list.push(normalized);
          observationsByFeed.set(feedID, list);
          metaByPub.set(pubHex, {
            ...metaByPub.get(pubHex),
            ...(cleanMoniker ? { moniker: cleanMoniker } : {}),
            ...(cleanRegion ? { region: cleanRegion } : {}),
            ...(hostLabel ? { endpointHost: hostLabel } : {}),
          });
        }
      } catch {
        // External signer timeout or offline error is non-fatal; quorum remains active
      } finally {
        clearTimeout(timer);
      }
    })
  );

  return { observationsByFeed, metaByPub };
}

function equalSecretTokens(expected: string, actual: string): boolean {
  const a = crypto.createHash("sha256").update(expected, "utf8").digest();
  const b = crypto.createHash("sha256").update(actual, "utf8").digest();
  return crypto.timingSafeEqual(a, b);
}

export async function submitFederatedObservation(
  payload: unknown,
  headers: Headers
): Promise<{ status: number; body: Record<string, unknown> }> {
  const cfg = getOracleEnvConfig();
  if (cfg.submitToken) {
    const auth = headers.get("authorization") || "";
    const prefix = "Bearer ";
    if (!auth.startsWith(prefix) || !equalSecretTokens(cfg.submitToken, auth.slice(prefix.length).trim())) {
      totalRejectedSubmissions += 1;
      return { status: 401, body: { error: "unauthorized submit token" } };
    }
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    totalRejectedSubmissions += 1;
    return { status: 400, body: { error: "invalid JSON submit payload" } };
  }
  const req = payload as {
    feed_id?: unknown;
    decimals?: unknown;
    region?: unknown;
    moniker?: unknown;
    observation?: SignedObservation;
  };

  const feedID = typeof req.feed_id === "string" ? req.feed_id.trim().toUpperCase() : "";
  if (!feedID || feedID.length > 64 || !cfg.feeds.includes(feedID)) {
    totalRejectedSubmissions += 1;
    return { status: 400, body: { error: `unsupported or invalid feed_id: ${feedID || "(empty)"}` } };
  }

  const decimals =
    typeof req.decimals === "number" && Number.isInteger(req.decimals) && req.decimals > 0
      ? req.decimals
      : DEFAULT_DECIMALS;

  const rawObs = req.observation;
  if (!rawObs || typeof rawObs !== "object") {
    totalRejectedSubmissions += 1;
    return { status: 400, body: { error: "missing observation object" } };
  }

  const pubHex = normalizeHex(typeof rawObs.pub_key_hex === "string" ? rawObs.pub_key_hex : "");
  const sigHex = normalizeHex(typeof rawObs.signature_hex === "string" ? rawObs.signature_hex : "");
  if (!/^[0-9a-f]{64}$/.test(pubHex) || !/^[0-9a-f]{128}$/.test(sigHex)) {
    totalRejectedSubmissions += 1;
    return { status: 400, body: { error: "invalid Ed25519 pub_key_hex or signature_hex format" } };
  }

  const localSigners = loadOptionalLocalSignersFromEnv();
  const committee = await refreshOnChainCommitteeCache(cfg);
  const isAuthorized =
    cfg.allowedExternalSigners.includes(pubHex) ||
    committee.signers.has(pubHex) ||
    localSigners.some((s) => s.pubKeyHex === pubHex);

  if (!isAuthorized) {
    totalRejectedSubmissions += 1;
    return { status: 403, body: { error: `unauthorized signer ${pubHex}` } };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const obs: SignedObservation = {
    price: Number(rawObs.price),
    timestamp: Number(rawObs.timestamp),
    pub_key_hex: pubHex,
    signature_hex: sigHex,
  };

  if (
    !Number.isSafeInteger(obs.price) ||
    obs.price <= 0 ||
    !Number.isSafeInteger(obs.timestamp) ||
    nowSec - obs.timestamp > PUSH_MAX_AGE_SEC ||
    obs.timestamp > nowSec + 15
  ) {
    totalRejectedSubmissions += 1;
    const st = signerTelemetryMap.get(pubHex);
    if (st) st.rejectedCount += 1;
    return { status: 400, body: { error: "observation price or timestamp out of bounds" } };
  }

  if (!verifyObservationSignature(cfg.chainId, cfg.realmPath, feedID, decimals, obs)) {
    totalRejectedSubmissions += 1;
    const st = signerTelemetryMap.get(pubHex);
    if (st) st.rejectedCount += 1;
    return { status: 400, body: { error: "invalid ed25519 signature" } };
  }

  let byPub = pushedByFeed.get(feedID);
  if (!byPub) {
    byPub = new Map<string, SignedObservation>();
    pushedByFeed.set(feedID, byPub);
  }
  const prev = byPub.get(pubHex);
  if (prev && obs.timestamp < prev.timestamp) {
    totalRejectedSubmissions += 1;
    const st = signerTelemetryMap.get(pubHex);
    if (st) st.rejectedCount += 1;
    return { status: 400, body: { error: `stale timestamp ${obs.timestamp} < ${prev.timestamp}` } };
  }

  byPub.set(pubHex, obs);
  totalAcceptedSubmissions += 1;
  ephemeralSnapshot = null;

  const cleanRegion =
    normalizeRegionCode(typeof req.region === "string" ? req.region : headers.get("x-astro-region") || undefined) ||
    DEFAULT_KNOWN_VALIDATORS[pubHex]?.region;
  const cleanMoniker = sanitizeText(req.moniker ?? headers.get("x-astro-moniker"), 64);

  recordTelemetrySample({
    pubKeyHex: pubHex,
    nowSec,
    obsTs: obs.timestamp,
    source: "federated-push",
    label: committee.signers.get(pubHex) || DEFAULT_KNOWN_VALIDATORS[pubHex]?.label,
    moniker: cleanMoniker || undefined,
    region: cleanRegion,
  });

  return {
    status: 200,
    body: {
      accepted: true,
      feed_id: feedID,
      pub_key_hex: pubHex,
      timestamp: obs.timestamp,
    },
  };
}

function applyTrimToSnapshot(snapshot: SignedPriceSnapshot): SignedPriceSnapshot {
  const trimmedFeeds = snapshot.feeds.map((bundle) => {
    if (bundle.observations.length <= bundle.threshold || bundle.threshold <= 0) {
      return bundle;
    }
    const picked = [...bundle.observations]
      .sort((a, b) => {
        if (a.timestamp !== b.timestamp) return b.timestamp - a.timestamp;
        return a.pub_key_hex.localeCompare(b.pub_key_hex);
      })
      .slice(0, bundle.threshold)
      .sort((a, b) => a.pub_key_hex.localeCompare(b.pub_key_hex));

    return {
      ...bundle,
      median_price: medianNumber(picked.map((o) => o.price)),
      median_timestamp: medianNumber(picked.map((o) => o.timestamp)),
      signer_count: picked.length,
      quorum_met: picked.length >= bundle.threshold,
      observations: picked,
      packed_observations: packObservations(picked),
    };
  });
  return { ...snapshot, feeds: trimmedFeeds };
}

export async function getSignedPriceSnapshot(options?: {
  bypassCache?: boolean;
  internal?: boolean;
  trim?: boolean;
}): Promise<SignedPriceSnapshot> {
  const cfg = getOracleEnvConfig();
  const signers = loadOptionalLocalSignersFromEnv();
  if (
    signers.length === 0 &&
    cfg.externalSignerUrls.length === 0 &&
    cfg.allowedExternalSigners.length === 0
  ) {
    throw new ConfigError("ASTRO_SIGNER_SEEDS_HEX or external/federated signers must be configured");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const finalize = (snap: SignedPriceSnapshot): SignedPriceSnapshot =>
    options?.trim ? applyTrimToSnapshot(snap) : snap;

  let effectiveBypass = Boolean(options?.bypassCache);
  if (effectiveBypass && !options?.internal && Date.now() - lastFreshMs < MIN_FRESH_COOLDOWN_MS) {
    effectiveBypass = false;
  }

  if (!effectiveBypass) {
    const cached = await readRuntimeCacheSnapshot();
    if (
      cached &&
      cached.chain_id === cfg.chainId &&
      cached.realm_path === cfg.realmPath &&
      nowSec - cached.generated_at <= DEFAULT_CACHE_TTL_SEC &&
      cached.feeds.length > 0
    ) {
      return finalize({ ...cached, cache_hit: true });
    }
  }

  if (inflightSnapshot !== null) {
    const shared = await inflightSnapshot;
    return finalize({ ...shared, cache_hit: true });
  }

  inflightSnapshot = (async () => {
    const [cexResults, externalResult, committee] = await Promise.all([
      Promise.all(
        cfg.feeds.map(async (feedID) => ({
          feedID,
          cex: await fetchFeedPriceFromCex(feedID),
        }))
      ),
      fetchExternalSignerObservations(cfg.externalSignerUrls, cfg.chainId, cfg.realmPath),
      refreshOnChainCommitteeCache(cfg),
    ]);

    const metaOverrides = loadValidatorMetadataOverrides();
    const bundles: PriceBundle[] = [];
    const sourcesUsed: Record<string, string[]> = {};
    const allSignerPubs = new Set<string>(signers.map((s) => s.pubKeyHex));
    for (const p of cfg.allowedExternalSigners) allSignerPubs.add(p);
    for (const p of committee.signers.keys()) allSignerPubs.add(p);

    for (const { feedID, cex } of cexResults) {
      const upperFeed = feedID.toUpperCase();
      const sampleNowSec = Math.floor(Date.now() / 1000);
      const byPub = new Map<string, { obs: SignedObservation; source: ValidatorSource }>();

      let refPrice = cex?.price ?? 0;
      const feedSources = cex?.sources ? [...cex.sources] : [];

      if (signers.length > 0 && refPrice > 0) {
        for (const signer of signers) {
          const obs = signObservation(
            signer,
            cfg.chainId,
            cfg.realmPath,
            feedID,
            refPrice,
            DEFAULT_DECIMALS,
            sampleNowSec
          );
          byPub.set(obs.pub_key_hex, { obs, source: "hosted-quorum" });
          allSignerPubs.add(obs.pub_key_hex);
        }
      }

      // Merge pulled external observations
      const externalPullList = externalResult.observationsByFeed.get(upperFeed) || [];
      // Merge pushed federated observations (pruning stale > PUSH_MAX_AGE_SEC)
      const pushMap = pushedByFeed.get(upperFeed);
      const validExternalCandidates: Array<{ obs: SignedObservation; source: ValidatorSource }> = [];
      for (const extObs of externalPullList) {
        validExternalCandidates.push({ obs: extObs, source: "federated-pull" });
      }
      if (pushMap) {
        for (const [k, pushObs] of pushMap.entries()) {
          if (sampleNowSec - pushObs.timestamp > PUSH_MAX_AGE_SEC) {
            pushMap.delete(k);
            continue;
          }
          validExternalCandidates.push({ obs: pushObs, source: "federated-push" });
        }
      }

      if (refPrice <= 0 && validExternalCandidates.length > 0) {
        refPrice = medianNumber(validExternalCandidates.map((c) => c.obs.price));
        feedSources.push("federated-validators");
      }

      if (refPrice <= 0) {
        console.warn(`[oracle] skipping ${feedID}: insufficient live CEX or validator sources`);
        continue;
      }

      for (const cand of validExternalCandidates) {
        const pub = cand.obs.pub_key_hex;
        if (signers.some((s) => s.pubKeyHex === pub)) continue;
        if (Math.abs(cand.obs.timestamp - sampleNowSec) > 30) continue;
        const devBps = calcDeviationBpsBigInt(refPrice, cand.obs.price);
        if (devBps > 250) continue;

        const existing = byPub.get(pub);
        if (!existing || cand.obs.timestamp > existing.obs.timestamp) {
          byPub.set(pub, cand);
          allSignerPubs.add(pub);
        }
      }

      if (byPub.size === 0) {
        continue;
      }

      const entries = Array.from(byPub.values()).sort((a, b) =>
        a.obs.pub_key_hex.localeCompare(b.obs.pub_key_hex)
      );
      const observations = entries.map((e) => e.obs);
      const bundleMedianPrice = medianNumber(observations.map((o) => o.price));
      const bundleMedianTs = medianNumber(observations.map((o) => o.timestamp));
      const packed = packObservations(observations);

      for (const entry of entries) {
        const pub = entry.obs.pub_key_hex;
        const extMeta = externalResult.metaByPub.get(pub);
        const ovr = metaOverrides[pub];
        const devBps =
          entries.length >= 2 ? calcDeviationBpsBigInt(bundleMedianPrice, entry.obs.price) : 0;

        recordTelemetrySample({
          pubKeyHex: pub,
          nowSec: sampleNowSec,
          obsTs: entry.obs.timestamp,
          devBps,
          source: entry.source,
          label: ovr?.label || committee.signers.get(pub),
          moniker: ovr?.moniker || extMeta?.moniker,
          region:
            ovr?.region ||
            extMeta?.region ||
            (entry.source === "hosted-quorum" ? cfg.region : undefined),
          endpointHost: ovr?.endpointHost || extMeta?.endpointHost,
        });
      }

      const effectiveThreshold = committee.threshold ?? cfg.threshold;
      bundles.push({
        feed_id: feedID,
        decimals: DEFAULT_DECIMALS,
        median_price: bundleMedianPrice,
        median_timestamp: bundleMedianTs,
        signer_count: observations.length,
        threshold: effectiveThreshold,
        quorum_met: observations.length >= effectiveThreshold,
        observations,
        packed_observations: packed,
      });
      sourcesUsed[feedID] = feedSources;
    }

    if (bundles.length === 0) {
      throw new Error("Unable to fetch any feed price from live CEX or validator sources");
    }

    bundles.sort((a, b) => a.feed_id.localeCompare(b.feed_id));
    const effectiveThreshold = committee.threshold ?? cfg.threshold;

    const snapshot: SignedPriceSnapshot = {
      chain_id: cfg.chainId,
      realm_path: cfg.realmPath,
      threshold: effectiveThreshold,
      allowed_signers: Array.from(allSignerPubs).sort(),
      feeds: bundles,
      generated_at: Math.floor(Date.now() / 1000),
      sources_used: sourcesUsed,
      cache_hit: false,
    };

    await writeRuntimeCacheSnapshot(snapshot);
    lastFreshMs = Date.now();
    return snapshot;
  })();

  try {
    const res = await inflightSnapshot;
    return finalize(res);
  } finally {
    inflightSnapshot = null;
  }
}

export async function getValidatorsReport(options?: {
  bypassCache?: boolean;
}): Promise<ValidatorsReport> {
  const cfg = getOracleEnvConfig();
  const [snapshot, committee] = await Promise.all([
    getSignedPriceSnapshot({ bypassCache: options?.bypassCache }),
    refreshOnChainCommitteeCache(cfg),
  ]);
  const localSigners = loadOptionalLocalSignersFromEnv();
  const localSet = new Set(localSigners.map((s) => s.pubKeyHex));
  const metaOverrides = loadValidatorMetadataOverrides();
  const nowSec = Math.floor(Date.now() / 1000);

  const pubSet = new Set<string>(snapshot.allowed_signers);
  for (const p of cfg.allowedExternalSigners) pubSet.add(p);
  for (const p of committee.signers.keys()) pubSet.add(p);

  const regionDistribution: Record<string, number> = {
    "ap-southeast": 0,
    "ap-northeast": 0,
    "eu-central": 0,
    "eu-west": 0,
    "us-east": 0,
    "us-west": 0,
  };

  const validators: ValidatorTelemetryEntry[] = [];
  for (const pub of Array.from(pubSet).sort()) {
    const ovr = metaOverrides[pub];
    const defaultSource: ValidatorSource = localSet.has(pub)
      ? "hosted-quorum"
      : cfg.allowedExternalSigners.includes(pub)
      ? "federated-push"
      : "federated-pull";

    const st = ensureSignerStats(pub, {
      label: ovr?.label || committee.signers.get(pub),
      moniker: ovr?.moniker,
      region: ovr?.region || (localSet.has(pub) ? cfg.region : undefined),
      source: defaultSource,
      endpointHost: ovr?.endpointHost,
    });
    const entry = computeStatsView(st, nowSec, committee.signers.has(pub));
    validators.push(entry);

    if (entry.region && entry.region !== "unreported") {
      regionDistribution[entry.region] = (regionDistribution[entry.region] ?? 0) + 1;
    }
  }

  validators.sort((a, b) => {
    if (a.online !== b.online) return a.online ? -1 : 1;
    const aInd = a.source !== "hosted-quorum";
    const bInd = b.source !== "hosted-quorum";
    if (aInd !== bInd) return aInd ? -1 : 1;
    if (a.reputation_score !== b.reputation_score) return b.reputation_score - a.reputation_score;
    return a.pub_key_hex.localeCompare(b.pub_key_hex);
  });

  const onlineCount = validators.filter((v) => v.online).length;
  const independentOnline = validators.filter(
    (v) => v.online && v.source !== "hosted-quorum"
  ).length;
  const threshold = snapshot.threshold || cfg.threshold;
  const allowedCount = validators.length;
  const faultTolerance = Math.max(0, onlineCount - threshold);

  const stages = [
    {
      name: "3-of-4 Bootstrap",
      threshold: 3,
      target_n: 4,
      met: allowedCount >= 4 && onlineCount >= 3,
    },
    {
      name: "3-of-5 Regional Quorum",
      threshold: 3,
      target_n: 5,
      met: allowedCount >= 5 && threshold >= 3 && onlineCount >= 3,
    },
    {
      name: "5-of-9 Mainnet Mesh",
      threshold: 5,
      target_n: 9,
      met: allowedCount >= 9 && threshold >= 5 && onlineCount >= 5,
    },
  ];

  const currentStage =
    allowedCount >= 9 && threshold >= 5
      ? "5-of-9"
      : allowedCount >= 5
      ? "3-of-5"
      : `${threshold}-of-${allowedCount}`;
  const nextStage = allowedCount < 5 ? "3-of-5" : allowedCount < 9 ? "5-of-9" : "5-of-9 Complete";

  return {
    status: "ok",
    chain_id: cfg.chainId,
    realm_path: cfg.realmPath,
    region: cfg.region,
    generated_at: nowSec,
    threshold,
    allowed_count: allowedCount,
    online_count: onlineCount,
    independent_online: independentOnline,
    fault_tolerance: faultTolerance,
    push_ingest_enabled: true,
    external_signer_urls: cfg.externalSignerUrls.length,
    region_distribution: regionDistribution,
    expansion: {
      current_stage: currentStage,
      next_stage: nextStage,
      stages,
    },
    validators,
  };
}

export function getTelemetryCounters(): {
  submissionsTotal: number;
  rejectedTotal: number;
} {
  return {
    submissionsTotal: totalAcceptedSubmissions,
    rejectedTotal: totalRejectedSubmissions,
  };
}

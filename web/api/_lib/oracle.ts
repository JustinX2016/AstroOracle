import crypto from "node:crypto";
import { getCache } from "@vercel/functions";

export const DOMAIN_V1 = "ASTRO_ORACLE_V1";
export const DEFAULT_DECIMALS = 8;
export const DEFAULT_FEEDS = ["ATOM/USD", "BTC/USD", "ETH/USD", "GNOT/USD", "USDC/USD"];
export const DEFAULT_CACHE_TTL_SEC = 4;

const PKCS8_ED25519_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const SPKI_ED25519_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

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
  threshold: number;
  feeds: string[];
  externalSignerUrls: string[];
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

let ephemeralSnapshot: SignedPriceSnapshot | null = null;
let inflightSnapshot: Promise<SignedPriceSnapshot> | null = null;
let lastFreshMs = 0;
const MIN_FRESH_COOLDOWN_MS = 2000;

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

  return {
    chainId,
    realmPath,
    gnoRpcUrl,
    threshold,
    feeds: feeds.length > 0 ? feeds : [...DEFAULT_FEEDS],
    externalSignerUrls,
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
  realmPath: string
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
    signal: AbortSignal.timeout(6000),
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

async function readRuntimeCacheSnapshot(): Promise<SignedPriceSnapshot | null> {
  try {
    const cache = getCache({ namespace: "astrooracle-pull-v1" });
    const cached = (await cache.get("latest-snapshot")) as SignedPriceSnapshot | null;
    if (cached && typeof cached.generated_at === "number") {
      return cached;
    }
  } catch {
    // Fallback to ephemeral in-process cache outside Vercel Runtime Cache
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
    // Non-fatal outside Vercel runtime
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
): Promise<Map<string, SignedObservation[]>> {
  const byFeed = new Map<string, SignedObservation[]>();
  if (urls.length === 0) return byFeed;

  await Promise.allSettled(
    urls.map(async (baseUrl) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1800);
      try {
        const resp = await fetch(`${baseUrl}/v1/prices`, {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          chain_id?: string;
          realm_path?: string;
          feeds?: Array<{
            feed_id?: string;
            decimals?: number;
            observations?: SignedObservation[];
          }>;
        };
        if (data.chain_id && data.chain_id !== chainId) return;
        if (data.realm_path && data.realm_path !== realmPath) return;
        if (!Array.isArray(data.feeds)) return;

        for (const f of data.feeds) {
          const feedID = (f.feed_id || "").trim().toUpperCase();
          if (!feedID || !Array.isArray(f.observations)) continue;
          const decimals = typeof f.decimals === "number" ? f.decimals : DEFAULT_DECIMALS;

          for (const rawObs of f.observations) {
            if (!verifyObservationSignature(chainId, realmPath, feedID, decimals, rawObs)) {
              continue;
            }
            const normalized: SignedObservation = {
              price: rawObs.price,
              timestamp: rawObs.timestamp,
              pub_key_hex: normalizeHex(rawObs.pub_key_hex),
              signature_hex: normalizeHex(rawObs.signature_hex),
            };
            const list = byFeed.get(feedID) || [];
            list.push(normalized);
            byFeed.set(feedID, list);
          }
        }
      } catch {
        // External signer timeout or offline error is non-fatal; 3-of-3 local quorum remains active
      } finally {
        clearTimeout(timer);
      }
    })
  );

  return byFeed;
}

export async function getSignedPriceSnapshot(options?: {
  bypassCache?: boolean;
  internal?: boolean;
}): Promise<SignedPriceSnapshot> {
  const cfg = getOracleEnvConfig();
  const signers = loadSignersFromEnv();
  const nowSec = Math.floor(Date.now() / 1000);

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
      return { ...cached, cache_hit: true };
    }
  }

  if (inflightSnapshot !== null) {
    const shared = await inflightSnapshot;
    return { ...shared, cache_hit: true };
  }

  inflightSnapshot = (async () => {
    const [cexResults, externalByFeed] = await Promise.all([
      Promise.all(
        cfg.feeds.map(async (feedID) => ({
          feedID,
          cex: await fetchFeedPriceFromCex(feedID),
        }))
      ),
      fetchExternalSignerObservations(cfg.externalSignerUrls, cfg.chainId, cfg.realmPath),
    ]);

    const bundles: PriceBundle[] = [];
    const sourcesUsed: Record<string, string[]> = {};
    const allSignerPubs = new Set<string>(signers.map((s) => s.pubKeyHex));

    for (const { feedID, cex } of cexResults) {
      if (!cex || cex.price <= 0) {
        console.warn(`[oracle] skipping ${feedID}: insufficient live CEX sources (fail-closed)`);
        continue;
      }
      const medianPrice = cex.price;
      const feedSources = cex.sources;
      const sampleNowSec = Math.floor(Date.now() / 1000);

      const observations = signers.map((signer) =>
        signObservation(
          signer,
          cfg.chainId,
          cfg.realmPath,
          feedID,
          medianPrice,
          DEFAULT_DECIMALS,
          sampleNowSec
        )
      );
      const seenPubs = new Set(observations.map((o) => o.pub_key_hex));

      const externalList = externalByFeed.get(feedID.toUpperCase()) || [];
      for (const extObs of externalList) {
        if (seenPubs.has(extObs.pub_key_hex)) continue;
        if (Math.abs(extObs.timestamp - sampleNowSec) > 20) continue;
        const devBps = calcDeviationBpsBigInt(medianPrice, extObs.price);
        if (devBps > 250) continue;

        observations.push(extObs);
        seenPubs.add(extObs.pub_key_hex);
        allSignerPubs.add(extObs.pub_key_hex);
      }

      observations.sort((a, b) => a.pub_key_hex.localeCompare(b.pub_key_hex));
      const bundleMedianPrice = medianNumber(observations.map((o) => o.price));
      const bundleMedianTs = medianNumber(observations.map((o) => o.timestamp));
      const packed = packObservations(observations);

      bundles.push({
        feed_id: feedID,
        decimals: DEFAULT_DECIMALS,
        median_price: bundleMedianPrice,
        median_timestamp: bundleMedianTs,
        signer_count: observations.length,
        threshold: cfg.threshold,
        quorum_met: observations.length >= cfg.threshold,
        observations,
        packed_observations: packed,
      });
      sourcesUsed[feedID] = feedSources;
    }

    if (bundles.length === 0) {
      throw new Error("Unable to fetch any feed price from live CEX sources (fail-closed)");
    }

    bundles.sort((a, b) => a.feed_id.localeCompare(b.feed_id));

    const snapshot: SignedPriceSnapshot = {
      chain_id: cfg.chainId,
      realm_path: cfg.realmPath,
      threshold: cfg.threshold,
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
    return await inflightSnapshot;
  } finally {
    inflightSnapshot = null;
  }
}

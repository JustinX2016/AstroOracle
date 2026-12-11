import crypto from "node:crypto";
import net from "node:net";
import { metric } from "@vercel/functions";
import {
  ConfigError,
  getOracleEnvConfig,
  loadSignersFromEnv,
  loadSignersFromHexString,
  type SignerKey,
} from "./_lib/oracle.js";

const POR_DOMAIN_V1 = "ASTRO_POR_V1";
const ADAPTER_CACHE_TTL_MS = 30_000;
const MAX_UPSTREAM_JSON_BYTES = 128 * 1024;
const ADAPTER_TIMEOUT_MS = 4500;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

interface ReservePreset {
  reserve_id: string;
  asset_symbol: string;
  custodian: string;
  asset_type: "LST" | "BRIDGED" | "STABLECOIN" | "RWA";
  decimals: number;
  base_reserves_scaled: number;
  base_liabilities_scaled: number;
  base_nav_scaled: number;
  auditor_note: string;
}

const RESERVE_PRESETS: ReservePreset[] = [
  {
    reserve_id: "stGNOT/GNOT",
    asset_symbol: "stGNOT",
    custodian: "AstroStake Validator Escrow",
    asset_type: "LST",
    decimals: 6,
    base_reserves_scaled: 12485000000000, // 12,485,000 GNOT delegated
    base_liabilities_scaled: 12260000000000, // 12,260,000 stGNOT minted
    base_nav_scaled: 101835236, // 1.01835236 GNOT per stGNOT (1e8 scale)
    auditor_note: "Verified bonded validator delegations + unbonding escrow",
  },
  {
    reserve_id: "wBTC/BTC",
    asset_symbol: "wBTC.gno",
    custodian: "Institutional Multi-Sig Custody",
    asset_type: "BRIDGED",
    decimals: 8,
    base_reserves_scaled: 14258000000, // 142.58 BTC held
    base_liabilities_scaled: 14200000000, // 142.00 wBTC.gno supply
    base_nav_scaled: 100408450,
    auditor_note: "UTXO cold-vault proof checked against Gno IBC supply",
  },
  {
    reserve_id: "wUSDC/USDC",
    asset_symbol: "wUSDC.gno",
    custodian: "IBC Reserve Escrow Vault",
    asset_type: "STABLECOIN",
    decimals: 6,
    base_reserves_scaled: 28450000000000, // $28,450,000 cash + T-bill escrow
    base_liabilities_scaled: 28400000000000, // 28,400,000 wUSDC supply
    base_nav_scaled: 100176056,
    auditor_note: "Real-time IBC escrow balance + Circle settlement proof",
  },
  {
    reserve_id: "USTB-RWA/USD",
    asset_symbol: "USTB",
    custodian: "Short-Duration T-Bill Custodian",
    asset_type: "RWA",
    decimals: 8,
    base_reserves_scaled: 4125000000000000, // $41,250,000 T-Bill NAV
    base_liabilities_scaled: 4032000000000000, // $40,320,000 issued shares
    base_nav_scaled: 102306547, // $1.02306547 per USTB token
    auditor_note: "Daily custodian NAV attestation with automated mint cap guard",
  },
];

interface QEvalTarget {
  realm: string;
  expr: string;
}

interface PoRSourceConfig {
  reserve_id: string;
  kind: "gno-bank" | "gno-qeval" | "https-json";
  addresses?: string[];
  denom?: string;
  liabilities_scaled?: number;
  nav_scaled?: number;
  liabilities_qeval?: QEvalTarget;
  nav_qeval?: QEvalTarget;
  reserves_qeval?: QEvalTarget;
  url?: string;
  reserves_path?: string;
  liabilities_path?: string;
  nav_path?: string;
  scale_multiplier?: number;
}

interface AdapterTelemetryResult {
  reservesScaled: number;
  liabilitiesScaled: number;
  navScaled: number;
  simulated: boolean;
  dataSource: string;
  adapterError?: string;
}

const adapterCache = new Map<string, { expiresAtMs: number; value: AdapterTelemetryResult }>();

function getPoRRealmPath(): string {
  return (
    process.env.ASTRO_POR_REALM_PATH ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por"
  ).trim();
}

function getRegistryRealmPath(): string {
  return (
    process.env.ASTRO_REGISTRY_REALM_PATH ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry_v2"
  ).trim();
}

function parseConfiguredAdapters(): Map<string, PoRSourceConfig> {
  const raw = (process.env.ASTRO_POR_SOURCES_JSON || "").trim();
  const map = new Map<string, PoRSourceConfig>();
  if (!raw) return map;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return map;
    for (const item of parsed) {
      if (item && typeof item === "object" && !Array.isArray(item)) {
        const rec = item as Record<string, unknown>;
        if (typeof rec.reserve_id === "string" && typeof rec.kind === "string") {
          map.set(rec.reserve_id.trim().toUpperCase(), rec as unknown as PoRSourceConfig);
        }
      }
    }
  } catch {
    // Ignore malformed JSON here; health reports 0 adapters until fixed
  }
  return map;
}

function getPorAllowedHosts(): Set<string> {
  const raw = (process.env.ASTRO_POR_ALLOWED_HOSTS || "").trim();
  const set = new Set<string>();
  if (!raw) return set;
  for (const h of raw.split(",")) {
    const clean = h.trim().toLowerCase();
    if (clean) set.add(clean);
  }
  return set;
}

function validatePorHttpsUrl(rawUrl: string, allowedHosts: Set<string>): URL {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("invalid PoR HTTPS URL");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("only https:// PoR URLs are permitted");
  }
  if (parsed.username || parsed.password) {
    throw new Error("URL credentials are not permitted");
  }
  if (parsed.port !== "") {
    throw new Error("custom URL ports are not permitted");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    net.isIP(host) !== 0 ||
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error(`blocked private/IP PoR host: ${host}`);
  }
  if (!allowedHosts.has(host)) {
    throw new Error(`PoR host '${host}' is not in ASTRO_POR_ALLOWED_HOSTS`);
  }
  return parsed;
}

function extractSafeJsonPath(root: unknown, rawPath: string): number {
  let normalized = rawPath.trim();
  if (!normalized || normalized.length > 128) {
    throw new Error("invalid JSONPath");
  }
  if (normalized.startsWith("$.")) normalized = normalized.slice(2);
  else if (normalized.startsWith("$")) normalized = normalized.slice(1);
  normalized = normalized.replace(/\[(\d+)\]/g, ".$1");
  const segments = normalized.split(".").map((s) => s.trim()).filter(Boolean);

  let cur: unknown = root;
  for (const seg of segments) {
    if (seg === "__proto__" || seg === "constructor" || seg === "prototype") {
      throw new Error(`disallowed JSONPath segment: ${seg}`);
    }
    if (cur === null || cur === undefined || typeof cur !== "object") {
      throw new Error(`JSONPath segment '${seg}' not reachable`);
    }
    if (Array.isArray(cur)) {
      if (!/^\d+$/.test(seg)) throw new Error(`numeric array index expected for '${seg}'`);
      const idx = Number.parseInt(seg, 10);
      if (idx < 0 || idx >= cur.length) throw new Error(`array index ${idx} out of range`);
      cur = cur[idx];
    } else {
      const rec = cur as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(rec, seg)) {
        throw new Error(`property '${seg}' not found`);
      }
      cur = rec[seg];
    }
  }

  const num = typeof cur === "number" ? cur : Number(String(cur));
  if (!Number.isFinite(num) || num < 0) {
    throw new Error(`non-numeric or negative PoR value at '${rawPath}'`);
  }
  return num;
}

async function readBoundedResponseText(resp: Response, maxBytes: number): Promise<string> {
  if (!resp.body) return "";
  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error(`upstream PoR body exceeded ${maxBytes} bytes`);
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
}

async function abciQueryRaw(rpcUrl: string, path: string, data = ""): Promise<string> {
  const resp = await fetch(rpcUrl.replace(/\/+$/, ""), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "abci_query",
      params: {
        path,
        data: data ? Buffer.from(data, "utf8").toString("base64") : "",
      },
    }),
    signal: AbortSignal.timeout(ADAPTER_TIMEOUT_MS),
  });
  if (!resp.ok) {
    throw new Error(`RPC HTTP ${resp.status}`);
  }
  const parsed = (await resp.json()) as {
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
  if (parsed.error) {
    throw new Error(parsed.error.data || parsed.error.message || "ABCI error");
  }
  const leaf = parsed.result?.response?.ResponseBase ?? parsed.result?.response;
  if (!leaf) throw new Error("missing ABCI response");
  if (leaf.Error) throw new Error(leaf.Log || "ABCI execution failed");
  return leaf.Data ? Buffer.from(leaf.Data, "base64").toString("utf8") : "";
}

function parseUint64FromQEval(raw: string): number {
  const trimmed = raw.trim();
  const tupleMatch = trimmed.match(/^\((\d+)\s+u?int64\)$/);
  if (tupleMatch) {
    return Number.parseInt(tupleMatch[1], 10);
  }
  const clean = trimmed.replace(/^"|"$/g, "");
  if (/^\d+$/.test(clean)) {
    return Number.parseInt(clean, 10);
  }
  throw new Error(`unexpected qeval uint64 output: ${trimmed.slice(0, 64)}`);
}

async function resolveAdapterTelemetry(
  preset: ReservePreset,
  src: PoRSourceConfig | undefined,
  rpcUrl: string,
  allowedHosts: Set<string>,
  nowSec: number
): Promise<AdapterTelemetryResult> {
  if (!src) {
    const wave = Math.floor(Math.sin(nowSec / 45 + preset.reserve_id.length) * 8);
    return {
      reservesScaled: preset.base_reserves_scaled + Math.max(0, wave) * 1000,
      liabilitiesScaled: preset.base_liabilities_scaled,
      navScaled: preset.base_nav_scaled,
      simulated: true,
      dataSource: "synthetic-demo-preset",
    };
  }

  const cacheKey = preset.reserve_id.toUpperCase();
  const hit = adapterCache.get(cacheKey);
  if (hit && Date.now() < hit.expiresAtMs) {
    return hit.value;
  }

  try {
    let resolved: AdapterTelemetryResult;
    if (src.kind === "gno-bank") {
      if (!Array.isArray(src.addresses) || src.addresses.length === 0) {
        throw new Error("gno-bank requires non-empty addresses");
      }
      const denom = (src.denom || "ugnot").trim();
      let sum = 0;
      for (const addr of src.addresses) {
        const cleanAddr = addr.trim();
        if (!/^g1[a-z0-9]{20,60}$/.test(cleanAddr)) {
          throw new Error(`invalid Gno address: ${cleanAddr}`);
        }
        const rawBal = await abciQueryRaw(rpcUrl, `bank/balances/${cleanAddr}`);
        const cleaned = rawBal.trim().replace(/^"|"$/g, "");
        for (const coin of cleaned.split(",")) {
          const c = coin.trim();
          if (c.endsWith(denom)) {
            const amt = Number.parseInt(c.slice(0, c.length - denom.length), 10);
            if (Number.isFinite(amt) && amt >= 0) sum += amt;
          }
        }
      }
      let liab = src.liabilities_scaled ?? preset.base_liabilities_scaled;
      if (src.liabilities_qeval?.realm && src.liabilities_qeval?.expr) {
        const q = await abciQueryRaw(
          rpcUrl,
          "vm/qeval",
          `${src.liabilities_qeval.realm}.${src.liabilities_qeval.expr}`
        );
        liab = parseUint64FromQEval(q);
      }
      resolved = {
        reservesScaled: sum,
        liabilitiesScaled: liab,
        navScaled: src.nav_scaled ?? preset.base_nav_scaled,
        simulated: false,
        dataSource: "onyx-abci:bank/balances",
      };
    } else if (src.kind === "gno-qeval") {
      if (!src.reserves_qeval?.realm || !src.reserves_qeval?.expr) {
        throw new Error("gno-qeval requires reserves_qeval");
      }
      const resRaw = await abciQueryRaw(
        rpcUrl,
        "vm/qeval",
        `${src.reserves_qeval.realm}.${src.reserves_qeval.expr}`
      );
      const reservesScaled = parseUint64FromQEval(resRaw);
      let liab = src.liabilities_scaled ?? preset.base_liabilities_scaled;
      if (src.liabilities_qeval?.realm && src.liabilities_qeval?.expr) {
        const lRaw = await abciQueryRaw(
          rpcUrl,
          "vm/qeval",
          `${src.liabilities_qeval.realm}.${src.liabilities_qeval.expr}`
        );
        liab = parseUint64FromQEval(lRaw);
      }
      let nav = src.nav_scaled ?? preset.base_nav_scaled;
      if (src.nav_qeval?.realm && src.nav_qeval?.expr) {
        const nRaw = await abciQueryRaw(
          rpcUrl,
          "vm/qeval",
          `${src.nav_qeval.realm}.${src.nav_qeval.expr}`
        );
        nav = parseUint64FromQEval(nRaw);
      }
      resolved = {
        reservesScaled,
        liabilitiesScaled: liab,
        navScaled: nav,
        simulated: false,
        dataSource: "onyx-abci:vm/qeval",
      };
    } else if (src.kind === "https-json") {
      if (!src.url || !src.reserves_path) {
        throw new Error("https-json requires url and reserves_path");
      }
      const validated = validatePorHttpsUrl(src.url, allowedHosts);
      const resp = await fetch(validated.toString(), {
        method: "GET",
        redirect: "error",
        headers: {
          Accept: "application/json",
          "User-Agent": "AstroPoR-Adapter/1.0",
        },
        signal: AbortSignal.timeout(ADAPTER_TIMEOUT_MS),
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status} from ${validated.hostname}`);
      }
      const bodyText = await readBoundedResponseText(resp, MAX_UPSTREAM_JSON_BYTES);
      const doc = JSON.parse(bodyText) as unknown;
      const mult =
        typeof src.scale_multiplier === "number" && Number.isFinite(src.scale_multiplier) && src.scale_multiplier > 0
          ? src.scale_multiplier
          : 1;
      const reservesScaled = Math.round(extractSafeJsonPath(doc, src.reserves_path) * mult);
      const liabilitiesScaled = src.liabilities_path
        ? Math.round(extractSafeJsonPath(doc, src.liabilities_path) * mult)
        : src.liabilities_scaled ?? preset.base_liabilities_scaled;
      const navScaled = src.nav_path
        ? Math.round(extractSafeJsonPath(doc, src.nav_path) * 1e8)
        : src.nav_scaled ?? preset.base_nav_scaled;
      resolved = {
        reservesScaled,
        liabilitiesScaled,
        navScaled,
        simulated: false,
        dataSource: `https-json:${validated.hostname}`,
      };
    } else {
      throw new Error(`unsupported PoR adapter kind: ${String((src as { kind?: unknown }).kind)}`);
    }

    adapterCache.set(cacheKey, { expiresAtMs: Date.now() + ADAPTER_CACHE_TTL_MS, value: resolved });
    return resolved;
  } catch (err) {
    const wave = Math.floor(Math.sin(nowSec / 45 + preset.reserve_id.length) * 8);
    return {
      reservesScaled: preset.base_reserves_scaled + Math.max(0, wave) * 1000,
      liabilitiesScaled: preset.base_liabilities_scaled,
      navScaled: preset.base_nav_scaled,
      simulated: true,
      dataSource: "synthetic-demo-preset (fallback)",
      adapterError: err instanceof Error ? err.message : String(err),
    };
  }
}

function appendLenPrefixed(str: string): Buffer {
  const b = Buffer.from(str, "utf8");
  const l = Buffer.allocUnsafe(2);
  l.writeUInt16BE(b.length, 0);
  return Buffer.concat([l, b]);
}

function encodePoRPayload(
  chainID: string,
  realmPath: string,
  reserveID: string,
  reservesScaled: number,
  liabilitiesScaled: number,
  navScaled: number,
  timestamp: number
): Buffer {
  const tail = Buffer.allocUnsafe(32);
  tail.writeBigUInt64BE(BigInt(reservesScaled), 0);
  tail.writeBigUInt64BE(BigInt(liabilitiesScaled), 8);
  tail.writeBigUInt64BE(BigInt(navScaled), 16);
  tail.writeBigInt64BE(BigInt(timestamp), 24);
  return Buffer.concat([
    Buffer.from(POR_DOMAIN_V1, "ascii"),
    appendLenPrefixed(chainID),
    appendLenPrefixed(realmPath),
    appendLenPrefixed(reserveID),
    tail,
  ]);
}

function signPoRAttestation(
  signer: SignerKey,
  chainID: string,
  realmPath: string,
  reserveID: string,
  reservesScaled: number,
  liabilitiesScaled: number,
  navScaled: number,
  timestamp: number
) {
  const payload = encodePoRPayload(
    chainID,
    realmPath,
    reserveID,
    reservesScaled,
    liabilitiesScaled,
    navScaled,
    timestamp
  );
  const digest = crypto.createHash("sha256").update(payload).digest();
  const signatureHex = crypto.sign(null, digest, signer.privateKey).toString("hex").toLowerCase();
  return {
    reserves_scaled: reservesScaled,
    liabilities_scaled: liabilitiesScaled,
    nav_scaled: navScaled,
    timestamp,
    pub_key_hex: signer.pubKeyHex,
    signature_hex: signatureHex,
  };
}

function buildReserveProofBundle(
  preset: ReservePreset,
  telemetry: AdapterTelemetryResult,
  signers: SignerKey[],
  chainID: string,
  porRealm: string,
  threshold: number,
  nowSec: number
) {
  const { reservesScaled, liabilitiesScaled, navScaled } = telemetry;
  const backingRatioBps =
    liabilitiesScaled > 0
      ? Number((BigInt(reservesScaled) * 10000n) / BigInt(liabilitiesScaled))
      : 10000;

  const attestations = signers.map((s, idx) =>
    signPoRAttestation(
      s,
      chainID,
      porRealm,
      preset.reserve_id,
      reservesScaled,
      liabilitiesScaled,
      navScaled,
      nowSec - (idx % 2)
    )
  );

  const packed = attestations
    .map(
      (a) =>
        `${a.reserves_scaled}|${a.liabilities_scaled}|${a.nav_scaled}|${a.timestamp}|${a.pub_key_hex}|${a.signature_hex}`
    )
    .join(";");

  return {
    reserve_id: preset.reserve_id,
    asset_symbol: preset.asset_symbol,
    custodian: preset.custodian,
    asset_type: preset.asset_type,
    decimals: preset.decimals,
    auditor_note: preset.auditor_note,
    simulated: telemetry.simulated,
    data_source: telemetry.dataSource,
    ...(telemetry.adapterError ? { adapter_error: telemetry.adapterError } : {}),
    reserves_scaled: reservesScaled,
    liabilities_scaled: liabilitiesScaled,
    nav_scaled: navScaled,
    backing_ratio_bps: backingRatioBps,
    timestamp: nowSec,
    threshold,
    signer_count: attestations.length,
    quorum_met: attestations.length >= threshold,
    attestations,
    packed_attestations: packed,
  };
}

function resolveSubRoute(request: Request): string {
  const url = new URL(request.url);
  const queryRoute = url.searchParams.get("route");
  if (queryRoute !== null) {
    return queryRoute.replace(/^\/+|\/+$/g, "");
  }
  return url.pathname.replace(/^\/api\/por\/?/, "").replace(/^\/+|\/+$/g, "");
}

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function safeDecode(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const route = resolveSubRoute(request);

  try {
    const cfg = getOracleEnvConfig();
    const porRealm = getPoRRealmPath();
    const registryRealm = getRegistryRealmPath();
    const rawPorSeeds = (process.env.ASTRO_POR_SIGNER_SEEDS_HEX || "").trim();
    const isolatedDemoKeys = Boolean(rawPorSeeds);
    const signers = rawPorSeeds
      ? loadSignersFromHexString(rawPorSeeds, "ASTRO_POR_SIGNER_SEEDS_HEX")
      : loadSignersFromEnv();

    const adapters = parseConfiguredAdapters();
    const allowedHosts = getPorAllowedHosts();
    const nowSec = Math.floor(Date.now() / 1000);

    if (route === "" || route === "health") {
      const hasAdapters = adapters.size > 0;
      const reserves = await Promise.all(
        RESERVE_PRESETS.map((p) =>
          resolveAdapterTelemetry(p, adapters.get(p.reserve_id.toUpperCase()), cfg.gnoRpcUrl, allowedHosts, nowSec)
        )
      );
      const liveReserveCount = reserves.filter((r) => !r.simulated).length;
      const anySimulated = reserves.some((r) => r.simulated);
      metric("por_api.duration_ms", performance.now() - startedAt, { route: "health" });
      return jsonResponse(
        {
          status: "ok",
          mode: "astro-por-attestor",
          simulated: hasAdapters ? anySimulated : true,
          data_source:
            liveReserveCount === reserves.length
              ? "live-adapters"
              : liveReserveCount > 0
              ? "hybrid-adapters"
              : "synthetic-demo-preset",
          configured_adapters: adapters.size,
          live_reserve_count: liveReserveCount,
          isolated_demo_keys: isolatedDemoKeys,
          chain_id: cfg.chainId,
          realm_path: cfg.realmPath,
          por_realm: porRealm,
          registry_realm: registryRealm,
          threshold: cfg.threshold,
          allowed_signers: signers.length,
        },
        200,
        { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" }
      );
    }

    if (route === "v1/reserves") {
      const reserves = await Promise.all(
        RESERVE_PRESETS.map(async (p) => {
          const telemetry = await resolveAdapterTelemetry(
            p,
            adapters.get(p.reserve_id.toUpperCase()),
            cfg.gnoRpcUrl,
            allowedHosts,
            nowSec
          );
          return buildReserveProofBundle(
            p,
            telemetry,
            signers,
            cfg.chainId,
            porRealm,
            cfg.threshold,
            nowSec
          );
        })
      );
      const liveReserveCount = reserves.filter((r) => !r.simulated).length;
      const anySimulated = reserves.some((r) => r.simulated);
      metric("por_api.request_count", 1, { route: "v1/reserves", outcome: "success" });
      metric("por_api.duration_ms", performance.now() - startedAt, { route: "v1/reserves" });
      return jsonResponse(
        {
          chain_id: cfg.chainId,
          por_realm: porRealm,
          registry_realm: registryRealm,
          simulated: anySimulated,
          configured_adapters: adapters.size,
          live_reserve_count: liveReserveCount,
          data_source:
            liveReserveCount === reserves.length
              ? "live-adapters"
              : liveReserveCount > 0
              ? "hybrid-adapters"
              : "synthetic-demo-preset",
          generated_at: nowSec,
          reserves,
        },
        200,
        { "Cache-Control": "public, s-maxage=3, stale-while-revalidate=6" }
      );
    }

    if (route.startsWith("v1/reserves/")) {
      const targetId = safeDecode(route.slice("v1/reserves/".length)).trim();
      const preset = RESERVE_PRESETS.find(
        (p) => p.reserve_id.toUpperCase() === targetId.toUpperCase()
      );
      if (!preset) {
        return jsonResponse({ error: `reserve proof not found for ${targetId}` }, 404);
      }
      const telemetry = await resolveAdapterTelemetry(
        preset,
        adapters.get(preset.reserve_id.toUpperCase()),
        cfg.gnoRpcUrl,
        allowedHosts,
        nowSec
      );
      const bundle = buildReserveProofBundle(
        preset,
        telemetry,
        signers,
        cfg.chainId,
        porRealm,
        cfg.threshold,
        nowSec
      );
      metric("por_api.request_count", 1, { route: "v1/reserves/:id", outcome: "success" });
      metric("por_api.duration_ms", performance.now() - startedAt, { route: "v1/reserves/:id" });
      return jsonResponse(bundle, 200, {
        "Cache-Control": "public, s-maxage=3, stale-while-revalidate=6",
      });
    }

    return jsonResponse({ error: `unknown por route: /${route}` }, 404);
  } catch (err) {
    console.error("[por-api] error:", err);
    metric("por_api.request_count", 1, { route: "error", outcome: "error" });
    const status = err instanceof ConfigError ? 503 : 502;
    const message = err instanceof Error ? err.message : "PoR attestor internal error";
    return jsonResponse({ error: message }, status);
  }
}

import { metric } from "@vercel/functions";
import {
  fetchOnChainOracleState,
  getOracleEnvConfig,
  loadOptionalLocalSignersFromEnv,
  normalizeHex,
} from "./_lib/oracle.js";

const STATUS_CACHE_TTL_MS = 10_000;
const RPC_TIMEOUT_MS = 5000;
const KEEPER_TIMEOUT_MS = 2000;
const RATE_WINDOW_MS = 10_000;
const RATE_MAX_REQ = 60;
const ALLOWED_LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const rateByIp = new Map<string, { windowStartMs: number; count: number }>();

let cachedReport: { expiresAtMs: number; data: SystemStatusReport } | null = null;
let inflightReport: Promise<SystemStatusReport> | null = null;

export interface StatusFeedSummary {
  feed_id: string;
  decimals: number;
  price: number;
  round_id: number;
  timestamp: number;
  age_sec: number;
  heartbeat_sec: number;
  effective_max_deviation_bps: number;
  state: "ACTIVE" | "STALE" | "PAUSED" | "NO_DATA";
}

export interface SystemStatusReport {
  overall_status: "operational" | "degraded" | "outage";
  degraded_reasons: string[];
  generated_at: number;
  cache_hit: boolean;
  chain_id: string;
  rpc: {
    reachable: boolean;
    network?: string;
    latest_block_height?: number;
    latest_block_time?: string;
    catching_up?: boolean;
    latency_ms: number;
    error?: string;
  };
  oracle: {
    reachable: boolean;
    realm_path: string;
    global_paused?: boolean;
    threshold?: number;
    signer_count?: number;
    total_feeds: number;
    active_feeds: number;
    stale_feeds: number;
    paused_feeds: number;
    feeds: StatusFeedSummary[];
    error?: string;
  };
  modules: {
    pull: {
      status: string;
      chain_id: string;
      realm_path: string;
      threshold: number;
      allowed_signers: number;
      external_signer_urls: number;
      push_ingest_enabled: boolean;
    };
    por: {
      status: string;
      simulated: boolean;
      configured_adapters: number;
      isolated_demo_keys: boolean;
      realm_path: string;
    };
    vrf: {
      reachable: boolean;
      realm_path: string;
      paused?: boolean;
      threshold?: number;
      signer_count?: number;
      total_requests?: number;
      active_count?: number;
      fulfilled_count?: number;
      cancelled_count?: number;
      error?: string;
    };
    functions: {
      reachable: boolean;
      realm_path: string;
      paused?: boolean;
      threshold?: number;
      signer_count?: number;
      total_requests?: number;
      active_count?: number;
      fulfilled_count?: number;
      cancelled_count?: number;
      error?: string;
    };
    registry: {
      reachable: boolean;
      realm_path: string;
      total_applications?: number;
      active_oracle_signers?: number;
      oracle_threshold?: number;
      target_stage?: string;
      error?: string;
    };
  };
  keeper: {
    reachable: boolean;
    status?: string;
    auto_cancel?: boolean;
    last_block_height?: number;
    last_step_unix?: number;
    vrf_fulfilled_total?: number;
    vrf_cancelled_total?: number;
    func_fulfilled_total?: number;
    func_cancelled_total?: number;
    balance_known?: boolean;
    balance_ugnot?: number;
    last_tx_hash?: string;
    backoff_entries?: number;
    error?: string;
  };
  relayer: {
    configured: boolean;
    address?: string;
    balance_ugnot?: number;
    min_balance_ugnot?: number;
    low_balance?: boolean;
    heartbeat_sec?: number;
    min_deviation_bps?: number;
    error?: string;
  };
}

function checkRateLimit(request: Request): boolean {
  const xff = request.headers.get("x-forwarded-for");
  const ip =
    xff?.split(",")[0]?.trim() || request.headers.get("x-real-ip")?.trim() || "anon";
  const now = Date.now();
  const cur = rateByIp.get(ip);
  if (!cur || now - cur.windowStartMs >= RATE_WINDOW_MS) {
    if (rateByIp.size >= 512 && !rateByIp.has(ip)) {
      const oldest = rateByIp.keys().next().value;
      if (oldest) rateByIp.delete(oldest);
    }
    rateByIp.set(ip, { windowStartMs: now, count: 1 });
    return true;
  }
  if (cur.count >= RATE_MAX_REQ) return false;
  cur.count += 1;
  return true;
}

function jsonResponse(body: unknown, status = 200, extra?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extra,
    },
  });
}

function resolveSubRoute(request: Request): string {
  const url = new URL(request.url);
  const queryRoute = url.searchParams.get("route");
  if (queryRoute !== null) return queryRoute.replace(/^\/+|\/+$/g, "");
  return url.pathname.replace(/^\/api\/status\/?/, "").replace(/^\/+|\/+$/g, "");
}

function summarizeError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/abort|timeout/i.test(raw)) {
    return "request timed out";
  }
  return raw.slice(0, 180);
}

function unwrapQEvalString(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^\("((?:[^"\\]|\\.)*)"\s+string\)$/s);
  if (match) {
    return JSON.parse(`"${match[1]}"`) as string;
  }
  const idx = trimmed.indexOf('("');
  const end = trimmed.lastIndexOf('" string)');
  if (idx !== -1 && end > idx) {
    return JSON.parse(`"${trimmed.slice(idx + 2, end)}"`) as string;
  }
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return JSON.parse(trimmed) as string;
  }
  return trimmed;
}

async function abciQueryBase64(rpcUrl: string, path: string, dataUtf8: string): Promise<string> {
  const resp = await fetch(`${rpcUrl.replace(/\/+$/, "")}/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "abci_query",
      params: {
        path,
        data: dataUtf8 ? Buffer.from(dataUtf8, "utf8").toString("base64") : "",
      },
    }),
    signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
  });
  if (!resp.ok) {
    throw new Error(`RPC HTTP ${resp.status}`);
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
  if (!base || base.Error) {
    throw new Error(base?.Log || "ABCI query error");
  }
  if (!base.Data) {
    return "";
  }
  return Buffer.from(base.Data, "base64").toString("utf8");
}

async function queryQEvalJson<T>(rpcUrl: string, realmPath: string, expr: string): Promise<T> {
  const rawText = await abciQueryBase64(rpcUrl, "vm/qeval", `${realmPath}.${expr}`);
  if (!rawText) {
    throw new Error(`Empty ${expr} response`);
  }
  return JSON.parse(unwrapQEvalString(rawText)) as T;
}

function parseUgnotAmount(rawCoins: string): number {
  const cleaned = rawCoins.trim().replace(/^"|"$/g, "");
  for (const part of cleaned.split(",")) {
    const item = part.trim();
    if (item.endsWith("ugnot")) {
      const val = Number.parseInt(item.slice(0, item.length - 5), 10);
      if (Number.isFinite(val)) return val;
    }
  }
  return 0;
}

function parseKeeperLoopbackUrl(): URL {
  const raw = (process.env.ASTRO_KEEPER_HEALTH_URL || "http://127.0.0.1:9092/health").trim();
  const parsed = new URL(raw);
  if (parsed.protocol !== "http:") {
    throw new Error("ASTRO_KEEPER_HEALTH_URL must use http://");
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_LOOPBACK_HOSTS.has(host)) {
    throw new Error("ASTRO_KEEPER_HEALTH_URL must point to a loopback host");
  }
  return parsed;
}

function countConfiguredPoRAdapters(): number {
  const raw = (process.env.ASTRO_POR_SOURCES_JSON || "").trim();
  if (!raw) return 0;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  }
}

async function probeRpcStatus(rpcUrl: string): Promise<SystemStatusReport["rpc"]> {
  const started = performance.now();
  try {
    const resp = await fetch(`${rpcUrl.replace(/\/+$/, "")}/status`, {
      method: "GET",
      signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
    });
    const latencyMs = Math.round(performance.now() - started);
    if (!resp.ok) {
      return { reachable: false, latency_ms: latencyMs, error: `RPC HTTP ${resp.status}` };
    }
    const j = (await resp.json()) as {
      result?: {
        node_info?: { network?: string };
        sync_info?: {
          latest_block_height?: string;
          latest_block_time?: string;
          catching_up?: boolean;
        };
      };
    };
    const height = Number.parseInt(j.result?.sync_info?.latest_block_height || "0", 10);
    return {
      reachable: true,
      network: j.result?.node_info?.network,
      latest_block_height: Number.isFinite(height) ? height : 0,
      latest_block_time: j.result?.sync_info?.latest_block_time,
      catching_up: Boolean(j.result?.sync_info?.catching_up),
      latency_ms: latencyMs,
    };
  } catch (err) {
    return {
      reachable: false,
      latency_ms: Math.round(performance.now() - started),
      error: summarizeError(err),
    };
  }
}

async function probeKeeperHealth(): Promise<SystemStatusReport["keeper"]> {
  try {
    const target = parseKeeperLoopbackUrl();
    const resp = await fetch(target.toString(), {
      method: "GET",
      signal: AbortSignal.timeout(KEEPER_TIMEOUT_MS),
    });
    if (!resp.ok) {
      return { reachable: false, error: `keeper HTTP ${resp.status}` };
    }
    const raw = (await resp.json()) as Record<string, unknown>;
    return {
      reachable: true,
      status: typeof raw.status === "string" ? raw.status : "ok",
      auto_cancel: typeof raw.auto_cancel === "boolean" ? raw.auto_cancel : undefined,
      last_block_height:
        typeof raw.last_block_height === "number" ? raw.last_block_height : undefined,
      last_step_unix: typeof raw.last_step_unix === "number" ? raw.last_step_unix : undefined,
      vrf_fulfilled_total:
        typeof raw.vrf_fulfilled_total === "number" ? raw.vrf_fulfilled_total : undefined,
      vrf_cancelled_total:
        typeof raw.vrf_cancelled_total === "number" ? raw.vrf_cancelled_total : undefined,
      func_fulfilled_total:
        typeof raw.func_fulfilled_total === "number" ? raw.func_fulfilled_total : undefined,
      func_cancelled_total:
        typeof raw.func_cancelled_total === "number" ? raw.func_cancelled_total : undefined,
      balance_known: typeof raw.balance_known === "boolean" ? raw.balance_known : undefined,
      balance_ugnot: typeof raw.balance_ugnot === "number" ? raw.balance_ugnot : undefined,
      last_tx_hash: typeof raw.last_tx_hash === "string" ? raw.last_tx_hash : undefined,
      backoff_entries: typeof raw.backoff_entries === "number" ? raw.backoff_entries : undefined,
    };
  } catch (err) {
    return {
      reachable: false,
      error: summarizeError(err),
    };
  }
}

async function probeRelayerStatus(rpcUrl: string): Promise<SystemStatusReport["relayer"]> {
  const address = (process.env.ASTRO_RELAYER_ADDRESS || "").trim();
  const parsedMinBal = Number.parseInt((process.env.ASTRO_MIN_BALANCE_UGNOT || "3000000").trim(), 10);
  const minBalanceUgnot = Number.isFinite(parsedMinBal) && parsedMinBal > 0 ? parsedMinBal : 3_000_000;
  const parsedHb = Number.parseInt((process.env.ASTRO_RELAYER_HEARTBEAT_SEC || "2700").trim(), 10);
  const heartbeatSec = Number.isFinite(parsedHb) && parsedHb > 0 ? parsedHb : 2700;
  const parsedDev = Number.parseInt((process.env.ASTRO_RELAYER_MIN_DEVIATION_BPS || "50").trim(), 10);
  const minDeviationBps = Number.isFinite(parsedDev) && parsedDev > 0 ? parsedDev : 50;

  if (!/^g1[a-z0-9]{20,60}$/.test(address)) {
    return { configured: false };
  }

  try {
    const raw = await abciQueryBase64(rpcUrl, `bank/balances/${address}`, "");
    const balanceUgnot = raw ? parseUgnotAmount(raw) : 0;
    return {
      configured: true,
      address,
      balance_ugnot: balanceUgnot,
      min_balance_ugnot: minBalanceUgnot,
      low_balance: balanceUgnot < minBalanceUgnot,
      heartbeat_sec: heartbeatSec,
      min_deviation_bps: minDeviationBps,
    };
  } catch (err) {
    return {
      configured: true,
      address,
      min_balance_ugnot: minBalanceUgnot,
      heartbeat_sec: heartbeatSec,
      min_deviation_bps: minDeviationBps,
      error: summarizeError(err),
    };
  }
}

async function buildStatusReport(): Promise<SystemStatusReport> {
  const cfg = getOracleEnvConfig();
  const vrfRealm = (
    process.env.ASTRO_VRF_REALM_PATH ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/vrf"
  ).trim();
  const functionsRealm = (
    process.env.ASTRO_FUNCTIONS_REALM_PATH ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/functions"
  ).trim();
  const porRealm = (
    process.env.ASTRO_POR_REALM_PATH ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por"
  ).trim();
  const registryRealm = (
    process.env.ASTRO_REGISTRY_REALM_PATH ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry_v2"
  ).trim();

  const localSigners = loadOptionalLocalSignersFromEnv();
  const allowedSignerCount = new Set([
    ...localSigners.map((s) => normalizeHex(s.pubKeyHex)),
    ...cfg.allowedExternalSigners.map((h) => normalizeHex(h)),
  ]).size;
  const configuredAdapters = countConfiguredPoRAdapters();

  const [rpcRes, oracleRes, vrfRes, funcRes, regRes, keeperRes, relayerRes] =
    await Promise.allSettled([
      probeRpcStatus(cfg.gnoRpcUrl),
      fetchOnChainOracleState(cfg.gnoRpcUrl, cfg.realmPath, RPC_TIMEOUT_MS),
      queryQEvalJson<{
        paused: boolean;
        threshold: number;
        signer_count: number;
        total_requests: number;
        active_count: number;
        fulfilled_count: number;
        cancelled_count: number;
      }>(cfg.gnoRpcUrl, vrfRealm, "ExportVRFJSON()"),
      queryQEvalJson<{
        paused: boolean;
        threshold: number;
        signer_count: number;
        total_requests: number;
        active_count: number;
        fulfilled_count: number;
        cancelled_count: number;
      }>(cfg.gnoRpcUrl, functionsRealm, "ExportFunctionsJSON()"),
      queryQEvalJson<{
        total_applications: number;
        active_oracle_signers?: number;
        oracle_threshold?: number;
        target_stage?: string;
      }>(cfg.gnoRpcUrl, registryRealm, "ExportApplicationsJSON()"),
      probeKeeperHealth(),
      probeRelayerStatus(cfg.gnoRpcUrl),
    ]);

  const rpc: SystemStatusReport["rpc"] =
    rpcRes.status === "fulfilled"
      ? rpcRes.value
      : { reachable: false, latency_ms: 0, error: summarizeError(rpcRes.reason) };

  const wallNowSec = Math.floor(Date.now() / 1000);
  let oracle: SystemStatusReport["oracle"];
  if (oracleRes.status === "fulfilled") {
    const oc = oracleRes.value;
    const refNow = oc.block_time > 0 ? oc.block_time : wallNowSec;
    let activeFeeds = 0;
    let staleFeeds = 0;
    let pausedFeeds = 0;
    const feeds: StatusFeedSummary[] = (oc.feeds || []).map((f) => {
      const ageSec = f.has_price && f.timestamp > 0 ? Math.max(0, refNow - f.timestamp) : 0;
      let state: StatusFeedSummary["state"] = "ACTIVE";
      if (f.paused) {
        state = "PAUSED";
        pausedFeeds += 1;
      } else if (!f.has_price) {
        state = "NO_DATA";
        staleFeeds += 1;
      } else if (f.heartbeat_sec > 0 && ageSec > f.heartbeat_sec) {
        state = "STALE";
        staleFeeds += 1;
      } else {
        activeFeeds += 1;
      }
      return {
        feed_id: f.feed_id,
        decimals: f.decimals,
        price: f.price,
        round_id: f.round_id,
        timestamp: f.timestamp,
        age_sec: ageSec,
        heartbeat_sec: f.heartbeat_sec,
        effective_max_deviation_bps: f.effective_max_deviation_bps ?? f.max_deviation_bps,
        state,
      };
    });
    oracle = {
      reachable: true,
      realm_path: cfg.realmPath,
      global_paused: oc.global_paused,
      threshold: oc.threshold,
      signer_count: oc.signer_count,
      total_feeds: feeds.length,
      active_feeds: activeFeeds,
      stale_feeds: staleFeeds,
      paused_feeds: pausedFeeds,
      feeds,
    };
  } else {
    oracle = {
      reachable: false,
      realm_path: cfg.realmPath,
      total_feeds: 0,
      active_feeds: 0,
      stale_feeds: 0,
      paused_feeds: 0,
      feeds: [],
      error: summarizeError(oracleRes.reason),
    };
  }

  const vrf: SystemStatusReport["modules"]["vrf"] =
    vrfRes.status === "fulfilled"
      ? {
          reachable: true,
          realm_path: vrfRealm,
          paused: vrfRes.value.paused,
          threshold: vrfRes.value.threshold,
          signer_count: vrfRes.value.signer_count,
          total_requests: vrfRes.value.total_requests,
          active_count: vrfRes.value.active_count,
          fulfilled_count: vrfRes.value.fulfilled_count,
          cancelled_count: vrfRes.value.cancelled_count,
        }
      : {
          reachable: false,
          realm_path: vrfRealm,
          error: summarizeError(vrfRes.reason),
        };

  const functionsMod: SystemStatusReport["modules"]["functions"] =
    funcRes.status === "fulfilled"
      ? {
          reachable: true,
          realm_path: functionsRealm,
          paused: funcRes.value.paused,
          threshold: funcRes.value.threshold,
          signer_count: funcRes.value.signer_count,
          total_requests: funcRes.value.total_requests,
          active_count: funcRes.value.active_count,
          fulfilled_count: funcRes.value.fulfilled_count,
          cancelled_count: funcRes.value.cancelled_count,
        }
      : {
          reachable: false,
          realm_path: functionsRealm,
          error: summarizeError(funcRes.reason),
        };

  const registry: SystemStatusReport["modules"]["registry"] =
    regRes.status === "fulfilled"
      ? {
          reachable: true,
          realm_path: registryRealm,
          total_applications: regRes.value.total_applications,
          active_oracle_signers: regRes.value.active_oracle_signers,
          oracle_threshold: regRes.value.oracle_threshold,
          target_stage: regRes.value.target_stage,
        }
      : {
          reachable: false,
          realm_path: registryRealm,
          error: summarizeError(regRes.reason),
        };

  const keeper: SystemStatusReport["keeper"] =
    keeperRes.status === "fulfilled"
      ? keeperRes.value
      : { reachable: false, error: summarizeError(keeperRes.reason) };

  const relayer: SystemStatusReport["relayer"] =
    relayerRes.status === "fulfilled"
      ? relayerRes.value
      : { configured: false, error: summarizeError(relayerRes.reason) };

  const degradedReasons: string[] = [];
  if (!rpc.reachable) degradedReasons.push("Onyx RPC /status unreachable");
  if (!oracle.reachable) degradedReasons.push("oracle_v2 ABCI state unreachable");
  if (oracle.global_paused) degradedReasons.push("oracle_v2 globally paused");
  if (oracle.stale_feeds > 0) degradedReasons.push(`${oracle.stale_feeds} oracle_v2 feed(s) stale`);
  if (!keeper.reachable) degradedReasons.push("astrooracle-keeper monitoring unreachable");
  if (relayer.configured && relayer.low_balance) degradedReasons.push("VPS relayer GNOT balance low");

  let overallStatus: SystemStatusReport["overall_status"] = "operational";
  if (!rpc.reachable && !oracle.reachable) {
    overallStatus = "outage";
  } else if (
    !rpc.reachable ||
    !oracle.reachable ||
    oracle.global_paused ||
    oracle.stale_feeds > 0 ||
    !keeper.reachable ||
    Boolean(relayer.configured && relayer.low_balance)
  ) {
    overallStatus = "degraded";
  }

  return {
    overall_status: overallStatus,
    degraded_reasons: degradedReasons,
    generated_at: wallNowSec,
    cache_hit: false,
    chain_id: cfg.chainId,
    rpc,
    oracle,
    modules: {
      pull: {
        status: "ok",
        chain_id: cfg.chainId,
        realm_path: cfg.realmPath,
        threshold: cfg.threshold,
        allowed_signers: allowedSignerCount,
        external_signer_urls: cfg.externalSignerUrls.length,
        push_ingest_enabled: Boolean(cfg.submitToken),
      },
      por: {
        status: "ok",
        simulated: configuredAdapters === 0,
        configured_adapters: configuredAdapters,
        isolated_demo_keys: Boolean(process.env.ASTRO_POR_SIGNER_SEEDS_HEX?.trim()),
        realm_path: porRealm,
      },
      vrf,
      functions: functionsMod,
      registry,
    },
    keeper,
    relayer,
  };
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request): Promise<Response> {
  if (!checkRateLimit(request)) {
    return jsonResponse({ error: "rate limit exceeded" }, 429);
  }

  const subRoute = resolveSubRoute(request);
  if (subRoute !== "" && subRoute !== "health") {
    return jsonResponse({ error: `unknown status route '/${subRoute}'` }, 404);
  }

  const url = new URL(request.url);
  const bypassCache = url.searchParams.get("fresh") === "1";

  const nowMs = Date.now();
  if (!bypassCache && cachedReport && nowMs < cachedReport.expiresAtMs) {
    metric("status.requests", 1, { route: subRoute || "root", cache: "hit" });
    return jsonResponse(
      { ...cachedReport.data, cache_hit: true },
      200,
      { "Cache-Control": "public, max-age=5, stale-while-revalidate=10" }
    );
  }

  if (!inflightReport || bypassCache) {
    inflightReport = buildStatusReport().finally(() => {
      inflightReport = null;
    });
  }

  const report = await inflightReport;
  cachedReport = {
    expiresAtMs: Date.now() + STATUS_CACHE_TTL_MS,
    data: report,
  };

  metric("status.requests", 1, {
    route: subRoute || "root",
    cache: "miss",
    overall: report.overall_status,
  });

  return jsonResponse(report, 200, {
    "Cache-Control": "public, max-age=5, stale-while-revalidate=10",
  });
}

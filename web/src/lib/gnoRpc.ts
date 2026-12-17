import type {
  BoltRealmState,
  ChainStatus,
  FeedHistoryResponse,
  FunctionsRealmState,
  NetworkConfig,
  OnChainState,
  PoRRealmState,
  RegistryRealmState,
  V3CommitteeState,
  V3EscrowState,
  V3OracleState,
  VaultState,
  VrfRealmState,
} from "../types/oracle";

function encodeBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function isPublicHostname(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return h !== "" && h !== "localhost" && h !== "127.0.0.1";
}

function isLocalUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(url.trim());
}

function buildEndpointCandidates(net: NetworkConfig): string[] {
  const candidates: string[] = [];
  const aggUrl = net.aggregatorUrl ? net.aggregatorUrl.replace(/\/+$/, "") : "";
  const skipLocalAgg = !import.meta.env.DEV && isPublicHostname() && isLocalUrl(aggUrl);
  // Route gnoland-1 and onyx-1 through their Pull-API /v1/rpc proxy when non-local, falling back to net.rpcUrl.
  const canUsePullRpcProxy =
    net.id === "mainnet" || net.chainId === "gnoland-1" || net.id === "onyx" || net.chainId === "onyx-1";

  if (import.meta.env.DEV) {
    // Prefer local Vite proxy during dev to avoid browser CORS blocks on non-CORS nodes.
    if (net.proxyRpcPath) {
      candidates.push(net.proxyRpcPath);
    }
    if (canUsePullRpcProxy && aggUrl) {
      candidates.push(`${aggUrl}/v1/rpc`);
    }
    if (net.rpcUrl) {
      candidates.push(net.rpcUrl.replace(/\/+$/, ""));
    }
  } else {
    // In production static hosting, prefer same-origin Pull-API /v1/rpc proxy first (falls back to direct RPC).
    if (canUsePullRpcProxy && aggUrl && !skipLocalAgg) {
      candidates.push(`${aggUrl}/v1/rpc`);
    }
    if (net.rpcUrl) {
      candidates.push(net.rpcUrl.replace(/\/+$/, ""));
    }
  }
  return Array.from(new Set(candidates));
}

function normalizeRpcError(err: unknown, net: NetworkConfig): Error {
  if (err instanceof Error) {
    const lower = `${err.name} ${err.message}`.toLowerCase();
    if (
      err.name === "AbortError" ||
      err.name === "TimeoutError" ||
      lower.includes("aborted") ||
      lower.includes("timed out")
    ) {
      return new Error(`${net.label} RPC timed out (upstream node temporarily unresponsive)`);
    }
    return err;
  }
  const str = String(err);
  if (/aborted|timeout/i.test(str)) {
    return new Error(`${net.label} RPC timed out (upstream node temporarily unresponsive)`);
  }
  return new Error(str);
}

async function postJsonRpc<T>(net: NetworkConfig, method: string, params: Record<string, unknown>): Promise<T> {
  const payload = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
  const endpoints = buildEndpointCandidates(net);
  let lastErr: Error = new Error("No RPC endpoint configured");

  for (const endpoint of endpoints) {
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => controller.abort(new Error("RPC request timed out after 10s")),
      10000
    );
    try {
      const resp = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: payload,
        signal: controller.signal,
      });
      if (!resp.ok) {
        let detail = `RPC HTTP ${resp.status} from ${endpoint}`;
        try {
          const errJson = (await resp.json()) as { error?: string };
          if (errJson?.error) detail = errJson.error;
        } catch {
          // ignore non-json error body
        }
        throw new Error(detail);
      }
      const data = (await resp.json()) as { result?: T; error?: { message?: string; data?: string } };
      if (data.error) {
        throw new Error(data.error.data || data.error.message || "RPC error");
      }
      if (data.result === undefined) {
        throw new Error(`Empty JSON-RPC result from ${endpoint}`);
      }
      return data.result;
    } catch (err) {
      lastErr = normalizeRpcError(err, net);
    } finally {
      window.clearTimeout(timer);
    }
  }
  throw lastErr;
}

export async function fetchChainStatus(net: NetworkConfig): Promise<ChainStatus> {
  const res = await postJsonRpc<{
    node_info?: { network?: string };
    sync_info?: { latest_block_height?: string; latest_block_time?: string };
  }>(net, "status", {});

  return {
    network: res.node_info?.network ?? net.chainId,
    latestBlockHeight: Number(res.sync_info?.latest_block_height ?? 0),
    latestBlockTime: res.sync_info?.latest_block_time ?? "",
  };
}

interface AbciQueryResult {
  response?: {
    ResponseBase?: {
      Error?: unknown;
      Data?: string | null;
      Log?: string;
    };
    Error?: unknown;
    Data?: string | null;
    Log?: string;
  };
}

export async function abciQuery(net: NetworkConfig, path: string, dataStr: string): Promise<string> {
  const res = await postJsonRpc<AbciQueryResult>(net, "abci_query", {
    path,
    data: encodeBase64Utf8(dataStr),
  });

  const base = res.response?.ResponseBase ?? res.response;
  if (!base) {
    throw new Error("Malformed ABCI query response");
  }
  if (base.Error) {
    throw new Error(base.Log || JSON.stringify(base.Error));
  }
  if (!base.Data) {
    return "";
  }
  return decodeBase64Utf8(base.Data);
}

export function parseQEvalString(raw: string): string {
  const trimmed = raw.trim();
  // Gno vm/qeval formats string return values as: ("..." string)
  const match = trimmed.match(/^\(("[\s\S]*")\s+string\)$/);
  if (match) {
    return JSON.parse(match[1]) as string;
  }
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return JSON.parse(trimmed) as string;
  }
  return trimmed;
}

export async function qRender(net: NetworkConfig, pkgPath: string, args = ""): Promise<string> {
  return abciQuery(net, "vm/qrender", `${pkgPath}:${args}`);
}

export async function qEvalString(net: NetworkConfig, pkgPath: string, expr: string): Promise<string> {
  const raw = await abciQuery(net, "vm/qeval", `${pkgPath}.${expr}`);
  return parseQEvalString(raw);
}

export async function fetchOracleState(net: NetworkConfig): Promise<OnChainState> {
  const jsonStr = await qEvalString(net, net.oracleRealm, "ExportStateJSON()");
  return JSON.parse(jsonStr) as OnChainState;
}

export async function fetchFeedHistory(
  net: NetworkConfig,
  feedID: string,
  limit = 32
): Promise<FeedHistoryResponse> {
  const safeId = feedID.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const jsonStr = await qEvalString(
    net,
    net.oracleRealm,
    `ExportFeedHistoryJSON("${safeId}", ${limit})`
  );
  return JSON.parse(jsonStr) as FeedHistoryResponse;
}

export async function fetchVaultState(net: NetworkConfig): Promise<VaultState> {
  const jsonStr = await qEvalString(net, net.vaultRealm, "ExportVaultJSON()");
  return JSON.parse(jsonStr) as VaultState;
}

export async function fetchBoltState(net: NetworkConfig): Promise<BoltRealmState> {
  const realmPath =
    net.boltRealm ||
    net.vaultRealm.replace(/\/demo_vault(_v2)?$/, "/bolt_v2") ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2";
  const jsonStr = await qEvalString(net, realmPath, "ExportBoltJSON()");
  const raw = JSON.parse(jsonStr) as Partial<BoltRealmState>;
  if (Array.isArray(raw.active_orders) || Array.isArray(raw.recent_orders)) {
    const activeOrders = Array.isArray(raw.active_orders) ? raw.active_orders : [];
    const recentOrders = Array.isArray(raw.recent_orders) ? raw.recent_orders : [];
    return {
      min_delay_blocks: raw.min_delay_blocks ?? 1,
      max_settle_window_sec: raw.max_settle_window_sec ?? 180,
      max_tick_age_sec: raw.max_tick_age_sec ?? 60,
      total_orders: raw.total_orders ?? 0,
      active_count: raw.active_count ?? activeOrders.length,
      settled_count: raw.settled_count ?? 0,
      cancelled_count: raw.cancelled_count ?? 0,
      active_orders: activeOrders,
      recent_orders: recentOrders,
      orders: [...activeOrders, ...recentOrders],
    };
  }
  const legacyOrders = Array.isArray(raw.orders) ? raw.orders : [];
  const activeOrders = legacyOrders.filter((o) => o.status === "COMMITTED");
  const recentOrders = legacyOrders.filter((o) => o.status !== "COMMITTED");
  return {
    min_delay_blocks: raw.min_delay_blocks ?? 1,
    max_settle_window_sec: raw.max_settle_window_sec ?? 180,
    max_tick_age_sec: raw.max_tick_age_sec ?? 60,
    total_orders: raw.total_orders ?? legacyOrders.length,
    active_count: raw.active_count ?? activeOrders.length,
    settled_count: raw.settled_count ?? 0,
    cancelled_count: raw.cancelled_count ?? 0,
    active_orders: activeOrders,
    recent_orders: recentOrders,
    orders: legacyOrders,
  };
}

export async function fetchPoRState(net: NetworkConfig): Promise<PoRRealmState> {
  const realmPath =
    net.porRealm ||
    net.vaultRealm.replace(/\/demo_vault(_v2)?$/, "/por") ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por";
  const jsonStr = await qEvalString(net, realmPath, "ExportPoRJSON()");
  return JSON.parse(jsonStr) as PoRRealmState;
}

export async function fetchRegistryState(net: NetworkConfig): Promise<RegistryRealmState> {
  const realmPath =
    net.registryRealm ||
    net.vaultRealm.replace(/\/demo_vault(_v2)?$/, "/registry_v2") ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry_v2";
  const jsonStr = await qEvalString(net, realmPath, "ExportApplicationsJSON()");
  return JSON.parse(jsonStr) as RegistryRealmState;
}

export async function fetchVrfState(net: NetworkConfig): Promise<VrfRealmState> {
  const realmPath =
    net.vrfRealm ||
    net.vaultRealm.replace(/\/demo_vault(_v2)?$/, "/vrf") ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/vrf";
  const jsonStr = await qEvalString(net, realmPath, "ExportVRFJSON()");
  return JSON.parse(jsonStr) as VrfRealmState;
}

export async function fetchFunctionsState(net: NetworkConfig): Promise<FunctionsRealmState> {
  const realmPath =
    net.functionsRealm ||
    net.vaultRealm.replace(/\/demo_vault(_v2)?$/, "/functions") ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/functions";
  const jsonStr = await qEvalString(net, realmPath, "ExportFunctionsJSON()");
  return JSON.parse(jsonStr) as FunctionsRealmState;
}

export async function probePackageActive(net: NetworkConfig, pkgPath: string): Promise<boolean> {
  const clean = pkgPath.trim();
  if (!clean) return false;
  try {
    const content = await abciQuery(net, "vm/qfile", `${clean}/gnomod.toml`);
    return content.trim().length > 0;
  } catch {
    return false;
  }
}

export async function fetchV3CommitteeState(net: NetworkConfig): Promise<V3CommitteeState | null> {
  const realmPath =
    net.committeeRealm ||
    net.oracleRealm.replace(/\/oracle(_v2|_v3)?$/, "/committee");
  if (!realmPath) return null;
  try {
    const jsonStr = await qEvalString(net, realmPath, "ExportCommitteeJSON()");
    return JSON.parse(jsonStr) as V3CommitteeState;
  } catch {
    return null;
  }
}

export async function fetchV3EscrowState(net: NetworkConfig): Promise<V3EscrowState | null> {
  const realmPath =
    net.feeEscrowRealm ||
    net.oracleRealm.replace(/\/oracle(_v2|_v3)?$/, "/fee_escrow");
  if (!realmPath) return null;
  try {
    const jsonStr = await qEvalString(net, realmPath, "ExportEscrowJSON()");
    return JSON.parse(jsonStr) as V3EscrowState;
  } catch {
    return null;
  }
}

export async function fetchV3OracleState(net: NetworkConfig): Promise<V3OracleState | null> {
  const realmPath =
    net.oracleV3Realm ||
    net.oracleRealm.replace(/\/oracle(_v2)?$/, "/oracle_v3");
  if (!realmPath) return null;
  try {
    const jsonStr = await qEvalString(net, realmPath, "ExportStateJSON()");
    return JSON.parse(jsonStr) as V3OracleState;
  } catch {
    return null;
  }
}

export async function fetchAccountUgnotBalance(
  net: NetworkConfig,
  addr: string
): Promise<bigint | null> {
  const clean = addr.trim();
  if (!/^g1[a-z0-9]{20,60}$/.test(clean)) {
    return null;
  }
  const raw = await abciQuery(net, `bank/balances/${clean}`, "");
  const match = raw.match(/(\d+)ugnot/);
  if (!match) {
    return null;
  }
  return BigInt(match[1]);
}

export interface OnChainVerifyResult {
  ok: boolean;
  feedId?: string;
  price?: number;
  decimals?: number;
  timestamp?: number;
  blockHeight?: number;
  roundId?: number;
  signerCount?: number;
  error?: string;
  latencyMs: number;
  raw: string;
}

export function parseVerifyPricePackedOutput(
  raw: string,
  latencyMs: number
): OnChainVerifyResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Empty vm/qeval response", latencyMs, raw };
  }
  const lines = trimmed.split(/\r?\n/);
  const dataLine = lines[0] ?? "";
  const errLine = lines.slice(1).join("\n").trim();

  const errStrMatch = errLine.match(/\("((?:\\.|[^"\\])*)"\s+string\)/);
  if (errStrMatch) {
    let msg = errStrMatch[1];
    try {
      msg = JSON.parse(`"${errStrMatch[1]}"`) as string;
    } catch {
      // keep raw string
    }
    return { ok: false, error: msg, latencyMs, raw };
  }

  if (errLine === "(undefined)" || /^\(nil\b/.test(errLine)) {
    const structMatch = dataLine.match(
      /\(struct\{\("([^"]*)"\s+string\),\((\d+)\s+uint64\),\((\d+)\s+uint8\),\((-?\d+)\s+int64\),\((-?\d+)\s+int64\),\((\d+)\s+uint64\),\((-?\d+)\s+int\)\}/
    );
    if (structMatch) {
      return {
        ok: true,
        feedId: structMatch[1],
        price: Number(structMatch[2]),
        decimals: Number(structMatch[3]),
        timestamp: Number(structMatch[4]),
        blockHeight: Number(structMatch[5]),
        roundId: Number(structMatch[6]),
        signerCount: Number(structMatch[7]),
        latencyMs,
        raw,
      };
    }
  }

  return {
    ok: false,
    error: errLine || "Unexpected vm/qeval tuple response",
    latencyMs,
    raw,
  };
}

export async function verifyPricePackedOnChain(
  net: NetworkConfig,
  feedID: string,
  packedObs: string
): Promise<OnChainVerifyResult> {
  const cleanFeed = feedID.trim();
  const cleanPacked = packedObs.trim();
  if (!/^[A-Za-z0-9/_-]{1,64}$/.test(cleanFeed)) {
    return { ok: false, error: "Invalid feedID format", latencyMs: 0, raw: "" };
  }
  if (!cleanPacked || !/^[0-9a-fA-F,;]+$/.test(cleanPacked)) {
    return {
      ok: false,
      error: "Invalid packed observations format (expected hex/integer comma-semicolon tuple)",
      latencyMs: 0,
      raw: "",
    };
  }
  const started = performance.now();
  try {
    const raw = await abciQuery(
      net,
      "vm/qeval",
      `${net.oracleRealm}.VerifyPricePacked("${cleanFeed}", "${cleanPacked}")`
    );
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    return parseVerifyPricePackedOutput(raw, latencyMs);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      raw: "",
    };
  }
}

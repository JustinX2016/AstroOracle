import crypto from "node:crypto";
import { getCache, metric } from "@vercel/functions";
import {
  ConfigError,
  getOracleEnvConfig,
  getSignedPriceSnapshot,
  getTelemetryCounters,
  getValidatorsReport,
  loadOptionalLocalSignersFromEnv,
  submitFederatedObservation,
} from "./_lib/oracle.js";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Astro-Region, X-Astro-Moniker",
};

const ALLOWED_RPC_METHODS = new Set(["status", "health", "abci_query", "block"]);
const CACHEABLE_RPC_METHODS = new Set(["status", "abci_query"]);
const MAX_RPC_BODY_BYTES = 1 << 20;
const MAX_SUBMIT_BODY_BYTES = 64 * 1024;
const SUBMIT_WINDOW_MS = 10_000;
const SUBMIT_MAX_REQ_PER_WINDOW = 120;
const RPC_FRESH_TTL_SEC = 5;
const RPC_STALE_TTL_SEC = 21600; // 6 hours stale-if-error fallback
const FRESH_COOLDOWN_MS = 3000;

interface CachedRpcEntry {
  body: string;
  storedAtMs: number;
}

const memRpcCache = new Map<string, CachedRpcEntry>();
const freshByIp = new Map<string, number>();
const submitRateByIp = new Map<string, { windowStartMs: number; count: number }>();

function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || "anon";
}

function checkSubmitRateLimit(request: Request): boolean {
  const ip = getClientIp(request);
  const now = Date.now();
  const entry = submitRateByIp.get(ip);
  if (!entry || now - entry.windowStartMs >= SUBMIT_WINDOW_MS) {
    if (submitRateByIp.size >= 512 && !submitRateByIp.has(ip)) {
      const oldest = submitRateByIp.keys().next().value;
      if (oldest) submitRateByIp.delete(oldest);
    }
    submitRateByIp.set(ip, { windowStartMs: now, count: 1 });
    return true;
  }
  if (entry.count >= SUBMIT_MAX_REQ_PER_WINDOW) {
    return false;
  }
  entry.count += 1;
  return true;
}

function checkFreshCooldown(request: Request, requestedFresh: boolean): {
  bypassCache: boolean;
  throttled: boolean;
} {
  if (!requestedFresh) {
    return { bypassCache: false, throttled: false };
  }
  const ip = getClientIp(request);
  const now = Date.now();
  const prev = freshByIp.get(ip) ?? 0;
  if (now - prev < FRESH_COOLDOWN_MS) {
    return { bypassCache: false, throttled: true };
  }
  if (freshByIp.size >= 512 && !freshByIp.has(ip)) {
    const oldest = freshByIp.keys().next().value;
    if (oldest) freshByIp.delete(oldest);
  }
  freshByIp.set(ip, now);
  return { bypassCache: true, throttled: false };
}

function storeMemRpcCache(key: string, body: string): void {
  if (memRpcCache.size >= 64 && !memRpcCache.has(key)) {
    const oldestKey = memRpcCache.keys().next().value;
    if (oldestKey) memRpcCache.delete(oldestKey);
  }
  memRpcCache.set(key, { body, storedAtMs: Date.now() });
}

async function readRuntimeRpcCache(key: string): Promise<string | null> {
  try {
    const cache = getCache({ namespace: "astrooracle-rpc-v1" });
    const val = (await cache.get(key)) as { body?: string } | null;
    return typeof val?.body === "string" ? val.body : null;
  } catch {
    return null;
  }
}

async function writeRuntimeRpcCache(key: string, body: string, ttl: number): Promise<void> {
  try {
    const cache = getCache({ namespace: "astrooracle-rpc-v1" });
    await cache.set(key, { body }, { ttl });
  } catch {
    // Non-fatal outside cache runtime
  }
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

function textResponse(body: string, status = 200, contentType = "text/plain; charset=utf-8"): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": contentType,
      ...CORS_HEADERS,
    },
  });
}

function resolveSubRoute(request: Request): string {
  const url = new URL(request.url);
  const queryRoute = url.searchParams.get("route");
  if (queryRoute !== null) {
    return queryRoute.replace(/^\/+|\/+$/g, "");
  }
  const stripped = url.pathname.replace(/^\/api\/pull\/?/, "");
  return stripped.replace(/^\/+|\/+$/g, "");
}

function normalizeMetricRoute(route: string): string {
  if (!route || route === "health") return "health";
  if (route === "v1/config") return "v1/config";
  if (route === "v1/prices") return "v1/prices";
  if (route.startsWith("v1/prices/")) return "v1/prices/:feed";
  if (route === "v1/validators") return "v1/validators";
  if (route === "v1/submit") return "v1/submit";
  if (route === "metrics") return "metrics";
  if (route === "v1/rpc") return "v1/rpc";
  return "other";
}

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function escapePromLabel(val: string): string {
  return val.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}

export function OPTIONS(): Response {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

export async function GET(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const route = resolveSubRoute(request);
  const metricRoute = normalizeMetricRoute(route);
  const url = new URL(request.url);
  const trim = url.searchParams.get("trim") === "1";
  const { bypassCache, throttled } = checkFreshCooldown(request, url.searchParams.get("fresh") === "1");
  const extraFreshHeaders: Record<string, string> = throttled ? { "X-Astro-Fresh": "throttled" } : {};

  try {
    const cfg = getOracleEnvConfig();

    if (route === "" || route === "health") {
      const localSigners = loadOptionalLocalSignersFromEnv();
      const allowedCount = new Set([
        ...localSigners.map((s) => s.pubKeyHex),
        ...cfg.allowedExternalSigners,
      ]).size;
      metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
      return jsonResponse(
        {
          status: "ok",
          mode: "astro-pull-api",
          region: cfg.region,
          chain_id: cfg.chainId,
          realm_path: cfg.realmPath,
          threshold: cfg.threshold,
          allowed_signers: allowedCount,
          external_signer_urls: cfg.externalSignerUrls.length,
          push_ingest_enabled: true,
        },
        200,
        { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" }
      );
    }

    if (route === "v1/config") {
      const localSigners = loadOptionalLocalSignersFromEnv();
      const allowedList = Array.from(
        new Set([
          ...localSigners.map((s) => s.pubKeyHex),
          ...cfg.allowedExternalSigners,
        ])
      ).sort();
      metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
      return jsonResponse(
        {
          chain_id: cfg.chainId,
          realm_path: cfg.realmPath,
          region: cfg.region,
          gno_rpc_url: cfg.gnoRpcUrl,
          threshold: cfg.threshold,
          allowed_signers: allowedList,
          external_signer_urls: cfg.externalSignerUrls.length,
          push_ingest_enabled: true,
        },
        200,
        { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" }
      );
    }

    if (route === "v1/validators") {
      const report = await getValidatorsReport({ bypassCache });
      metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
      return jsonResponse(report, 200, {
        "Cache-Control": "public, s-maxage=4, stale-while-revalidate=6",
        ...extraFreshHeaders,
      });
    }

    if (route === "v1/prices") {
      const snapshot = await getSignedPriceSnapshot({ bypassCache, trim });
      metric("pull_api.bundle_served", 1, {
        outcome: "success",
        cache: snapshot.cache_hit ? "hit" : "miss",
      });
      metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
      return jsonResponse(
        {
          chain_id: snapshot.chain_id,
          realm_path: snapshot.realm_path,
          feeds: snapshot.feeds,
        },
        200,
        { "Cache-Control": "public, s-maxage=4, stale-while-revalidate=6", ...extraFreshHeaders }
      );
    }

    if (route.startsWith("v1/prices/")) {
      const rawFeed = route.slice("v1/prices/".length);
      const feedID = safeDecodeURIComponent(rawFeed).trim();
      if (!feedID) {
        return jsonResponse({ error: "missing feed_id" }, 400);
      }
      const snapshot = await getSignedPriceSnapshot({ bypassCache, trim });
      const bundle = snapshot.feeds.find((f) => f.feed_id.toUpperCase() === feedID.toUpperCase());
      if (!bundle) {
        metric("pull_api.bundle_served", 1, { outcome: "error", cache: snapshot.cache_hit ? "hit" : "miss" });
        metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
        return jsonResponse({ error: `feed not found or stale: ${feedID}` }, 404);
      }
      metric("pull_api.bundle_served", 1, {
        outcome: "success",
        cache: snapshot.cache_hit ? "hit" : "miss",
      });
      metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
      return jsonResponse(bundle, 200, {
        "Cache-Control": "public, s-maxage=4, stale-while-revalidate=6",
        ...extraFreshHeaders,
      });
    }

    if (route === "metrics") {
      const [snapshot, validatorsReport] = await Promise.all([
        getSignedPriceSnapshot({ bypassCache }),
        getValidatorsReport({ bypassCache }),
      ]);
      const counters = getTelemetryCounters();
      const nowSec = Math.floor(Date.now() / 1000);
      const bundleObs = snapshot.feeds.reduce((acc, f) => acc + f.signer_count, 0);
      const totalSubmissions = counters.submissionsTotal > 0 ? counters.submissionsTotal : bundleObs;

      const lines: string[] = [
        "# HELP astro_oracle_submissions_total Total signed observations accepted or served",
        "# TYPE astro_oracle_submissions_total counter",
        `astro_oracle_submissions_total ${totalSubmissions}`,
        "# HELP astro_oracle_rejected_total Total rejected signer observations",
        "# TYPE astro_oracle_rejected_total counter",
        `astro_oracle_rejected_total ${counters.rejectedTotal}`,
        "# HELP astro_oracle_quorum_threshold Configured M-of-N signer quorum threshold",
        "# TYPE astro_oracle_quorum_threshold gauge",
        `astro_oracle_quorum_threshold ${validatorsReport.threshold}`,
        "# HELP astro_oracle_quorum_online Currently online authorized validators",
        "# TYPE astro_oracle_quorum_online gauge",
        `astro_oracle_quorum_online ${validatorsReport.online_count}`,
        "# HELP astro_oracle_feed_price Latest median fixed-point price",
        "# TYPE astro_oracle_feed_price gauge",
      ];

      for (const feed of snapshot.feeds) {
        lines.push(`astro_oracle_feed_price{feed="${escapePromLabel(feed.feed_id)}"} ${feed.median_price}`);
      }

      lines.push(
        "# HELP astro_oracle_feed_age_seconds Age in seconds since median observation timestamp",
        "# TYPE astro_oracle_feed_age_seconds gauge"
      );
      for (const feed of snapshot.feeds) {
        const age = Math.max(0, nowSec - feed.median_timestamp);
        lines.push(`astro_oracle_feed_age_seconds{feed="${escapePromLabel(feed.feed_id)}"} ${age}`);
      }

      lines.push(
        "# HELP astro_oracle_feed_signers Active signer count in bundle",
        "# TYPE astro_oracle_feed_signers gauge"
      );
      for (const feed of snapshot.feeds) {
        lines.push(`astro_oracle_feed_signers{feed="${escapePromLabel(feed.feed_id)}"} ${feed.signer_count}`);
      }

      lines.push(
        "# HELP astro_oracle_signer_online Whether signer is reporting fresh quotes (1=online, 0=offline)",
        "# TYPE astro_oracle_signer_online gauge",
        "# HELP astro_oracle_signer_reputation_score Rolling non-punitive validator reputation score (0-100)",
        "# TYPE astro_oracle_signer_reputation_score gauge",
        "# HELP astro_oracle_signer_uptime_pct Rolling 60m validator uptime percentage",
        "# TYPE astro_oracle_signer_uptime_pct gauge",
        "# HELP astro_oracle_signer_deviation_bps Average median price deviation in bps",
        "# TYPE astro_oracle_signer_deviation_bps gauge",
        "# HELP astro_oracle_signer_last_seen_seconds Seconds since validator last reported (-1 if never)",
        "# TYPE astro_oracle_signer_last_seen_seconds gauge"
      );
      for (const v of validatorsReport.validators) {
        const lbl = `pubkey="${escapePromLabel(v.pub_key_hex)}",region="${escapePromLabel(v.region)}"`;
        lines.push(`astro_oracle_signer_online{${lbl}} ${v.online ? 1 : 0}`);
        lines.push(`astro_oracle_signer_reputation_score{${lbl}} ${v.reputation_score}`);
        lines.push(`astro_oracle_signer_uptime_pct{${lbl}} ${v.uptime_pct.toFixed(1)}`);
        lines.push(`astro_oracle_signer_deviation_bps{${lbl}} ${v.avg_dev_bps}`);
        lines.push(`astro_oracle_signer_last_seen_seconds{${lbl}} ${v.age_sec}`);
      }

      metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
      return textResponse(`${lines.join("\n")}\n`, 200, "text/plain; version=0.0.4; charset=utf-8");
    }

    metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
    return jsonResponse({ error: `unknown route: /${route}` }, 404);
  } catch (err) {
    console.error("[pull-api] GET error:", err);
    metric("pull_api.bundle_served", 1, { outcome: "error", cache: "miss" });
    metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
    const status = err instanceof ConfigError ? 503 : 502;
    const message = err instanceof Error ? err.message : "Pull-API internal error";
    return jsonResponse({ error: message }, status);
  }
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const route = resolveSubRoute(request);
  const metricRoute = normalizeMetricRoute(route);

  if (route === "v1/submit") {
    if (!checkSubmitRateLimit(request)) {
      metric("pull_api.submit", 1, { outcome: "rate_limited" });
      return jsonResponse({ error: "submit rate limit exceeded" }, 429);
    }
    try {
      const rawBuf = Buffer.from(await request.arrayBuffer());
      if (rawBuf.byteLength === 0 || rawBuf.byteLength > MAX_SUBMIT_BODY_BYTES) {
        metric("pull_api.submit", 1, { outcome: "invalid_size" });
        return jsonResponse({ error: "invalid submit body size (max 64 KiB)" }, 400);
      }
      let parsed: unknown;
      try {
        parsed = JSON.parse(rawBuf.toString("utf8")) as unknown;
      } catch {
        metric("pull_api.submit", 1, { outcome: "invalid_json" });
        return jsonResponse({ error: "invalid json payload" }, 400);
      }
      const res = await submitFederatedObservation(parsed, request.headers);
      metric("pull_api.submit", 1, { outcome: res.status === 200 ? "accepted" : "rejected" });
      metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
      return jsonResponse(res.body, res.status);
    } catch (err) {
      metric("pull_api.submit", 1, { outcome: "error" });
      metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
      const msg = err instanceof Error ? err.message : "submit internal error";
      return jsonResponse({ error: msg }, err instanceof ConfigError ? 503 : 500);
    }
  }

  if (route !== "v1/rpc") {
    metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
    return jsonResponse({ error: `method not allowed for /${route}` }, 405);
  }

  try {
    const rawBuf = Buffer.from(await request.arrayBuffer());
    if (rawBuf.byteLength === 0 || rawBuf.byteLength > MAX_RPC_BODY_BYTES) {
      return jsonResponse({ error: "invalid request body size" }, 400);
    }

    let parsed: { id?: unknown; method?: unknown; params?: unknown };
    try {
      parsed = JSON.parse(rawBuf.toString("utf8")) as { id?: unknown; method?: unknown; params?: unknown };
    } catch {
      return jsonResponse({ error: "invalid json-rpc payload" }, 400);
    }

    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonResponse({ error: "invalid json-rpc object" }, 400);
    }

    if (typeof parsed.method !== "string" || !ALLOWED_RPC_METHODS.has(parsed.method)) {
      return jsonResponse({ error: "disallowed json-rpc method" }, 403);
    }

    const safeId = parsed.id === undefined ? 1 : parsed.id;
    const validId =
      safeId === null ||
      typeof safeId === "string" ||
      (typeof safeId === "number" && Number.isFinite(safeId));
    if (!validId) {
      return jsonResponse({ error: "invalid json-rpc id" }, 400);
    }

    if (
      parsed.params !== undefined &&
      (parsed.params === null || typeof parsed.params !== "object" || Array.isArray(parsed.params))
    ) {
      return jsonResponse({ error: "invalid json-rpc params" }, 400);
    }

    const cleanBody = JSON.stringify({
      jsonrpc: "2.0",
      id: safeId,
      method: parsed.method,
      ...(parsed.params !== undefined ? { params: parsed.params } : {}),
    });

    const isCacheable = CACHEABLE_RPC_METHODS.has(parsed.method);
    const rpcCacheKey = isCacheable
      ? crypto.createHash("sha256").update(cleanBody, "utf8").digest("hex")
      : "";

    if (isCacheable) {
      const memHit = memRpcCache.get(rpcCacheKey);
      if (memHit && Date.now() - memHit.storedAtMs <= RPC_FRESH_TTL_SEC * 1000) {
        metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
        return new Response(memHit.body, {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "X-Astro-Rpc-Cache": "hit",
            ...CORS_HEADERS,
          },
        });
      }
      const edgeFresh = await readRuntimeRpcCache(`fresh:${rpcCacheKey}`);
      if (edgeFresh) {
        storeMemRpcCache(rpcCacheKey, edgeFresh);
        metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
        return new Response(edgeFresh, {
          status: 200,
          headers: {
            "Content-Type": "application/json; charset=utf-8",
            "X-Astro-Rpc-Cache": "hit",
            ...CORS_HEADERS,
          },
        });
      }
    }

    const cfg = getOracleEnvConfig();
    try {
      const upstream = await fetch(`${cfg.gnoRpcUrl}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: cleanBody,
        signal: AbortSignal.timeout(8500),
      });

      const respText = await upstream.text();
      let upstreamClean = upstream.ok;
      if (upstreamClean && isCacheable) {
        try {
          const parsedResp = JSON.parse(respText) as { error?: unknown; result?: unknown };
          upstreamClean = Boolean(parsedResp && !parsedResp.error && parsedResp.result !== undefined);
        } catch {
          upstreamClean = false;
        }
      }

      if (upstreamClean && isCacheable) {
        storeMemRpcCache(rpcCacheKey, respText);
        await Promise.all([
          writeRuntimeRpcCache(`fresh:${rpcCacheKey}`, respText, RPC_FRESH_TTL_SEC),
          writeRuntimeRpcCache(`stale:${rpcCacheKey}`, respText, RPC_STALE_TTL_SEC),
        ]);
      }

      if (!upstream.ok && upstream.status >= 500 && isCacheable) {
        const staleFallback =
          memRpcCache.get(rpcCacheKey)?.body ??
          (await readRuntimeRpcCache(`stale:${rpcCacheKey}`));
        if (staleFallback) {
          metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
          return new Response(staleFallback, {
            status: 200,
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "X-Astro-Rpc-Cache": "stale",
              ...CORS_HEADERS,
            },
          });
        }
      }

      metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
      return new Response(respText, {
        status: upstream.status,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "X-Astro-Rpc-Cache": isCacheable ? "miss" : "bypass",
          ...CORS_HEADERS,
        },
      });
    } catch (upstreamErr) {
      if (isCacheable) {
        const staleFallback =
          memRpcCache.get(rpcCacheKey)?.body ??
          (await readRuntimeRpcCache(`stale:${rpcCacheKey}`));
        if (staleFallback) {
          metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
          return new Response(staleFallback, {
            status: 200,
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "X-Astro-Rpc-Cache": "stale",
              ...CORS_HEADERS,
            },
          });
        }
      }
      throw upstreamErr;
    }
  } catch (err) {
    console.error("[pull-api] POST /v1/rpc error:", err);
    metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
    const rawMsg = err instanceof Error ? err.message : "Onyx RPC upstream unavailable";
    const isTimeout =
      (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) ||
      /timeout|aborted/i.test(rawMsg);
    const message = isTimeout
      ? "Onyx RPC upstream timed out — retrying automatically"
      : rawMsg;
    return jsonResponse({ error: message }, 502);
  }
}

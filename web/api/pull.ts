import crypto from "node:crypto";
import { getCache, metric } from "@vercel/functions";
import {
  ConfigError,
  getOracleEnvConfig,
  getSignedPriceSnapshot,
  loadSignersFromEnv,
} from "./_lib/oracle.js";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const ALLOWED_RPC_METHODS = new Set(["status", "health", "abci_query", "block"]);
const CACHEABLE_RPC_METHODS = new Set(["status", "abci_query"]);
const MAX_RPC_BODY_BYTES = 1 << 20;
const RPC_FRESH_TTL_SEC = 5;
const RPC_STALE_TTL_SEC = 21600; // 6 hours stale-if-error fallback
const FRESH_COOLDOWN_MS = 3000;

interface CachedRpcEntry {
  body: string;
  storedAtMs: number;
}

const memRpcCache = new Map<string, CachedRpcEntry>();
const freshByIp = new Map<string, number>();

function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || "anon";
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
    // Non-fatal outside Vercel runtime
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
  const { bypassCache, throttled } = checkFreshCooldown(request, url.searchParams.get("fresh") === "1");
  const extraFreshHeaders: Record<string, string> = throttled ? { "X-Astro-Fresh": "throttled" } : {};

  try {
    const cfg = getOracleEnvConfig();

    if (route === "" || route === "health") {
      const signers = loadSignersFromEnv();
      metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
      return jsonResponse(
        {
          status: "ok",
          mode: "vercel-serverless-pull",
          chain_id: cfg.chainId,
          realm_path: cfg.realmPath,
          threshold: cfg.threshold,
          allowed_signers: signers.length,
          external_signer_urls: cfg.externalSignerUrls.length,
        },
        200,
        { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" }
      );
    }

    if (route === "v1/config") {
      const signers = loadSignersFromEnv();
      metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
      return jsonResponse(
        {
          chain_id: cfg.chainId,
          realm_path: cfg.realmPath,
          gno_rpc_url: cfg.gnoRpcUrl,
          threshold: cfg.threshold,
          allowed_signers: signers.map((s) => s.pubKeyHex),
          external_signer_urls: cfg.externalSignerUrls.length,
        },
        200,
        { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" }
      );
    }

    if (route === "v1/prices") {
      const snapshot = await getSignedPriceSnapshot({ bypassCache });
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
      const snapshot = await getSignedPriceSnapshot({ bypassCache });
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
      const snapshot = await getSignedPriceSnapshot({ bypassCache });
      const nowSec = Math.floor(Date.now() / 1000);
      const totalObs = snapshot.feeds.reduce((acc, f) => acc + f.signer_count, 0);

      const lines: string[] = [
        "# HELP astro_oracle_submissions_total Total signed observations served",
        "# TYPE astro_oracle_submissions_total counter",
        `astro_oracle_submissions_total ${totalObs}`,
        "# HELP astro_oracle_rejected_total Total rejected signer observations",
        "# TYPE astro_oracle_rejected_total counter",
        "astro_oracle_rejected_total 0",
        "# HELP astro_oracle_feed_price Latest median fixed-point price",
        "# TYPE astro_oracle_feed_price gauge",
      ];

      for (const feed of snapshot.feeds) {
        lines.push(`astro_oracle_feed_price{feed="${feed.feed_id}"} ${feed.median_price}`);
      }

      lines.push(
        "# HELP astro_oracle_feed_age_seconds Age in seconds since median observation timestamp",
        "# TYPE astro_oracle_feed_age_seconds gauge"
      );
      for (const feed of snapshot.feeds) {
        const age = Math.max(0, nowSec - feed.median_timestamp);
        lines.push(`astro_oracle_feed_age_seconds{feed="${feed.feed_id}"} ${age}`);
      }

      lines.push(
        "# HELP astro_oracle_feed_signers Active signer count in bundle",
        "# TYPE astro_oracle_feed_signers gauge"
      );
      for (const feed of snapshot.feeds) {
        lines.push(`astro_oracle_feed_signers{feed="${feed.feed_id}"} ${feed.signer_count}`);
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

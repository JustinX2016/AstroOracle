import { metric } from "@vercel/functions";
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
const MAX_RPC_BODY_BYTES = 1 << 20;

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
  const bypassCache = url.searchParams.get("fresh") === "1";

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
        { "Cache-Control": "public, s-maxage=4, stale-while-revalidate=6" }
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

    let parsed: { method?: unknown };
    try {
      parsed = JSON.parse(rawBuf.toString("utf8")) as { method?: unknown };
    } catch {
      return jsonResponse({ error: "invalid json-rpc payload" }, 400);
    }

    if (typeof parsed.method !== "string" || !ALLOWED_RPC_METHODS.has(parsed.method)) {
      return jsonResponse({ error: "disallowed json-rpc method" }, 403);
    }

    const cfg = getOracleEnvConfig();
    const upstream = await fetch(`${cfg.gnoRpcUrl}/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: rawBuf,
      signal: AbortSignal.timeout(8000),
    });

    const respText = await upstream.text();
    metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
    return new Response(respText, {
      status: upstream.status,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        ...CORS_HEADERS,
      },
    });
  } catch (err) {
    console.error("[pull-api] POST /v1/rpc error:", err);
    metric("pull_api.duration_ms", performance.now() - startedAt, { route: metricRoute });
    const message = err instanceof Error ? err.message : "Upstream RPC proxy error";
    return jsonResponse({ error: message }, 502);
  }
}

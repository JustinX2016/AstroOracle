import { metric } from "@vercel/functions";
import {
  ConfigError,
  getOracleEnvConfig,
  getSignedPriceSnapshot,
  loadSignersFromEnv,
  type PriceBundle,
  type SignedObservation,
} from "./_lib/oracle.js";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

const STREAM_INTERVAL_MS = 2000;
const STREAM_MAX_CYCLES = 12;

export interface BoltTickFrame {
  feed_id: string;
  decimals: number;
  mark_price: number;
  bid_price: number;
  ask_price: number;
  timestamp: number;
  emitted_at_ms: number;
  fetch_latency_ms: number;
  stream_seq: number;
  sources_count: number;
  threshold: number;
  signer_count: number;
  quorum_met: boolean;
  observations: SignedObservation[];
  packed_observations: string;
}

function getBoltRealmPath(): string {
  return (
    process.env.ASTRO_BOLT_REALM_PATH ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt"
  ).trim();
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

function resolveSubRoute(request: Request): string {
  const url = new URL(request.url);
  const queryRoute = url.searchParams.get("route");
  if (queryRoute !== null) {
    return queryRoute.replace(/^\/+|\/+$/g, "");
  }
  return url.pathname.replace(/^\/api\/bolt\/?/, "").replace(/^\/+|\/+$/g, "");
}

function normalizeMetricRoute(route: string): string {
  if (!route || route === "health") return "health";
  if (route === "v1/ticks") return "v1/ticks";
  if (route.startsWith("v1/ticks/")) return "v1/ticks/:feed";
  if (route === "v1/stream") return "v1/stream";
  return "other";
}

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function bundleToBoltTick(
  bundle: PriceBundle,
  emittedAtMs: number,
  fetchLatencyMs: number,
  sourcesCount: number
): BoltTickFrame {
  const halfSpread = Math.floor((bundle.median_price * 2) / 10000);
  const bidPrice = Math.max(1, bundle.median_price - halfSpread);
  const askPrice = bundle.median_price + halfSpread;
  return {
    feed_id: bundle.feed_id,
    decimals: bundle.decimals,
    mark_price: bundle.median_price,
    bid_price: bidPrice,
    ask_price: askPrice,
    timestamp: bundle.median_timestamp,
    emitted_at_ms: emittedAtMs,
    fetch_latency_ms: Math.max(1, Math.round(fetchLatencyMs)),
    stream_seq: emittedAtMs,
    sources_count: sourcesCount,
    threshold: bundle.threshold,
    signer_count: bundle.signer_count,
    quorum_met: bundle.quorum_met,
    observations: bundle.observations,
    packed_observations: bundle.packed_observations,
  };
}

function parseFeedsFilter(url: URL): Set<string> | null {
  const raw = (url.searchParams.get("feeds") || "").trim();
  if (!raw) return null;
  const set = new Set(
    raw
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean)
  );
  return set.size > 0 ? set : null;
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const route = resolveSubRoute(request);
  const metricRoute = normalizeMetricRoute(route);
  const url = new URL(request.url);
  const bypassCache = url.searchParams.get("fresh") === "1";

  try {
    const cfg = getOracleEnvConfig();
    const boltRealm = getBoltRealmPath();

    if (route === "" || route === "health") {
      const signers = loadSignersFromEnv();
      metric("bolt_stream.duration_ms", performance.now() - startedAt, { route: metricRoute });
      return jsonResponse(
        {
          status: "ok",
          mode: "vercel-bolt-stream",
          interval_ms: STREAM_INTERVAL_MS,
          chain_id: cfg.chainId,
          realm_path: cfg.realmPath,
          bolt_realm: boltRealm,
          threshold: cfg.threshold,
          allowed_signers: signers.length,
        },
        200,
        { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" }
      );
    }

    if (route === "v1/ticks") {
      const fetchStart = performance.now();
      const snapshot = await getSignedPriceSnapshot({ bypassCache });
      const latency = performance.now() - fetchStart;
      const nowMs = Date.now();
      const ticks = snapshot.feeds.map((b) =>
        bundleToBoltTick(b, nowMs, latency, snapshot.sources_used[b.feed_id]?.length ?? 0)
      );
      metric("bolt_stream.tick_emitted", 1, { mode: "http", outcome: "success" });
      metric("bolt_stream.duration_ms", performance.now() - startedAt, { route: metricRoute });
      return jsonResponse(
        {
          chain_id: snapshot.chain_id,
          realm_path: snapshot.realm_path,
          bolt_realm: boltRealm,
          interval_ms: STREAM_INTERVAL_MS,
          ticks,
        },
        200,
        { "Cache-Control": "public, s-maxage=2, stale-while-revalidate=4" }
      );
    }

    if (route.startsWith("v1/ticks/")) {
      const feedID = safeDecodeURIComponent(route.slice("v1/ticks/".length)).trim();
      if (!feedID) {
        return jsonResponse({ error: "missing feed_id" }, 400);
      }
      const fetchStart = performance.now();
      const snapshot = await getSignedPriceSnapshot({ bypassCache });
      const latency = performance.now() - fetchStart;
      const bundle = snapshot.feeds.find((f) => f.feed_id.toUpperCase() === feedID.toUpperCase());
      if (!bundle) {
        metric("bolt_stream.tick_emitted", 1, { mode: "http", outcome: "error" });
        metric("bolt_stream.duration_ms", performance.now() - startedAt, { route: metricRoute });
        return jsonResponse({ error: `tick not available for ${feedID}` }, 404);
      }
      const tick = bundleToBoltTick(
        bundle,
        Date.now(),
        latency,
        snapshot.sources_used[bundle.feed_id]?.length ?? 0
      );
      metric("bolt_stream.tick_emitted", 1, { mode: "http", outcome: "success" });
      metric("bolt_stream.duration_ms", performance.now() - startedAt, { route: metricRoute });
      return jsonResponse(tick, 200, {
        "Cache-Control": "public, s-maxage=2, stale-while-revalidate=4",
      });
    }

    if (route === "v1/stream") {
      // Ensure signers are configured before opening stream
      loadSignersFromEnv();
      const filter = parseFeedsFilter(url);
      const encoder = new TextEncoder();

      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          controller.enqueue(encoder.encode("retry: 1500\n\n"));

          for (let cycle = 0; cycle < STREAM_MAX_CYCLES; cycle++) {
            if (request.signal.aborted) break;

            const t0 = performance.now();
            try {
              const snapshot = await getSignedPriceSnapshot({ bypassCache: cycle > 0 });
              const latency = performance.now() - t0;
              const nowMs = Date.now();

              for (const b of snapshot.feeds) {
                if (filter && !filter.has(b.feed_id.toUpperCase())) continue;
                const tick = bundleToBoltTick(
                  b,
                  nowMs,
                  latency,
                  snapshot.sources_used[b.feed_id]?.length ?? 0
                );
                controller.enqueue(
                  encoder.encode(`event: tick\ndata: ${JSON.stringify(tick)}\n\n`)
                );
              }
              metric("bolt_stream.tick_emitted", 1, { mode: "sse", outcome: "success" });
            } catch (err) {
              const msg = err instanceof Error ? err.message : "stream tick error";
              controller.enqueue(
                encoder.encode(`event: error\ndata: ${JSON.stringify({ error: msg })}\n\n`)
              );
              metric("bolt_stream.tick_emitted", 1, { mode: "sse", outcome: "error" });
            }

            if (cycle < STREAM_MAX_CYCLES - 1 && !request.signal.aborted) {
              await new Promise<void>((resolve) => {
                const timer = setTimeout(resolve, STREAM_INTERVAL_MS);
                request.signal.addEventListener(
                  "abort",
                  () => {
                    clearTimeout(timer);
                    resolve();
                  },
                  { once: true }
                );
              });
            }
          }

          controller.close();
        },
      });

      metric("bolt_stream.duration_ms", performance.now() - startedAt, { route: metricRoute });
      return new Response(stream, {
        status: 200,
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          ...CORS_HEADERS,
        },
      });
    }

    metric("bolt_stream.duration_ms", performance.now() - startedAt, { route: metricRoute });
    return jsonResponse({ error: `unknown bolt route: /${route}` }, 404);
  } catch (err) {
    console.error("[bolt-api] error:", err);
    metric("bolt_stream.tick_emitted", 1, { mode: "http", outcome: "error" });
    metric("bolt_stream.duration_ms", performance.now() - startedAt, { route: metricRoute });
    const status = err instanceof ConfigError ? 503 : 502;
    const message = err instanceof Error ? err.message : "Bolt stream internal error";
    return jsonResponse({ error: message }, status);
  }
}

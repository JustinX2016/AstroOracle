import http from "node:http";
import * as pullApi from "../api/pull.ts";
import * as boltApi from "../api/bolt.ts";
import * as porApi from "../api/por.ts";
import * as vrfApi from "../api/vrf.ts";
import * as functionsApi from "../api/functions.ts";
import * as statusApi from "../api/status.ts";

const HOST = (process.env.HOST || "127.0.0.1").trim();
const PORT = Number.parseInt((process.env.PORT || "8791").trim(), 10) || 8791;
const MAX_BODY_BYTES = 1_048_576;

function sendJson(res, status, obj) {
  const payload = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload, "utf8"),
  });
  res.end(payload);
}

function buildSafeUrl(rawUrl, hostHeader) {
  const rawHost = typeof hostHeader === "string" ? hostHeader.trim() : "";
  const safeHost = /^[a-zA-Z0-9.-]+(?::\d+)?$/.test(rawHost) ? rawHost : `127.0.0.1:${PORT}`;
  const pathPart = typeof rawUrl === "string" && rawUrl.startsWith("/") ? rawUrl : "/";
  return new URL(pathPart, `http://${safeHost}`);
}

function readRequestBody(req, limitBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on("data", (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > limitBytes) {
        settled = true;
        const err = new Error("Payload Too Large");
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function resolveRouteModule(pathname) {
  if (pathname === "/api/pull" || pathname.startsWith("/api/pull/")) return pullApi;
  if (pathname === "/api/bolt" || pathname.startsWith("/api/bolt/")) return boltApi;
  if (pathname === "/api/por" || pathname.startsWith("/api/por/")) return porApi;
  if (pathname === "/api/vrf" || pathname.startsWith("/api/vrf/")) return vrfApi;
  if (pathname === "/api/functions" || pathname.startsWith("/api/functions/")) return functionsApi;
  if (pathname === "/api/status" || pathname.startsWith("/api/status/")) return statusApi;
  return null;
}

const server = http.createServer(async (req, res) => {
  const ac = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) {
      ac.abort();
    }
  });

  try {
    const urlObj = buildSafeUrl(req.url, req.headers.host);
    const method = (req.method || "GET").toUpperCase();

    if (method === "GET" && urlObj.pathname === "/healthz") {
      sendJson(res, 200, { status: "ok" });
      return;
    }

    const mod = resolveRouteModule(urlObj.pathname);
    if (!mod) {
      sendJson(res, 404, { error: "not found" });
      return;
    }

    const handler = mod[method];
    if (typeof handler !== "function") {
      sendJson(res, 405, { error: "method not allowed" });
      return;
    }

    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) {
        for (const item of v) headers.append(k, item);
      } else {
        headers.set(k, v);
      }
    }
    if (!headers.has("x-real-ip") && req.socket?.remoteAddress) {
      headers.set("x-real-ip", req.socket.remoteAddress);
    }

    let bodyBuf;
    if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
      try {
        bodyBuf = await readRequestBody(req, MAX_BODY_BYTES);
      } catch (err) {
        if (err && typeof err === "object" && err.statusCode === 413) {
          sendJson(res, 413, { error: "payload too large" });
          return;
        }
        sendJson(res, 400, { error: "failed to read request body" });
        return;
      }
    }

    const webReq = new Request(urlObj.toString(), {
      method,
      headers,
      signal: ac.signal,
      ...(bodyBuf !== undefined && bodyBuf.length > 0 ? { body: bodyBuf } : {}),
    });

    const webRes = await handler(webReq);
    const outHeaders = {};
    webRes.headers.forEach((val, key) => {
      outHeaders[key] = val;
    });
    const contentType = (webRes.headers.get("content-type") || "").toLowerCase();
    if (contentType.includes("text/event-stream")) {
      outHeaders["x-accel-buffering"] = "no";
    }

    res.writeHead(webRes.status, outHeaders);

    if (!webRes.body || method === "HEAD") {
      res.end();
      return;
    }

    const reader = webRes.body.getReader();
    try {
      while (!ac.signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          if (!res.write(value)) {
            await new Promise((resolve) => res.once("drain", resolve));
          }
        }
      }
    } catch {
      // Client disconnected or stream aborted cleanly.
    } finally {
      try {
        await reader.cancel();
      } catch {
        // ignore reader cleanup error
      }
      if (!res.writableEnded) {
        res.end();
      }
    }
  } catch (err) {
    console.error("[astrooracle-api] request error:", err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: "internal server error" });
    } else if (!res.writableEnded) {
      res.end();
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[astrooracle-api] listening on http://${HOST}:${PORT}`);
});

function shutdown(signal) {
  console.log(`[astrooracle-api] received ${signal}, closing...`);
  const forceTimer = setTimeout(() => process.exit(0), 5000);
  forceTimer.unref();
  server.close(() => {
    clearTimeout(forceTimer);
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

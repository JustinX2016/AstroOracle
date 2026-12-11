import crypto from "node:crypto";
import net from "node:net";
import { metric } from "@vercel/functions";
import {
  ConfigError,
  getOracleEnvConfig,
  loadSignersFromEnv,
  loadSignersFromHexString,
  normalizeHex,
  type SignerKey,
} from "./_lib/oracle.js";

const FUNC_DOMAIN_V1 = "ASTRO_FUNC_V1";
const SPKI_ED25519_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

const DEFAULT_ALLOWED_HOSTS = [
  "api.exchange.coinbase.com",
  "api.kraken.com",
  "api.frankfurter.app",
  "api.github.com",
  "api.open-meteo.com",
  "www.astroteam.site",
];

const MAX_EXEC_BODY_BYTES = 16 * 1024;
const MAX_VERIFY_BODY_BYTES = 32 * 1024;
const MAX_UPSTREAM_JSON_BYTES = 128 * 1024;
const RATE_WINDOW_MS = 10_000;
const RATE_MAX_REQ = 30;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export interface FunctionPresetItem {
  id: string;
  label: string;
  description: string;
  url: string;
  json_path: string;
  value_type: "STRING" | "UINT64" | "INT64" | "BOOL";
}

const FUNCTION_PRESETS: FunctionPresetItem[] = [
  {
    id: "coinbase-btc",
    label: "Coinbase BTC Spot",
    description: "Public Coinbase BTC-USD ticker price via JSONPath $.price",
    url: "https://api.exchange.coinbase.com/products/BTC-USD/ticker",
    json_path: "$.price",
    value_type: "STRING",
  },
  {
    id: "kraken-eth",
    label: "Kraken ETH Last",
    description: "Kraken ETH/USD ticker last trade price via $.result.XETHZUSD.c[0]",
    url: "https://api.kraken.com/0/public/Ticker?pair=ETHUSD",
    json_path: "$.result.XETHZUSD.c[0]",
    value_type: "STRING",
  },
  {
    id: "frankfurter-eurusd",
    label: "ECB EUR/USD FX",
    description: "European Central Bank FX reference rate via Frankfurter",
    url: "https://api.frankfurter.app/latest?from=EUR&to=USD",
    json_path: "$.rates.USD",
    value_type: "STRING",
  },
  {
    id: "github-astro",
    label: "GitHub Repo Stars",
    description: "AstroOracle GitHub repository stars count as UINT64",
    url: "https://api.github.com/repos/JustinX2016/AstroOracle",
    json_path: "$.stargazers_count",
    value_type: "UINT64",
  },
  {
    id: "openmeteo-sg",
    label: "Singapore Temp (C)",
    description: "Open-Meteo live temperature telemetry for ap-southeast-1",
    url: "https://api.open-meteo.com/v1/forecast?latitude=1.3521&longitude=103.8198&current=temperature_2m",
    json_path: "$.current.temperature_2m",
    value_type: "STRING",
  },
  {
    id: "astroteam-health",
    label: "AstroTeam Pull Health",
    description: "Verify live Pull-API health status on www.astroteam.site",
    url: "https://www.astroteam.site/api/pull/health",
    json_path: "$.status",
    value_type: "STRING",
  },
];

const rateByIp = new Map<string, { windowStartMs: number; count: number }>();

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
  return url.pathname.replace(/^\/api\/functions\/?/, "").replace(/^\/+|\/+$/g, "");
}

function loadFuncSigners(): { signers: SignerKey[]; isolated: boolean } {
  const iso = (process.env.ASTRO_FUNCTIONS_SIGNER_SEEDS_HEX || "").trim();
  if (iso) {
    return {
      signers: loadSignersFromHexString(iso, "ASTRO_FUNCTIONS_SIGNER_SEEDS_HEX"),
      isolated: true,
    };
  }
  return { signers: loadSignersFromEnv(), isolated: false };
}

function getFunctionsRealmPath(): string {
  return (
    process.env.ASTRO_FUNCTIONS_REALM_PATH ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/functions"
  ).trim();
}

function getAllowedHostsSet(): Set<string> {
  const extra = (process.env.ASTRO_FUNCTIONS_ALLOWED_HOSTS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[a-z0-9.-]+$/.test(s) && net.isIP(s) === 0);
  return new Set([...DEFAULT_ALLOWED_HOSTS, ...extra]);
}

function validateAllowedHttpsUrl(rawUrl: unknown, allowedHosts: Set<string>): {
  ok: true;
  url: string;
} | {
  ok: false;
  status: number;
  error: string;
} {
  if (typeof rawUrl !== "string") {
    return { ok: false, status: 400, error: "url must be a string" };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length <= "https://".length || trimmed.length > 256) {
    return { ok: false, status: 400, error: "url length must be 9..256 chars" };
  }
  if (/[\s\x00-\x1f\x7f]/.test(trimmed)) {
    return { ok: false, status: 400, error: "url must not contain whitespace or control chars" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, status: 400, error: "invalid url syntax" };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, status: 400, error: "only https:// URLs are permitted" };
  }
  if (parsed.username !== "" || parsed.password !== "") {
    return { ok: false, status: 400, error: "URL credentials are not permitted" };
  }
  if (parsed.port !== "" && parsed.port !== "443") {
    return { ok: false, status: 403, error: "custom non-443 ports are blocked by SSRF policy" };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    net.isIP(host) !== 0 ||
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return { ok: false, status: 403, error: `blocked private/IP host: ${host}` };
  }
  if (!allowedHosts.has(host)) {
    return { ok: false, status: 403, error: `host '${host}' is not in ASTRO_FUNCTIONS_ALLOWED_HOSTS` };
  }

  return { ok: true, url: trimmed };
}

function extractJsonPath(root: unknown, rawPath: unknown): string {
  if (typeof rawPath !== "string") {
    throw new Error("json_path must be a string");
  }
  const pathStr = rawPath.trim();
  if (pathStr.length === 0 || pathStr.length > 128) {
    throw new Error("json_path must be 1..128 chars");
  }
  if (/[\x00-\x1f\x7f]/.test(pathStr)) {
    throw new Error("json_path contains invalid control chars");
  }

  let normalized = pathStr;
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
      throw new Error(`JSONPath segment '${seg}' not reachable on non-object`);
    }
    if (Array.isArray(cur)) {
      if (!/^\d+$/.test(seg)) {
        throw new Error(`expected numeric array index for '${seg}'`);
      }
      const idx = Number.parseInt(seg, 10);
      if (idx < 0 || idx >= cur.length) {
        throw new Error(`array index ${idx} out of range`);
      }
      cur = cur[idx];
    } else {
      const rec = cur as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(rec, seg)) {
        throw new Error(`property '${seg}' not found`);
      }
      cur = rec[seg];
    }
  }

  if (typeof cur === "string" || typeof cur === "number" || typeof cur === "boolean") {
    const out = String(cur);
    if (Buffer.byteLength(out, "utf8") > 256) {
      throw new Error("extracted result exceeds 256 bytes");
    }
    return out;
  }
  throw new Error("JSONPath leaf must resolve to string, number, or boolean");
}

function validateValueType(raw: unknown, value: string): "STRING" | "UINT64" | "INT64" | "BOOL" {
  const vt = typeof raw === "string" ? raw.trim().toUpperCase() : "STRING";
  if (vt !== "STRING" && vt !== "UINT64" && vt !== "INT64" && vt !== "BOOL") {
    throw new Error("value_type must be STRING, UINT64, INT64, or BOOL");
  }
  if (vt === "UINT64") {
    if (!/^\d+$/.test(value) || BigInt(value) > 18446744073709551615n) {
      throw new Error(`result '${value}' is not a valid UINT64`);
    }
  } else if (vt === "INT64") {
    if (!/^-?\d+$/.test(value)) {
      throw new Error(`result '${value}' is not a valid INT64`);
    }
    const n = BigInt(value);
    if (n < -9223372036854775808n || n > 9223372036854775807n) {
      throw new Error(`result '${value}' overflows INT64`);
    }
  } else if (vt === "BOOL") {
    if (value !== "true" && value !== "false") {
      throw new Error(`result '${value}' must be 'true' or 'false' for BOOL`);
    }
  }
  return vt;
}

function appendLenPrefixed(str: string): Buffer {
  const b = Buffer.from(str, "utf8");
  if (b.length > 0xffff) {
    throw new Error("String exceeds uint16 length prefix");
  }
  const len = Buffer.allocUnsafe(2);
  len.writeUInt16BE(b.length, 0);
  return Buffer.concat([len, b]);
}

export function encodeFuncPayload(
  chainID: string,
  realmPath: string,
  requestID: bigint,
  url: string,
  jsonPath: string,
  valueType: string,
  httpStatus: number,
  resultValue: string,
  timestamp: bigint
): Buffer {
  const idBuf = Buffer.allocUnsafe(8);
  idBuf.writeBigUInt64BE(requestID, 0);
  const statusBuf = Buffer.allocUnsafe(2);
  statusBuf.writeUInt16BE(httpStatus & 0xffff, 0);
  const tsBuf = Buffer.allocUnsafe(8);
  tsBuf.writeBigInt64BE(timestamp, 0);

  return Buffer.concat([
    Buffer.from(FUNC_DOMAIN_V1, "ascii"),
    appendLenPrefixed(chainID),
    appendLenPrefixed(realmPath),
    idBuf,
    appendLenPrefixed(url),
    appendLenPrefixed(jsonPath),
    appendLenPrefixed(valueType),
    statusBuf,
    appendLenPrefixed(resultValue),
    tsBuf,
  ]);
}

async function readBoundedResponseBytes(resp: Response, limit: number): Promise<string> {
  if (!resp.body) {
    return "";
  }
  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new Error(`upstream response exceeded ${limit} byte cap`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
}

function parseNonNegBigInt(raw: unknown, defVal: bigint, name: string): bigint {
  if (raw === undefined || raw === null || raw === "") return defVal;
  if (typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0) return BigInt(raw);
  if (typeof raw === "string" && /^\d{1,20}$/.test(raw.trim())) return BigInt(raw.trim());
  throw new Error(`${name} must be a non-negative integer`);
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const route = resolveSubRoute(request);

  try {
    const cfg = getOracleEnvConfig();
    const functionsRealm = getFunctionsRealmPath();
    const { signers, isolated } = loadFuncSigners();
    const allowedHosts = Array.from(getAllowedHostsSet()).sort();

    if (route === "" || route === "health") {
      metric("functions_api.duration_ms", performance.now() - startedAt, { route: "health" });
      return jsonResponse(
        {
          status: "ok",
          mode: "astro-functions-attestor",
          domain: FUNC_DOMAIN_V1,
          isolated_keys: isolated,
          chain_id: cfg.chainId,
          realm_path: cfg.realmPath,
          functions_realm: functionsRealm,
          threshold: cfg.threshold,
          allowed_signers: signers.length,
          allowed_hosts: allowedHosts,
        },
        200,
        { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" }
      );
    }

    if (route === "v1/presets") {
      metric("functions_api.duration_ms", performance.now() - startedAt, { route: "v1/presets" });
      return jsonResponse(
        {
          presets: FUNCTION_PRESETS,
          allowed_hosts: allowedHosts,
        },
        200,
        { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" }
      );
    }

    return jsonResponse({ error: `unknown route: /${route}` }, 404);
  } catch (err) {
    const status = err instanceof ConfigError ? 503 : 500;
    return jsonResponse({ error: err instanceof Error ? err.message : "Functions error" }, status);
  }
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const route = resolveSubRoute(request);

  if (!checkRateLimit(request)) {
    return jsonResponse({ error: "rate limit exceeded" }, 429);
  }

  try {
    const cfg = getOracleEnvConfig();
    const { signers } = loadFuncSigners();
    const allowedHosts = getAllowedHostsSet();

    if (route === "v1/execute") {
      const rawBuf = Buffer.from(await request.arrayBuffer());
      if (rawBuf.byteLength === 0 || rawBuf.byteLength > MAX_EXEC_BODY_BYTES) {
        return jsonResponse({ error: "invalid request body size" }, 400);
      }
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(rawBuf.toString("utf8")) as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: "invalid json payload" }, 400);
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return jsonResponse({ error: "json object expected" }, 400);
      }

      const urlCheck = validateAllowedHttpsUrl(body.url, allowedHosts);
      if (!urlCheck.ok) {
        return jsonResponse({ error: urlCheck.error }, urlCheck.status);
      }

      let requestID: bigint;
      let expectedType: "STRING" | "UINT64" | "INT64" | "BOOL";
      const functionsRealm =
        typeof body.functions_realm === "string" && body.functions_realm.trim()
          ? body.functions_realm.trim()
          : getFunctionsRealmPath();
      try {
        requestID = parseNonNegBigInt(body.request_id, 1n, "request_id");
        const vtRaw = typeof body.value_type === "string" ? body.value_type.trim().toUpperCase() : "STRING";
        if (vtRaw !== "STRING" && vtRaw !== "UINT64" && vtRaw !== "INT64" && vtRaw !== "BOOL") {
          throw new Error("value_type must be STRING, UINT64, INT64, or BOOL");
        }
        expectedType = vtRaw;
        if (typeof body.json_path !== "string" || !body.json_path.trim() || body.json_path.trim().length > 128) {
          throw new Error("json_path must be 1..128 chars");
        }
      } catch (err) {
        return jsonResponse({ error: err instanceof Error ? err.message : "invalid parameters" }, 400);
      }

      const fetchStart = performance.now();
      let upstreamResp: Response;
      try {
        upstreamResp = await fetch(urlCheck.url, {
          method: "GET",
          redirect: "error",
          headers: {
            Accept: "application/json",
            "User-Agent": "AstroFunctions-Attestor/1.0",
          },
          signal: AbortSignal.timeout(4500),
        });
      } catch (err) {
        return jsonResponse(
          { error: `upstream HTTPS fetch failed: ${err instanceof Error ? err.message : String(err)}` },
          502
        );
      }
      const latencyMs = Math.max(1, Math.round(performance.now() - fetchStart));
      const httpStatus = upstreamResp.status;

      let resultValue = "";
      try {
        const text = await readBoundedResponseBytes(upstreamResp, MAX_UPSTREAM_JSON_BYTES);
        if (httpStatus < 200 || httpStatus >= 300) {
          return jsonResponse({ error: `upstream API returned HTTP ${httpStatus}` }, 502);
        }
        const parsedJson = JSON.parse(text) as unknown;
        const extracted = extractJsonPath(parsedJson, body.json_path);
        validateValueType(expectedType, extracted);
        resultValue = extracted;
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : "JSON parse or JSONPath extraction failed" },
          422
        );
      }

      const jsonPathClean = String(body.json_path).trim();
      const tsSec = Math.floor(Date.now() / 1000);
      const payload = encodeFuncPayload(
        cfg.chainId,
        functionsRealm,
        requestID,
        urlCheck.url,
        jsonPathClean,
        expectedType,
        httpStatus,
        resultValue,
        BigInt(tsSec)
      );
      const digest = crypto.createHash("sha256").update(payload).digest();

      const attestations = signers
        .map((s) => ({
          timestamp: tsSec,
          pub_key_hex: s.pubKeyHex,
          signature_hex: crypto.sign(null, digest, s.privateKey).toString("hex").toLowerCase(),
        }))
        .sort((a, b) => (a.pub_key_hex < b.pub_key_hex ? -1 : a.pub_key_hex > b.pub_key_hex ? 1 : 0));

      const packedAttestations = attestations
        .map((a) => `${a.timestamp},${a.pub_key_hex},${a.signature_hex}`)
        .join(";");

      metric("functions_api.duration_ms", performance.now() - startedAt, { route: "v1/execute" });
      return jsonResponse({
        domain: FUNC_DOMAIN_V1,
        chain_id: cfg.chainId,
        functions_realm: functionsRealm,
        request_id: requestID.toString(),
        url: urlCheck.url,
        json_path: jsonPathClean,
        value_type: expectedType,
        http_status: httpStatus,
        result_value: resultValue,
        timestamp: tsSec,
        digest_hex: digest.toString("hex"),
        latency_ms: latencyMs,
        threshold: cfg.threshold,
        signer_count: attestations.length,
        quorum_met: attestations.length >= cfg.threshold,
        attestations,
        packed_attestations: packedAttestations,
      });
    }

    if (route === "v1/verify") {
      const rawBuf = Buffer.from(await request.arrayBuffer());
      if (rawBuf.byteLength === 0 || rawBuf.byteLength > MAX_VERIFY_BODY_BYTES) {
        return jsonResponse({ error: "invalid verify body size" }, 400);
      }
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(rawBuf.toString("utf8")) as Record<string, unknown>;
      } catch {
        return jsonResponse({ error: "invalid json payload" }, 400);
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return jsonResponse({ error: "json object expected" }, 400);
      }

      const chainID =
        typeof body.chain_id === "string" && body.chain_id.trim()
          ? body.chain_id.trim()
          : cfg.chainId;
      const functionsRealm =
        typeof body.functions_realm === "string" && body.functions_realm.trim()
          ? body.functions_realm.trim()
          : getFunctionsRealmPath();

      let requestID: bigint;
      let httpStatus: number;
      let valueType: string;
      const urlClean = typeof body.url === "string" ? body.url.trim() : "";
      const jsonPathClean = typeof body.json_path === "string" ? body.json_path.trim() : "";
      const resultValue = typeof body.result_value === "string" ? body.result_value : "";
      const packed = typeof body.packed_attestations === "string" ? body.packed_attestations.trim() : "";
      try {
        requestID = parseNonNegBigInt(body.request_id, 1n, "request_id");
        httpStatus =
          typeof body.http_status === "number"
            ? body.http_status
            : Number.parseInt(String(body.http_status ?? "200"), 10);
        if (!Number.isInteger(httpStatus) || httpStatus < 100 || httpStatus > 599) {
          throw new Error("http_status must be 100..599");
        }
        valueType = validateValueType(body.value_type, resultValue);
      } catch (err) {
        return jsonResponse({ valid: false, error: err instanceof Error ? err.message : "invalid parameters" }, 400);
      }
      if (!urlClean || !jsonPathClean || !packed) {
        return jsonResponse({ valid: false, error: "url, json_path, and packed_attestations are required" }, 400);
      }

      const entries = packed.split(";").map((s) => s.trim()).filter(Boolean);
      if (entries.length === 0 || entries.length > 64) {
        return jsonResponse({ valid: false, error: "invalid packed_attestations entry count" }, 400);
      }

      const committeeSet = new Set(signers.map((s) => s.pubKeyHex));
      const seen = new Set<string>();
      const verifiedSigners: string[] = [];
      let authorizedCount = 0;
      let minTs = Number.MAX_SAFE_INTEGER;
      let maxTs = 0;

      for (const entry of entries) {
        const parts = entry.split(",");
        if (parts.length !== 3) {
          return jsonResponse({ valid: false, error: "malformed attestation entry" }, 400);
        }
        const tsNum = Number.parseInt(parts[0].trim(), 10);
        if (!Number.isSafeInteger(tsNum) || tsNum <= 0) {
          return jsonResponse({ valid: false, error: "invalid attestation timestamp" }, 400);
        }
        const pubHex = normalizeHex(parts[1]);
        const sigHex = normalizeHex(parts[2]);
        if (!/^[0-9a-f]{64}$/.test(pubHex) || !/^[0-9a-f]{128}$/.test(sigHex)) {
          return jsonResponse({ valid: false, error: "invalid pubkey or signature hex" }, 400);
        }
        if (seen.has(pubHex)) {
          return jsonResponse({ valid: false, error: `duplicate signer ${pubHex}` }, 400);
        }
        const sigBuf = Buffer.from(sigHex, "hex");
        if ((sigBuf[63] & 0xe0) !== 0) {
          return jsonResponse({ valid: false, error: "non-canonical Ed25519 signature" }, 400);
        }

        const payload = encodeFuncPayload(
          chainID,
          functionsRealm,
          requestID,
          urlClean,
          jsonPathClean,
          valueType,
          httpStatus,
          resultValue,
          BigInt(tsNum)
        );
        const digest = crypto.createHash("sha256").update(payload).digest();
        try {
          const spki = Buffer.concat([SPKI_ED25519_PREFIX, Buffer.from(pubHex, "hex")]);
          const keyObj = crypto.createPublicKey({ key: spki, format: "der", type: "spki" });
          if (!crypto.verify(null, digest, keyObj, sigBuf)) {
            return jsonResponse({ valid: false, error: `invalid signature for ${pubHex}` }, 400);
          }
        } catch {
          return jsonResponse({ valid: false, error: `signature verify failed for ${pubHex}` }, 400);
        }

        seen.add(pubHex);
        verifiedSigners.push(pubHex);
        if (committeeSet.has(pubHex)) authorizedCount += 1;
        if (tsNum < minTs) minTs = tsNum;
        if (tsNum > maxTs) maxTs = tsNum;
      }

      const spreadSec = maxTs - minTs;
      const spreadOk = spreadSec <= 60;
      const valid = spreadOk && authorizedCount >= cfg.threshold;

      metric("functions_api.duration_ms", performance.now() - startedAt, { route: "v1/verify" });
      return jsonResponse({
        valid,
        quorum_met: authorizedCount >= cfg.threshold,
        spread_sec: spreadSec,
        verified_count: verifiedSigners.length,
        authorized_count: authorizedCount,
        threshold: cfg.threshold,
        signers: verifiedSigners.sort(),
        ...(valid
          ? {}
          : {
              reason: !spreadOk
                ? `timestamp spread ${spreadSec}s exceeded 60s`
                : `authorized signer count ${authorizedCount} < threshold ${cfg.threshold}`,
            }),
      });
    }

    return jsonResponse({ error: `method not allowed for /${route}` }, 405);
  } catch (err) {
    const status = err instanceof ConfigError ? 503 : 500;
    return jsonResponse({ error: err instanceof Error ? err.message : "Functions error" }, status);
  }
}

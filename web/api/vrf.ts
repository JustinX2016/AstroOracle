import crypto from "node:crypto";
import { metric } from "@vercel/functions";
import {
  ConfigError,
  getOracleEnvConfig,
  loadSignersFromEnv,
  loadSignersFromHexString,
  normalizeHex,
  type SignerKey,
} from "./_lib/oracle.js";

const VRF_DOMAIN_V1 = "ASTRO_VRF_V1";
const VRF_OUT_DOMAIN_V1 = "ASTRO_VRF_OUT_V1";
const SPKI_ED25519_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

const MAX_PROVE_BODY_BYTES = 16 * 1024;
const MAX_VERIFY_BODY_BYTES = 32 * 1024;
const RATE_WINDOW_MS = 10_000;
const RATE_MAX_REQ = 60;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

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
  return url.pathname.replace(/^\/api\/vrf\/?/, "").replace(/^\/+|\/+$/g, "");
}

function loadVrfSigners(): { signers: SignerKey[]; isolated: boolean } {
  const iso = (process.env.ASTRO_VRF_SIGNER_SEEDS_HEX || "").trim();
  if (iso) {
    return {
      signers: loadSignersFromHexString(iso, "ASTRO_VRF_SIGNER_SEEDS_HEX"),
      isolated: true,
    };
  }
  return { signers: loadSignersFromEnv(), isolated: false };
}

function getVrfRealmPath(): string {
  return (
    process.env.ASTRO_VRF_REALM_PATH ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/vrf"
  ).trim();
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

function u64BE(val: bigint): Buffer {
  const b = Buffer.allocUnsafe(8);
  b.writeBigUInt64BE(val, 0);
  return b;
}

export function encodeVrfPayload(
  chainID: string,
  realmPath: string,
  requestID: bigint,
  seed: string,
  requester: string,
  requestHeight: bigint,
  numWords: number
): Buffer {
  return Buffer.concat([
    Buffer.from(VRF_DOMAIN_V1, "ascii"),
    appendLenPrefixed(chainID),
    appendLenPrefixed(realmPath),
    u64BE(requestID),
    appendLenPrefixed(seed),
    appendLenPrefixed(requester),
    u64BE(requestHeight),
    Buffer.from([numWords & 0xff]),
  ]);
}

export function deriveVrfOutput(
  requestID: bigint,
  requestHeight: bigint,
  seed: string,
  sortedEntries: Array<{ pubBuf: Buffer; sigBuf: Buffer }>
): { outputHex: string; words: string[] } {
  const outBuf = Buffer.concat([
    Buffer.from(VRF_OUT_DOMAIN_V1, "ascii"),
    u64BE(requestID),
    u64BE(requestHeight),
    appendLenPrefixed(seed),
    ...sortedEntries.flatMap((e) => [e.pubBuf, e.sigBuf]),
  ]);
  const outHash = crypto.createHash("sha256").update(outBuf).digest();
  return {
    outputHex: outHash.toString("hex"),
    words: [],
  };
}

function deriveWordsFromHash(outHashHex: string, numWords: number): string[] {
  const outHash = Buffer.from(outHashHex, "hex");
  const words: string[] = [];
  for (let i = 0; i < numWords; i++) {
    const wordHash = crypto
      .createHash("sha256")
      .update(Buffer.concat([outHash, Buffer.from([i & 0xff])]))
      .digest();
    words.push(wordHash.readBigUInt64BE(0).toString());
  }
  return words;
}

function validateSeed(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new Error("seed must be a string");
  }
  const seedBytes = Buffer.byteLength(raw, "utf8");
  if (seedBytes === 0 || seedBytes > 128) {
    throw new Error("seed must be 1..128 bytes");
  }
  for (let i = 0; i < raw.length; i++) {
    const c = raw.charCodeAt(i);
    if (c < 0x20 || c === 0x7f || c === 0x2c || c === 0x3b) {
      throw new Error("seed contains disallowed control or delimiter chars (, ;)");
    }
  }
  return raw;
}

function parseNonNegBigInt(raw: unknown, defVal: bigint, fieldName: string): bigint {
  if (raw === undefined || raw === null || raw === "") return defVal;
  if (typeof raw === "number") {
    if (!Number.isSafeInteger(raw) || raw < 0) {
      throw new Error(`${fieldName} must be a non-negative integer`);
    }
    return BigInt(raw);
  }
  if (typeof raw === "string" && /^\d{1,20}$/.test(raw.trim())) {
    const parsed = BigInt(raw.trim());
    if (parsed >= 0n) return parsed;
  }
  throw new Error(`${fieldName} must be a non-negative integer`);
}

function parseNumWords(raw: unknown): number {
  if (raw === undefined || raw === null || raw === "") return 3;
  const n = typeof raw === "number" ? raw : Number.parseInt(String(raw), 10);
  if (!Number.isInteger(n) || n < 1 || n > 8) {
    throw new Error("num_words must be an integer between 1 and 8");
  }
  return n;
}

function validateRequester(raw: unknown): string {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return "g1000000000000000000000000000000000000000";
  }
  const s = String(raw).trim();
  if (s.length > 64 || /[\s\x00-\x1f\x7f]/.test(s)) {
    throw new Error("requester address invalid");
  }
  return s;
}

export function OPTIONS(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

function handleProveParams(params: {
  request_id?: unknown;
  seed?: unknown;
  requester?: unknown;
  request_height?: unknown;
  num_words?: unknown;
}): Response {
  const cfg = getOracleEnvConfig();
  const vrfRealm = getVrfRealmPath();
  const { signers } = loadVrfSigners();

  let requestID: bigint;
  let seed: string;
  let requester: string;
  let requestHeight: bigint;
  let numWords: number;
  try {
    requestID = parseNonNegBigInt(params.request_id, 1n, "request_id");
    seed = validateSeed(params.seed);
    requester = validateRequester(params.requester);
    requestHeight = parseNonNegBigInt(params.request_height, 1n, "request_height");
    numWords = parseNumWords(params.num_words);
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : "invalid parameters" }, 400);
  }

  const payload = encodeVrfPayload(
    cfg.chainId,
    vrfRealm,
    requestID,
    seed,
    requester,
    requestHeight,
    numWords
  );
  const digest = crypto.createHash("sha256").update(payload).digest();

  const signed = signers
    .map((s) => {
      const sigBuf = crypto.sign(null, digest, s.privateKey);
      return {
        pubKeyHex: s.pubKeyHex,
        pubBuf: Buffer.from(s.pubKeyHex, "hex"),
        sigBuf,
        sigHex: sigBuf.toString("hex").toLowerCase(),
      };
    })
    .sort((a, b) => (a.pubKeyHex < b.pubKeyHex ? -1 : a.pubKeyHex > b.pubKeyHex ? 1 : 0));

  const { outputHex } = deriveVrfOutput(requestID, requestHeight, seed, signed);
  const words = deriveWordsFromHash(outputHex, numWords);
  const packedProofs = signed.map((e) => `${e.pubKeyHex},${e.sigHex}`).join(";");

  return jsonResponse({
    domain: VRF_DOMAIN_V1,
    scheme: "deterministic-ed25519-m-of-n",
    chain_id: cfg.chainId,
    vrf_realm: vrfRealm,
    request_id: requestID.toString(),
    seed,
    requester,
    request_height: requestHeight.toString(),
    num_words: numWords,
    input_digest_hex: digest.toString("hex"),
    output_hex: outputHex,
    words,
    threshold: cfg.threshold,
    signer_count: signed.length,
    quorum_met: signed.length >= cfg.threshold,
    proofs: signed.map((e) => ({
      pub_key_hex: e.pubKeyHex,
      signature_hex: e.sigHex,
    })),
    packed_proofs: packedProofs,
  });
}

export async function GET(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const route = resolveSubRoute(request);
  const url = new URL(request.url);

  try {
    const cfg = getOracleEnvConfig();
    const vrfRealm = getVrfRealmPath();
    const { signers, isolated } = loadVrfSigners();

    if (route === "" || route === "health") {
      metric("vrf_api.duration_ms", performance.now() - startedAt, { route: "health" });
      return jsonResponse(
        {
          status: "ok",
          mode: "astro-vrf-signer",
          scheme: "deterministic-ed25519-m-of-n",
          domain: VRF_DOMAIN_V1,
          isolated_keys: isolated,
          chain_id: cfg.chainId,
          realm_path: cfg.realmPath,
          vrf_realm: vrfRealm,
          threshold: cfg.threshold,
          allowed_signers: signers.length,
        },
        200,
        { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" }
      );
    }

    if (route === "v1/prove") {
      if (!checkRateLimit(request)) {
        return jsonResponse({ error: "rate limit exceeded" }, 429);
      }
      const res = handleProveParams({
        request_id: url.searchParams.get("request_id") ?? undefined,
        seed: url.searchParams.get("seed") ?? "",
        requester: url.searchParams.get("requester") ?? undefined,
        request_height: url.searchParams.get("request_height") ?? undefined,
        num_words: url.searchParams.get("num_words") ?? undefined,
      });
      metric("vrf_api.duration_ms", performance.now() - startedAt, { route: "v1/prove" });
      return res;
    }

    return jsonResponse({ error: `unknown route: /${route}` }, 404);
  } catch (err) {
    const status = err instanceof ConfigError ? 503 : 500;
    return jsonResponse({ error: err instanceof Error ? err.message : "VRF error" }, status);
  }
}

export async function POST(request: Request): Promise<Response> {
  const startedAt = performance.now();
  const route = resolveSubRoute(request);

  if (!checkRateLimit(request)) {
    return jsonResponse({ error: "rate limit exceeded" }, 429);
  }

  try {
    if (route === "v1/prove") {
      const rawBuf = Buffer.from(await request.arrayBuffer());
      if (rawBuf.byteLength === 0 || rawBuf.byteLength > MAX_PROVE_BODY_BYTES) {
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
      const res = handleProveParams(body);
      metric("vrf_api.duration_ms", performance.now() - startedAt, { route: "v1/prove" });
      return res;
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

      const cfg = getOracleEnvConfig();
      const vrfRealm =
        typeof body.vrf_realm === "string" && body.vrf_realm.trim()
          ? body.vrf_realm.trim()
          : getVrfRealmPath();
      const chainID =
        typeof body.chain_id === "string" && body.chain_id.trim()
          ? body.chain_id.trim()
          : cfg.chainId;
      const { signers } = loadVrfSigners();
      const committeeSet = new Set(signers.map((s) => s.pubKeyHex));

      let requestID: bigint;
      let seed: string;
      let requester: string;
      let requestHeight: bigint;
      let numWords: number;
      try {
        requestID = parseNonNegBigInt(body.request_id, 1n, "request_id");
        seed = validateSeed(body.seed);
        requester = validateRequester(body.requester);
        requestHeight = parseNonNegBigInt(body.request_height, 1n, "request_height");
        numWords = parseNumWords(body.num_words);
      } catch (err) {
        return jsonResponse({ valid: false, error: err instanceof Error ? err.message : "invalid parameters" }, 400);
      }

      const packed = typeof body.packed_proofs === "string" ? body.packed_proofs.trim() : "";
      if (!packed) {
        return jsonResponse({ valid: false, error: "packed_proofs is required" }, 400);
      }
      const entries = packed.split(";").map((s) => s.trim()).filter(Boolean);
      if (entries.length === 0 || entries.length > 64) {
        return jsonResponse({ valid: false, error: "invalid packed_proofs entry count" }, 400);
      }

      const payload = encodeVrfPayload(
        chainID,
        vrfRealm,
        requestID,
        seed,
        requester,
        requestHeight,
        numWords
      );
      const digest = crypto.createHash("sha256").update(payload).digest();

      const seen = new Set<string>();
      const verified: Array<{ pubKeyHex: string; pubBuf: Buffer; sigBuf: Buffer }> = [];
      let authorizedCount = 0;

      for (const entry of entries) {
        const parts = entry.split(",");
        if (parts.length !== 2) {
          return jsonResponse({ valid: false, error: "malformed proof pair" }, 400);
        }
        const pubHex = normalizeHex(parts[0]);
        const sigHex = normalizeHex(parts[1]);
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
        const pubBuf = Buffer.from(pubHex, "hex");
        try {
          const spki = Buffer.concat([SPKI_ED25519_PREFIX, pubBuf]);
          const keyObj = crypto.createPublicKey({ key: spki, format: "der", type: "spki" });
          if (!crypto.verify(null, digest, keyObj, sigBuf)) {
            return jsonResponse({ valid: false, error: `invalid signature for ${pubHex}` }, 400);
          }
        } catch {
          return jsonResponse({ valid: false, error: `signature verification error for ${pubHex}` }, 400);
        }

        seen.add(pubHex);
        if (committeeSet.has(pubHex)) authorizedCount += 1;
        verified.push({ pubKeyHex: pubHex, pubBuf, sigBuf });
      }

      verified.sort((a, b) => (a.pubKeyHex < b.pubKeyHex ? -1 : a.pubKeyHex > b.pubKeyHex ? 1 : 0));
      const { outputHex } = deriveVrfOutput(requestID, requestHeight, seed, verified);
      const words = deriveWordsFromHash(outputHex, numWords);
      const expectedHex =
        typeof body.expected_output_hex === "string"
          ? normalizeHex(body.expected_output_hex)
          : "";
      const outputMatched = !expectedHex || expectedHex === outputHex;
      const valid = outputMatched && authorizedCount >= cfg.threshold;

      metric("vrf_api.duration_ms", performance.now() - startedAt, { route: "v1/verify" });
      return jsonResponse({
        valid,
        quorum_met: authorizedCount >= cfg.threshold,
        output_matched: outputMatched,
        verified_count: verified.length,
        authorized_count: authorizedCount,
        threshold: cfg.threshold,
        input_digest_hex: digest.toString("hex"),
        output_hex: outputHex,
        words,
        signers: verified.map((v) => v.pubKeyHex),
        ...(valid
          ? {}
          : {
              reason: !outputMatched
                ? "expected_output_hex mismatch"
                : `authorized signer count ${authorizedCount} < threshold ${cfg.threshold}`,
            }),
      });
    }

    return jsonResponse({ error: `method not allowed for /${route}` }, 405);
  } catch (err) {
    const status = err instanceof ConfigError ? 503 : 500;
    return jsonResponse({ error: err instanceof Error ? err.message : "VRF error" }, status);
  }
}

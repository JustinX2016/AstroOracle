import crypto from "node:crypto";
import { metric } from "@vercel/functions";
import {
  ConfigError,
  getOracleEnvConfig,
  loadSignersFromEnv,
  loadSignersFromHexString,
  type SignerKey,
} from "./_lib/oracle.js";

const POR_DOMAIN_V1 = "ASTRO_POR_V1";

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
  signers: SignerKey[],
  chainID: string,
  porRealm: string,
  threshold: number,
  nowSec: number
) {
  // Micro-drift modulation (+/- 0.01%) representing live custodial telemetry without breaching 100% reserve floor
  const wave = Math.floor(Math.sin(nowSec / 45 + preset.reserve_id.length) * 8);
  const reservesScaled = preset.base_reserves_scaled + Math.max(0, wave) * 1000;
  const liabilitiesScaled = preset.base_liabilities_scaled;
  const navScaled = preset.base_nav_scaled;
  const backingRatioBps = Number((BigInt(reservesScaled) * 10000n) / BigInt(liabilitiesScaled));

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
    simulated: true,
    data_source: "synthetic-demo-preset",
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

    if (route === "" || route === "health") {
      metric("por_api.duration_ms", performance.now() - startedAt, { route: "health" });
      return jsonResponse(
        {
          status: "ok",
          mode: "astro-por-attestor",
          simulated: true,
          data_source: "synthetic-demo-preset",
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

    const nowSec = Math.floor(Date.now() / 1000);

    if (route === "v1/reserves") {
      const reserves = RESERVE_PRESETS.map((p) =>
        buildReserveProofBundle(p, signers, cfg.chainId, porRealm, cfg.threshold, nowSec)
      );
      metric("por_api.request_count", 1, { route: "v1/reserves", outcome: "success" });
      metric("por_api.duration_ms", performance.now() - startedAt, { route: "v1/reserves" });
      return jsonResponse(
        {
          chain_id: cfg.chainId,
          por_realm: porRealm,
          registry_realm: registryRealm,
          simulated: true,
          data_source: "synthetic-demo-preset",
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
      const bundle = buildReserveProofBundle(
        preset,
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

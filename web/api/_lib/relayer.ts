import { GnoJSONRPCProvider, GnoWallet } from "@gnolang/gno-js-client";
import { TransactionEndpoint } from "@gnolang/tm2-js-client";
import { getCache, metric } from "@vercel/functions";
import {
  calcDeviationBpsBigInt,
  fetchOnChainOracleState,
  getOracleEnvConfig,
  getSignedPriceSnapshot,
  normalizeHex,
  packBatch,
  packObservations,
  type PriceBundle,
  type SignedObservation,
} from "./oracle.js";

export interface RelayerRunOptions {
  executionId?: string;
  scheduledAt?: Date;
}

export interface RelayerPushResult {
  status: "success" | "noop" | "skipped";
  reason?: string;
  txHash?: string;
  height?: string;
  gasUsed?: string;
  feedsPushed: string[];
  skippedFeeds?: Array<{ feedId: string; reason: string }>;
}

const DEFAULT_RELAYER_HEARTBEAT_SEC = 3600;
const DEFAULT_RELAYER_MIN_DEVIATION_BPS = 50;
const STALE_SCHEDULE_MAX_MS = 10 * 60 * 1000;
const EXECUTION_CACHE_TTL_SEC = 3600;
const RPC_PROVIDER_TIMEOUT_MS = 15_000;
const BROADCAST_TX_TIMEOUT_MS = 45_000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (val) => resolve(val),
      (err) => reject(err)
    );
  }).finally(() => {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  });
}

export function computeEffectiveHeartbeatSec(
  configuredHbSec: number,
  onChainHbSec: number,
  capToOnChain: boolean
): number {
  const hb =
    Number.isFinite(configuredHbSec) && configuredHbSec > 0
      ? configuredHbSec
      : onChainHbSec > 0
      ? onChainHbSec
      : DEFAULT_RELAYER_HEARTBEAT_SEC;

  if (capToOnChain && Number.isFinite(onChainHbSec) && onChainHbSec > 0) {
    const leadSec =
      onChainHbSec >= 1800
        ? 300
        : onChainHbSec >= 600
        ? 120
        : Math.floor(onChainHbSec * 0.2);
    const safeOnChain = Math.max(60, onChainHbSec - leadSec);
    return Math.min(hb, safeOnChain);
  }
  return hb;
}

const seenExecutions = new Set<string>();

function medianSortedNumber(sorted: number[]): number {
  const n = sorted.length;
  if (n === 0) return 0;
  return sorted[Math.floor((n - 1) / 2)];
}

async function hasSeenExecution(executionId: string): Promise<boolean> {
  if (seenExecutions.has(executionId)) {
    return true;
  }
  try {
    const cache = getCache({ namespace: "astrooracle-relayer-v1" });
    const hit = await cache.get(`exec:${executionId}`);
    return Boolean(hit);
  } catch {
    return false;
  }
}

async function markSeenExecution(executionId: string): Promise<void> {
  if (seenExecutions.size >= 128) {
    const oldest = seenExecutions.values().next().value;
    if (oldest) seenExecutions.delete(oldest);
  }
  seenExecutions.add(executionId);
  try {
    const cache = getCache({ namespace: "astrooracle-relayer-v1" });
    await cache.set(`exec:${executionId}`, { at: Date.now() }, { ttl: EXECUTION_CACHE_TTL_SEC });
  } catch {
    // Non-fatal outside Vercel runtime
  }
}

async function createRelayerWallet(): Promise<GnoWallet | null> {
  const privHex = normalizeHex(process.env.ASTRO_RELAYER_PRIVATE_KEY_HEX || "");
  if (privHex) {
    if (!/^[0-9a-f]{64}$/.test(privHex)) {
      throw new Error("ASTRO_RELAYER_PRIVATE_KEY_HEX must be a 64-hex-char 32-byte private key");
    }
    return GnoWallet.fromPrivateKey(Buffer.from(privHex, "hex"));
  }

  const mnemonic = (process.env.ASTRO_RELAYER_MNEMONIC || "").trim();
  if (mnemonic) {
    return GnoWallet.fromMnemonic(mnemonic);
  }

  return null;
}

export async function runOnyxHeartbeatPush(options?: RelayerRunOptions): Promise<RelayerPushResult> {
  const startedAt = performance.now();
  const cfg = getOracleEnvConfig();

  if (options?.scheduledAt instanceof Date && Number.isFinite(options.scheduledAt.getTime())) {
    if (Date.now() - options.scheduledAt.getTime() > STALE_SCHEDULE_MAX_MS) {
      metric("relayer.heartbeat", 1, { outcome: "skipped" });
      metric("relayer.duration_ms", performance.now() - startedAt);
      return {
        status: "skipped",
        reason: "stale_schedule_delivery",
        feedsPushed: [],
      };
    }
  }

  const execId = (options?.executionId || "").trim();
  if (execId && (await hasSeenExecution(execId))) {
    metric("relayer.heartbeat", 1, { outcome: "noop" });
    metric("relayer.duration_ms", performance.now() - startedAt);
    return {
      status: "noop",
      reason: "duplicate_execution_id",
      feedsPushed: [],
    };
  }

  const wallet = await createRelayerWallet();
  if (!wallet) {
    console.warn("[relayer] ASTRO_RELAYER_PRIVATE_KEY_HEX / ASTRO_RELAYER_MNEMONIC not set; skipping");
    metric("relayer.heartbeat", 1, { outcome: "skipped" });
    metric("relayer.duration_ms", performance.now() - startedAt);
    return {
      status: "skipped",
      reason: "missing_relayer_credentials",
      feedsPushed: [],
    };
  }

  try {
    const [snapshot, onChain] = await Promise.all([
      getSignedPriceSnapshot({ bypassCache: true, internal: true }),
      fetchOnChainOracleState(cfg.gnoRpcUrl, cfg.realmPath),
    ]);

    if (onChain.global_paused) {
      metric("relayer.heartbeat", 1, { outcome: "noop" });
      metric("relayer.duration_ms", performance.now() - startedAt);
      return {
        status: "noop",
        reason: "oracle_global_paused",
        feedsPushed: [],
      };
    }

    const rawHb = process.env.ASTRO_RELAYER_HEARTBEAT_SEC;
    const relayerHeartbeatSec =
      rawHb !== undefined && rawHb.trim() !== ""
        ? Number.parseInt(rawHb.trim(), 10)
        : DEFAULT_RELAYER_HEARTBEAT_SEC;

    const capToOnChain =
      (process.env.ASTRO_RELAYER_CAP_ONCHAIN_HEARTBEAT || "true").trim().toLowerCase() !== "false";

    const rawMinDev = process.env.ASTRO_RELAYER_MIN_DEVIATION_BPS;
    const parsedMinDev =
      rawMinDev !== undefined && rawMinDev.trim() !== ""
        ? Number.parseInt(rawMinDev.trim(), 10)
        : DEFAULT_RELAYER_MIN_DEVIATION_BPS;
    const defaultMinDevBps =
      Number.isFinite(parsedMinDev) && parsedMinDev > 0 ? parsedMinDev : DEFAULT_RELAYER_MIN_DEVIATION_BPS;

    const requiredQuorum = Math.max(1, onChain.threshold || cfg.threshold);
    const onChainMap = new Map(onChain.feeds.map((f) => [f.feed_id.toUpperCase(), f]));
    const eligibleBundles: PriceBundle[] = [];
    const skippedFeeds: Array<{ feedId: string; reason: string }> = [];
    const nowSec = Math.floor(Date.now() / 1000);

    for (const bundle of snapshot.feeds) {
      const sources = snapshot.sources_used[bundle.feed_id] || [];
      if (sources.includes("onchain-fallback")) {
        skippedFeeds.push({ feedId: bundle.feed_id, reason: "onchain_fallback_disallowed" });
        continue;
      }
      if (!bundle.quorum_met || bundle.observations.length === 0) {
        skippedFeeds.push({ feedId: bundle.feed_id, reason: "quorum_not_met" });
        continue;
      }
      const onChainFeed = onChainMap.get(bundle.feed_id.toUpperCase());
      if (!onChainFeed) {
        skippedFeeds.push({ feedId: bundle.feed_id, reason: "feed_not_registered_onchain" });
        continue;
      }
      if (onChainFeed.paused) {
        skippedFeeds.push({ feedId: bundle.feed_id, reason: "feed_paused" });
        continue;
      }

      // Deduplicate by signer pubkey keeping the freshest timestamp > onChainFeed.timestamp
      // so oracle.UpdatePrice's verified.MinTimestamp > latest.Timestamp check always passes.
      const freshestByPub = new Map<string, SignedObservation>();
      for (const obs of bundle.observations) {
        if (onChainFeed.has_price && obs.timestamp <= onChainFeed.timestamp) {
          continue;
        }
        const pub = normalizeHex(obs.pub_key_hex);
        const prev = freshestByPub.get(pub);
        if (!prev || obs.timestamp > prev.timestamp) {
          freshestByPub.set(pub, { ...obs, pub_key_hex: pub, signature_hex: normalizeHex(obs.signature_hex) });
        }
      }

      const freshObs = Array.from(freshestByPub.values());
      if (freshObs.length < requiredQuorum) {
        skippedFeeds.push({
          feedId: bundle.feed_id,
          reason: "insufficient_fresh_observations_gt_onchain_ts",
        });
        continue;
      }

      // Trim to exact M freshest signatures to cut ~25% batch verification gas.
      freshObs.sort((a, b) =>
        b.timestamp !== a.timestamp
          ? b.timestamp - a.timestamp
          : a.pub_key_hex < b.pub_key_hex
          ? -1
          : a.pub_key_hex > b.pub_key_hex
          ? 1
          : 0
      );
      const selectedObs = freshObs.slice(0, requiredQuorum);
      selectedObs.sort((a, b) =>
        a.pub_key_hex < b.pub_key_hex ? -1 : a.pub_key_hex > b.pub_key_hex ? 1 : 0
      );

      const selectedPrice = medianSortedNumber(selectedObs.map((o) => o.price).sort((a, b) => a - b));
      const selectedTs = medianSortedNumber(selectedObs.map((o) => o.timestamp).sort((a, b) => a - b));

      if (onChainFeed.has_price && onChainFeed.price > 0) {
        const dev = calcDeviationBpsBigInt(onChainFeed.price, selectedPrice);
        const maxAllowedDev =
          onChainFeed.effective_max_deviation_bps ?? onChainFeed.max_deviation_bps;
        if (maxAllowedDev > 0 && dev > maxAllowedDev) {
          skippedFeeds.push({
            feedId: bundle.feed_id,
            reason: `circuit_breaker_deviation_${dev}_gt_${maxAllowedDev}`,
          });
          continue;
        }

        const ageSec = nowSec - onChainFeed.timestamp;
        const effectiveHb = computeEffectiveHeartbeatSec(
          relayerHeartbeatSec,
          onChainFeed.heartbeat_sec,
          capToOnChain
        );
        const minDev = bundle.feed_id.toUpperCase().startsWith("USDC/")
          ? Math.min(defaultMinDevBps, 20)
          : defaultMinDevBps;

        if (ageSec < effectiveHb && dev < minDev) {
          skippedFeeds.push({
            feedId: bundle.feed_id,
            reason: `within_gate_age_${ageSec}s_dev_${dev}bps`,
          });
          continue;
        }
      }

      eligibleBundles.push({
        ...bundle,
        median_price: selectedPrice,
        median_timestamp: selectedTs,
        signer_count: selectedObs.length,
        observations: selectedObs,
        packed_observations: packObservations(selectedObs),
      });
    }

    if (eligibleBundles.length === 0) {
      if (execId) {
        await markSeenExecution(execId);
      }
      console.log("[relayer] relayer_noop:", JSON.stringify(skippedFeeds));
      metric("relayer.heartbeat", 1, { outcome: "noop" });
      metric("relayer.duration_ms", performance.now() - startedAt);
      return {
        status: "noop",
        reason: "no_eligible_feeds",
        feedsPushed: [],
        skippedFeeds,
      };
    }

    const packedBatch = packBatch(eligibleBundles);
    const provider = await withTimeout(
      GnoJSONRPCProvider.create(cfg.gnoRpcUrl),
      RPC_PROVIDER_TIMEOUT_MS,
      "GnoJSONRPCProvider.create"
    );
    wallet.connect(provider);

    const totalObs = eligibleBundles.reduce((acc, b) => acc + b.observations.length, 0);
    const gasWanted = BigInt(10_000_000 + 11_500_000 * totalObs);
    const gasFeeUgnot = Math.max(50_000, Math.ceil(Number(gasWanted) / 1000) * 3);
    const maxDeposit = new Map<string, number>([["ugnot", 5_000_000]]);

    const batchFunc = cfg.realmPath.endsWith("/oracle_v2")
      ? "UpdatePricesBatchPackedBestEffort"
      : "UpdatePricesBatchPacked";

    const res = await withTimeout(
      wallet.callMethod(
        cfg.realmPath,
        batchFunc,
        [packedBatch],
        TransactionEndpoint.BROADCAST_TX_COMMIT,
        undefined,
        maxDeposit,
        {
          gas_wanted: gasWanted,
          gas_fee: `${gasFeeUgnot}ugnot`,
        }
      ),
      BROADCAST_TX_TIMEOUT_MS,
      `wallet.callMethod(${batchFunc})`
    );

    const checkErr = res.check_tx?.ResponseBase?.Error;
    if (checkErr) {
      throw new Error(
        `CheckTx failed: ${res.check_tx?.ResponseBase?.Log || JSON.stringify(checkErr)}`
      );
    }
    const deliverErr = res.deliver_tx?.ResponseBase?.Error;
    if (deliverErr) {
      throw new Error(
        `DeliverTx failed: ${res.deliver_tx?.ResponseBase?.Log || JSON.stringify(deliverErr)}`
      );
    }

    if (execId) {
      await markSeenExecution(execId);
    }

    const pushedIds = eligibleBundles.map((b) => b.feed_id);
    console.log(
      `[relayer] committed batch tx=${res.hash} height=${res.height} gasUsed=${res.deliver_tx?.GasUsed} feeds=${pushedIds.join(",")}`
    );

    metric("relayer.heartbeat", 1, { outcome: "success" });
    metric("relayer.feeds_pushed", pushedIds.length);
    metric("relayer.gas_wanted", Number(gasWanted));
    metric("relayer.sigs_submitted", totalObs);
    metric("relayer.duration_ms", performance.now() - startedAt);

    return {
      status: "success",
      txHash: res.hash,
      height: res.height,
      gasUsed: res.deliver_tx?.GasUsed,
      feedsPushed: pushedIds,
      skippedFeeds,
    };
  } catch (err) {
    console.error("[relayer] heartbeat push error:", err);
    metric("relayer.heartbeat", 1, { outcome: "error" });
    metric("relayer.duration_ms", performance.now() - startedAt);
    throw err;
  }
}

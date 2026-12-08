import { GnoJSONRPCProvider, GnoWallet } from "@gnolang/gno-js-client";
import { TransactionEndpoint } from "@gnolang/tm2-js-client";
import { metric } from "@vercel/functions";
import {
  fetchOnChainOracleState,
  getOracleEnvConfig,
  getSignedPriceSnapshot,
  normalizeHex,
  packBatch,
  type PriceBundle,
} from "./oracle.js";

export interface RelayerPushResult {
  status: "success" | "noop" | "skipped";
  reason?: string;
  txHash?: string;
  height?: string;
  gasUsed?: string;
  feedsPushed: string[];
  skippedFeeds?: Array<{ feedId: string; reason: string }>;
}

function deviationBps(oldPrice: number, newPrice: number): number {
  if (oldPrice <= 0) return 0;
  const diff = Math.abs(newPrice - oldPrice);
  return Math.floor((diff * 10000) / oldPrice);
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

export async function runOnyxHeartbeatPush(): Promise<RelayerPushResult> {
  const startedAt = performance.now();
  const cfg = getOracleEnvConfig();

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
      getSignedPriceSnapshot({ bypassCache: true }),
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

    const onChainMap = new Map(onChain.feeds.map((f) => [f.feed_id.toUpperCase(), f]));
    const eligibleBundles: PriceBundle[] = [];
    const skippedFeeds: Array<{ feedId: string; reason: string }> = [];

    for (const bundle of snapshot.feeds) {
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
      if (bundle.median_timestamp <= onChainFeed.timestamp) {
        skippedFeeds.push({ feedId: bundle.feed_id, reason: "replay_timestamp_not_newer" });
        continue;
      }
      if (onChainFeed.has_price && onChainFeed.price > 0 && onChainFeed.max_deviation_bps > 0) {
        const dev = deviationBps(onChainFeed.price, bundle.median_price);
        if (dev > onChainFeed.max_deviation_bps) {
          skippedFeeds.push({
            feedId: bundle.feed_id,
            reason: `circuit_breaker_deviation_${dev}_gt_${onChainFeed.max_deviation_bps}`,
          });
          continue;
        }
      }
      eligibleBundles.push(bundle);
    }

    if (eligibleBundles.length === 0) {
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
    const provider = await GnoJSONRPCProvider.create(cfg.gnoRpcUrl);
    wallet.connect(provider);

    const totalObs = eligibleBundles.reduce((acc, b) => acc + b.observations.length, 0);
    const gasWanted = BigInt(10_000_000 + 11_500_000 * totalObs);
    const gasFeeUgnot = Math.max(50_000, Math.ceil(Number(gasWanted) / 1000) * 3);
    const maxDeposit = new Map<string, number>([["ugnot", 5_000_000]]);

    const res = await wallet.callMethod(
      cfg.realmPath,
      "UpdatePricesBatchPacked",
      [packedBatch],
      TransactionEndpoint.BROADCAST_TX_COMMIT,
      undefined,
      maxDeposit,
      {
        gas_wanted: gasWanted,
        gas_fee: `${gasFeeUgnot}ugnot`,
      }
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

    const pushedIds = eligibleBundles.map((b) => b.feed_id);
    console.log(
      `[relayer] committed batch tx=${res.hash} height=${res.height} gasUsed=${res.deliver_tx?.GasUsed} feeds=${pushedIds.join(",")}`
    );

    metric("relayer.heartbeat", 1, { outcome: "success" });
    metric("relayer.feeds_pushed", pushedIds.length);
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

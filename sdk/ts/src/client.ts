import { verifyPriceBundle } from "./crypto.js";
import type {
  AdenaMessage,
  AdenaProvider,
  AllBoltTicksResponse,
  AllPoRProofsResponse,
  AllPricesResponse,
  AstroOracleConfig,
  AtomicPullCallParams,
  BoltCancelV2Params,
  BoltCommitParams,
  BoltCommitV2Params,
  BoltRealmState,
  BoltSettleParams,
  BoltSettleV2Params,
  BoltTickFrame,
  ClaimValidatorRewardsMsgParams,
  DepositSubscriptionMsgParams,
  ExecuteMessagesParams,
  FeedHistoryResponse,
  ForceSyncPriceParams,
  FunctionCancelMsgParams,
  FunctionExecuteParams,
  FunctionFulfillMsgParams,
  FunctionRequestRecord,
  FunctionSendMsgParams,
  FunctionsExecuteResponse,
  FunctionsHealth,
  FunctionsPresetsResponse,
  FunctionsRealmState,
  FunctionsVerifyResponse,
  OnChainPriceResult,
  OnChainState,
  OnChainTwapResult,
  PoRProofBundle,
  PoRRealmState,
  PriceBundle,
  PullOptions,
  RegisterFeedV2Params,
  RegistryRealmState,
  SignerReviewMsgParams,
  SignerWithdrawMsgParams,
  SubscribeBoltStreamOptions,
  UpdateFeedConfigV2Params,
  UpdateBatchV3MsgParams,
  V3BatchApiResponse,
  V3CommitteeState,
  V3EscrowState,
  V3OracleState,
  V3PullApiResponse,
  VaultState,
  VerifiedBundleResult,
  VerifyAndUpdatePullV3MsgParams,
  VerifyBundleOptions,
  WithdrawSubscriptionMsgParams,
  VrfCancelMsgParams,
  VrfFulfillMsgParams,
  VrfHealth,
  VrfProveParams,
  VrfProveResponse,
  VrfRealmState,
  VrfRequestMsgParams,
  VrfRequestRecord,
  VrfVerifyResponse,
} from "./types.js";

export const ONYX_TESTNET_PRESET: AstroOracleConfig = {
  chainId: "onyx-1",
  rpcUrl: "https://rpc.onyx.testnets.gno.land:443",
  oracleRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2",
  oracleV3Realm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v3",
  committeeRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/committee",
  feeEscrowRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/fee_escrow",
  vaultRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault_v2",
  boltRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2",
  porRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por",
  registryRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry_v2",
  vrfRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/vrf",
  functionsRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/functions",
  aggregatorUrl: "https://www.astroteam.site/api/pull",
  boltUrl: "https://www.astroteam.site/api/bolt",
  porUrl: "https://www.astroteam.site/api/por",
  vrfUrl: "https://www.astroteam.site/api/vrf",
  functionsUrl: "https://www.astroteam.site/api/functions",
};

export const MAINNET_PRESET: AstroOracleConfig = {
  chainId: "gnoland-1",
  rpcUrl: "https://rpc.gno.land:443",
  oracleRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2",
  oracleV3Realm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v3",
  committeeRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/committee",
  feeEscrowRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/fee_escrow",
  vaultRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault_v2",
  boltRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2",
  porRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por_v2",
  registryRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry_v2",
  vrfRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/vrf",
  functionsRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/functions",
  aggregatorUrl: "https://www.astroteam.site/api/pull",
  boltUrl: "https://www.astroteam.site/api/bolt",
  porUrl: "https://www.astroteam.site/api/por",
  vrfUrl: "https://www.astroteam.site/api/vrf",
  functionsUrl: "https://www.astroteam.site/api/functions",
};

const DEFAULT_MAX_AGE_SEC = 60;
const DEFAULT_GAS_WANTED = 60_000_000;
const DEFAULT_GAS_FEE = 150_000;
const MAX_DEVIATION_HARD_CAP_BPS = 5000n;
const MAX_HISTORY_CAP = 256;
const VALID_COINS_RE = /^\d+[a-z][a-z0-9/]{1,63}(,\d+[a-z][a-z0-9/]{1,63})*$/;
const SAFE_FEED_ID_RE = /^[A-Za-z0-9/_-]{1,64}$/;
const SAFE_PACKED_OBS_RE = /^[0-9a-fA-F,;]+$/;

class HttpStatusError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpStatusError";
    this.status = status;
  }
}

class AbciApplicationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AbciApplicationError";
  }
}

function assertSafeFeedId(feedID: string): string {
  const clean = feedID.trim();
  if (!SAFE_FEED_ID_RE.test(clean)) {
    throw new Error(`Invalid feedID format: "${feedID}"`);
  }
  return clean;
}

function assertSafePackedObs(packedObs: string): string {
  const clean = packedObs.trim();
  if (!clean || !SAFE_PACKED_OBS_RE.test(clean)) {
    throw new Error("Invalid packed observations format (expected hex/integer comma-semicolon tuple)");
  }
  return clean;
}

function toBigIntArg(val: number | bigint, label: string): bigint {
  if (typeof val === "bigint") return val;
  if (!Number.isSafeInteger(val)) {
    throw new RangeError(`${label} must be a safe integer or bigint, got ${val}`);
  }
  return BigInt(val);
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function dispatchBoltFrame(
  raw: string,
  onTick: (tick: BoltTickFrame) => void,
  onError?: (err: unknown) => void
): void {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return;
    const obj = parsed as { ticks?: unknown; feed_id?: unknown };
    if (Array.isArray(obj.ticks)) {
      for (const item of obj.ticks) {
        if (item && typeof item === "object" && typeof (item as { feed_id?: unknown }).feed_id === "string") {
          onTick(item as BoltTickFrame);
        }
      }
      return;
    }
    if (typeof obj.feed_id === "string") {
      onTick(parsed as BoltTickFrame);
    }
  } catch (err) {
    onError?.(err);
  }
}

export function validateSendCoins(send: string | undefined): string {
  const clean = (send ?? "").trim();
  if (!clean) return "";
  if (!VALID_COINS_RE.test(clean)) {
    throw new Error(`Invalid Gno coin send string: "${send}"`);
  }
  return clean;
}

function escapeDoubleQuotedShellArg(value: string): string {
  if (/[\0\r\n]/.test(value)) {
    throw new Error("Shell CLI arguments cannot contain NUL or newline characters");
  }
  return value.replace(/[\\"`$]/g, "\\$&");
}

export class AstroOracleClient {
  readonly config: AstroOracleConfig;
  private readonly timeoutMs: number;
  private readonly rpcEndpoints: string[];
  private readonly maxRetries: number;
  private readonly retryDelayMs: number;

  constructor(config: AstroOracleConfig) {
    if (!config.chainId || !config.rpcUrl || !config.oracleRealm) {
      throw new Error("AstroOracleClient: chainId, rpcUrl, and oracleRealm are required");
    }
    const rpcEndpoints = Array.from(
      new Set(
        [config.rpcUrl, ...(config.rpcUrls ?? [])]
          .map((u) => u.trim().replace(/\/+$/, ""))
          .filter(Boolean)
      )
    );
    this.config = {
      ...config,
      rpcUrl: rpcEndpoints[0] ?? config.rpcUrl.replace(/\/+$/, ""),
      rpcUrls: rpcEndpoints.slice(1),
      aggregatorUrl: config.aggregatorUrl ? config.aggregatorUrl.replace(/\/+$/, "") : undefined,
      boltUrl: config.boltUrl ? config.boltUrl.replace(/\/+$/, "") : undefined,
      porUrl: config.porUrl ? config.porUrl.replace(/\/+$/, "") : undefined,
      vrfUrl: config.vrfUrl ? config.vrfUrl.replace(/\/+$/, "") : undefined,
      functionsUrl: config.functionsUrl ? config.functionsUrl.replace(/\/+$/, "") : undefined,
    };
    this.rpcEndpoints = rpcEndpoints;
    this.timeoutMs = config.requestTimeoutMs ?? 8000;
    this.maxRetries = Math.max(0, Math.floor(config.maxRetries ?? 2));
    this.retryDelayMs = Math.max(0, Math.floor(config.retryDelayMs ?? 150));
  }

  /** Creates a client pre-configured for the live Gno.land Onyx Testnet (`onyx-1`) deployment. */
  static forOnyx(overrides: Partial<AstroOracleConfig> = {}): AstroOracleClient {
    return new AstroOracleClient({ ...ONYX_TESTNET_PRESET, ...overrides });
  }

  /** Creates a client pre-configured for the Gno.land Mainnet (`gnoland-1`) deployment. */
  static forMainnet(overrides: Partial<AstroOracleConfig> = {}): AstroOracleClient {
    return new AstroOracleClient({ ...MAINNET_PRESET, ...overrides });
  }

  /** Serializes multiple feed bundles into AstroOracle's newline-delimited `feedID|packedObs` batch format. */
  static packBatchPayload(bundles: PriceBundle[]): string {
    if (!bundles || bundles.length === 0) {
      throw new Error("packBatchPayload: at least one bundle is required");
    }
    return bundles
      .map((b) => {
        if (!b.feed_id || !b.packed_observations) {
          throw new Error(`packBatchPayload: bundle ${b.feed_id || "unknown"} missing packed_observations`);
        }
        return `${b.feed_id}|${b.packed_observations}`;
      })
      .join("\n");
  }

  /** Validates client-side quorum and staleness invariants before embedding a Pull payload in a tx. */
  static validateBundle(bundle: PriceBundle, opts: PullOptions = {}): void {
    const minSigners = opts.minSigners ?? bundle.threshold ?? 1;
    if (!bundle.quorum_met || bundle.signer_count < minSigners) {
      throw new Error(
        `AstroOracle Pull-API quorum not met for ${bundle.feed_id}: ${bundle.signer_count}/${minSigners}`
      );
    }
    if (!bundle.packed_observations) {
      throw new Error(`AstroOracle Pull-API missing packed_observations for ${bundle.feed_id}`);
    }
    const maxAgeSec = opts.maxAgeSec ?? DEFAULT_MAX_AGE_SEC;
    if (maxAgeSec > 0) {
      const nowSec = opts.nowUnixSec ?? Math.floor(Date.now() / 1000);
      const age = nowSec - bundle.median_timestamp;
      if (age > maxAgeSec) {
        throw new Error(
          `AstroOracle bundle stale for ${bundle.feed_id}: age=${age}s > maxAgeSec=${maxAgeSec}s`
        );
      }
    }
  }

  /** Fetches and validates a fresh M-of-N signed price bundle for one feed from the Aggregator Pull-API. */
  async fetchPullBundle(feedID: string, opts: PullOptions = {}): Promise<PriceBundle> {
    const agg = this.requireAggregator();
    const encoded = encodeURIComponent(feedID);
    const qs = opts.fresh ? "?fresh=1" : "";
    const bundle = await this.fetchJson<PriceBundle>(`${agg}/v1/prices/${encoded}${qs}`);
    AstroOracleClient.validateBundle(bundle, opts);
    return bundle;
  }

  /** Fetches all active feed bundles from the Aggregator Pull-API, optionally validating quorum/freshness. */
  async fetchAllPullBundles(opts: PullOptions & { filterValid?: boolean } = {}): Promise<PriceBundle[]> {
    const agg = this.requireAggregator();
    const qs = opts.fresh ? "?fresh=1" : "";
    const res = await this.fetchJson<AllPricesResponse>(`${agg}/v1/prices${qs}`);
    const feeds = Array.isArray(res.feeds) ? res.feeds : [];
    if (opts.filterValid === false) {
      return feeds;
    }
    return feeds.filter((b) => {
      try {
        AstroOracleClient.validateBundle(b, opts);
        return true;
      } catch {
        return false;
      }
    });
  }

  /** Queries the full on-chain oracle state via TM2 ABCI `vm/qeval` (`ExportStateJSON()`). */
  async getOnChainState(): Promise<OnChainState> {
    const raw = await this.qEval(this.config.oracleRealm, "ExportStateJSON()");
    return JSON.parse(raw) as OnChainState;
  }

  /** Queries ring-buffer historical rounds for `feedID` via `ExportFeedHistoryJSON`. */
  async getFeedHistory(feedID: string, limit = 32): Promise<FeedHistoryResponse> {
    const safeFeed = assertSafeFeedId(feedID);
    const raw = await this.qEval(
      this.config.oracleRealm,
      `ExportFeedHistoryJSON("${safeFeed}", ${Math.max(1, Math.floor(limit))})`
    );
    return JSON.parse(raw) as FeedHistoryResponse;
  }

  /** Queries the configured consumer vault realm state via `ExportVaultJSON()`. */
  async getVaultState(vaultRealm = this.config.vaultRealm): Promise<VaultState> {
    if (!vaultRealm) {
      throw new Error("AstroOracleClient: vaultRealm is not configured");
    }
    const raw = await this.qEval(vaultRealm, "ExportVaultJSON()");
    return JSON.parse(raw) as VaultState;
  }

  /** Queries the configured Astro Bolt commit-reveal realm state via `ExportBoltJSON()`, normalizing v2 and v1 payloads. */
  async getBoltState(boltRealm = this.config.boltRealm): Promise<BoltRealmState> {
    if (!boltRealm) {
      throw new Error("AstroOracleClient: boltRealm is not configured");
    }
    const rawJson = await this.qEval(boltRealm, "ExportBoltJSON()");
    const raw = JSON.parse(rawJson) as Partial<BoltRealmState>;
    if (Array.isArray(raw.active_orders) || Array.isArray(raw.recent_orders)) {
      const activeOrders = Array.isArray(raw.active_orders) ? raw.active_orders : [];
      const recentOrders = Array.isArray(raw.recent_orders) ? raw.recent_orders : [];
      return {
        min_delay_blocks: raw.min_delay_blocks ?? 1,
        max_settle_window_sec: raw.max_settle_window_sec ?? 180,
        max_tick_age_sec: raw.max_tick_age_sec ?? 60,
        total_orders: raw.total_orders ?? 0,
        active_count: raw.active_count ?? activeOrders.length,
        settled_count: raw.settled_count ?? 0,
        cancelled_count: raw.cancelled_count ?? 0,
        active_orders: activeOrders,
        recent_orders: recentOrders,
        orders: [...activeOrders, ...recentOrders],
      };
    }
    const legacyOrders = Array.isArray(raw.orders) ? raw.orders : [];
    const activeOrders = legacyOrders.filter((o) => o.status === "COMMITTED");
    const recentOrders = legacyOrders.filter((o) => o.status !== "COMMITTED");
    return {
      min_delay_blocks: raw.min_delay_blocks ?? 1,
      max_settle_window_sec: raw.max_settle_window_sec ?? 180,
      max_tick_age_sec: raw.max_tick_age_sec ?? 60,
      total_orders: raw.total_orders ?? legacyOrders.length,
      active_count: raw.active_count ?? activeOrders.length,
      settled_count: raw.settled_count ?? 0,
      cancelled_count: raw.cancelled_count ?? 0,
      active_orders: activeOrders,
      recent_orders: recentOrders,
      orders: legacyOrders,
    };
  }

  /** Performs a zero-gas on-chain stateless M-of-N Ed25519 check via `oracle_v2.VerifyPricePacked`. */
  async verifyPricePackedOnChain(feedID: string, packedObs: string): Promise<OnChainPriceResult> {
    const started = Date.now();
    try {
      const cleanFeed = assertSafeFeedId(feedID);
      const cleanPacked = assertSafePackedObs(packedObs);
      const raw = await this.abciQuery(
        "vm/qeval",
        `${this.config.oracleRealm}.VerifyPricePacked("${cleanFeed}", "${cleanPacked}")`
      );
      return parsePriceDataTupleOutput(raw, Math.max(1, Date.now() - started));
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        latencyMs: Math.max(1, Date.now() - started),
        raw: "",
      };
    }
  }

  /** Performs a zero-gas `oracle_v2.GetPriceNormalized` query scaled safely to `targetDecimals`. */
  async getPriceNormalized(
    feedID: string,
    maxAgeSec: number,
    targetDecimals: number
  ): Promise<OnChainPriceResult> {
    const started = Date.now();
    try {
      const cleanFeed = assertSafeFeedId(feedID);
      if (!Number.isSafeInteger(maxAgeSec) || maxAgeSec < 0) {
        throw new Error(`Invalid maxAgeSec: ${maxAgeSec}`);
      }
      if (!Number.isInteger(targetDecimals) || targetDecimals < 0 || targetDecimals > 36) {
        throw new Error(`Invalid targetDecimals: ${targetDecimals}`);
      }
      const raw = await this.abciQuery(
        "vm/qeval",
        `${this.config.oracleRealm}.GetPriceNormalized("${cleanFeed}", ${maxAgeSec}, ${targetDecimals})`
      );
      return parsePriceDataTupleOutput(raw, Math.max(1, Date.now() - started));
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        latencyMs: Math.max(1, Date.now() - started),
        raw: "",
      };
    }
  }

  /** Performs a zero-gas `oracle_v2.GetTWAPStrict` query enforcing freshness and minimum window samples. */
  async getTWAPStrict(
    feedID: string,
    windowSec: number,
    maxAgeSec = 0,
    minSamples = 2
  ): Promise<OnChainTwapResult> {
    const started = Date.now();
    try {
      const cleanFeed = assertSafeFeedId(feedID);
      if (!Number.isSafeInteger(windowSec) || windowSec <= 0) {
        throw new Error(`Invalid windowSec: ${windowSec}`);
      }
      if (!Number.isSafeInteger(maxAgeSec) || maxAgeSec < 0) {
        throw new Error(`Invalid maxAgeSec: ${maxAgeSec}`);
      }
      if (!Number.isInteger(minSamples) || minSamples < 0) {
        throw new Error(`Invalid minSamples: ${minSamples}`);
      }
      const raw = await this.abciQuery(
        "vm/qeval",
        `${this.config.oracleRealm}.GetTWAPStrict("${cleanFeed}", ${windowSec}, ${maxAgeSec}, ${minSamples})`
      );
      return parseUint64TupleOutput(raw, Math.max(1, Date.now() - started));
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        latencyMs: Math.max(1, Date.now() - started),
        raw: "",
      };
    }
  }

  /** Cryptographically verifies a Pull or Bolt bundle against this client's chain/realm domain. */
  async verifyBundle(
    bundle: PriceBundle,
    opts: Omit<VerifyBundleOptions, "chainId" | "realmPath"> = {}
  ): Promise<VerifiedBundleResult> {
    return verifyPriceBundle(bundle, {
      ...opts,
      chainId: this.config.chainId,
      realmPath: this.config.oracleRealm,
    });
  }

  /** Fetches the latest high-frequency signed BoltTickFrame for a single feed. */
  async fetchBoltTick(feedID: string, opts: { fresh?: boolean } = {}): Promise<BoltTickFrame> {
    const base = this.requireBoltUrl();
    const qs = opts.fresh ? "?fresh=1" : "";
    return this.fetchJson<BoltTickFrame>(`${base}/v1/ticks/${encodeURIComponent(feedID)}${qs}`);
  }

  /** Fetches the earliest cached BoltTickFrame strictly after `afterTs` (Unix seconds). */
  async fetchBoltTickAfter(
    feedID: string,
    afterTs: number,
    opts: { maxTs?: number } = {}
  ): Promise<BoltTickFrame> {
    const cleanFeed = feedID.trim();
    if (!cleanFeed) {
      throw new Error("AstroOracleClient: feedID is required");
    }
    if (!Number.isSafeInteger(afterTs) || afterTs <= 0) {
      throw new Error("AstroOracleClient: afterTs must be a positive unix timestamp");
    }
    if (opts.maxTs !== undefined && (!Number.isSafeInteger(opts.maxTs) || opts.maxTs <= afterTs)) {
      throw new Error("AstroOracleClient: maxTs must be greater than afterTs");
    }
    const base = this.requireBoltUrl();
    const params = new URLSearchParams({
      feed: cleanFeed,
      after_ts: String(afterTs),
    });
    if (opts.maxTs !== undefined) {
      params.set("max_ts", String(opts.maxTs));
    }
    return this.fetchJson<BoltTickFrame>(`${base}/v1/ticks/at?${params.toString()}`);
  }

  /** Fetches the latest BoltTickFrames across all active feeds. */
  async fetchAllBoltTicks(opts: { fresh?: boolean } = {}): Promise<BoltTickFrame[]> {
    const base = this.requireBoltUrl();
    const qs = opts.fresh ? "?fresh=1" : "";
    const res = await this.fetchJson<AllBoltTicksResponse>(`${base}/v1/ticks${qs}`);
    return Array.isArray(res.ticks) ? res.ticks : [];
  }

  /** Subscribes to live Astro Bolt ticks via WebSocket (`ws://`/`wss://`) with exponential reconnect backoff or SSE (`http(s)://`). */
  subscribeBoltStream(
    feeds: string[],
    onTick: (tick: BoltTickFrame) => void,
    opts: SubscribeBoltStreamOptions = {}
  ): { close: () => void } {
    const base = (opts.streamUrl || this.requireBoltUrl()).replace(/\/+$/, "");
    const qs = feeds.length > 0 ? `?feeds=${encodeURIComponent(feeds.join(","))}` : "";

    if (/^wss?:\/\//i.test(base)) {
      const wsUrl = base.endsWith("/ws") ? `${base}${qs}` : `${base}/v1/bolt/ws${qs}`;
      interface WsLike {
        onopen: ((ev?: unknown) => void) | null;
        onmessage: ((ev: { data: string }) => void) | null;
        onerror: ((ev: unknown) => void) | null;
        onclose: ((ev?: unknown) => void) | null;
        close: () => void;
      }
      const WsCtor = (globalThis as unknown as {
        WebSocket?: new (url: string) => WsLike;
      }).WebSocket;
      if (!WsCtor) {
        throw new Error("WebSocket is not available in this runtime");
      }

      const autoReconnect = opts.autoReconnect ?? true;
      const initialDelay = Math.max(10, Math.floor(opts.initialReconnectDelayMs ?? 500));
      const maxDelay = Math.max(initialDelay, Math.floor(opts.maxReconnectDelayMs ?? 15_000));
      const heartbeatTimeoutMs =
        opts.heartbeatTimeoutMs && opts.heartbeatTimeoutMs > 0 ? Math.floor(opts.heartbeatTimeoutMs) : 0;

      let closed = false;
      let attempt = 0;
      let activeWs: WsLike | null = null;
      let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
      let heartbeatTimer: ReturnType<typeof setTimeout> | null = null;

      const clearTimers = () => {
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        if (heartbeatTimer) {
          clearTimeout(heartbeatTimer);
          heartbeatTimer = null;
        }
      };

      const resetHeartbeat = (ws: WsLike) => {
        if (heartbeatTimer) {
          clearTimeout(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (heartbeatTimeoutMs > 0 && !closed) {
          heartbeatTimer = setTimeout(() => {
            if (!closed && activeWs === ws) {
              try {
                ws.close();
              } catch {
                // ignore close errors during watchdog reset
              }
            }
          }, heartbeatTimeoutMs);
        }
      };

      const connect = () => {
        if (closed) return;
        const ws = new WsCtor(wsUrl);
        activeWs = ws;

        ws.onopen = () => {
          if (closed || activeWs !== ws) return;
          attempt = 0;
          resetHeartbeat(ws);
          opts.onOpen?.();
        };

        ws.onmessage = (ev) => {
          if (closed || activeWs !== ws) return;
          resetHeartbeat(ws);
          dispatchBoltFrame(ev.data, onTick, opts.onError);
        };

        ws.onerror = (ev) => {
          if (closed || activeWs !== ws) return;
          opts.onError?.(ev);
        };

        ws.onclose = (ev) => {
          if (heartbeatTimer) {
            clearTimeout(heartbeatTimer);
            heartbeatTimer = null;
          }
          if (activeWs !== ws) return;
          activeWs = null;
          opts.onClose?.(ev);
          if (!closed && autoReconnect) {
            const delay = Math.min(maxDelay, initialDelay * 2 ** attempt);
            attempt += 1;
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              connect();
            }, delay);
          }
        };
      };

      connect();
      return {
        close: () => {
          closed = true;
          clearTimers();
          const ws = activeWs;
          activeWs = null;
          if (ws) {
            ws.onopen = null;
            ws.onmessage = null;
            ws.onerror = null;
            ws.onclose = null;
            ws.close();
            opts.onClose?.();
          }
        },
      };
    }

    const sseUrl = base.endsWith("/stream")
      ? `${base}${qs}`
      : base.includes("/api/bolt")
      ? `${base}/v1/stream${qs}`
      : `${base}/v1/bolt/stream${qs}`;

    const EsCtor = (globalThis as unknown as {
      EventSource?: new (url: string) => {
        onopen?: ((ev?: unknown) => void) | null;
        addEventListener: (type: string, fn: (ev: { data: string }) => void) => void;
        onerror: ((ev: unknown) => void) | null;
        close: () => void;
      };
    }).EventSource;
    if (!EsCtor) {
      throw new Error("EventSource is not available in this runtime");
    }
    const es = new EsCtor(sseUrl);
    es.onopen = () => opts.onOpen?.();
    es.addEventListener("tick", (ev) => {
      dispatchBoltFrame(ev.data, onTick, opts.onError);
    });
    es.onerror = (ev) => opts.onError?.(ev);
    return {
      close: () => {
        es.close();
        opts.onClose?.();
      },
    };
  }

  /** Fetches live Proof of Reserve attestation bundles across all configured reserves. */
  async fetchAllReserveProofs(): Promise<PoRProofBundle[]> {
    const base = this.requirePorUrl();
    const res = await this.fetchJson<AllPoRProofsResponse>(`${base}/v1/reserves`);
    return Array.isArray(res.reserves) ? res.reserves : [];
  }

  /** Fetches one signed Proof of Reserve attestation bundle (`stGNOT/GNOT`, `wBTC/BTC`, etc.). */
  async fetchReserveProof(reserveID: string): Promise<PoRProofBundle> {
    const base = this.requirePorUrl();
    return this.fetchJson<PoRProofBundle>(`${base}/v1/reserves/${encodeURIComponent(reserveID)}`);
  }

  /** Queries `por.ExportPoRJSON()` on Gno.land. */
  async getPoRState(realmPath = this.config.porRealm): Promise<PoRRealmState> {
    if (!realmPath) {
      throw new Error("AstroOracleClient: porRealm is required for getPoRState()");
    }
    const json = await this.qEval(realmPath, "ExportPoRJSON()");
    return JSON.parse(json) as PoRRealmState;
  }

  /** Queries `registry.ExportApplicationsJSON()` on Gno.land. */
  async getRegistryState(realmPath = this.config.registryRealm): Promise<RegistryRealmState> {
    if (!realmPath) {
      throw new Error("AstroOracleClient: registryRealm is required for getRegistryState()");
    }
    const json = await this.qEval(realmPath, "ExportApplicationsJSON()");
    return JSON.parse(json) as RegistryRealmState;
  }

  /** Builds a generic `/vm.m_call` message with optional attached Gno `send` coins. */
  buildCallMessage(params: {
    caller: string;
    pkgPath: string;
    func: string;
    args: string[];
    send?: string;
  }): AdenaMessage {
    return {
      type: "/vm.m_call",
      value: {
        caller: params.caller,
        send: validateSendCoins(params.send),
        pkg_path: params.pkgPath,
        func: params.func,
        args: params.args,
      },
    };
  }

  /** Builds an Adena `/vm.m_call` message for `por.UpdateReservePacked`. */
  buildPoRUpdateMessage(params: {
    caller: string;
    reserveID: string;
    packedAttestations: string;
    send?: string;
    porRealm?: string;
  }): AdenaMessage {
    const pkgPath = params.porRealm ?? this.config.porRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: porRealm is not configured");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "UpdateReservePacked",
      args: [params.reserveID, params.packedAttestations],
    });
  }

  /** Builds an Adena `/vm.m_call` message for `registry.ApplyAsSigner` (6 args v1, 7 args v2). */
  buildSignerApplyMessage(params: {
    caller: string;
    pubKeyHex: string;
    moniker: string;
    organization: string;
    region: string;
    contact: string;
    infraSpec: string;
    endpointUrl?: string;
    send?: string;
    registryRealm?: string;
  }): AdenaMessage {
    const pkgPath = params.registryRealm ?? this.config.registryRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: registryRealm is not configured");
    }
    const baseArgs = [
      params.pubKeyHex,
      params.moniker,
      params.organization,
      params.region,
      params.contact,
      params.infraSpec,
    ];
    const args = pkgPath.endsWith("/registry_v2")
      ? [...baseArgs, params.endpointUrl ?? ""]
      : baseArgs;
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "ApplyAsSigner",
      args,
    });
  }

  /** Builds an Adena `/vm.m_call` message for `registry_v2.WithdrawApplication`. */
  buildSignerWithdrawMessage(params: SignerWithdrawMsgParams): AdenaMessage {
    const pkgPath = params.registryRealm ?? this.config.registryRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: registryRealm is not configured");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "WithdrawApplication",
      args: [params.pubKeyHex],
    });
  }

  /** Builds an Admin `/vm.m_call` message for `ReviewApplication`. */
  buildSignerReviewMessage(params: SignerReviewMsgParams): AdenaMessage {
    const pkgPath = params.registryRealm ?? this.config.registryRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: registryRealm is not configured");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "ReviewApplication",
      args: [params.pubKeyHex, params.status, params.note],
    });
  }

  /** Fetches health and quorum metadata from Astro VRF API (`GET /health`). */
  async fetchVrfHealth(): Promise<VrfHealth> {
    const base = this.requireVrfUrl();
    return this.fetchJson<VrfHealth>(`${base}/health`);
  }

  /** Generates a deterministic M-of-N Ed25519 VRF proof bundle (`POST /v1/prove`). */
  async proveVrf(params: VrfProveParams): Promise<VrfProveResponse> {
    const base = this.requireVrfUrl();
    if (!Number.isInteger(params.num_words) || params.num_words < 1 || params.num_words > 8) {
      throw new RangeError(`proveVrf: num_words must be 1..8, got ${params.num_words}`);
    }
    return this.fetchJson<VrfProveResponse>(
      `${base}/v1/prove`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          request_id: String(params.request_id),
          seed: params.seed,
          requester: params.requester,
          request_height: String(params.request_height),
          num_words: params.num_words,
          ...(params.vrf_realm ? { vrf_realm: params.vrf_realm } : {}),
        }),
      },
      false
    );
  }

  /** Verifies an off-chain Astro VRF proof bundle (`POST /v1/verify`). */
  async verifyVrfProof(payload: VrfProveResponse): Promise<VrfVerifyResponse> {
    const base = this.requireVrfUrl();
    return this.fetchJson<VrfVerifyResponse>(
      `${base}/v1/verify`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      false
    );
  }

  /** Queries `vrf.ExportVRFJSON()` on Gno.land. */
  async getVrfState(realmPath = this.config.vrfRealm): Promise<VrfRealmState> {
    if (!realmPath) {
      throw new Error("AstroOracleClient: vrfRealm is required for getVrfState()");
    }
    const json = await this.qEval(realmPath, "ExportVRFJSON()");
    return JSON.parse(json) as VrfRealmState;
  }

  /** Queries `vrf.GetRequestJSON(id)` on Gno.land. */
  async getVrfRequest(
    requestId: number | bigint,
    realmPath = this.config.vrfRealm
  ): Promise<VrfRequestRecord | null> {
    if (!realmPath) {
      throw new Error("AstroOracleClient: vrfRealm is required for getVrfRequest()");
    }
    const idBig = toBigIntArg(requestId, "requestId");
    const raw = await this.qEval(realmPath, `GetRequestJSON(${idBig})`);
    const parsed = JSON.parse(raw) as { found: boolean; request?: VrfRequestRecord };
    return parsed.found && parsed.request ? parsed.request : null;
  }

  /** Builds an Adena `/vm.m_call` message for `vrf.RequestRandomWords` (3 args). */
  buildVrfRequestMessage(params: VrfRequestMsgParams): AdenaMessage {
    const pkgPath = params.vrfRealm ?? this.config.vrfRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: vrfRealm is not configured");
    }
    if (!Number.isInteger(params.numWords) || params.numWords < 1 || params.numWords > 8) {
      throw new RangeError(`buildVrfRequestMessage: numWords must be 1..8, got ${params.numWords}`);
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "RequestRandomWords",
      args: [params.seed, String(params.numWords), params.memo ?? ""],
    });
  }

  /** Builds an Adena `/vm.m_call` message for `vrf.FulfillRandomWords` (2 args). */
  buildVrfFulfillMessage(params: VrfFulfillMsgParams): AdenaMessage {
    const pkgPath = params.vrfRealm ?? this.config.vrfRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: vrfRealm is not configured");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "FulfillRandomWords",
      args: [String(params.requestId), params.packedProofs],
    });
  }

  /** Builds an Adena `/vm.m_call` message for `vrf.CancelExpiredRequest` (1 arg). */
  buildVrfCancelMessage(params: VrfCancelMsgParams): AdenaMessage {
    const pkgPath = params.vrfRealm ?? this.config.vrfRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: vrfRealm is not configured");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "CancelExpiredRequest",
      args: [String(params.requestId)],
    });
  }

  /** Fetches health and allowlisted hosts from Astro Functions API (`GET /health`). */
  async fetchFunctionsHealth(): Promise<FunctionsHealth> {
    const base = this.requireFunctionsUrl();
    return this.fetchJson<FunctionsHealth>(`${base}/health`);
  }

  /** Fetches built-in allowlisted presets from Astro Functions API (`GET /v1/presets`). */
  async fetchFunctionsPresets(): Promise<FunctionsPresetsResponse> {
    const base = this.requireFunctionsUrl();
    return this.fetchJson<FunctionsPresetsResponse>(`${base}/v1/presets`);
  }

  /** Executes an SSRF-guarded HTTPS JSONPath query and obtains M-of-N Ed25519 attestations (`POST /v1/execute`). */
  async executeFunction(params: FunctionExecuteParams): Promise<FunctionsExecuteResponse> {
    const base = this.requireFunctionsUrl();
    if (!params.json_path.trim()) {
      throw new Error("executeFunction: json_path must be non-empty (use $ for root scalar)");
    }
    return this.fetchJson<FunctionsExecuteResponse>(
      `${base}/v1/execute`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(params.request_id !== undefined ? { request_id: String(params.request_id) } : {}),
          url: params.url,
          json_path: params.json_path.trim(),
          value_type: params.value_type,
          ...(params.functions_realm ? { functions_realm: params.functions_realm } : {}),
        }),
      },
      false
    );
  }

  /** Verifies an off-chain Astro Functions attestation bundle (`POST /v1/verify`). */
  async verifyFunctionAttestation(
    payload: FunctionsExecuteResponse
  ): Promise<FunctionsVerifyResponse> {
    const base = this.requireFunctionsUrl();
    return this.fetchJson<FunctionsVerifyResponse>(
      `${base}/v1/verify`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
      false
    );
  }

  /** Queries `functions.ExportFunctionsJSON()` on Gno.land. */
  async getFunctionsState(realmPath = this.config.functionsRealm): Promise<FunctionsRealmState> {
    if (!realmPath) {
      throw new Error("AstroOracleClient: functionsRealm is required for getFunctionsState()");
    }
    const json = await this.qEval(realmPath, "ExportFunctionsJSON()");
    return JSON.parse(json) as FunctionsRealmState;
  }

  /** Queries `functions.GetResultJSON(id)` on Gno.land. */
  async getFunctionResult(
    requestId: number | bigint,
    realmPath = this.config.functionsRealm
  ): Promise<FunctionRequestRecord | null> {
    if (!realmPath) {
      throw new Error("AstroOracleClient: functionsRealm is required for getFunctionResult()");
    }
    const idBig = toBigIntArg(requestId, "requestId");
    const raw = await this.qEval(realmPath, `GetResultJSON(${idBig})`);
    const parsed = JSON.parse(raw) as { found: boolean; request?: FunctionRequestRecord };
    return parsed.found && parsed.request ? parsed.request : null;
  }

  /** Builds an Adena `/vm.m_call` message for `functions.SendRequest` (4 args). */
  buildFunctionSendMessage(params: FunctionSendMsgParams): AdenaMessage {
    const pkgPath = params.functionsRealm ?? this.config.functionsRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: functionsRealm is not configured");
    }
    if (!params.jsonPath.trim()) {
      throw new Error("buildFunctionSendMessage: jsonPath must be non-empty");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "SendRequest",
      args: [params.url.trim(), params.jsonPath.trim(), params.valueType, params.memo ?? ""],
    });
  }

  /** Builds an Adena `/vm.m_call` message for `functions.FulfillRequest` (4 args). */
  buildFunctionFulfillMessage(params: FunctionFulfillMsgParams): AdenaMessage {
    const pkgPath = params.functionsRealm ?? this.config.functionsRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: functionsRealm is not configured");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "FulfillRequest",
      args: [
        String(params.requestId),
        String(params.httpStatus),
        params.resultValue,
        params.packedAttestations,
      ],
    });
  }

  /** Builds an Adena `/vm.m_call` message for `functions.CancelExpiredRequest` (1 arg). */
  buildFunctionCancelMessage(params: FunctionCancelMsgParams): AdenaMessage {
    const pkgPath = params.functionsRealm ?? this.config.functionsRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: functionsRealm is not configured");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "CancelExpiredRequest",
      args: [String(params.requestId)],
    });
  }

  /**
   * Builds an Adena `/vm.m_call` message for Phase 1 `bolt.CommitPerpOrder` (v1).
   * @deprecated Use `buildBoltV2CommitMessage()` for `bolt_v2`.
   */
  buildBoltCommitMessage(params: BoltCommitParams): AdenaMessage {
    const pkgPath = params.boltRealm ?? this.config.boltRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: boltRealm is not configured");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "CommitPerpOrder",
      args: [
        params.feedID,
        params.side,
        String(params.sizeUSD),
        String(params.leverageBps),
        String(params.refPrice),
        String(params.maxSlippageBps),
      ],
    });
  }

  /**
   * Builds an Adena `/vm.m_call` message for Phase 2 `bolt.SettlePerpOrderWithBolt` (v1).
   * @deprecated Use `buildBoltV2SettleMessage()` for `bolt_v2`.
   */
  buildBoltSettleMessage(params: BoltSettleParams): AdenaMessage {
    const pkgPath = params.boltRealm ?? this.config.boltRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: boltRealm is not configured");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "SettlePerpOrderWithBolt",
      args: [String(params.orderID), String(params.streamSeq), params.packedObservations],
    });
  }

  /** Builds an Adena `/vm.m_call` message for Phase 1 `bolt_v2.CommitOrder` (directional slippage). */
  buildBoltV2CommitMessage(params: BoltCommitV2Params): AdenaMessage {
    const pkgPath = params.boltRealm ?? this.config.boltRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: boltRealm is not configured");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "CommitOrder",
      args: [
        params.feedID,
        params.side,
        String(params.sizeUSD),
        String(params.leverageBps),
        String(params.acceptablePrice),
      ],
    });
  }

  /** Builds an Adena `/vm.m_call` message for Phase 2 `bolt_v2.SettleOrder` (parallel-safe, no caller seq). */
  buildBoltV2SettleMessage(params: BoltSettleV2Params): AdenaMessage {
    const pkgPath = params.boltRealm ?? this.config.boltRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: boltRealm is not configured");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "SettleOrder",
      args: [String(params.orderID), params.packedObservations],
    });
  }

  /** Builds an Adena `/vm.m_call` message for `bolt_v2.CancelExpiredOrder` (allowed only after `max_settle_window_sec`). */
  buildBoltCancelMessage(params: BoltCancelV2Params): AdenaMessage {
    const pkgPath = params.boltRealm ?? this.config.boltRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: boltRealm is not configured");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "CancelExpiredOrder",
      args: [String(params.orderID)],
    });
  }

  /** Builds an Admin `/vm.m_call` recovery message for `oracle_v2.ForceSyncPricePacked`. */
  buildForceSyncMessage(params: ForceSyncPriceParams): AdenaMessage {
    const cleanFeed = assertSafeFeedId(params.feedID);
    const cleanPacked = assertSafePackedObs(params.packedObservations);
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath: params.oracleRealm ?? this.config.oracleRealm,
      func: "ForceSyncPricePacked",
      args: [cleanFeed, cleanPacked],
    });
  }

  /** Builds an Admin `/vm.m_call` message for `oracle_v2.RegisterFeed` (10 args). */
  buildRegisterFeedV2Message(params: RegisterFeedV2Params): AdenaMessage {
    const cleanFeed = assertSafeFeedId(params.feedID);
    if (!Number.isInteger(params.decimals) || params.decimals < 0 || params.decimals > 36) {
      throw new RangeError(`RegisterFeed: invalid decimals ${params.decimals}`);
    }
    if (!Number.isInteger(params.historyCap) || params.historyCap < 0 || params.historyCap > MAX_HISTORY_CAP) {
      throw new RangeError(`RegisterFeed: historyCap must be within [0, ${MAX_HISTORY_CAP}]`);
    }
    const bounds = validateFeedV2Bounds(params);
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath: params.oracleRealm ?? this.config.oracleRealm,
      func: "RegisterFeed",
      args: [
        cleanFeed,
        String(params.decimals),
        String(bounds.heartbeatSec),
        String(bounds.maxDeviationBps),
        String(bounds.maxDeviationCeilingBps),
        String(bounds.deviationStepBpsPerHr),
        String(bounds.maxPublishAgeSec),
        String(bounds.maxFutureSkewSec),
        String(bounds.maxSpreadSec),
        String(params.historyCap),
      ],
    });
  }

  /** Builds an Admin `/vm.m_call` message for `oracle_v2.UpdateFeedConfig` (8 args). */
  buildUpdateFeedConfigV2Message(params: UpdateFeedConfigV2Params): AdenaMessage {
    const cleanFeed = assertSafeFeedId(params.feedID);
    const bounds = validateFeedV2Bounds(params);
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath: params.oracleRealm ?? this.config.oracleRealm,
      func: "UpdateFeedConfig",
      args: [
        cleanFeed,
        String(bounds.heartbeatSec),
        String(bounds.maxDeviationBps),
        String(bounds.maxDeviationCeilingBps),
        String(bounds.deviationStepBpsPerHr),
        String(bounds.maxPublishAgeSec),
        String(bounds.maxFutureSkewSec),
        String(bounds.maxSpreadSec),
      ],
    });
  }

  /** Evaluates a Gno `vm/qrender` query on the configured oracle realm. */
  async qRender(pathArg = "", realmPath = this.config.oracleRealm): Promise<string> {
    const clean = pathArg.replace(/^:+/, "");
    return this.abciQuery("vm/qrender", `${realmPath}:${clean}`);
  }

  /** Executes a Gno `vm/qeval` expression and unwraps the returned Gno `( "..." string )` literal. */
  async qEval(realmPath: string, expr: string): Promise<string> {
    const raw = await this.abciQuery("vm/qeval", `${realmPath}.${expr}`);
    return unwrapGnoStringResult(raw);
  }

  /** Builds an Adena `/vm.m_call` message for `oracle.UpdatePricePacked`. */
  buildUpdatePriceMessage(params: {
    caller: string;
    feedID: string;
    packedObservations: string;
    send?: string;
  }): AdenaMessage {
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath: this.config.oracleRealm,
      func: "UpdatePricePacked",
      args: [params.feedID, params.packedObservations],
    });
  }

  /** Builds an Adena `/vm.m_call` message for `oracle.UpdatePricesBatchPacked`. */
  buildBatchUpdateMessage(params: {
    caller: string;
    packedBatch: string;
    send?: string;
  }): AdenaMessage {
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath: this.config.oracleRealm,
      func: "UpdatePricesBatchPacked",
      args: [params.packedBatch],
    });
  }

  /** Builds a consumer realm `/vm.m_call` message attaching packed Pull-Oracle observations. */
  buildConsumerPullMessage(params: {
    caller: string;
    pkgPath: string;
    func: string;
    args: string[];
    send?: string;
  }): AdenaMessage {
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath: params.pkgPath,
      func: params.func,
      args: params.args,
    });
  }

  /** Executes one or more atomic `/vm.m_call` messages in a single Adena Wallet signature popup. */
  async executeMessagesViaAdena(
    params: ExecuteMessagesParams & { adena?: AdenaProvider }
  ): Promise<string> {
    if (!params.messages || params.messages.length === 0) {
      throw new Error("AstroOracleClient: executeMessagesViaAdena requires at least one message");
    }
    const adena = resolveAdena(params.adena);
    await getAdenaAddress(adena, this.config.chainId, params.strictNetwork ?? true);
    const normalized = params.messages.map((m) => ({
      ...m,
      value: {
        ...m.value,
        send: validateSendCoins(m.value.send),
      },
    }));
    return broadcastAdena(adena, {
      messages: normalized,
      gasFee: params.gasFee ?? DEFAULT_GAS_FEE,
      gasWanted: params.gasWanted ?? DEFAULT_GAS_WANTED,
      memo: params.memo ?? "AstroOracle Batch Call",
    });
  }

  /** Fetches a fresh Pull bundle and submits `oracle.UpdatePricePacked` via Adena Wallet. */
  async executePullViaAdena(
    feedID: string,
    opts: PullOptions & { gasFee?: number; gasWanted?: number; memo?: string; adena?: AdenaProvider } = {}
  ): Promise<{ txHash: string; bundle: PriceBundle }> {
    const adena = resolveAdena(opts.adena);
    const caller = await getAdenaAddress(adena, this.config.chainId, true);
    const bundle = await this.fetchPullBundle(feedID, opts);
    const msg = this.buildUpdatePriceMessage({
      caller,
      feedID,
      packedObservations: bundle.packed_observations,
    });
    const txHash = await broadcastAdena(adena, {
      messages: [msg],
      gasFee: opts.gasFee ?? DEFAULT_GAS_FEE,
      gasWanted: opts.gasWanted ?? DEFAULT_GAS_WANTED,
      memo: opts.memo ?? `AstroOracle Pull: ${feedID}`,
    });
    return { txHash, bundle };
  }

  /** Fetches a fresh Pull bundle and executes any DeFi realm call atomically via Adena Wallet. */
  async executeWithPullViaAdena(
    params: AtomicPullCallParams & { adena?: AdenaProvider }
  ): Promise<{ txHash: string; bundle: PriceBundle }> {
    const adena = resolveAdena(params.adena);
    const caller = params.caller || (await getAdenaAddress(adena, this.config.chainId, params.strictNetwork ?? true));
    if (params.caller) {
      await getAdenaAddress(adena, this.config.chainId, params.strictNetwork ?? true);
    }
    const bundle = await this.fetchPullBundle(params.feedID, params.pullOptions);
    const args = params.buildArgs
      ? params.buildArgs(bundle.packed_observations, bundle)
      : [...(params.args ?? []), bundle.packed_observations];

    const msg = this.buildConsumerPullMessage({
      caller,
      send: params.send,
      pkgPath: params.pkgPath,
      func: params.func,
      args,
    });
    const txHash = await broadcastAdena(adena, {
      messages: [msg],
      gasFee: params.gasFee ?? DEFAULT_GAS_FEE,
      gasWanted: params.gasWanted ?? DEFAULT_GAS_WANTED,
      memo: params.memo ?? `AstroOracle Atomic Pull: ${params.func}`,
    });
    return { txHash, bundle };
  }

  // --- AstroOracle v3 Merkle Batch, Pull & Fee Escrow ---

  /** Fetches the latest quorum-signed v3 Merkle batch envelope from the Aggregator (`GET /v3/batch`). */
  async fetchV3Batch(): Promise<V3BatchApiResponse> {
    const agg = this.requireAggregator();
    return this.fetchJson<V3BatchApiResponse>(`${agg}/v3/batch`);
  }

  /** Fetches a signed single-feed v3 Merkle inclusion proof (`GET /v3/pull/{feedIdOrName}`). */
  async fetchV3Pull(feedIdOrName: string | number): Promise<V3PullApiResponse> {
    const agg = this.requireAggregator();
    const key =
      typeof feedIdOrName === "number"
        ? String(feedIdOrName)
        : encodeURIComponent(feedIdOrName.trim().toUpperCase()).replace(/%2F/g, "/");
    return this.fetchJson<V3PullApiResponse>(`${agg}/v3/pull/${key}`);
  }

  /** Queries `committee.ExportCommitteeJSON()` on Gno.land. */
  async getV3CommitteeState(committeeRealm = this.config.committeeRealm): Promise<V3CommitteeState> {
    if (!committeeRealm) {
      throw new Error("AstroOracleClient: committeeRealm is not configured");
    }
    const json = await this.qEval(committeeRealm, "ExportCommitteeJSON()");
    return JSON.parse(json) as V3CommitteeState;
  }

  /** Queries `fee_escrow.ExportEscrowJSON()` on Gno.land. */
  async getV3EscrowState(feeEscrowRealm = this.config.feeEscrowRealm): Promise<V3EscrowState> {
    if (!feeEscrowRealm) {
      throw new Error("AstroOracleClient: feeEscrowRealm is not configured");
    }
    const json = await this.qEval(feeEscrowRealm, "ExportEscrowJSON()");
    return JSON.parse(json) as V3EscrowState;
  }

  /** Queries `oracle_v3.ExportStateJSON()` on Gno.land. */
  async getV3OracleState(oracleV3Realm = this.config.oracleV3Realm): Promise<V3OracleState> {
    if (!oracleV3Realm) {
      throw new Error("AstroOracleClient: oracleV3Realm is not configured");
    }
    const json = await this.qEval(oracleV3Realm, "ExportStateJSON()");
    return JSON.parse(json) as V3OracleState;
  }

  /** Queries a sponsor's prepaid `ugnot` subscription balance on `fee_escrow`. */
  async getV3Subscription(sponsorAddr: string, feeEscrowRealm = this.config.feeEscrowRealm): Promise<bigint> {
    if (!feeEscrowRealm) {
      throw new Error("AstroOracleClient: feeEscrowRealm is not configured");
    }
    const safeAddr = sponsorAddr.trim();
    if (!/^[a-z0-9]{1,90}$/.test(safeAddr)) {
      throw new Error(`AstroOracleClient: invalid address ${safeAddr}`);
    }
    const raw = await this.qEval(feeEscrowRealm, `SubscriptionOf("${safeAddr}")`);
    const m = raw.match(/^\((\d+)\s+uint64\)$/);
    return m ? BigInt(m[1]) : 0n;
  }

  /** Queries claimable validator `ugnot` rewards on `fee_escrow`. */
  async getV3ValidatorReward(validatorAddr: string, feeEscrowRealm = this.config.feeEscrowRealm): Promise<bigint> {
    if (!feeEscrowRealm) {
      throw new Error("AstroOracleClient: feeEscrowRealm is not configured");
    }
    const safeAddr = validatorAddr.trim();
    if (!/^[a-z0-9]{1,90}$/.test(safeAddr)) {
      throw new Error(`AstroOracleClient: invalid address ${safeAddr}`);
    }
    const raw = await this.qEval(feeEscrowRealm, `ValidatorRewardOf("${safeAddr}")`);
    const m = raw.match(/^\((\d+)\s+uint64\)$/);
    return m ? BigInt(m[1]) : 0n;
  }

  /** Builds an Adena `/vm.m_call` message for `oracle_v3.UpdateBatchBase64`. */
  buildUpdateBatchV3Message(params: UpdateBatchV3MsgParams): AdenaMessage {
    const pkgPath = params.oracleV3Realm ?? this.config.oracleV3Realm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: oracleV3Realm is not configured");
    }
    if (!params.batchBase64.trim()) {
      throw new Error("AstroOracleClient: batchBase64 must be non-empty");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "UpdateBatchBase64",
      args: [params.batchBase64.trim()],
    });
  }

  /** Builds an Adena `/vm.m_call` message for `oracle_v3.VerifyAndUpdatePullBase64`. */
  buildVerifyAndUpdatePullV3Message(params: VerifyAndUpdatePullV3MsgParams): AdenaMessage {
    const pkgPath = params.oracleV3Realm ?? this.config.oracleV3Realm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: oracleV3Realm is not configured");
    }
    if (!params.pullBase64.trim()) {
      throw new Error("AstroOracleClient: pullBase64 must be non-empty");
    }
    const minTs = params.minTimestamp !== undefined ? toBigIntArg(params.minTimestamp, "minTimestamp") : 0n;
    const maxAge = params.maxAgeSec !== undefined ? toBigIntArg(params.maxAgeSec, "maxAgeSec") : 0n;
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "VerifyAndUpdatePullBase64",
      args: [params.pullBase64.trim(), String(minTs), String(maxAge)],
    });
  }

  /** Builds an Adena `/vm.m_call` message for `fee_escrow.DepositSubscription`. */
  buildDepositSubscriptionMessage(params: DepositSubscriptionMsgParams): AdenaMessage {
    const pkgPath = params.feeEscrowRealm ?? this.config.feeEscrowRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: feeEscrowRealm is not configured");
    }
    const cleanSend = validateSendCoins(params.send);
    if (!cleanSend) {
      throw new Error("AstroOracleClient: deposit requires positive send coins (e.g. 100000ugnot)");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: cleanSend,
      pkgPath,
      func: "DepositSubscription",
      args: [],
    });
  }

  /** Builds an Adena `/vm.m_call` message for `fee_escrow.WithdrawSubscription`. */
  buildWithdrawSubscriptionMessage(params: WithdrawSubscriptionMsgParams): AdenaMessage {
    const pkgPath = params.feeEscrowRealm ?? this.config.feeEscrowRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: feeEscrowRealm is not configured");
    }
    const amt = toBigIntArg(params.amountUgnot, "amountUgnot");
    if (amt <= 0n) {
      throw new RangeError("amountUgnot must be positive");
    }
    return this.buildCallMessage({
      caller: params.caller,
      pkgPath,
      func: "WithdrawSubscription",
      args: [String(amt)],
    });
  }

  /** Builds an Adena `/vm.m_call` message for `fee_escrow.ClaimValidatorRewards`. */
  buildClaimValidatorRewardsMessage(params: ClaimValidatorRewardsMsgParams): AdenaMessage {
    const pkgPath = params.feeEscrowRealm ?? this.config.feeEscrowRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: feeEscrowRealm is not configured");
    }
    return this.buildCallMessage({
      caller: params.caller,
      pkgPath,
      func: "ClaimValidatorRewards",
      args: [],
    });
  }

  /** Generates a copy-ready `gnokey maketx call` CLI invocation. */
  buildGnokeyCommand(params: {
    func: string;
    args: string[];
    pkgPath?: string;
    send?: string;
    keyName?: string;
    gasFee?: string;
    gasWanted?: string;
    maxDeposit?: string;
  }): string {
    const parts = [
      "gnokey maketx call",
      `-pkgpath "${escapeDoubleQuotedShellArg(params.pkgPath ?? this.config.oracleRealm)}"`,
      `-func "${escapeDoubleQuotedShellArg(params.func)}"`,
    ];
    const cleanSend = validateSendCoins(params.send);
    if (cleanSend) {
      parts.push(`-send "${escapeDoubleQuotedShellArg(cleanSend)}"`);
    }
    for (const a of params.args) {
      parts.push(`-args "${escapeDoubleQuotedShellArg(a)}"`);
    }
    parts.push(
      `-gas-fee ${params.gasFee ?? "150000ugnot"}`,
      `-gas-wanted ${params.gasWanted ?? "60000000"}`,
      `-max-deposit ${params.maxDeposit ?? "5000000ugnot"}`,
      `-chainid "${escapeDoubleQuotedShellArg(this.config.chainId)}"`,
      `-remote "${escapeDoubleQuotedShellArg(this.config.rpcUrl)}"`,
      params.keyName ?? "<your-key-name>"
    );
    return parts.join(" ");
  }

  private requireAggregator(): string {
    if (!this.config.aggregatorUrl) {
      throw new Error("AstroOracleClient: aggregatorUrl is required for Pull-API calls");
    }
    return this.config.aggregatorUrl;
  }

  private requireBoltUrl(): string {
    if (this.config.boltUrl) {
      return this.config.boltUrl;
    }
    if (this.config.aggregatorUrl) {
      return this.config.aggregatorUrl;
    }
    throw new Error("AstroOracleClient: boltUrl is required for Bolt stream calls");
  }

  private requirePorUrl(): string {
    if (this.config.porUrl) {
      return this.config.porUrl;
    }
    throw new Error("AstroOracleClient: porUrl is required for Proof of Reserve API calls");
  }

  private requireVrfUrl(): string {
    if (this.config.vrfUrl) {
      return this.config.vrfUrl;
    }
    throw new Error("AstroOracleClient: vrfUrl is required for Astro VRF API calls");
  }

  private requireFunctionsUrl(): string {
    if (this.config.functionsUrl) {
      return this.config.functionsUrl;
    }
    throw new Error("AstroOracleClient: functionsUrl is required for Astro Functions API calls");
  }

  private async abciQuery(path: string, data: string): Promise<string> {
    const payload = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "abci_query",
      params: { path, data: encodeBase64Utf8(data) },
    });
    let lastErr: Error = new Error("No RPC endpoint configured");

    for (const endpoint of this.rpcEndpoints) {
      try {
        const resp = await this.fetchJson<{
          error?: { message?: string; data?: string };
          result?: {
            response?: {
              ResponseBase?: { Error?: unknown; Data?: string | null; Log?: string };
              Error?: unknown;
              Data?: string | null;
              Log?: string;
            };
          };
        }>(
          endpoint,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: payload,
          },
          true
        );

        if (resp.error) {
          throw new AbciApplicationError(resp.error.data || resp.error.message || "TM2 RPC error");
        }
        const base = resp.result?.response?.ResponseBase ?? resp.result?.response;
        if (!base) {
          throw new Error("Malformed ABCI query response");
        }
        if (base.Error) {
          throw new AbciApplicationError(base.Log || JSON.stringify(base.Error));
        }
        return base.Data ? decodeBase64Utf8(base.Data) : "";
      } catch (err) {
        if (err instanceof AbciApplicationError) {
          throw new Error(err.message);
        }
        lastErr = err instanceof Error ? err : new Error(String(err));
      }
    }
    throw lastErr;
  }

  private async fetchJson<T>(
    url: string,
    init?: RequestInit,
    retryable = !init?.method || init.method.toUpperCase() === "GET"
  ): Promise<T> {
    const attempts = retryable ? this.maxRetries + 1 : 1;
    let lastErr: Error = new Error(`Failed request to ${url}`);

    for (let attempt = 0; attempt < attempts; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const res = await fetch(url, { ...init, signal: controller.signal });
        if (!res.ok) {
          const text = await res.text().catch(() => "");
          throw new HttpStatusError(
            res.status,
            `HTTP ${res.status} from ${url}${text ? `: ${text}` : ""}`
          );
        }
        return (await res.json()) as T;
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error(String(err));
        const transient =
          !(err instanceof HttpStatusError) || err.status === 429 || err.status >= 500;
        if (!transient || attempt + 1 >= attempts) {
          throw lastErr;
        }
      } finally {
        clearTimeout(timer);
      }
      await sleep(this.retryDelayMs * 2 ** attempt);
    }
    throw lastErr;
  }
}

function validateFeedV2Bounds(params: {
  heartbeatSec: number | bigint;
  maxDeviationBps: number | bigint;
  maxDeviationCeilingBps: number | bigint;
  deviationStepBpsPerHr: number | bigint;
  maxPublishAgeSec: number | bigint;
  maxFutureSkewSec: number | bigint;
  maxSpreadSec: number | bigint;
}) {
  const heartbeatSec = toBigIntArg(params.heartbeatSec, "heartbeatSec");
  const maxDeviationBps = toBigIntArg(params.maxDeviationBps, "maxDeviationBps");
  const maxDeviationCeilingBps = toBigIntArg(params.maxDeviationCeilingBps, "maxDeviationCeilingBps");
  const deviationStepBpsPerHr = toBigIntArg(params.deviationStepBpsPerHr, "deviationStepBpsPerHr");
  const maxPublishAgeSec = toBigIntArg(params.maxPublishAgeSec, "maxPublishAgeSec");
  const maxFutureSkewSec = toBigIntArg(params.maxFutureSkewSec, "maxFutureSkewSec");
  const maxSpreadSec = toBigIntArg(params.maxSpreadSec, "maxSpreadSec");

  if (maxSpreadSec <= 0n) {
    throw new RangeError("maxSpreadSec must be positive");
  }
  if (heartbeatSec <= 0n || maxPublishAgeSec <= 0n || maxFutureSkewSec < 0n) {
    throw new RangeError("Invalid feed age/skew/heartbeat bounds");
  }
  if (
    maxDeviationBps < 0n ||
    maxDeviationCeilingBps < 0n ||
    deviationStepBpsPerHr < 0n ||
    maxDeviationBps > MAX_DEVIATION_HARD_CAP_BPS ||
    maxDeviationCeilingBps > MAX_DEVIATION_HARD_CAP_BPS
  ) {
    throw new RangeError(`Deviation bounds must be within [0, ${MAX_DEVIATION_HARD_CAP_BPS}] bps`);
  }
  if (maxDeviationBps > 0n && maxDeviationCeilingBps > 0n && maxDeviationCeilingBps < maxDeviationBps) {
    throw new RangeError("maxDeviationCeilingBps must be >= maxDeviationBps when both are non-zero");
  }
  return {
    heartbeatSec,
    maxDeviationBps,
    maxDeviationCeilingBps,
    deviationStepBpsPerHr,
    maxPublishAgeSec,
    maxFutureSkewSec,
    maxSpreadSec,
  };
}

function extractTupleError(errLine: string): string | null {
  const errStrMatch = errLine.match(/\("((?:\\.|[^"\\])*)"\s+string\)/);
  if (errStrMatch) {
    try {
      return JSON.parse(`"${errStrMatch[1]}"`) as string;
    } catch {
      return errStrMatch[1];
    }
  }
  return null;
}

/** Parses a two-value `(types_v2.PriceData, error)` TM2 `vm/qeval` tuple response. */
export function parsePriceDataTupleOutput(raw: string, latencyMs = 0): OnChainPriceResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Empty vm/qeval response", latencyMs, raw };
  }
  const lines = trimmed.split(/\r?\n/);
  const dataLine = lines[0] ?? "";
  const errLine = lines.slice(1).join("\n").trim();

  const errMsg = extractTupleError(errLine);
  if (errMsg !== null) {
    return { ok: false, error: errMsg, latencyMs, raw };
  }

  if (errLine === "(undefined)" || /^\(nil\b/.test(errLine)) {
    const structMatch = dataLine.match(
      /\(struct\{\("([^"]*)"\s+string\),\((\d+)\s+uint64\),\((\d+)\s+uint8\),\((-?\d+)\s+int64\),\((-?\d+)\s+int64\),\((\d+)\s+uint64\),\((-?\d+)\s+int\)\}/
    );
    if (structMatch) {
      return {
        ok: true,
        feedId: structMatch[1],
        price: Number(structMatch[2]),
        priceBigInt: BigInt(structMatch[2]),
        decimals: Number(structMatch[3]),
        timestamp: Number(structMatch[4]),
        blockHeight: Number(structMatch[5]),
        roundId: Number(structMatch[6]),
        signerCount: Number(structMatch[7]),
        latencyMs,
        raw,
      };
    }
  }

  return {
    ok: false,
    error: errLine || "Unexpected vm/qeval tuple response",
    latencyMs,
    raw,
  };
}

/** Parses a two-value `(uint64, error)` TM2 `vm/qeval` tuple response (e.g. `GetTWAPStrict`). */
export function parseUint64TupleOutput(raw: string, latencyMs = 0): OnChainTwapResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Empty vm/qeval response", latencyMs, raw };
  }
  const lines = trimmed.split(/\r?\n/);
  const valLine = (lines[0] ?? "").trim();
  const errLine = lines.slice(1).join("\n").trim();

  const errMsg = extractTupleError(errLine);
  if (errMsg !== null) {
    return { ok: false, error: errMsg, latencyMs, raw };
  }

  if (errLine === "(undefined)" || /^\(nil\b/.test(errLine)) {
    const valMatch = valLine.match(/^\((\d+)\s+uint64\)$/);
    if (valMatch) {
      return {
        ok: true,
        price: Number(valMatch[1]),
        priceBigInt: BigInt(valMatch[1]),
        latencyMs,
        raw,
      };
    }
  }

  return {
    ok: false,
    error: errLine || "Unexpected vm/qeval tuple response",
    latencyMs,
    raw,
  };
}

export function unwrapGnoStringResult(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^\("((?:[^"\\]|\\.)*)"\s+string\)$/s);
  if (match) {
    return JSON.parse(`"${match[1]}"`) as string;
  }
  const idx = trimmed.indexOf('("');
  const end = trimmed.lastIndexOf('" string)');
  if (idx !== -1 && end > idx) {
    return JSON.parse(`"${trimmed.slice(idx + 2, end)}"`) as string;
  }
  return trimmed;
}

function encodeBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function decodeBase64Utf8(b64: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function resolveAdena(override?: AdenaProvider): AdenaProvider {
  const provider = override ?? (globalThis as { adena?: AdenaProvider }).adena;
  if (!provider) {
    throw new Error("Adena Wallet not found on globalThis.adena");
  }
  return provider;
}

async function getAdenaAddress(
  adena: AdenaProvider,
  chainId: string,
  strictNetwork = false
): Promise<string> {
  if (adena.AddEstablish) {
    await adena.AddEstablish("AstroOracle SDK").catch(() => undefined);
  }
  if (adena.SwitchNetwork) {
    try {
      const sw = (await adena.SwitchNetwork(chainId)) as
        | { code?: number; status?: string; message?: string }
        | undefined;
      if (
        strictNetwork &&
        sw &&
        sw.code !== undefined &&
        sw.code !== 0 &&
        sw.status !== "success" &&
        !(typeof sw.message === "string" && sw.message.toLowerCase().includes("already"))
      ) {
        throw new Error(sw.message || `SwitchNetwork rejected with code ${sw.code}`);
      }
    } catch (err) {
      if (strictNetwork) {
        throw err instanceof Error ? err : new Error(String(err));
      }
    }
  }
  const acc = await adena.GetAccount();
  if (!acc?.data?.address) {
    throw new Error(acc?.message || "Failed to retrieve Adena account address");
  }
  return acc.data.address;
}

async function broadcastAdena(
  adena: AdenaProvider,
  params: { messages: AdenaMessage[]; gasFee: number; gasWanted: number; memo: string }
): Promise<string> {
  const res = await adena.DoContract(params);
  if (res.code !== 0 && res.status !== "success") {
    throw new Error(res.message || "Adena transaction rejected");
  }
  return res.data?.hash || "submitted";
}

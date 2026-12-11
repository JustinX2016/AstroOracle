import { verifyPriceBundle } from "./crypto.js";
import type {
  AdenaMessage,
  AdenaProvider,
  AllBoltTicksResponse,
  AllPoRProofsResponse,
  AllPricesResponse,
  AstroOracleConfig,
  AtomicPullCallParams,
  BoltCommitParams,
  BoltCommitV2Params,
  BoltRealmState,
  BoltSettleParams,
  BoltSettleV2Params,
  BoltTickFrame,
  ExecuteMessagesParams,
  FeedHistoryResponse,
  OnChainState,
  PoRProofBundle,
  PoRRealmState,
  PriceBundle,
  PullOptions,
  RegistryRealmState,
  VaultState,
  VerifiedBundleResult,
  VerifyBundleOptions,
} from "./types.js";

export const ONYX_TESTNET_PRESET: AstroOracleConfig = {
  chainId: "onyx-1",
  rpcUrl: "https://rpc.onyx.testnets.gno.land:443",
  oracleRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2",
  vaultRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault",
  boltRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2",
  porRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por",
  registryRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry",
  aggregatorUrl: "https://astro-oracle-six.vercel.app/api/pull",
  boltUrl: "https://astro-oracle-six.vercel.app/api/bolt",
  porUrl: "https://astro-oracle-six.vercel.app/api/por",
};

const DEFAULT_MAX_AGE_SEC = 60;
const DEFAULT_GAS_WANTED = 60_000_000;
const DEFAULT_GAS_FEE = 150_000;
const VALID_COINS_RE = /^\d+[a-z][a-z0-9/]{1,63}(,\d+[a-z][a-z0-9/]{1,63})*$/;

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

  constructor(config: AstroOracleConfig) {
    if (!config.chainId || !config.rpcUrl || !config.oracleRealm) {
      throw new Error("AstroOracleClient: chainId, rpcUrl, and oracleRealm are required");
    }
    this.config = {
      ...config,
      rpcUrl: config.rpcUrl.replace(/\/+$/, ""),
      aggregatorUrl: config.aggregatorUrl ? config.aggregatorUrl.replace(/\/+$/, "") : undefined,
      boltUrl: config.boltUrl ? config.boltUrl.replace(/\/+$/, "") : undefined,
      porUrl: config.porUrl ? config.porUrl.replace(/\/+$/, "") : undefined,
    };
    this.timeoutMs = config.requestTimeoutMs ?? 8000;
  }

  /** Creates a client pre-configured for the live Gno.land Onyx Testnet (`onyx-1`) deployment. */
  static forOnyx(overrides: Partial<AstroOracleConfig> = {}): AstroOracleClient {
    return new AstroOracleClient({ ...ONYX_TESTNET_PRESET, ...overrides });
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
    const bundle = await this.fetchJson<PriceBundle>(`${agg}/v1/prices/${encoded}`);
    AstroOracleClient.validateBundle(bundle, opts);
    return bundle;
  }

  /** Fetches all active feed bundles from the Aggregator Pull-API, optionally validating quorum/freshness. */
  async fetchAllPullBundles(opts: PullOptions & { filterValid?: boolean } = {}): Promise<PriceBundle[]> {
    const agg = this.requireAggregator();
    const res = await this.fetchJson<AllPricesResponse>(`${agg}/v1/prices`);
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
    const safeFeed = feedID.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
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

  /** Queries the configured Astro Bolt commit-reveal realm state via `ExportBoltJSON()`. */
  async getBoltState(boltRealm = this.config.boltRealm): Promise<BoltRealmState> {
    if (!boltRealm) {
      throw new Error("AstroOracleClient: boltRealm is not configured");
    }
    const raw = await this.qEval(boltRealm, "ExportBoltJSON()");
    return JSON.parse(raw) as BoltRealmState;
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

  /** Subscribes to live Astro Bolt ticks via WebSocket (`ws://`/`wss://`) or SSE (`http(s)://`). */
  subscribeBoltStream(
    feeds: string[],
    onTick: (tick: BoltTickFrame) => void,
    opts: { onError?: (err: unknown) => void; streamUrl?: string } = {}
  ): { close: () => void } {
    const base = (opts.streamUrl || this.requireBoltUrl()).replace(/\/+$/, "");
    const qs = feeds.length > 0 ? `?feeds=${encodeURIComponent(feeds.join(","))}` : "";

    if (/^wss?:\/\//i.test(base)) {
      const wsUrl = base.endsWith("/ws") ? `${base}${qs}` : `${base}/v1/bolt/ws${qs}`;
      const WsCtor = (globalThis as unknown as {
        WebSocket?: new (url: string) => {
          onmessage: ((ev: { data: string }) => void) | null;
          onerror: ((ev: unknown) => void) | null;
          close: () => void;
        };
      }).WebSocket;
      if (!WsCtor) {
        throw new Error("WebSocket is not available in this runtime");
      }
      const ws = new WsCtor(wsUrl);
      ws.onmessage = (ev) => {
        try {
          onTick(JSON.parse(ev.data) as BoltTickFrame);
        } catch (err) {
          opts.onError?.(err);
        }
      };
      ws.onerror = (ev) => opts.onError?.(ev);
      return { close: () => ws.close() };
    }

    const sseUrl = base.endsWith("/stream")
      ? `${base}${qs}`
      : base.includes("/api/bolt")
      ? `${base}/v1/stream${qs}`
      : `${base}/v1/bolt/stream${qs}`;

    const EsCtor = (globalThis as unknown as {
      EventSource?: new (url: string) => {
        addEventListener: (type: string, fn: (ev: { data: string }) => void) => void;
        onerror: ((ev: unknown) => void) | null;
        close: () => void;
      };
    }).EventSource;
    if (!EsCtor) {
      throw new Error("EventSource is not available in this runtime");
    }
    const es = new EsCtor(sseUrl);
    es.addEventListener("tick", (ev) => {
      try {
        onTick(JSON.parse(ev.data) as BoltTickFrame);
      } catch (err) {
        opts.onError?.(err);
      }
    });
    es.onerror = (ev) => opts.onError?.(ev);
    return { close: () => es.close() };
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

  /** Builds an Adena `/vm.m_call` message for `registry.ApplyAsSigner`. */
  buildSignerApplyMessage(params: {
    caller: string;
    pubKeyHex: string;
    moniker: string;
    organization: string;
    region: string;
    contact: string;
    infraSpec: string;
    send?: string;
    registryRealm?: string;
  }): AdenaMessage {
    const pkgPath = params.registryRealm ?? this.config.registryRealm;
    if (!pkgPath) {
      throw new Error("AstroOracleClient: registryRealm is not configured");
    }
    return this.buildCallMessage({
      caller: params.caller,
      send: params.send,
      pkgPath,
      func: "ApplyAsSigner",
      args: [
        params.pubKeyHex,
        params.moniker,
        params.organization,
        params.region,
        params.contact,
        params.infraSpec,
      ],
    });
  }

  /** Builds an Adena `/vm.m_call` message for Phase 1 `bolt.CommitPerpOrder` (v1). */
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

  /** Builds an Adena `/vm.m_call` message for Phase 2 `bolt.SettlePerpOrderWithBolt` (v1). */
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

  private async abciQuery(path: string, data: string): Promise<string> {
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
    }>(this.config.rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "abci_query",
        params: { path, data: encodeBase64Utf8(data) },
      }),
    });

    if (resp.error) {
      throw new Error(resp.error.data || resp.error.message || "TM2 RPC error");
    }
    const base = resp.result?.response?.ResponseBase ?? resp.result?.response;
    if (!base) {
      throw new Error("Malformed ABCI query response");
    }
    if (base.Error) {
      throw new Error(base.Log || JSON.stringify(base.Error));
    }
    return base.Data ? decodeBase64Utf8(base.Data) : "";
  }

  private async fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status} from ${url}${text ? `: ${text}` : ""}`);
      }
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }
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

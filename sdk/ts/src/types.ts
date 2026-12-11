export interface AstroOracleConfig {
  chainId: string;
  rpcUrl: string;
  /** Optional ordered failover RPC endpoints used when `rpcUrl` is unreachable or returns HTTP errors. */
  rpcUrls?: string[];
  oracleRealm: string;
  vaultRealm?: string;
  boltRealm?: string;
  porRealm?: string;
  registryRealm?: string;
  aggregatorUrl?: string;
  boltUrl?: string;
  porUrl?: string;
  requestTimeoutMs?: number;
  /** Maximum retries on transient network / 429 / 5xx errors for read requests (default: 2). */
  maxRetries?: number;
  /** Initial backoff delay in ms between retries (default: 150). */
  retryDelayMs?: number;
}

export interface SignedObservation {
  price: number;
  timestamp: number;
  pub_key_hex: string;
  signature_hex: string;
}

export interface PriceBundle {
  feed_id: string;
  decimals: number;
  median_price: number;
  median_timestamp: number;
  signer_count: number;
  threshold: number;
  quorum_met: boolean;
  observations: SignedObservation[];
  packed_observations: string;
}

export interface AllPricesResponse {
  chain_id: string;
  realm_path: string;
  feeds: PriceBundle[];
}

export interface OnChainSigner {
  pub_key_hex: string;
  label: string;
  active: boolean;
}

export interface OnChainFeed {
  feed_id: string;
  decimals: number;
  heartbeat_sec: number;
  max_deviation_bps: number;
  max_deviation_ceiling_bps?: number;
  deviation_step_bps_per_hour?: number;
  effective_max_deviation_bps?: number;
  max_publish_age_sec: number;
  max_future_skew_sec: number;
  max_spread_sec: number;
  history_cap: number;
  history_count: number;
  paused: boolean;
  has_price: boolean;
  price: number;
  formatted_price: string;
  timestamp: number;
  block_height: number;
  round_id: number;
  signer_count: number;
  has_twap: boolean;
  twap: number;
}

export interface OnChainState {
  chain_id: string;
  block_height: number;
  block_time: number;
  global_paused: boolean;
  admin: string;
  pending_admin?: string;
  guardian: string;
  threshold: number;
  signer_count: number;
  signers: OnChainSigner[];
  feeds: OnChainFeed[];
}

export interface HistoryRound {
  round_id: number;
  price: number;
  formatted_price: string;
  timestamp: number;
  block_height: number;
  signer_count: number;
}

export interface FeedHistoryResponse {
  feed_id: string;
  found: boolean;
  decimals: number;
  rounds: HistoryRound[];
}

export interface VaultState {
  max_ltv_bps: number;
  has_eval: boolean;
  feed_id: string;
  collateral_amt: number;
  collateral_decimals: number;
  debt_usd: number;
  collateral_value_usd: number;
  ltv_bps: number;
  healthy: boolean;
}

export interface PullOptions {
  /** Appends `?fresh=1` to bypass short edge cache (subject to per-IP 3000ms cooldown). */
  fresh?: boolean;
  /** Maximum allowed observation age in seconds (default: 60). Set <= 0 to skip client age check. */
  maxAgeSec?: number;
  /** Minimum number of signers required (default: bundle.threshold). */
  minSigners?: number;
  /** Optional unix timestamp override for deterministic testing. */
  nowUnixSec?: number;
}

export interface AdenaMessage {
  type: "/vm.m_call";
  value: {
    caller: string;
    send: string;
    pkg_path: string;
    func: string;
    args: string[];
  };
}

export interface AdenaDoContractParams {
  messages: AdenaMessage[];
  gasFee?: number;
  gasWanted?: number;
  memo?: string;
}

export interface ExecuteMessagesParams {
  messages: AdenaMessage[];
  gasFee?: number;
  gasWanted?: number;
  memo?: string;
  /** Enforce Adena SwitchNetwork check before signing (default: true). */
  strictNetwork?: boolean;
}

export interface AtomicPullCallParams {
  caller: string;
  pkgPath: string;
  func: string;
  /** Arguments excluding packed observations unless buildArgs is provided. */
  args?: string[];
  /** Optional Gno coins attached to the `/vm.m_call` message (e.g. `"500000ugnot"`). */
  send?: string;
  feedID: string;
  pullOptions?: PullOptions;
  /** Custom mapper inserting fetched packed_observations into realm args (defaults to appending packedObservations). */
  buildArgs?: (packedObservations: string, bundle: PriceBundle) => string[];
  gasFee?: number;
  gasWanted?: number;
  memo?: string;
  strictNetwork?: boolean;
}

export interface VerifyBundleOptions extends PullOptions {
  chainId: string;
  realmPath: string;
  expectedFeedId?: string;
  allowedSigners?: string[];
  maxFutureSkewSec?: number;
  maxSpreadSec?: number;
}

export interface VerifiedBundleResult {
  feedId: string;
  validSigners: string[];
  medianPrice: bigint;
  medianTimestamp: number;
  minTimestamp: number;
  maxTimestamp: number;
}

export interface AdenaProvider {
  AddEstablish?: (name: string) => Promise<{ code?: number; status?: string; message?: string }>;
  GetAccount: () => Promise<{ data?: { address: string }; message?: string }>;
  SwitchNetwork?: (chainId: string) => Promise<unknown>;
  DoContract: (params: AdenaDoContractParams) => Promise<{
    code?: number;
    status?: string;
    message?: string;
    data?: { hash?: string };
  }>;
}

export interface BoltTickFrame {
  feed_id: string;
  decimals: number;
  mark_price: number;
  bid_price: number;
  ask_price: number;
  timestamp: number;
  emitted_at_ms: number;
  fetch_latency_ms?: number;
  stream_seq: number;
  sources_count?: number;
  threshold: number;
  signer_count: number;
  quorum_met: boolean;
  observations: SignedObservation[];
  packed_observations: string;
}

export interface AllBoltTicksResponse {
  chain_id: string;
  realm_path: string;
  bolt_realm: string;
  interval_ms: number;
  ticks: BoltTickFrame[];
}

export interface BoltOrder {
  order_id: number;
  trader: string;
  feed_id: string;
  side: "LONG" | "SHORT";
  size_usd: number;
  leverage_bps: number;
  acceptable_price?: number;
  ref_price?: number;
  max_slippage_bps?: number;
  commit_height: number;
  commit_time: number;
  status: "COMMITTED" | "SETTLED" | "CANCELLED";
  fill_price: number;
  notional_base: number;
  fill_timestamp: number;
  fill_height: number;
  stream_seq?: number;
}

export interface BoltRealmState {
  min_delay_blocks: number;
  max_settle_window_sec: number;
  max_tick_age_sec: number;
  total_orders: number;
  active_count?: number;
  settled_count: number;
  cancelled_count?: number;
  active_orders?: BoltOrder[];
  recent_orders?: BoltOrder[];
  orders: BoltOrder[];
}

export interface SubscribeBoltStreamOptions {
  onError?: (err: unknown) => void;
  onOpen?: () => void;
  onClose?: (ev?: unknown) => void;
  streamUrl?: string;
  /** Reconnect WebSocket automatically with exponential backoff on drop/heartbeat timeout (default: true). */
  autoReconnect?: boolean;
  initialReconnectDelayMs?: number;
  maxReconnectDelayMs?: number;
  /** Optional idle watchdog in ms; closes & triggers reconnect if no tick arrives within window. */
  heartbeatTimeoutMs?: number;
}

export interface OnChainPriceResult {
  ok: boolean;
  feedId?: string;
  price?: number;
  priceBigInt?: bigint;
  decimals?: number;
  timestamp?: number;
  blockHeight?: number;
  roundId?: number;
  signerCount?: number;
  error?: string;
  latencyMs: number;
  raw: string;
}

export interface OnChainTwapResult {
  ok: boolean;
  price?: number;
  priceBigInt?: bigint;
  error?: string;
  latencyMs: number;
  raw: string;
}

export interface BoltCancelV2Params {
  caller: string;
  orderID: string | number | bigint;
  send?: string;
  boltRealm?: string;
}

export interface ForceSyncPriceParams {
  caller: string;
  feedID: string;
  packedObservations: string;
  send?: string;
  oracleRealm?: string;
}

export interface RegisterFeedV2Params {
  caller: string;
  feedID: string;
  decimals: number;
  heartbeatSec: number | bigint;
  maxDeviationBps: number | bigint;
  maxDeviationCeilingBps: number | bigint;
  deviationStepBpsPerHr: number | bigint;
  maxPublishAgeSec: number | bigint;
  maxFutureSkewSec: number | bigint;
  maxSpreadSec: number | bigint;
  historyCap: number;
  send?: string;
  oracleRealm?: string;
}

export interface UpdateFeedConfigV2Params {
  caller: string;
  feedID: string;
  heartbeatSec: number | bigint;
  maxDeviationBps: number | bigint;
  maxDeviationCeilingBps: number | bigint;
  deviationStepBpsPerHr: number | bigint;
  maxPublishAgeSec: number | bigint;
  maxFutureSkewSec: number | bigint;
  maxSpreadSec: number | bigint;
  send?: string;
  oracleRealm?: string;
}

export interface BoltCommitParams {
  caller: string;
  feedID: string;
  side: "LONG" | "SHORT";
  sizeUSD: string | number;
  leverageBps: string | number;
  refPrice: string | number;
  maxSlippageBps: string | number;
  send?: string;
  boltRealm?: string;
}

export interface BoltSettleParams {
  caller: string;
  orderID: string | number;
  streamSeq: string | number;
  packedObservations: string;
  send?: string;
  boltRealm?: string;
}

export interface BoltCommitV2Params {
  caller: string;
  feedID: string;
  side: "LONG" | "SHORT";
  sizeUSD: string | number | bigint;
  leverageBps: string | number | bigint;
  acceptablePrice: string | number | bigint;
  send?: string;
  boltRealm?: string;
}

export interface BoltSettleV2Params {
  caller: string;
  orderID: string | number | bigint;
  packedObservations: string;
  send?: string;
  boltRealm?: string;
}

export interface SignedPoRAttestation {
  reserves_scaled: number;
  liabilities_scaled: number;
  nav_scaled: number;
  timestamp: number;
  pub_key_hex: string;
  signature_hex: string;
}

export interface PoRProofBundle {
  reserve_id: string;
  asset_symbol: string;
  custodian: string;
  asset_type: "LST" | "BRIDGED" | "STABLECOIN" | "RWA";
  decimals: number;
  auditor_note?: string;
  simulated?: boolean;
  data_source?: string;
  reserves_scaled: number;
  liabilities_scaled: number;
  nav_scaled: number;
  backing_ratio_bps: number;
  timestamp: number;
  threshold: number;
  signer_count: number;
  quorum_met: boolean;
  attestations: SignedPoRAttestation[];
  packed_attestations: string;
}

export interface AllPoRProofsResponse {
  chain_id: string;
  por_realm: string;
  registry_realm: string;
  simulated?: boolean;
  data_source?: string;
  generated_at: number;
  reserves: PoRProofBundle[];
}

export interface PoRReserveState {
  reserve_id: string;
  asset_symbol: string;
  custodian: string;
  asset_type: string;
  decimals: number;
  min_backing_bps: number;
  max_age_sec: number;
  mint_cap_scaled: number;
  manual_paused: boolean;
  auto_paused: boolean;
  mint_allowed: boolean;
  has_attestation: boolean;
  reserves_scaled: number;
  liabilities_scaled: number;
  nav_scaled: number;
  backing_ratio_bps: number;
  timestamp: number;
  block_height: number;
  round_id: number;
  signer_count: number;
}

export interface PoRRealmState {
  chain_id: string;
  block_height: number;
  block_time: number;
  threshold: number;
  signer_count: number;
  reserves: PoRReserveState[];
}

export interface SignerApplication {
  id: number;
  applicant: string;
  pub_key_hex: string;
  moniker: string;
  organization: string;
  region: string;
  contact: string;
  infra_spec: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  review_note: string;
  applied_height: number;
  applied_time: number;
}

export interface RegistryRealmState {
  total_applications: number;
  admin: string;
  applications: SignerApplication[];
}

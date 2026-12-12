export interface AstroOracleConfig {
  chainId: string;
  rpcUrl: string;
  /** Optional ordered failover RPC endpoints used when `rpcUrl` is unreachable or returns HTTP errors. */
  rpcUrls?: string[];
  oracleRealm: string;
  oracleV3Realm?: string;
  committeeRealm?: string;
  feeEscrowRealm?: string;
  vaultRealm?: string;
  boltRealm?: string;
  porRealm?: string;
  registryRealm?: string;
  vrfRealm?: string;
  functionsRealm?: string;
  aggregatorUrl?: string;
  boltUrl?: string;
  porUrl?: string;
  vrfUrl?: string;
  functionsUrl?: string;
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
  region_label?: string;
  contact: string;
  infra_spec: string;
  endpoint_url?: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "WITHDRAWN";
  review_note: string;
  applied_height: number;
  applied_time: number;
  updated_height?: number;
}

export interface RegistryRealmState {
  total_applications: number;
  admin: string;
  oracle_threshold?: number;
  active_oracle_signers?: number;
  target_stage?: string;
  region_counts?: Record<string, number>;
  applications: SignerApplication[];
}

export interface SignerWithdrawMsgParams {
  caller: string;
  pubKeyHex: string;
  send?: string;
  registryRealm?: string;
}

export interface SignerReviewMsgParams {
  caller: string;
  pubKeyHex: string;
  status: "APPROVED" | "REJECTED";
  note: string;
  send?: string;
  registryRealm?: string;
}

export interface VrfHealth {
  status: string;
  mode: string;
  scheme: string;
  domain: string;
  isolated_keys?: boolean;
  chain_id: string;
  realm_path: string;
  vrf_realm?: string;
  threshold: number;
  allowed_signers: number;
}

export interface VrfSignerProof {
  pub_key_hex: string;
  signature_hex: string;
}

export interface VrfProveParams {
  request_id: string | number | bigint;
  seed: string;
  requester: string;
  request_height: string | number | bigint;
  num_words: number;
  vrf_realm?: string;
}

export interface VrfProveResponse {
  domain: string;
  scheme: string;
  chain_id: string;
  vrf_realm: string;
  request_id: string;
  seed: string;
  requester: string;
  request_height: string;
  num_words: number;
  input_digest_hex: string;
  output_hex: string;
  words: string[];
  threshold: number;
  signer_count: number;
  quorum_met: boolean;
  proofs: VrfSignerProof[];
  packed_proofs: string;
}

export interface VrfVerifyResponse {
  valid: boolean;
  quorum_met: boolean;
  output_matched: boolean;
  verified_count: number;
  authorized_count: number;
  threshold: number;
  input_digest_hex: string;
  output_hex: string;
  words: string[];
  signers: string[];
  reason?: string;
}

export interface VrfRequestRecord {
  id: number;
  requester: string;
  seed: string;
  memo?: string;
  num_words: number;
  min_signers?: number;
  request_height: number;
  request_time: number;
  status: "PENDING" | "FULFILLED" | "CANCELLED";
  output_hex?: string;
  words?: string[];
  fulfill_height?: number;
  fulfill_time?: number;
  signer_count?: number;
}

export interface VrfRealmState {
  chain_id: string;
  realm_path: string;
  paused: boolean;
  min_confirm_blocks: number;
  max_fulfill_blocks: number;
  threshold: number;
  signer_count: number;
  total_requests: number;
  active_count: number;
  fulfilled_count: number;
  cancelled_count: number;
  active_requests: VrfRequestRecord[];
  recent_requests: VrfRequestRecord[];
}

export interface VrfRequestMsgParams {
  caller: string;
  seed: string;
  numWords: number;
  memo?: string;
  send?: string;
  vrfRealm?: string;
}

export interface VrfFulfillMsgParams {
  caller: string;
  requestId: string | number | bigint;
  packedProofs: string;
  send?: string;
  vrfRealm?: string;
}

export interface VrfCancelMsgParams {
  caller: string;
  requestId: string | number | bigint;
  send?: string;
  vrfRealm?: string;
}

export type FunctionValueType = "STRING" | "UINT64" | "INT64" | "BOOL";

export interface FunctionsHealth {
  status: string;
  mode: string;
  domain: string;
  isolated_keys?: boolean;
  chain_id: string;
  realm_path: string;
  functions_realm?: string;
  threshold: number;
  allowed_signers: number;
  allowed_hosts: string[];
}

export interface FunctionPresetItem {
  id: string;
  label: string;
  description: string;
  url: string;
  json_path: string;
  value_type: FunctionValueType;
}

export interface FunctionsPresetsResponse {
  presets: FunctionPresetItem[];
  allowed_hosts: string[];
}

export interface FunctionSignerAttestation {
  timestamp: number;
  pub_key_hex: string;
  signature_hex: string;
}

export interface FunctionExecuteParams {
  request_id?: string | number | bigint;
  url: string;
  json_path: string;
  value_type: FunctionValueType;
  functions_realm?: string;
}

export interface FunctionsExecuteResponse {
  domain: string;
  chain_id: string;
  functions_realm: string;
  request_id: string;
  url: string;
  json_path: string;
  value_type: FunctionValueType;
  http_status: number;
  result_value: string;
  timestamp: number;
  digest_hex: string;
  latency_ms: number;
  threshold: number;
  signer_count: number;
  quorum_met: boolean;
  attestations: FunctionSignerAttestation[];
  packed_attestations: string;
}

export interface FunctionsVerifyResponse {
  valid: boolean;
  quorum_met: boolean;
  spread_sec: number;
  verified_count: number;
  authorized_count: number;
  threshold: number;
  signers: string[];
  reason?: string;
}

export interface FunctionRequestRecord {
  id: number;
  requester: string;
  url: string;
  json_path: string;
  value_type: FunctionValueType;
  memo?: string;
  min_signers?: number;
  request_height: number;
  request_time: number;
  status: "PENDING" | "FULFILLED" | "CANCELLED";
  http_status?: number;
  result_value?: string;
  fulfill_time?: number;
  fulfill_height?: number;
  signer_count?: number;
}

export interface FunctionsRealmState {
  chain_id: string;
  realm_path: string;
  paused: boolean;
  max_age_sec: number;
  max_spread_sec: number;
  max_fulfill_blocks: number;
  threshold: number;
  signer_count: number;
  total_requests: number;
  active_count: number;
  fulfilled_count: number;
  cancelled_count: number;
  active_requests: FunctionRequestRecord[];
  recent_requests: FunctionRequestRecord[];
}

export interface FunctionSendMsgParams {
  caller: string;
  url: string;
  jsonPath: string;
  valueType: FunctionValueType;
  memo?: string;
  send?: string;
  functionsRealm?: string;
}

export interface FunctionFulfillMsgParams {
  caller: string;
  requestId: string | number | bigint;
  httpStatus: number;
  resultValue: string;
  packedAttestations: string;
  send?: string;
  functionsRealm?: string;
}

export interface FunctionCancelMsgParams {
  caller: string;
  requestId: string | number | bigint;
  send?: string;
  functionsRealm?: string;
}

export interface V3FeedSnapshotJson {
  feed_id: number;
  feed_name: string;
  price: number;
  decimals: number;
  flags: number;
}

export interface V3BatchApiResponse {
  chain_id: string;
  realm_path: string;
  committee_epoch: number;
  timestamp: number;
  merkle_root_hex: string;
  signer_count: number;
  threshold: number;
  feeds: V3FeedSnapshotJson[];
  batch_base64: string;
}

export interface V3PullApiResponse {
  chain_id: string;
  realm_path: string;
  committee_epoch: number;
  timestamp: number;
  merkle_root_hex: string;
  signer_count: number;
  feed: V3FeedSnapshotJson;
  pull_base64: string;
}

export interface V3CommitteeSigner {
  id: number;
  pub_key_hex: string;
  label: string;
  org: string;
  region: string;
  active: boolean;
  payout: string;
}

export interface V3CommitteeState {
  chain_id: string;
  paused: boolean;
  current_epoch: number;
  previous_epoch: number;
  threshold: number;
  active_count: number;
  admin: string;
  guardian: string;
  signers: V3CommitteeSigner[];
}

export interface V3EscrowState {
  paused: boolean;
  fee_per_update_ugnot: number;
  validator_bps: number;
  treasury_bps: number;
  treasury_balance_ugnot: number;
  total_settled_fees_ugnot: number;
  admin: string;
  guardian: string;
}

export interface V3OracleFeedState {
  numeric_id: number;
  feed_id: string;
  decimals: number;
  heartbeat_sec: number;
  effective_max_deviation_bps: number;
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
}

export interface V3OracleState {
  chain_id: string;
  realm_path: string;
  block_height: number;
  block_time: number;
  global_paused: boolean;
  committee_epoch: number;
  threshold: number;
  signer_count: number;
  fee_escrow_enabled: boolean;
  require_fee_payment: boolean;
  admin: string;
  guardian: string;
  feeds: V3OracleFeedState[];
}

export interface UpdateBatchV3MsgParams {
  caller: string;
  batchBase64: string;
  send?: string;
  oracleV3Realm?: string;
}

export interface VerifyAndUpdatePullV3MsgParams {
  caller: string;
  pullBase64: string;
  minTimestamp?: number | bigint;
  maxAgeSec?: number | bigint;
  send?: string;
  oracleV3Realm?: string;
}

export interface DepositSubscriptionMsgParams {
  caller: string;
  send: string;
  feeEscrowRealm?: string;
}

export interface WithdrawSubscriptionMsgParams {
  caller: string;
  amountUgnot: number | bigint;
  feeEscrowRealm?: string;
}

export interface ClaimValidatorRewardsMsgParams {
  caller: string;
  feeEscrowRealm?: string;
}

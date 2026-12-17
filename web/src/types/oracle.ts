export interface NetworkConfig {
  id: string;
  label: string;
  chainId: string;
  rpcUrl: string;
  proxyRpcPath?: string;
  gnowebUrl: string;
  faucetUrl: string;
  explorerUrl: string;
  oracleRealm: string;
  oracleV3Realm?: string;
  committeeRealm?: string;
  feeEscrowRealm?: string;
  vaultRealm: string;
  boltRealm?: string;
  porRealm?: string;
  registryRealm?: string;
  vrfRealm?: string;
  functionsRealm?: string;
  aggregatorUrl: string;
  boltUrl?: string;
  porUrl?: string;
  vrfUrl?: string;
  functionsUrl?: string;
}

export interface NetworkPresetsFile {
  defaultNetwork: string;
  networks: NetworkConfig[];
}

export interface ChainStatus {
  network: string;
  latestBlockHeight: number;
  latestBlockTime: string;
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

export interface SignedObservation {
  price: number;
  timestamp: number;
  pub_key_hex: string;
  signature_hex: string;
}

export interface AggregatorBundle {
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

export interface AggregatorHealth {
  status: string;
  chain_id: string;
  realm_path: string;
  threshold: number;
  allowed_signers: number;
  online_signers?: number;
}

export interface ParsedMetrics {
  submissionsTotal: number;
  rejectedTotal: number;
  feedPrices: Record<string, number>;
  feedAges: Record<string, number>;
  feedSigners: Record<string, number>;
  rawText: string;
}

export interface AdenaAccount {
  address: string;
  chainId: string;
  coins: string;
  publicKey?: {
    type: string;
    value: string;
  };
  status?: string;
}

export type ActiveTab =
  | "home"
  | "products"
  | "product-detail"
  | "roadmap"
  | "feeds"
  | "bolt"
  | "por"
  | "vrf"
  | "functions"
  | "pull"
  | "signers"
  | "status"
  | "become-signer"
  | "governance"
  | "developers";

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
  observations: Array<{
    signer_pub_key_hex: string;
    price: number;
    timestamp: number;
    signature_hex: string;
  }>;
  packed_observations: string;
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

export interface BoltHealth {
  status: string;
  mode: string;
  interval_ms: number;
  chain_id: string;
  realm_path: string;
  bolt_realm: string;
  threshold: number;
  allowed_signers: number;
  active_feeds?: number;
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

export interface PoRHealth {
  status: string;
  mode: string;
  simulated?: boolean;
  data_source?: string;
  isolated_demo_keys?: boolean;
  chain_id: string;
  realm_path: string;
  por_realm: string;
  registry_realm: string;
  threshold: number;
  allowed_signers: number;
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

export interface VrfProveResponse {
  domain: string;
  scheme: string;
  chain_id: string;
  vrf_realm: string;
  request_id: string | number;
  seed: string;
  requester: string;
  request_height: string | number;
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
  value_type: "STRING" | "UINT64" | "INT64" | "BOOL";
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

export interface FunctionsExecuteResponse {
  domain: string;
  chain_id: string;
  functions_realm: string;
  request_id: string | number;
  url: string;
  json_path: string;
  value_type: "STRING" | "UINT64" | "INT64" | "BOOL";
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
  value_type: "STRING" | "UINT64" | "INT64" | "BOOL";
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

export interface ToastMessage {
  id: number;
  kind: "success" | "error" | "info";
  title: string;
  detail?: string;
}

export type ValidatorSource = "hosted-quorum" | "federated-push" | "federated-pull";

export interface ValidatorTelemetryItem {
  pub_key_hex: string;
  label: string;
  moniker?: string;
  region: string;
  source: ValidatorSource;
  endpoint_host?: string;
  online: boolean;
  on_chain_active: boolean;
  accepted_count: number;
  rejected_count: number;
  last_seen_ts: number;
  age_sec: number;
  uptime_pct: number;
  avg_dev_bps: number;
  max_dev_bps: number;
  last_dev_bps: number;
  last_skew_sec: number;
  reputation_score: number;
}

export interface ExpansionStage {
  name: string;
  threshold: number;
  target_n: number;
  met: boolean;
}

export interface ValidatorsReport {
  status: string;
  chain_id: string;
  realm_path: string;
  region: string;
  generated_at: number;
  threshold: number;
  allowed_count: number;
  online_count: number;
  independent_online: number;
  fault_tolerance: number;
  push_ingest_enabled: boolean;
  external_signer_urls: number;
  region_distribution: Record<string, number>;
  expansion: {
    current_stage: string;
    next_stage: string;
    stages: ExpansionStage[];
  };
  validators: ValidatorTelemetryItem[];
}

export interface StatusFeedSummary {
  feed_id: string;
  decimals: number;
  price: number;
  round_id: number;
  timestamp: number;
  age_sec: number;
  heartbeat_sec: number;
  effective_max_deviation_bps: number;
  state: "ACTIVE" | "STALE" | "PAUSED" | "NO_DATA";
}

export interface SystemStatusReport {
  overall_status: "operational" | "degraded" | "outage";
  degraded_reasons: string[];
  generated_at: number;
  cache_hit: boolean;
  chain_id: string;
  rpc: {
    reachable: boolean;
    network?: string;
    latest_block_height?: number;
    latest_block_time?: string;
    catching_up?: boolean;
    latency_ms: number;
    error?: string;
  };
  oracle: {
    reachable: boolean;
    realm_path: string;
    global_paused?: boolean;
    threshold?: number;
    signer_count?: number;
    total_feeds: number;
    active_feeds: number;
    stale_feeds: number;
    paused_feeds: number;
    feeds: StatusFeedSummary[];
    error?: string;
  };
  modules: {
    pull: {
      status: string;
      chain_id: string;
      realm_path: string;
      threshold: number;
      allowed_signers: number;
      external_signer_urls: number;
      push_ingest_enabled: boolean;
    };
    por: {
      status: string;
      simulated: boolean;
      configured_adapters: number;
      isolated_demo_keys: boolean;
      realm_path: string;
    };
    vrf: {
      reachable: boolean;
      realm_path: string;
      paused?: boolean;
      threshold?: number;
      signer_count?: number;
      total_requests?: number;
      active_count?: number;
      fulfilled_count?: number;
      cancelled_count?: number;
      error?: string;
    };
    functions: {
      reachable: boolean;
      realm_path: string;
      paused?: boolean;
      threshold?: number;
      signer_count?: number;
      total_requests?: number;
      active_count?: number;
      fulfilled_count?: number;
      cancelled_count?: number;
      error?: string;
    };
    registry: {
      reachable: boolean;
      realm_path: string;
      total_applications?: number;
      active_oracle_signers?: number;
      oracle_threshold?: number;
      target_stage?: string;
      error?: string;
    };
  };
  keeper: {
    reachable: boolean;
    status?: string;
    auto_cancel?: boolean;
    last_block_height?: number;
    last_step_unix?: number;
    vrf_fulfilled_total?: number;
    vrf_cancelled_total?: number;
    func_fulfilled_total?: number;
    func_cancelled_total?: number;
    balance_known?: boolean;
    balance_ugnot?: number;
    last_tx_hash?: string;
    backoff_entries?: number;
    error?: string;
  };
  relayer: {
    configured: boolean;
    address?: string;
    balance_ugnot?: number;
    min_balance_ugnot?: number;
    low_balance?: boolean;
    heartbeat_sec?: number;
    min_deviation_bps?: number;
    error?: string;
  };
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

export interface MainnetDeploymentPackage {
  name: string;
  kind: "p" | "r";
  stack: string;
  pkg_path: string;
  height: number;
  tx_hash_b64: string;
  tx_hash_hex: string;
  gas_used: number;
  gas_fee: string;
  status: "inert" | "active";
}

export interface MainnetDeploymentsManifest {
  chain_id: string;
  rpc_url: string;
  namespace: string;
  prefix: string;
  submission_policy: string;
  approvers: string[];
  updated_at: string;
  packages: MainnetDeploymentPackage[];
}

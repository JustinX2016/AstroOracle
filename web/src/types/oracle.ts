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
  vaultRealm: string;
  aggregatorUrl: string;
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

export type ActiveTab = "home" | "products" | "feeds" | "pull" | "signers" | "governance" | "developers";

export interface ToastMessage {
  id: number;
  kind: "success" | "error" | "info";
  title: string;
  detail?: string;
}

export interface AstroOracleConfig {
  chainId: string;
  rpcUrl: string;
  oracleRealm: string;
  vaultRealm?: string;
  aggregatorUrl?: string;
  requestTimeoutMs?: number;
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

export interface AtomicPullCallParams {
  caller: string;
  pkgPath: string;
  func: string;
  /** Arguments excluding packed observations unless buildArgs is provided. */
  args?: string[];
  feedID: string;
  pullOptions?: PullOptions;
  /** Custom mapper inserting fetched packed_observations into realm args (defaults to appending packedObservations). */
  buildArgs?: (packedObservations: string, bundle: PriceBundle) => string[];
  gasFee?: number;
  gasWanted?: number;
  memo?: string;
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

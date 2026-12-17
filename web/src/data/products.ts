import type { ActiveTab } from "../types/oracle";

export type ProductPillar = "market-data" | "capital-efficiency" | "verifiable-compute";
export type ProductStatus = "live" | "beta" | "roadmap";

export interface AstroProduct {
  id: string;
  name: string;
  tagline: string;
  phase: string;
  pillar: ProductPillar;
  pillarLabel: string;
  status: ProductStatus;
  statusLabel: string;
  architectureTag: string;
  summary: string;
  overview: string;
  metrics: string[];
  specs: Array<{ label: string; value: string }>;
  howItWorks: string[];
  securityGuarantees: string[];
  gnoPrimitive: string;
  contractPath?: string;
  deployHeight?: string;
  targetUseCases: string[];
  architectureSpec: string;
  actionTab?: ActiveTab;
  actionLabel: string;
  codeSnippet: string;
  tsSnippet?: string;
}

export interface DeliveryModelSpotlight {
  id: "pull" | "push" | "bolt" | "por";
  name: string;
  badge: string;
  subtitle: string;
  latency: string;
  gasProfile: string;
  storageProfile: string;
  bestFor: string;
  steps: string[];
  snippet: string;
  targetTab: ActiveTab;
  ctaLabel: string;
}

export interface DeFiUseCase {
  id: "lending" | "perps" | "rwa" | "gaming";
  label: string;
  headline: string;
  description: string;
  recommendedProducts: string[];
  metrics: Array<{ label: string; value: string }>;
  codeTitle: string;
  code: string;
  ctaTab: ActiveTab;
  ctaLabel: string;
}

export const ASTRO_PRODUCTS: AstroProduct[] = [
  {
    id: "astro-pull",
    name: "Astro Pull",
    tagline: "On-demand M-of-N Ed25519 price verification embedded inside user transactions",
    phase: "Phase A–E · Core Engine",
    pillar: "market-data",
    pillarLabel: "Market Data",
    status: "live",
    statusLabel: "LIVE ON MAINNET",
    architectureTag: "On-Demand Transaction Pull",
    summary:
      "Users and DeFi dApps fetch fresh M-of-N signed price bundles from /api/mainnet/pull and verify them atomically on-chain in GnoVM via oracle_v3 (VerifyAndUpdatePullBase64) or oracle_v2 (UpdatePricePacked) — eliminating wasteful background push transactions.",
    overview:
      "Instead of paying continuous block-by-block storage and transaction overhead when markets are idle, Astro Pull delivers cryptographically signed spot bundles directly alongside user transactions. DeFi borrowers, minters, and liquidators verify multi-signer Ed25519 quorum inside the exact execution frame that consumes the price.",
    metrics: ["< 4s Edge Pull / < 1s WS", "4.23M Gas v3 Pull / 30.99M v2 Vault", "2/3 Multi-Host Quorum"],
    specs: [
      { label: "Signing Domain", value: "ASTRO_ORACLE_V3 / ASTRO_ORACLE_V1" },
      { label: "Atomic Call Cost", value: "4.23M gas (v3) · 30.99M gas (v2 Vault)" },
      { label: "Source Venues", value: "8 Public CEX Spot APIs" },
      { label: "Freshness Guard", value: "Configurable maxPublishAge & skew" },
    ],
    howItWorks: [
      "Off-chain signers sample 8 CEX spot markets, enforce spread limits (<= 300 bps), and sign canonical payloads.",
      "Client SDK fetches packed observations from /api/mainnet/pull/v3/pull/<feed> or /v1/prices/<feed> with zero API keys required.",
      "Consumer realm invokes oracle_v3.VerifyAndUpdatePullBase64(...) or oracle_v2.UpdatePricePacked(...) before reading GetPriceStrict().",
    ],
    securityGuarantees: [
      "Deterministic GnoVM stdlib crypto/ed25519 verification with domain separation (chainID + realmPath).",
      "Duplicate signer rejection, monotonic timestamp anti-replay, and max future skew protection.",
      "Bounded circuit breaker halts abnormal price jumps exceeding maxDeviationBps.",
    ],
    gnoPrimitive: "r/astrooracle/oracle_v3.VerifyAndUpdatePullBase64 + oracle_v2",
    contractPath: "gno.land/r/nym-astro000/astrooracle/oracle_v3",
    deployHeight: "2,324,062",
    targetUseCases: ["Lending & Borrowing", "CDP Minting", "Atomic Liquidations"],
    architectureSpec:
      "Aggregates 8 public CEX spot venues with trimmed median + 300 bps spread guard, signed over domain-separated SHA256 digests and verified natively with GnoVM stdlib crypto/ed25519.",
    actionTab: "pull",
    actionLabel: "Try Pull Vault",
    codeSnippet: `// GnoVM consumer verifies fresh pull bundle + evaluates collateral atomically
if packedObs != "" {
    oracle.UpdatePricePacked(cross, feedID, packedObs)
}
pd, err := oracle.GetPriceStrict(feedID, maxAgeSec)
if err != nil {
    panic(err)
}`,
    tsSnippet: `import { AstroOracleClient } from "@astrooracle/sdk";

const astro = AstroOracleClient.forMainnet();
const { txHash } = await astro.executeWithPullViaAdena({
  caller: userAddress,
  pkgPath: vaultRealm,
  func: "EvaluatePositionWithPull",
  args: ["GNOT/USD", "10000000000", "6", "18000000000", "300"],
  feedID: "GNOT/USD",
});`,
  },
  {
    id: "astro-push",
    name: "Astro Push",
    tagline: "24/7 Heartbeat & deviation relayer with Single-Verification Merkle Batching",
    phase: "Phase C–E · Baseline Feeds",
    pillar: "market-data",
    pillarLabel: "Market Data",
    status: "live",
    statusLabel: "LIVE ON MAINNET",
    architectureTag: "Merkle Batch + Bounded RingBuffer",
    summary:
      "Maintains canonical on-chain reference feeds via single-verification Merkle batching (oracle_v3.UpdateBatchBase64) and oracle_v2.UpdatePricesBatchPacked triggered by heartbeat intervals or deviation thresholds, engineered for zero unbounded AVL storage bloat.",
    overview:
      "For protocols that require passive on-chain price availability without altering user transaction inputs, Astro Push runs a gas-calibrated 24/7 relayer (astro-relayer-v3 on gnoland-1) that verifies one Merkle root for all 5 feeds and overwrites fixed RingBuffer slots in-place.",
    metrics: ["~18.4M Mainnet Gas / 5 Feeds", "-84.3% vs v2 Batch Gas", "Zero Unbounded AVL Growth"],
    specs: [
      { label: "Gas Efficiency (v3)", value: "18.4M gas (0.025 GNOT) / 5 feeds" },
      { label: "Storage Footprint", value: "Bounded RingBuffer (64 rounds/feed)" },
      { label: "Trigger Model", value: "Heartbeat 30m + >= 50 bps deviation" },
      { label: "Balance Guard", value: "Isolated wallet + 2.0 GNOT cutoff" },
    ],
    howItWorks: [
      "Dedicated Mainnet relayer (astro-relayer-v3) compares live 2-of-3 CEX medians with on-chain oracle_v3 timestamps & prices.",
      "When heartbeat or >= 50 bps triggers, 2-of-3 signers co-sign one Merkle root over /v3/cosign.",
      "UpdateBatchBase64 updates all 5 feeds in 1 tx while overwriting fixed RingBuffer slots in-place.",
    ],
    securityGuarantees: [
      "Bounded state growth prevents progressive Gno.land storage-deposit cost spikes.",
      "Multi-RPC failover broadcaster & hard low-balance guard protect continuous operation.",
      "Guardian emergency pause halts stale consumption immediately via GetPriceStrict.",
    ],
    gnoPrimitive: "r/astrooracle/oracle_v3.UpdateBatchBase64 + p/astrooracle/ringbuf_v2",
    contractPath: "gno.land/r/nym-astro000/astrooracle/oracle_v3",
    deployHeight: "2,324,062",
    targetUseCases: ["Standard Price Queries", "Accounting & NAV", "Zero-Change Protocol Integrations"],
    architectureSpec:
      "Preallocates fixed-capacity circular buffers (ringbuf_v2) per feed so historical rounds overwrite oldest slots in-place, paired with single-verification Merkle root batching (-97.1% gas on Mainnet gnoland-1).",
    actionTab: "feeds",
    actionLabel: "Inspect Live Feeds",
    codeSnippet: `// Read-only consumer query against bounded RingBuffer history
pd, err := oracle_v3.GetPriceStrict("BTC/USD", 1800)
if err != nil {
    panic(err)
}
// Deterministic integer price scaled by 10^8`,
    tsSnippet: `import { AstroOracleClient } from "@astrooracle/sdk";

const astro = AstroOracleClient.forMainnet();
const state = await astro.getOnChainState();
console.log(state.feeds.map((f) => \`\${f.feed_id}: $\${f.formatted_price}\`));`,
  },
  {
    id: "astro-twap",
    name: "Astro TWAP Guard",
    tagline: "Dual-source GnoSwap CLMM tick sanity & 128-bit U128 circuit breakers",
    phase: "Phase B · Manipulation Defense",
    pillar: "capital-efficiency",
    pillarLabel: "Capital Efficiency & Safety",
    status: "live",
    statusLabel: "LIVE ON MAINNET",
    architectureTag: "Dual-Source CLMM Guard",
    summary:
      "Cross-validates CEX median signatures against on-chain GnoSwap v3 CLMM pool ticks using overflow-safe U128 math/bits arithmetic and harmonic liquidity floor verification.",
    overview:
      "Single-venue spikes or compromised CEX endpoints cannot corrupt AstroOracle feeds bound to an on-chain liquidity pool. Every price round is cross-checked against GnoSwap's geometric tick TWAP before committing to storage.",
    metrics: ["U128 Tick Math", "Harmonic Liquidity Guard", "Configurable Deviation Bps"],
    specs: [
      { label: "Arithmetic Engine", value: "Pure math/bits U128 (0 float)" },
      { label: "Tick Base", value: "Exact 1.0001^tick integer pow" },
      { label: "Pool Adapter", value: "gno.land/r/gnoswap/pool.OracleConsult" },
      { label: "Liquidity Check", value: "Min harmonic liquidity floor" },
    ],
    howItWorks: [
      "Admin binds a feed ID to a GnoSwap v3 pool key, TWAP window (e.g. 1800s), and max divergence bps.",
      "During UpdatePrice, gnoswap_twap consults the on-chain observation accumulator and checks liquidity depth.",
      "Any CEX median diverging beyond maxDeviationBps raises ErrTWAPDivergence and rolls back atomically.",
    ],
    securityGuarantees: [
      "Zero floating-point instructions — 100% bit-identical across GnoVM nodes.",
      "Minimum harmonic liquidity check automatically ignores thin or empty DEX pools.",
      "Overflow-safe MulDiv64 bounds check every intermediate multiplication.",
    ],
    gnoPrimitive: "p/astrooracle/types_v2 (U128) + p/astrooracle/gnoswap_twap",
    contractPath: "gno.land/p/nym-astro000/astrooracle/gnoswap_twap",
    deployHeight: "2,222,296",
    targetUseCases: ["Thin-Pool Spike Protection", "CEX API Halt Defense", "Margin & Perp Mark Price"],
    architectureSpec:
      "Computes 1.0001^tick prices in pure 64/128-bit integer shifts without floating point nondeterminism, enforces harmonic mean liquidity minimums, and halts anomalous updates exceeding max_deviation_bps.",
    actionTab: "governance",
    actionLabel: "Open Guard Config",
    codeSnippet: `// Bind GnoSwap CLMM pool + enable TWAP sanity threshold (Admin / Guardian)
oracle.ConfigureFeedTWAP(
    cross,
    "GNOT/USD",
    "gno.land/r/gnoswap/pool",
    "GNOT_USDC_3000",
    1800, // 30m TWAP window
    500,  // max 5.00% divergence
)`,
  },
  {
    id: "astro-bolt",
    name: "Astro Bolt",
    tagline: "Sub-second WebSocket & SSE signed tick stream with 2-phase Perp Commit -> Reveal",
    phase: "Phase F · High-Freq Streams",
    pillar: "market-data",
    pillarLabel: "Market Data",
    status: "live",
    statusLabel: "LIVE ON MAINNET",
    architectureTag: "Low-Latency Streaming Perps",
    summary:
      "Production low-latency stream gateway (Go RFC 6455 WS + /api/mainnet/bolt SSE) paired with r/astrooracle/bolt_v2 2-phase Commit -> Reveal Perp settlement on Gno.land Mainnet & Onyx to neutralize oracle front-running.",
    overview:
      "Perpetual futures and options protocols cannot afford toxic orderflow sniping between price emission and block confirmation. Astro Bolt separates trader commitment (Block N) from cryptographically signed tick settlement (Block >= N+1) with strict timestamp causality.",
    metrics: ["Live SSE + WS Streams", "2-Phase Commit -> Reveal", "Directional Slippage & Cancel Lock"],
    specs: [
      { label: "Stream Transport", value: "Go RFC 6455 WS & HTTP SSE" },
      { label: "Spread Quotes", value: "Mark + Bid/Ask (+/- 2 bps)" },
      { label: "Mainnet / Onyx v2", value: "gnoland-1 #2,222,312 · Parallel-Safe SettleOrder" },
      { label: "Security Window", value: "Min 1 block delay / 180s locked window" },
    ],
    howItWorks: [
      "Astro Bolt streams signed composite Mark/Bid/Ask ticks with directional slippage limits and /v1/ticks/at lookup.",
      "Trader submits CommitOrder(feedID, side, sizeUSD, leverageBps, acceptablePrice) at Block N.",
      "Keeper or trader calls SettleOrder(orderID, packedObs) at Block >= N+1 proving tick.timestamp > order.commit_time via VerifyAndUpdateIfNewer.",
    ],
    securityGuarantees: [
      "Strict timestamp causality (tick.timestamp > commit_time) and parallel same-block VerifyAndUpdateIfNewer settlement.",
      "Directional slippage (LONG fill <= acceptablePrice, SHORT fill >= acceptablePrice) and 180s cancel lock block free-option exploits.",
      "Active settled/cancelled orders are deleted on-chain to reclaim storage deposit, keeping a bounded 32-order ring history.",
    ],
    gnoPrimitive: "r/astrooracle/bolt_v2 (CommitOrder + SettleOrder)",
    contractPath: "gno.land/r/nym-astro000/astrooracle/bolt_v2",
    deployHeight: "2,222,312",
    targetUseCases: ["Perpetual Futures (AstroDex)", "On-Chain Options", "Sub-Second Liquidations"],
    architectureSpec:
      "Streams Ed25519 M-of-N signed ticks with mark/bid/ask bands over RFC 6455 WebSocket & SSE (/api/mainnet/bolt/v1/stream) and settles AstroDex orders via CommitOrder (block N) -> SettleOrder (block N+1) with strict tick.timestamp > commit_time causality.",
    actionTab: "bolt",
    actionLabel: "Open Bolt Streams",
    codeSnippet: `// Phase 1: Trader commits directional limit intent at Block N
orderID := bolt_v2.CommitOrder(cross, "BTC/USD", "LONG", 100000000000, 100000, maxAcceptablePrice)

// Phase 2: Settle atomically at Block >= N+1 with causal Bolt tick
fillPrice, notional := bolt_v2.SettleOrder(cross, orderID, packedObs)`,
    tsSnippet: `import { AstroOracleClient } from "@astrooracle/sdk";

const astro = AstroOracleClient.forMainnet();
const stream = astro.subscribeBoltStream(["BTC/USD"], (tick) => {
  console.log(\`Mark $\${(tick.mark_price / 1e8).toFixed(2)} | Seq \${tick.stream_seq}\`);
});`,
  },
  {
    id: "astro-por",
    name: "Astro Proof of Reserve",
    tagline: "M-of-N signed collateral attestations with automated Pre-Mint Circuit Breakers",
    phase: "Phase G · Reserve Verification",
    pillar: "verifiable-compute",
    pillarLabel: "Verifiable Data & RWA",
    status: "live",
    statusLabel: "LIVE ON MAINNET",
    architectureTag: "Reserve Backing & Mint-Guard",
    summary:
      "Verifies off-chain custodian balances, IBC-locked escrow ratios, stGNOT validator delegations, and tokenized T-Bill NAVs natively in GnoVM with automatic mint-cap circuit breakers.",
    overview:
      "Wrapped assets, liquid staking derivatives, and tokenized real-world assets depend on verifiable solvency before new supply enters circulation. Astro PoR extends the Ed25519 quorum committee to sign structured ASTRO_POR_V1 reserve proofs guarding stGNOT/GNOT, wBTC/BTC, wUSDC/USDC, and USTB-RWA/USD across Mainnet & Onyx.",
    metrics: ["Auto Mint-Guard Breaker", "4 Live Protected Reserves", "1:1+ Backing Enforcement"],
    specs: [
      { label: "PoR Signing Domain", value: "ASTRO_POR_V1 (SHA-256)" },
      { label: "Live Protected Pairs", value: "stGNOT, wBTC, wUSDC, USTB-RWA" },
      { label: "Circuit Breaker", value: "Auto-pause when backing < 100%" },
      { label: "Consumer Check", value: "por_v2.AssertMintAllowed(id, amt)" },
    ],
    howItWorks: [
      "M-of-N signers attest reserves_scaled, liabilities_scaled, and nav_scaled over /api/por/v1/reserves.",
      "UpdateReservePacked verifies Ed25519 quorum, takes medians, and recalculates backing_ratio_bps.",
      "If backing drops below min_backing_bps (default 10000 = 100.00%), AutoPaused trips automatically before any mint occurs.",
    ],
    securityGuarantees: [
      "Deterministic MulDiv64 ratio verification blocks unbacked infinite-mint exploits.",
      "Dual safety: automatic undercollateralization trip + manual Guardian/Admin circuit override.",
      "Projected post-mint liability check blocks single huge mints that would dilute backing below 100%.",
    ],
    gnoPrimitive: "r/astrooracle/por_v2 (UpdateReservePacked + AssertMintAllowed)",
    contractPath: "gno.land/r/nym-astro000/astrooracle/por_v2",
    deployHeight: "2,222,318",
    targetUseCases: ["IBC Wrapped Tokens", "Liquid Staking (stGNOT)", "Tokenized RWA Treasuries"],
    architectureSpec:
      "Attestor module signing structured balance proofs (reserves_scaled, liabilities_scaled, nav_scaled, timestamp) over ASTRO_POR_V1 verified by active Ed25519 quorum signers before any mint transaction succeeds.",
    actionTab: "por",
    actionLabel: "Open PoR Monitor",
    codeSnippet: `// Pre-Mint Proof of Reserve Guard inside Wrapped / LST Token Realm
ok, reason := por_v2.AssertMintAllowed("stGNOT/GNOT", mintAmount)
if !ok {
    panic("mint blocked by Astro PoR: " + reason)
}`,
    tsSnippet: `import { AstroOracleClient } from "@astrooracle/sdk";

const astro = AstroOracleClient.forMainnet();
const proof = await astro.fetchReserveProof("stGNOT/GNOT");
console.log(\`Backing: \${(proof.backing_ratio_bps / 100).toFixed(2)}%\`);`,
  },
  {
    id: "astro-sdk",
    name: "Astro SDK & Telemetry",
    tagline: "Zero-dependency TypeScript & Go Pull-SDKs with live Prometheus /metrics",
    phase: "Phase C–G · Developer Stack",
    pillar: "verifiable-compute",
    pillarLabel: "Developer Tooling & Observability",
    status: "live",
    statusLabel: "LIVE SDK",
    architectureTag: "Modular Builder Toolkit",
    summary:
      "Production client toolkits in TypeScript (@astrooracle/sdk) and Go (offchain/pkg/client) for fetching quorum bundles, Bolt streams, PoR attestations, and building Adena transactions.",
    overview:
      "Everything developers need to wire Pull, Push, Bolt, PoR, and Signer Registration into Gno realms or React apps in under five minutes — backed by zero third-party runtime dependencies.",
    metrics: ["0 Runtime Deps (TS)", "1-Line Adena Execution", "Prometheus + Custom Metrics"],
    specs: [
      { label: "Runtime Dependencies", value: "0 external npm packages" },
      { label: "Wallet Support", value: "Adena (/vm.m_call) + gnokey CLI" },
      { label: "Go Packages", value: "8 zero-CGO audited packages" },
      { label: "Edge Endpoints", value: "/api/pull, /api/bolt, /api/por" },
    ],
    howItWorks: [
      "Initialize AstroOracleClient.forMainnet() (or forOnyx()) with built-in RPC, Realm paths, and Edge API URLs.",
      "Fetch & validate fresh quorum bundles client-side before prompting user signature in Adena.",
      "Export TM2 ABCI vm/qeval states directly into TypeScript types for Oracle, Bolt, PoR, and Registry.",
    ],
    securityGuarantees: [
      "Client-side freshness and signer-count verification prevents broadcasting doomed transactions.",
      "Zero npm dependency supply-chain attack surface (0 high/critical CVEs).",
    ],
    gnoPrimitive: "@astrooracle/sdk + offchain/pkg/{client,por,bolt} + /api/mainnet/pull/metrics",
    targetUseCases: ["React / Vite DeFi Frontends", "Liquidation Bots", "Validator Monitoring"],
    architectureSpec:
      "Ships AstroOracleClient.forMainnet() & forOnyx() pointing directly to live AstroOracle APIs (/api/mainnet/pull, /api/mainnet/bolt, /api/por), automatic bundle staleness & quorum checks, and TM2 ABCI vm/qeval helpers.",
    actionTab: "developers",
    actionLabel: "View SDK & Docs",
    codeSnippet: `import { AstroOracleClient } from "@astrooracle/sdk";

const oracle = AstroOracleClient.forMainnet();
const state = await oracle.getOnChainState();
const por = await oracle.getPoRState();`,
  },
  {
    id: "astro-atom",
    name: "Astro Atom (OEV)",
    tagline: "Liquidation Oracle Extractable Value auction returning MEV to Gno Lending protocols",
    phase: "Phase I · Roadmap",
    pillar: "capital-efficiency",
    pillarLabel: "Capital Efficiency & Safety",
    status: "roadmap",
    statusLabel: "PROPOSED ROADMAP",
    architectureTag: "Liquidation OEV Auction",
    summary:
      "Captures backrun liquidation value created by oracle price updates via a sealed-bid searcher auction, splitting 60–80% of recovered OEV back to integrated lending pools and stakers.",
    overview:
      "When an asset price dips past a borrower's liquidation threshold, standard mempool liquidations leak protocol yield to block-space MEV. Astro Atom auctions an exclusive 1-block execution right paired with the signed update, rebating the winning bid directly to the lending pool.",
    metrics: ["60–80% OEV Recapture", "1-Block Exclusive Window", "Public Mempool Fallback"],
    specs: [
      { label: "Protocol Rebate", value: "60–80% returned to Lender Pool" },
      { label: "Auction Latency", value: "Sealed-bid 1-block window" },
      { label: "Liveness Guarantee", value: "Permissionless fallback if no bids" },
    ],
    howItWorks: [
      "Aggregator flags an actionable LTV liquidation tick and opens a millisecond sealed-bid auction to registered searchers.",
      "Winning searcher receives a time-locked signature permitting exclusive liquidation within block N.",
      "Rebate transfers atomically into the target Lending Vault's bad-debt reserve.",
    ],
    securityGuarantees: [
      "Automatic fallback makes the signed bundle public after 1 block if searchers fail to settle.",
      "Zero protocol custody of searcher funds prior to atomic execution.",
    ],
    gnoPrimitive: "r/astrooracle/oev_auction + vault rebate hook",
    targetUseCases: ["Gno Lending Markets", "Over-Collateralized CDPs", "Bad Debt Insurance"],
    architectureSpec:
      "Proposed Phase I mechanism allowing registered searchers to bid for a 1-block exclusive right to append an oracle liquidation update; winning bids automatically route rebates to the target lending realm before releasing public bundles.",
    actionTab: "roadmap",
    actionLabel: "View Phase I Roadmap",
    codeSnippet: `// Proposed Astro Atom OEV Searcher Bid Bundle
oevAuction.ExecuteWithOEVBid(
    cross,
    targetVaultRealm,
    liquidateArgs,
    packedObs,
    bidAmountUgnot, // routed 80% back to lending pool treasury
)`,
  },
  {
    id: "astro-vrf",
    name: "Astro VRF",
    tagline: "Deterministic M-of-N verifiable randomness for Gno Gaming, NFTs & Raffles",
    phase: "Phase J · Live",
    pillar: "verifiable-compute",
    pillarLabel: "Verifiable Data & RWA",
    status: "beta",
    statusLabel: "LIVE · MAINNET & ONYX",
    architectureTag: "Verifiable Quorum RNG",
    summary:
      "Generates unpredictable yet cryptographically verifiable random words using canonical M-of-N RFC 8032 Ed25519 quorum hashing bound to committed request height.",
    overview:
      "On-chain games, mystery loot chests, fair NFT mint allocations, and protocol raffles need provably unbiased randomness. Astro VRF binds each seed to the committed Gno request block height, collects canonical pubkey-sorted Ed25519 signatures (with sig[63]&0xe0==0 malleability protection) under domain ASTRO_VRF_V1 / ASTRO_VRF_OUT_V1, and plans BLS12-381 unique threshold signatures once GnoVM pairing precompiles arrive.",
    metrics: ["1–8 Verifiable uint64 Words", "Malleability Guarded", "CancelExpired Deposit Refund"],
    specs: [
      { label: "Entropy Scheme", value: "Deterministic RFC 8032 Ed25519 M-of-N (BLS12-381 planned)" },
      { label: "Consumer Flow", value: "RequestRandomWords -> FulfillRandomWords" },
      { label: "Replay Protection", value: "Monotonic requestID + ASTRO_VRF_V1 domain" },
    ],
    howItWorks: [
      "Caller submits a seed and word count (1–8) via vrf.RequestRandomWords(cross, seed, numWords, memo).",
      "Signers wait minConfirmBlocks, sign the ASTRO_VRF_V1 payload digest, and sort proofs strictly by pubKeyHex.",
      "Anyone submits FulfillRandomWords(requestID, packedProofs) to verify quorum and store derived uint64 words.",
    ],
    securityGuarantees: [
      "Canonical ascending pubKeyHex ordering prevents threshold permutation grinding.",
      "Active queue auto-cleans on fulfillment or CancelExpiredRequest to refund GnoVM storage deposits.",
    ],
    gnoPrimitive: "r/astrooracle/vrf (RequestRandomWords + FulfillRandomWords + CancelExpiredRequest)",
    contractPath: "gno.land/r/nym-astro000/astrooracle/vrf",
    deployHeight: "2,222,321",
    targetUseCases: ["Gno Gaming Loot Drops", "Fair NFT Trait Reveals", "Protocol Raffles & Lotteries"],
    architectureSpec:
      "GnoVM-native VRF lifecycle: RequestRandomWords(cross, seed, numWords, memo) commits requester + height -> committee generates sorted Ed25519 proofs via /api/vrf/v1/prove -> FulfillRandomWords verifies quorum and derives uint64 words under ASTRO_VRF_OUT_V1.",
    actionTab: "vrf",
    actionLabel: "Open VRF Playground",
    codeSnippet: `// Request-then-Fulfill VRF inside Gno Game Realm
reqID := vrf.RequestRandomWords(cross, "lootbox-season-1", 4, "round-1")
// Committee fulfills via FulfillRandomWords(requestID, packedProofs)`,
  },
  {
    id: "astro-automation",
    name: "Astro Automation",
    tagline: "Decentralized conditional realm keepers for Limit Orders, DCA & Yield Compounding",
    phase: "Phase I · Roadmap",
    pillar: "capital-efficiency",
    pillarLabel: "Capital Efficiency & Safety",
    status: "roadmap",
    statusLabel: "PROPOSED ROADMAP",
    architectureTag: "Conditional Realm Keepers",
    summary:
      "Evaluates read-only vm/qeval CheckUpkeep() predicates off-chain and dispatches gas-calibrated PerformUpkeep() transactions automatically when on-chain thresholds trigger.",
    overview:
      "Extends AstroOracle's battle-tested Push Relayer engine into a shared keeper network for Gno.land protocols — executing limit orders, DCA swaps, funding rate settlements, and auto-compounding harvests reliably.",
    metrics: ["vm/qeval Predicate Polling", "Failover Multi-RPC", "Pre-Paid Gas Escrow"],
    specs: [
      { label: "Predicate Mode", value: "Zero-gas ABCI vm/qeval simulation" },
      { label: "Execution", value: "Gas-calibrated PerformUpkeep tx" },
      { label: "Funding", value: "Pre-paid GNOT upkeep escrow" },
    ],
    howItWorks: [
      "Protocol registers a keeper job implementing deterministic CheckUpkeep().",
      "Off-chain relayer fleet evaluates CheckUpkeep via read-only ABCI vm/qeval.",
      "When true, relayer dispatches PerformUpkeep with performData and deducts calibrated gas fee.",
    ],
    securityGuarantees: [
      "On-chain CheckUpkeep re-verification prevents stale keeper triggers.",
      "Rate-limit and max-gas guardrails protect upkeep escrow balances.",
    ],
    gnoPrimitive: "r/astrooracle/keepers (RegisterUpkeep + Check/Perform)",
    targetUseCases: ["DEX Limit & Stop Orders", "Vault Auto-Compounding", "Treasury Rebalancing"],
    architectureSpec:
      "Proposed extension of astro-relayer's failover broadcaster and auto-gas engine into a multi-tenant upkeep registry where dApps deposit GNOT fee budgets and define deterministic CheckUpkeep() conditions.",
    actionTab: "roadmap",
    actionLabel: "View Phase I Roadmap",
    codeSnippet: `// Proposed Keeper Interface for Gno Realms
func CheckUpkeep() (needed bool, performData string) {
    return currentPrice <= limitPrice, orderID
}
func PerformUpkeep(cur realm, performData string) { /* execute swap */ }`,
  },
  {
    id: "astro-functions",
    name: "Astro Functions",
    tagline: "SSRF-guarded HTTPS JSON & typed compute oracle bridge into Gno realms",
    phase: "Phase J · Live",
    pillar: "verifiable-compute",
    pillarLabel: "Verifiable Data & RWA",
    status: "beta",
    statusLabel: "LIVE · MAINNET & ONYX",
    architectureTag: "HTTPS-to-Gno Attestation Bridge",
    summary:
      "Empowers Gno smart contracts to request allowlisted HTTPS JSON APIs and typed JSONPath extractions (STRING, UINT64, INT64, BOOL) attested by an M-of-N Ed25519 committee.",
    overview:
      "Bridges verifiable off-chain HTTPS APIs into deterministic Gno realms with strict SSRF hardening (HTTPS only, allowlisted hosts, IP/localhost/.internal blocking, 128 KiB body cap, and prototype-pollution JSONPath guards) before signing under domain ASTRO_FUNC_V1.",
    metrics: ["SSRF Allowlisted HTTPS", "STRING / UINT64 / INT64 / BOOL", "M-of-N Timestamped Proofs"],
    specs: [
      { label: "Supported Data", value: "Allowlisted HTTPS JSON + Typed JSONPath" },
      { label: "Consensus", value: "M-of-N Ed25519 ASTRO_FUNC_V1 (Spread <= 30s)" },
      { label: "Delivery", value: "SendRequest -> FulfillRequest / CancelExpiredRequest" },
    ],
    howItWorks: [
      "Realm queues an HTTPS request via functions.SendRequest(cross, url, jsonPath, valueType, memo).",
      "Committee executes the allowlisted HTTPS GET in an SSRF-hardened worker and validates typed JSONPath output.",
      "Anyone submits FulfillRequest(requestID, httpStatus, resultValue, packedAttestations) to settle on-chain.",
    ],
    securityGuarantees: [
      "SSRF filter blocks private IPs, localhost, non-HTTPS schemes, redirects, and unsafe JSONPath keys.",
      "Timestamp spread, future-skew, and age checks prevent replay or desynchronized API tampering.",
    ],
    gnoPrimitive: "r/astrooracle/functions (SendRequest + FulfillRequest + CancelExpiredRequest)",
    contractPath: "gno.land/r/nym-astro000/astrooracle/functions",
    deployHeight: "2,222,324",
    targetUseCases: ["Market & RWA API Bridges", "DAO & Telemetry Triggers", "Typed Web2 Attestations"],
    architectureSpec:
      "Sandboxed SSRF-guarded worker network executing HTTPS JSONPath transforms (STRING | UINT64 | INT64 | BOOL) and signing canonical ASTRO_FUNC_V1 digests verified inside functions.gno.",
    actionTab: "functions",
    actionLabel: "Open Functions Playground",
    codeSnippet: `// Queue Verified HTTPS JSON Request on Gno.land
reqID := functions.SendRequest(
    cross,
    "https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT",
    "price",
    "STRING",
    "btc-spot",
)`,
  },
];

export const DELIVERY_MODELS: DeliveryModelSpotlight[] = [
  {
    id: "pull",
    name: "Astro Pull (On-Demand)",
    badge: "LIVE · On-Demand Pull Architecture",
    subtitle: "Gas-calibrated payload injection inside user transactions",
    latency: "< 4s edge / < 1s WS",
    gasProfile: "30.99M gas atomic call (76 B delta)",
    storageProfile: "On-demand only when consumed",
    bestFor: "Borrowing, minting, swaps, and liquidation transactions",
    steps: [
      "Client or @astrooracle/sdk fetches fresh 3-of-3 Ed25519 packed_observations from /api/pull/v1/prices.",
      "Caller attaches packed_observations directly into vault/DEX MsgCall arguments.",
      "r/astrooracle/oracle_v2.UpdatePricePacked verifies signatures, spread, and TWAP atomically before GetPriceStrict.",
    ],
    snippet: `const oracle = AstroOracleClient.forOnyx();
const bundle = await oracle.fetchPullBundle("GNOT/USD", { maxAgeSec: 60 });

// Verifies Ed25519 quorum + checks vault LTV in a single Gno tx
const { txHash } = await oracle.executeWithPullViaAdena({
  caller: accountAddress,
  pkgPath: vaultRealm,
  func: "EvaluatePositionWithPull",
  args: ["GNOT/USD", "10000000000", "6", "18000000000", "300"],
  feedID: "GNOT/USD",
});`,
    targetTab: "pull",
    ctaLabel: "Open Live Pull Vault",
  },
  {
    id: "push",
    name: "Astro Push (Scheduled)",
    badge: "LIVE · Bounded RingBuffer Push",
    subtitle: "24/7 heartbeat & deviation relayer with bounded storage deposits",
    latency: "Heartbeat + deviation trigger",
    gasProfile: "0.365 GNOT / 5-feed batch (63.5% saved)",
    storageProfile: "158 B fixed delta via RingBuffer",
    bestFor: "Read-only DeFi consumers, UI dashboards, and GnoWeb rendering",
    steps: [
      "Off-chain relayer & scheduled heartbeat workers monitor 8 public CEX spots against on-chain timestamps and deviation bounds.",
      "When heartbeat or >= maxDeviationBps triggers, UpdatePricesBatchPacked updates all stale feeds in one transaction.",
      "Preallocated RingBuffer overwrites oldest round in-place, locking storage deposit growth to 158 B.",
    ],
    snippet: `// Standard Gno consumer contract reads pre-pushed RingBuffer price
pd, err := oracle_v2.GetPriceStrict("BTC/USD", 300)
if err != nil {
    panic(err) // reverts automatically if globalPaused or stale
}
collateralUsd := types_v2.MulDiv64(collateralAmt, pd.Price, 100000000)`,
    targetTab: "feeds",
    ctaLabel: "Explore Live Markets",
  },
  {
    id: "bolt",
    name: "Astro Bolt (Streams)",
    badge: "LIVE · High-Frequency Stream Engine",
    subtitle: "WebSocket & SSE tick streams with 2-phase Perp Commit-Reveal",
    latency: "Live SSE / < 200ms Go WS",
    gasProfile: "Commit 3.15M / Settle 32.18M gas",
    storageProfile: "Bounded 32-order ring ledger",
    bestFor: "Perpetual futures (AstroDex), leveraged trading, and binary options",
    steps: [
      "Edge gateway (/api/bolt SSE or Go RFC 6455 WS) streams M-of-N signed composite ticks with mark/bid/ask and /v1/ticks/at causality lookup.",
      "Traders call r/astrooracle/bolt_v2.CommitOrder at block N, locking pair, side, size, leverage, and directional limit price.",
      "Keeper or trader settles at block N+1 via SettleOrder(orderID, packedObs), verifying tick.timestamp > commit_time via VerifyAndUpdateIfNewer.",
    ],
    snippet: `// Live Astro Bolt v2 Commit-Reveal Settlement on Onyx
// 1. Trader commits perp intent at block N with directional limit price
bolt_v2.CommitOrder(cross, "BTC/USD", "LONG", 100000000000, 100000, maxAcceptablePrice)
// 2. Keeper / trader supplies fresh Bolt tick at block >= N+1 (tick.timestamp > commit_time)
bolt_v2.SettleOrder(cross, orderID, tick.packed_observations)`,
    targetTab: "bolt",
    ctaLabel: "Open Bolt Streams",
  },
  {
    id: "por",
    name: "Astro PoR (Reserves)",
    badge: "LIVE · Pre-Mint Circuit Breaker",
    subtitle: "M-of-N reserve backing proofs protecting LSTs, Bridged & RWA assets",
    latency: "Continuous custodial attestations",
    gasProfile: "24.28M realm / light packed update",
    storageProfile: "Bounded 16-round ring history",
    bestFor: "stGNOT liquid staking, wBTC/wUSDC bridges & T-Bill RWA minting",
    steps: [
      "Ed25519 committee signs ASTRO_POR_V1 bundles containing reserves_scaled, liabilities_scaled, and nav_scaled.",
      "por.UpdateReservePacked verifies quorum, takes medians, and trips AutoPaused if backing falls below 100.00%.",
      "Bridges and minters invoke por.AssertMintAllowed(reserveID, mintAmount) before issuing new tokens.",
    ],
    snippet: `// Pre-Mint Circuit Breaker inside Bridged / LST Token Realm
ok, reason := por.AssertMintAllowed("stGNOT/GNOT", mintAmount)
if !ok {
    panic("mint blocked: " + reason)
}`,
    targetTab: "por",
    ctaLabel: "Open PoR Monitor",
  },
];

export const DEFI_USE_CASES: DeFiUseCase[] = [
  {
    id: "lending",
    label: "Lending & CDPs",
    headline: "Atomic collateral health checks with zero stale-oracle exposure",
    description:
      "Evaluate borrower LTV, mint stablecoins, and execute liquidations with fresh M-of-N Ed25519 prices attached directly in the borrower's transaction — guarded by U128 circuit breakers.",
    recommendedProducts: ["Astro Pull", "Astro TWAP Guard", "Astro Atom (OEV)"],
    metrics: [
      { label: "Vault Pull Gas", value: "30.99M gas" },
      { label: "Vault Storage Delta", value: "76 B" },
    ],
    codeTitle: "demo_vault_v2.EvaluatePositionWithPull (Live on Mainnet & Onyx)",
    code: `// Concurrent-safe M-of-N Pull verification + 75% Max LTV check
var pd types_v2.PriceData
var err error
if packedObs != "" {
    pd, err = oracle_v2.VerifyAndUpdateIfNewer(cross, feedID, packedObs, 0, maxAgeSec)
} else {
    pd, err = oracle_v2.GetPriceStrict(feedID, maxAgeSec)
}
if err != nil {
    panic(err)
}
ltvBps := computeLtvBps(collateralAmt, collateralDecimals, pd.Price, debtUsd)`,
    ctaTab: "pull",
    ctaLabel: "Try Live Vault Simulator",
  },
  {
    id: "perps",
    label: "Perps & DEXs",
    headline: "Composite CEX + GnoSwap CLMM mark pricing built for AstroDex",
    description:
      "Eliminate thin-pool flash manipulation and toxic oracle arbitrage by anchoring multi-exchange medians against GnoSwap v3 CLMM TWAP ticks and Astro Bolt 2-phase commit-reveal settlement.",
    recommendedProducts: ["Astro Bolt (Live)", "Astro Pull", "Astro TWAP Guard"],
    metrics: [
      { label: "CEX Venues", value: "8 Exchanges" },
      { label: "Spread Cap", value: "<= 300 bps" },
    ],
    codeTitle: "Astro Bolt Commit-Reveal + CLMM TWAP Guard",
    code: `// Block oracle front-running with 2-phase CommitOrder -> SettleOrder (bolt_v2)
orderID := bolt_v2.CommitOrder(cross, "BTC/USD", "LONG", sizeUsd, 100000, maxAcceptablePrice)
// Next block: settles atomically via oracle_v2.VerifyAndUpdateIfNewer causal check
fillPrice, notional := bolt_v2.SettleOrder(cross, orderID, packedObs)`,
    ctaTab: "bolt",
    ctaLabel: "Open Bolt Perp Streams",
  },
  {
    id: "rwa",
    label: "LSTs & RWAs",
    headline: "Verifiable exchange rates and Proof of Reserve mint guards",
    description:
      "Support liquid staking ratios (stGNOT/GNOT), bridged collateral proofs (wBTC/wUSDC), and tokenized T-Bill NAV feeds with automated undercollateralized mint circuit breakers.",
    recommendedProducts: ["Astro Proof of Reserve (Live)", "Astro Push", "Astro Functions"],
    metrics: [
      { label: "Live Protected Pairs", value: "4 Reserves on Onyx" },
      { label: "Quorum Security", value: "M-of-N Ed25519" },
    ],
    codeTitle: "PoR Pre-Mint Guard + Two-Step Governance",
    code: `// Auto-halts token issuance if backing_ratio_bps drops < 10000 (100.00%)
ok, reason := por.AssertMintAllowed("stGNOT/GNOT", mintAmount)
if !ok {
    panic("mint blocked: " + reason)
}`,
    ctaTab: "por",
    ctaLabel: "Inspect Live PoR Monitor",
  },
  {
    id: "gaming",
    label: "Gaming & Keepers",
    headline: "Verifiable randomness, conditional automation & Web2 data bridges",
    description:
      "Extend Gno.land realms beyond price feeds with threshold verifiable RNG for NFTs/gaming, conditional keeper execution for limit orders, and signed HTTP attestations.",
    recommendedProducts: ["Astro VRF (Roadmap)", "Astro Automation (Roadmap)", "Astro SDK"],
    metrics: [
      { label: "SDK Dependencies", value: "0 Runtime Deps" },
      { label: "Fuzz Coverage", value: "4.14M+ Runs" },
    ],
    codeTitle: "Serverless Pull, Bolt & PoR Client (@astrooracle/sdk)",
    code: `import { AstroOracleClient } from "@astrooracle/sdk";

const oracle = AstroOracleClient.forOnyx();
const bundles = await oracle.fetchAllPullBundles({ maxAgeSec: 60 });`,
    ctaTab: "developers",
    ctaLabel: "Open SDK & Docs",
  },
];

import type { ActiveTab } from "../types/oracle";

export type ProductPillar = "market-data" | "capital-efficiency" | "verifiable-compute";
export type ProductStatus = "live" | "beta" | "roadmap";

export interface AstroProduct {
  id: string;
  name: string;
  tagline: string;
  pillar: ProductPillar;
  pillarLabel: string;
  status: ProductStatus;
  statusLabel: string;
  benchmarkRef: string;
  summary: string;
  metrics: string[];
  gnoPrimitive: string;
  targetUseCases: string[];
  architectureSpec: string;
  actionTab?: ActiveTab;
  actionLabel: string;
  codeSnippet: string;
}

export interface DeliveryModelSpotlight {
  id: "pull" | "push" | "bolt" | "atom";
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
    pillar: "market-data",
    pillarLabel: "Market Data",
    status: "live",
    statusLabel: "LIVE ON ONYX",
    benchmarkRef: "RedStone Core / Chainlink Data Streams",
    summary:
      "Users and DeFi dApps fetch fresh M-of-N signed price bundles from /api/pull and verify them atomically on-chain in GnoVM via UpdatePricePacked + GetPriceStrict — eliminating wasteful background push transactions.",
    metrics: ["< 4s Edge Pull / < 1s WS", "30.99M Gas Atomic Vault", "3/3 Ed25519 Quorum"],
    gnoPrimitive: "r/astrooracle/oracle.UpdatePricePacked + GetPriceStrict",
    targetUseCases: ["Lending & Borrowing", "CDP Minting", "Atomic Liquidations"],
    architectureSpec:
      "Aggregates 8 public CEX spot venues with trimmed median + 300 bps spread guard, signed over domain-separated SHA256('ASTRO_ORACLE_V1' || chainID || realmPath || feedID || price || decimals || timestamp) and verified natively with GnoVM stdlib crypto/ed25519.",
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
  },
  {
    id: "astro-push",
    name: "Astro Push",
    tagline: "24/7 Heartbeat & deviation relayer with bounded RingBuffer storage deposits",
    pillar: "market-data",
    pillarLabel: "Market Data",
    status: "live",
    statusLabel: "LIVE ON ONYX",
    benchmarkRef: "RedStone Classic / Chainlink Data Feeds",
    summary:
      "Maintains canonical on-chain reference feeds via batched UpdatePricesBatchPacked updates triggered by heartbeat intervals or deviation thresholds, engineered for zero unbounded AVL storage bloat.",
    metrics: ["158 B Delta / 5 Feeds", "63.5% Gas Saving", "Zero Unbounded AVL Growth"],
    gnoPrimitive: "r/astrooracle/oracle.UpdatePricesBatchPacked + p/astrooracle/ringbuf",
    targetUseCases: ["Standard Price Queries", "Accounting & NAV", "Zero-Change Protocol Integrations"],
    architectureSpec:
      "Preallocates fixed-capacity circular buffers (ringbuf) per feed so historical rounds overwrite oldest slots in-place (158 B steady delta across 5 feeds) alongside Vercel Scheduled 24/7 Onyx relayer execution and 0.365 GNOT auto-calibrated batch gas.",
    actionTab: "feeds",
    actionLabel: "Inspect Live Feeds",
    codeSnippet: `// Read-only consumer query against bounded RingBuffer history
pd, err := oracle.GetPriceStrict("BTC/USD", 300)
if err != nil {
    panic(err)
}
// Deterministic integer price scaled by 10^8`,
  },
  {
    id: "astro-twap",
    name: "Astro TWAP Guard",
    tagline: "Dual-source GnoSwap CLMM tick sanity & 128-bit U128 circuit breakers",
    pillar: "capital-efficiency",
    pillarLabel: "Capital Efficiency & Safety",
    status: "live",
    statusLabel: "LIVE ON ONYX",
    benchmarkRef: "Dual-Source CLMM Manipulation Shield",
    summary:
      "Cross-validates CEX median signatures against on-chain GnoSwap v3 CLMM pool ticks using overflow-safe U128 math/bits arithmetic and harmonic liquidity floor verification.",
    metrics: ["U128 Tick Math", "Harmonic Liquidity Guard", "Configurable Deviation Bps"],
    gnoPrimitive: "p/astrooracle/types (U128) + r/gnoswap/pool.OracleConsult",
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
    id: "astro-sdk",
    name: "Astro SDK & Telemetry",
    tagline: "Zero-dependency TypeScript & Go Pull-SDKs with live Prometheus /metrics",
    pillar: "verifiable-compute",
    pillarLabel: "Developer Tooling & Observability",
    status: "beta",
    statusLabel: "LIVE BETA",
    benchmarkRef: "Modular Builder Stack",
    summary:
      "Production client toolkits in TypeScript (@astrooracle/sdk) and Go (offchain/pkg/client) for fetching quorum bundles, verifying freshness client-side, and submitting atomic Adena transactions.",
    metrics: ["0 Runtime Deps (TS)", "1-Line Adena Execution", "Prometheus + Custom Metrics"],
    gnoPrimitive: "@astrooracle/sdk + offchain/pkg/client + /api/pull/metrics",
    targetUseCases: ["React / Vite DeFi Frontends", "Liquidation Bots", "Validator Monitoring"],
    architectureSpec:
      "Ships AstroOracleClient.forOnyx() pointing directly to live Vercel Pull-API (/api/pull), automatic bundle staleness & quorum checks, TM2 ABCI vm/qeval helpers, and one-command validator onboarding scripts.",
    actionTab: "developers",
    actionLabel: "View SDK & Docs",
    codeSnippet: `import { AstroOracleClient } from "@astrooracle/sdk";

const oracle = AstroOracleClient.forOnyx();
const { txHash } = await oracle.executeWithPullViaAdena({
  caller: userAddress,
  pkgPath: "gno.land/r/.../demo_vault",
  func: "EvaluatePositionWithPull",
  args: ["GNOT/USD", "10000000000", "6", "18000000000", "300"],
  feedID: "GNOT/USD",
});`,
  },
  {
    id: "astro-bolt",
    name: "Astro Bolt",
    tagline: "Sub-second WebSocket & SSE signed tick stream with 2-phase Perp Commit -> Reveal on Onyx",
    pillar: "market-data",
    pillarLabel: "Market Data",
    status: "live",
    statusLabel: "LIVE ON ONYX",
    benchmarkRef: "RedStone Bolt / High-Freq Streams",
    summary:
      "Production low-latency stream gateway (Go RFC 6455 WS + Vercel /api/bolt SSE) paired with r/astrooracle/bolt 2-phase Commit -> Reveal Perp settlement on Onyx Testnet to neutralize oracle front-running.",
    metrics: ["Live SSE + WS Streams", "2-Phase Commit -> Reveal", "Monotonic stream_seq Guard"],
    gnoPrimitive: "r/astrooracle/bolt (CommitPerpOrder + SettlePerpOrderWithBolt)",
    targetUseCases: ["Perpetual Futures (AstroDex)", "On-Chain Options", "Sub-Second Liquidations"],
    architectureSpec:
      "Streams Ed25519 M-of-N signed ticks with mark/bid/ask bands over RFC 6455 WebSocket & SSE (/api/bolt/v1/stream) and settles AstroDex orders via CommitPerpOrder (block N) -> SettlePerpOrderWithBolt (block N+1) with strict timestamp causality.",
    actionTab: "bolt",
    actionLabel: "Open Bolt Streams",
    codeSnippet: `// Live Astro Bolt 2-phase Perp Order Settlement on Onyx
const stop = oracle.subscribeBoltStream("BTC/USD", async (tick) => {
  if (pendingOrder && tick.quorum_met) {
    await oracle.call(boltRealm, "SettlePerpOrderWithBolt", [
      pendingOrder.id, tick.stream_seq, tick.packed_observations,
    ]);
  }
});`,
  },
  {
    id: "astro-atom",
    name: "Astro Atom (OEV)",
    tagline: "Liquidation Oracle Extractable Value auction returning MEV to Gno Lending protocols",
    pillar: "capital-efficiency",
    pillarLabel: "Capital Efficiency & Safety",
    status: "roadmap",
    statusLabel: "PROPOSED ROADMAP",
    benchmarkRef: "RedStone Atom / Chainlink SVR",
    summary:
      "Captures backrun liquidation value created by oracle price updates via a sealed-bid searcher auction, splitting 60–80% of recovered OEV back to integrated lending pools and stakers.",
    metrics: ["60–80% OEV Recapture", "1-Block Exclusive Window", "Public Mempool Fallback"],
    gnoPrimitive: "r/astrooracle/oev_auction + vault rebate hook",
    targetUseCases: ["Gno Lending Markets", "Over-Collateralized CDPs", "Bad Debt Insurance"],
    architectureSpec:
      "Proposed Phase G mechanism allowing registered searchers to bid for a 1-block exclusive right to append an oracle liquidation update; winning bids automatically route rebates to the target lending realm before releasing public bundles.",
    actionLabel: "Inspect OEV Spec",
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
    id: "astro-por",
    name: "Astro Proof of Reserve",
    tagline: "M-of-N signed collateral attestations for Bridged Assets, LSTs & Tokenized RWAs",
    pillar: "verifiable-compute",
    pillarLabel: "Verifiable Data & RWA",
    status: "roadmap",
    statusLabel: "PROPOSED ROADMAP",
    benchmarkRef: "Chainlink Proof of Reserve / RedStone LST & RWA Feeds",
    summary:
      "Verifies off-chain custodian balances, IBC-locked escrow ratios, stGNOT exchange rates, and T-Bill NAVs natively in GnoVM with automatic mint-cap circuit breakers.",
    metrics: ["Mint-Guard Circuit Breaker", "Fundamental LST Ratio", "1:1 Reserve Attestation"],
    gnoPrimitive: "r/astrooracle/por (VerifyReserveRatio + AutoPause)",
    targetUseCases: ["IBC Wrapped Tokens", "Liquid Staking (stGNOT)", "Tokenized RWA Treasuries"],
    architectureSpec:
      "Proposed attestor module signing structured balance proofs (vaultAddress, chainID, totalReserves, liabilitySupply, navPerShare, timestamp) verified by existing Ed25519 quorum signers before any mint transaction succeeds.",
    actionLabel: "Inspect PoR Spec",
    codeSnippet: `// Proposed Pre-Mint Proof of Reserve Guard inside Token Realm
ok := por.AssertBackedRatio(cross, "stGNOT/GNOT", totalSupply, maxDriftBps)
if !ok {
    panic("mint paused: off-chain reserve proof below 1:1 threshold")
}`,
  },
  {
    id: "astro-vrf",
    name: "Astro VRF",
    tagline: "Deterministic threshold verifiable randomness for Gno Gaming, NFTs & Raffles",
    pillar: "verifiable-compute",
    pillarLabel: "Verifiable Data & RWA",
    status: "roadmap",
    statusLabel: "PROPOSED ROADMAP",
    benchmarkRef: "Chainlink VRF",
    summary:
      "Generates unpredictable yet cryptographically verifiable random seeds from M-of-N threshold Ed25519 deterministic signatures combined with committed Gno block entropy.",
    metrics: ["Tamper-Proof Entropy", "Request-Callback Pattern", "Zero RNG Manipulation"],
    gnoPrimitive: "r/astrooracle/vrf (RequestRandomWords + FulfillRandom)",
    targetUseCases: ["Gno Gaming Loot Drops", "Fair NFT Trait Reveals", "Protocol Raffles & Lotteries"],
    architectureSpec:
      "Proposed GnoVM-native VRF consumer lifecycle: realm requests randomness with requestID + seed -> quorum nodes sign deterministic VRF message -> callback delivers verified uint64/bytes32 entropy with replay protection.",
    actionLabel: "Inspect VRF Spec",
    codeSnippet: `// Proposed Request-Callback VRF inside Gno Game Realm
reqID := vrf.RequestRandomness(cross, userSeed, callbackFunc)
// Off-chain quorum fulfills atomically with verifiable proof`,
  },
  {
    id: "astro-automation",
    name: "Astro Automation",
    tagline: "Decentralized conditional realm keepers for Limit Orders, DCA & Yield Compounding",
    pillar: "capital-efficiency",
    pillarLabel: "Capital Efficiency & Safety",
    status: "roadmap",
    statusLabel: "PROPOSED ROADMAP",
    benchmarkRef: "Chainlink Automation",
    summary:
      "Evaluates read-only vm/qeval CheckUpkeep() predicates off-chain and dispatches gas-calibrated PerformUpkeep() transactions automatically when on-chain thresholds trigger.",
    metrics: ["vm/qeval Predicate Polling", "Failover Multi-RPC", "Pre-Paid Gas Escrow"],
    gnoPrimitive: "r/astrooracle/keepers (RegisterUpkeep + Check/Perform)",
    targetUseCases: ["DEX Limit & Stop Orders", "Vault Auto-Compounding", "Treasury Rebalancing"],
    architectureSpec:
      "Proposed extension of astro-relayer's failover broadcaster and auto-gas engine into a multi-tenant upkeep registry where dApps deposit GNOT fee budgets and define deterministic CheckUpkeep() conditions.",
    actionLabel: "Inspect Keeper Spec",
    codeSnippet: `// Proposed Keeper Interface for Gno Realms
func CheckUpkeep() (needed bool, performData string) {
    return currentPrice <= limitPrice, orderID
}
func PerformUpkeep(cur realm, performData string) { /* execute swap */ }`,
  },
  {
    id: "astro-functions",
    name: "Astro Functions",
    tagline: "Trust-minimized Web2 API & custom compute oracle bridge into Gno realms",
    pillar: "verifiable-compute",
    pillarLabel: "Verifiable Data & RWA",
    status: "roadmap",
    statusLabel: "PROPOSED ROADMAP",
    benchmarkRef: "Chainlink Functions",
    summary:
      "Empowers Gno smart contracts to request arbitrary HTTP JSON APIs, GitHub contribution scores, FX rates, or risk telemetry signed by an M-of-N attestor quorum.",
    metrics: ["Any HTTPS JSON Source", "Consensus Median / Hash", "Signed Response Proof"],
    gnoPrimitive: "r/astrooracle/functions (SendRequest + FulfillBytes)",
    targetUseCases: ["DAO Reputation & Grants", "FX & Commodity Feeds", "Off-Chain Risk Scoring"],
    architectureSpec:
      "Proposed sandboxed worker network executing deterministic JSONPath / TypeScript transforms across independent signers, requiring identical consensus output before posting signed responses into GnoVM.",
    actionLabel: "Inspect Functions Spec",
    codeSnippet: `// Proposed Gno Request for Verified Web2 JSON Data
reqID := functions.RequestHTTP(
    cross,
    "https://api.example.com/treasury-nav",
    "$.data.nav_usd",
)`,
  },
];

export const DELIVERY_MODELS: DeliveryModelSpotlight[] = [
  {
    id: "pull",
    name: "Astro Pull (Core)",
    badge: "LIVE · RedStone Core Model",
    subtitle: "Gas-calibrated on-demand injection inside user transactions",
    latency: "< 4s edge / < 1s WS",
    gasProfile: "30.99M gas atomic call (76 B delta)",
    storageProfile: "On-demand only when consumed",
    bestFor: "Borrowing, minting, swaps, and liquidation transactions",
    steps: [
      "Client or @astrooracle/sdk fetches fresh 3-of-3 Ed25519 packed_observations from /api/pull/v1/prices.",
      "Caller attaches packed_observations directly into vault/DEX MsgCall arguments.",
      "r/astrooracle/oracle.UpdatePricePacked verifies signatures, spread, and TWAP atomically before returning GetPriceStrict.",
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
    name: "Astro Push (Classic)",
    badge: "LIVE · RedStone Classic Model",
    subtitle: "Scheduled heartbeat & deviation relayer with RingBuffer deposits",
    latency: "Heartbeat + deviation trigger",
    gasProfile: "0.365 GNOT / 5-feed batch (63.5% saved)",
    storageProfile: "158 B fixed delta via RingBuffer",
    bestFor: "Read-only DeFi consumers, UI dashboards, and GnoWeb rendering",
    steps: [
      "Off-chain relayer & Vercel Schedules monitor 8 public CEX spots against on-chain timestamps and deviation bounds.",
      "When heartbeat or >= maxDeviationBps triggers, UpdatePricesBatchPacked updates all stale feeds in one transaction.",
      "Preallocated RingBuffer overwrites oldest round in-place, locking storage deposit growth to 158 B.",
    ],
    snippet: `// Standard Gno consumer contract reads pre-pushed RingBuffer price
pd, err := oracle.GetPriceStrict("BTC/USD", 300)
if err != nil {
    panic(err) // reverts automatically if globalPaused or stale
}
collateralUsd := types.MulDiv64(collateralAmt, pd.Price, 100000000)`,
    targetTab: "feeds",
    ctaLabel: "Explore Live Markets",
  },
  {
    id: "bolt",
    name: "Astro Bolt (Streams)",
    badge: "LIVE · RedStone Bolt Model",
    subtitle: "High-frequency WebSocket & SSE streams with 2-phase Perp settlement",
    latency: "Live SSE / < 200ms Go WS",
    gasProfile: "Commit 3.15M / Settle 32.18M gas",
    storageProfile: "Bounded 32-order ring ledger",
    bestFor: "Perpetual futures (AstroDex), leveraged trading, and binary options",
    steps: [
      "Edge gateway (/api/bolt SSE or Go RFC 6455 WS) streams M-of-N signed composite ticks with mark/bid/ask and monotonic stream_seq.",
      "Traders call r/astrooracle/bolt.CommitPerpOrder at block N, locking pair, side, collateral, and reference price prior to reveal.",
      "Keeper or trader settles at block N+1 via SettlePerpOrderWithBolt, proving tick timestamp >= commit_time to block toxic arbitrage.",
    ],
    snippet: `// Live Astro Bolt Commit-Reveal Settlement on Onyx
// 1. Trader commits perp intent at block N
bolt.CommitPerpOrder(cross, "BTC/USD", "LONG", 100000000000, 100000, 4692667000000, 150)
// 2. Keeper / trader supplies fresh Bolt tick at block >= N+1
bolt.SettlePerpOrderWithBolt(cross, orderID, tick.stream_seq, tick.packed_observations)`,
    targetTab: "bolt",
    ctaLabel: "Open Bolt Streams",
  },
  {
    id: "atom",
    name: "Astro Atom (OEV)",
    badge: "PROPOSED · Chainlink SVR / Atom",
    subtitle: "Oracle Extractable Value capture returning liquidation MEV to lenders",
    latency: "1-block sealed-bid auction",
    gasProfile: "Searcher-funded liquidation gas",
    storageProfile: "Rebate ledger inside auction realm",
    bestFor: "Lending markets, CDP stablecoins, and margin insurance funds",
    steps: [
      "When a position crosses LTV liquidation threshold due to a fresh price tick, OEV relay opens a brief sealed-bid auction.",
      "Searchers compete to submit the winning bid for exclusive right to execute that oracle update + liquidation bundle.",
      "Winning bid routes 60–80% directly back to the Lending Pool treasury, turning oracle MEV into protocol yield.",
    ],
    snippet: `// Proposed OEV Rebate Hook inside Gno Lending Vault
func OnOEVLiquidationRebate(cur realm, amountUgnot uint64) {
    // Credited directly to lending depositors & bad-debt reserve
    reservePool += amountUgnot
}`,
    targetTab: "pull",
    ctaLabel: "Inspect Pull Vault Demo",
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
    codeTitle: "demo_vault.EvaluatePositionWithPull (Live on Onyx)",
    code: `// Verify M-of-N Pull signatures + evaluate 75% Max LTV atomically
if packedObs != "" {
    oracle.UpdatePricePacked(cross, feedID, packedObs)
}
pd, err := oracle.GetPriceStrict(feedID, maxAgeSec)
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
      "Eliminate thin-pool flash manipulation by anchoring off-chain multi-exchange medians against GnoSwap v3 CLMM TWAP ticks and sub-second WebSocket signed updates.",
    recommendedProducts: ["Astro Pull", "Astro TWAP Guard", "Astro Bolt (Roadmap)"],
    metrics: [
      { label: "CEX Venues", value: "8 Exchanges" },
      { label: "Spread Cap", value: "<= 300 bps" },
    ],
    codeTitle: "Dual-Source Spot + CLMM TWAP Guard",
    code: `// Reject CEX spikes that diverge beyond max_deviation_bps from GnoSwap TWAP
twapPrice, err := gnoswap_twap.ConsultPoolPrice(poolPath, token0, token1, 1800)
if err == nil && types.DeviationBps(twapPrice, medianPrice) > maxTwapDevBps {
    return types.PriceData{}, ErrTWAPDivergence
}`,
    ctaTab: "feeds",
    ctaLabel: "Inspect Live Feeds & TWAP",
  },
  {
    id: "rwa",
    label: "LSTs & RWAs",
    headline: "Verifiable exchange rates and Proof of Reserve mint guards",
    description:
      "Support liquid staking ratios (stGNOT/GNOT), bridged collateral proofs, and tokenized T-Bill NAV feeds with bounded RingBuffer history and two-step Admin/Guardian emergency pauses.",
    recommendedProducts: ["Astro Push", "Astro Proof of Reserve (Roadmap)", "Astro Functions (Roadmap)"],
    metrics: [
      { label: "History Deposit", value: "158 B / 5 Feeds" },
      { label: "Quorum Security", value: "M-of-N Ed25519" },
    ],
    codeTitle: "Two-Step Governance + Reserve Circuit Breaker",
    code: `// Guardian instant circuit-breaker pause vs Two-Step Admin rotation
oracle.GuardianPauseFeed(cross, "stGNOT/GNOT")
// Only Admin can resume or finalize two-step ownership transfer
oracle.AcceptAdmin(cross)`,
    ctaTab: "governance",
    ctaLabel: "Explore Security & Governance",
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
    codeTitle: "Serverless Pull + Automation Client (@astrooracle/sdk)",
    code: `import { AstroOracleClient } from "@astrooracle/sdk";

const oracle = AstroOracleClient.forOnyx();
const bundles = await oracle.fetchAllPullBundles({ maxAgeSec: 60 });
const batch = AstroOracleClient.packBatchPayload(bundles);
// Submit batch or trigger conditional keeper upkeep on Onyx`,
    ctaTab: "products",
    ctaLabel: "Explore Full Product Roadmap",
  },
];

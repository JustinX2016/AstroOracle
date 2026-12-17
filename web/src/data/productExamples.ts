import type { ActiveTab } from "../types/oracle";

export interface ProductExampleContext {
  chainId: string;
  rpcUrl: string;
  oracleRealm: string;
  vaultRealm: string;
  boltRealm: string;
  porRealm: string;
  registryRealm: string;
  aggregatorUrl: string;
  boltUrl: string;
  porUrl: string;
}

export interface ProductApplication {
  id: string;
  sector: string;
  title: string;
  protocolArchetype: string;
  challenge: string;
  solution: string;
  benefitMetric: string;
  flowSteps: string[];
  ctaTab?: ActiveTab;
  ctaLabel?: string;
}

export interface ProductUsageExample {
  id: string;
  tabLabel: string;
  language: "gno" | "ts" | "bash";
  title: string;
  description: string;
  prerequisites: string[];
  buildCode: (ctx: ProductExampleContext) => string;
  expectedOutput: string;
}

export interface ProductRichContent {
  applications: ProductApplication[];
  examples: ProductUsageExample[];
}

function originHint(url: string): string {
  if (!url) return "https://www.astroteam.site";
  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url.replace(/\/+$/, "");
  }
  const clean = url.startsWith("/") ? url : `/${url}`;
  return `https://www.astroteam.site${clean.replace(/\/+$/, "")}`;
}

export const PRODUCT_RICH_CONTENT: Record<string, ProductRichContent> = {
  "astro-pull": {
    applications: [
      {
        id: "pull-lending",
        sector: "Lending & Money Markets",
        title: "Atomic Borrow & LTV Verification",
        protocolArchetype: "Gno Lending Vaults",
        challenge:
          "Waiting for slow background push heartbeats exposes lending pools to bad debt during sharp 3–5% market moves.",
        solution:
          "Borrowers attach a fresh M-of-N signed Ed25519 price bundle directly inside their borrow/withdraw transaction so GnoVM verifies the spot price atomically.",
        benefitMetric: "30.99M Gas · 76 B Delta",
        flowSteps: [
          "Frontend pulls packed_observations from /api/pull/v1/prices/GNOT%2FUSD.",
          "User signs one MsgCall to vault.EvaluatePositionWithPull(..., packedObs).",
          "Vault executes oracle.UpdatePricePacked then reads GetPriceStrict() in the same block.",
        ],
        ctaTab: "pull",
        ctaLabel: "Try Pull Vault Simulator",
      },
      {
        id: "pull-cdp",
        sector: "Stablecoins & CDPs",
        title: "On-Demand Collateral Minting",
        protocolArchetype: "Multi-Collateral CDP",
        challenge:
          "Continuously pushing prices for 20+ long-tail collateral pairs wastes block gas and inflates AVL storage deposits.",
        solution:
          "Users fund price freshness strictly when minting or adjusting CDP debt, keeping idle pairs at zero recurring gas cost.",
        benefitMetric: "0 Idle Gas Overhead",
        flowSteps: [
          "CDP frontend fetches signed bundles for the specific collateral asset.",
          "CDP realm checks collateralization against fresh GetPriceStrict(feedID, 60).",
          "Stablecoin debt mints only if LTV stays safely below liquidation threshold.",
        ],
        ctaTab: "pull",
        ctaLabel: "Open Pull Playground",
      },
      {
        id: "pull-liquidations",
        sector: "Keepers & Liquidations",
        title: "Zero-Stale-Price Liquidation Bots",
        protocolArchetype: "Permissionless Searchers",
        challenge:
          "On-chain liquidations stall when a push oracle hasn't crossed its deviation band yet, leaving underwater positions unclosed.",
        solution:
          "Liquidation bots pull sub-second signed prices and execute UpdatePricePacked + Liquidate atomically in one transaction.",
        benefitMetric: "< 4s Freshness SLA",
        flowSteps: [
          "Bot monitors borrower positions against off-chain /api/pull/v1/prices median.",
          "When LTV breaches max threshold, bot fetches latest packed_observations.",
          "Single atomic transaction updates oracle state and liquidates underwater debt.",
        ],
        ctaTab: "developers",
        ctaLabel: "Inspect SDK Docs",
      },
    ],
    examples: [
      {
        id: "pull-gno",
        tabLabel: "GnoVM Realm",
        language: "gno",
        title: "Atomic Pull Price Verification Inside a Gno Lending Vault",
        description:
          "Verify a client-supplied M-of-N Ed25519 packed bundle and evaluate borrower collateral health inside the exact same execution frame.",
        prerequisites: [
          "Import r/.../astrooracle/oracle_v2 and p/.../astrooracle/types_v2",
          "Allowlist active feedID (e.g. GNOT/USD or BTC/USD)",
          "Pass packedObs from /api/pull/v1/prices/<feed>",
        ],
        buildCode: (ctx) => `package myvault

import (
    "${ctx.oracleRealm.replace(/^gno\.land\//, "gno.land/")}"
    "gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/types_v2"
)

func BorrowWithPull(
    cur realm,
    feedID string,
    collateralAmt uint64,
    collateralDecimals uint8,
    debtUsdScaled uint64,
    packedObs string,
) uint64 {
    // 1. Verify M-of-N Ed25519 signatures if caller attached fresh payload
    if packedObs != "" {
        oracle_v2.UpdatePricePacked(cross, feedID, packedObs)
    }

    // 2. Enforce strict age & pause checks (fail closed if > 120s old or paused)
    pd, err := oracle_v2.GetPriceStrict(feedID, 120)
    if err != nil {
        panic("oracle unavailable: " + err.Error())
    }

    // 3. Deterministic 128-bit collateral valuation (zero floats)
    colValueUsd, ok := types_v2.MulDiv64(collateralAmt, pd.Price, pow10(collateralDecimals))
    if !ok || colValueUsd == 0 {
        panic("invalid collateral valuation")
    }
    ltvBps, ok := types_v2.MulDiv64(debtUsdScaled, types_v2.MaxBps, colValueUsd)
    if !ok || ltvBps > 7500 {
        panic("exceeds 75.00% max LTV")
    }
    return ltvBps
}`,
        expectedOutput: `// Onyx Height #1,703,xxx -> Result: ltvBps = 4759 (47.59% <= 75.00% Max LTV)
// Event emitted: PriceUpdated(feed_id="GNOT/USD", round_id="...", signer_count="3")`,
      },
      {
        id: "pull-ts",
        tabLabel: "TypeScript SDK",
        language: "ts",
        title: "Fetch Pull Bundle & Execute Vault Transaction via Adena",
        description:
          "Use @astrooracle/sdk in any React or Node app to fetch quorum-signed payloads, check freshness locally, and prompt an atomic Adena MsgCall.",
        prerequisites: [
          "Install @astrooracle/sdk (0 third-party deps)",
          "User connected via Adena Wallet on onyx-1",
        ],
        buildCode: (ctx) => `import { AstroOracleClient } from "@astrooracle/sdk";

const astro = new AstroOracleClient({
  chainId: "${ctx.chainId}",
  rpcUrl: "${ctx.rpcUrl}",
  oracleRealm: "${ctx.oracleRealm}",
  aggregatorUrl: "${originHint(ctx.aggregatorUrl)}",
});

// 1. Fetch & validate 3-of-3 quorum bundle before wallet popup
const bundle = await astro.fetchPullBundle("GNOT/USD", { maxAgeSec: 60 });
console.log("Verified spot:", bundle.median_price / 1e8, "signers:", bundle.signer_count);

// 2. Inject packed_observations into EvaluatePositionWithPull
const { txHash } = await astro.executeWithPullViaAdena({
  caller: userAddress,
  pkgPath: "${ctx.vaultRealm}",
  func: "EvaluatePositionWithPull",
  args: ["GNOT/USD", "10000000000", "6", "18000000000", "300"],
  feedID: "GNOT/USD",
});
console.log("Broadcasted Onyx tx:", txHash);`,
        expectedOutput: `Verified spot: 0.037825 signers: 3
Broadcasted Onyx tx: 9f4c...a81e (30.99M gas, 76 B storage delta)`,
      },
      {
        id: "pull-cli",
        tabLabel: "CLI / HTTP API",
        language: "bash",
        title: "Pull Live Bundle via curl & Submit via gnokey",
        description:
          "Fetch packed_observations directly from the edge Pull-API and push an atomic transaction from terminal scripts or keepers.",
        prerequisites: [
          "curl and jq installed in shell",
          "gnokey configured with funded Onyx testnet key",
        ],
        buildCode: (ctx) => `# 1. Fetch fresh signed M-of-N observations (JSON)
PACKED=$(curl -s "${originHint(ctx.aggregatorUrl)}/v1/prices/GNOT%2FUSD" | jq -r '.packed_observations')

# 2. Submit atomic pull update + vault check via gnokey
gnokey maketx call \\
  -pkgpath "${ctx.vaultRealm}" \\
  -func "EvaluatePositionWithPull" \\
  -args "GNOT/USD" \\
  -args "10000000000" \\
  -args "6" \\
  -args "18000000000" \\
  -args "300" \\
  -args "$PACKED" \\
  -gas-fee 1000000ugnot \\
  -gas-wanted 60000000 \\
  -chainid "${ctx.chainId}" \\
  -remote "${ctx.rpcUrl}" \\
  <your-key-name>`,
        expectedOutput: `OK!
GAS WANTED: 60000000
GAS USED:   30992410
EVENTS:     [{"type":"PriceUpdated","attrs":[{"key":"feed_id","value":"GNOT/USD"}]}]`,
      },
    ],
  },

  "astro-push": {
    applications: [
      {
        id: "push-accounting",
        sector: "DAO & Treasury NAV",
        title: "Autonomous Portfolio & Treasury Valuation",
        protocolArchetype: "Gno DAOs & Vaults",
        challenge:
          "Multi-sig treasuries and passive index realms need on-chain USD valuations during governance proposals without asking voters to attach external oracle payloads.",
        solution:
          "Astro Push guarantees fresh canonical RingBuffer state 24/7 via automated Scheduled Cron + Go failover relayer so any realm can read GetPriceStrict() directly.",
        benefitMetric: "158 B Fixed RingBuffer",
        flowSteps: [
          "Relayer compares 8-CEX median against on-chain timestamp and deviation.",
          "Batches stale pairs into one UpdatePricesBatchPacked transaction.",
          "DAO realm reads oracle.GetPriceStrict(\"BTC/USD\", 3600) with zero user args.",
        ],
        ctaTab: "feeds",
        ctaLabel: "Explore Live Markets",
      },
      {
        id: "push-gnoweb",
        sector: "GnoWeb & Zero-Change Integrations",
        title: "Server-Rendered GnoWeb Pricing Pages",
        protocolArchetype: "Read-Only Gno Realms",
        challenge:
          "Render(path) handlers and view functions in Gno.land cannot make outbound HTTP calls and rely strictly on persisted realm storage.",
        solution:
          "Pre-pushed RingBuffer rounds keep canonical spot and TWAP metrics ready for instant Render() UIs and cross-realm vm/qeval queries.",
        benefitMetric: "63.5% Batch Gas Saving",
        flowSteps: [
          "Scheduled relayer updates all 5 flagship pairs in one 0.365 GNOT batch.",
          "RingBuffer overwrites oldest slot in-place with predictable storage deposit.",
          "GnoWeb Render() displays canonical on-chain spot prices and round IDs.",
        ],
        ctaTab: "feeds",
        ctaLabel: "Inspect On-Chain Rounds",
      },
      {
        id: "push-twap-history",
        sector: "Risk & Settlement Engines",
        title: "Sliding-Window TWAP History Queries",
        protocolArchetype: "Fixed-Rate & Yield Realms",
        challenge:
          "Term-lending and periodic auction protocols require smoothed historical averages rather than single-tick spikes.",
        solution:
          "Each feed maintains a bounded circular buffer of signed rounds, exposing GetTWAP(feedID, windowSec) without unbounded state growth.",
        benefitMetric: "Bounded 32-Round History",
        flowSteps: [
          "Each Push batch appends one round into feed's preallocated RingBuffer.",
          "Protocol calls oracle.GetTWAP(\"ETH/USD\", 1800) for 30-minute average.",
          "Time-weighted interpolation reduces flash-wick sensitivity.",
        ],
        ctaTab: "feeds",
        ctaLabel: "View Price History Chart",
      },
    ],
    examples: [
      {
        id: "push-gno",
        tabLabel: "GnoVM Realm",
        language: "gno",
        title: "Zero-Payload Consumer Read via GetPriceStrict & GetTWAP",
        description:
          "Read canonical pushed spot prices and bounded RingBuffer TWAP averages inside any Gno smart contract without changing function signatures.",
        prerequisites: [
          "Import r/.../astrooracle/oracle_v2",
          "Choose maxAgeSec aligned with feed heartbeat (e.g. 900s)",
        ],
        buildCode: (ctx) => `package treasury

import (
    "${ctx.oracleRealm.replace(/^gno\.land\//, "gno.land/")}"
)

// RenderUSDValue computes canonical USD value using 24/7 Astro Push state
func RenderUSDValue(gnotAmountUgnot uint64) uint64 {
    // Reverts cleanly if global/feed pause is active or update older than 900s
    pd, err := oracle_v2.GetPriceStrict("GNOT/USD", 900)
    if err != nil {
        panic("push feed stale or paused: " + err.Error())
    }
    // Also query 30-minute historical RingBuffer TWAP for smoothed NAV
    twap, err := oracle_v2.GetTWAP("GNOT/USD", 1800)
    if err == nil && twap > 0 {
        return (gnotAmountUgnot * twap) / 1000000
    }
    return (gnotAmountUgnot * pd.Price) / 1000000
}`,
        expectedOutput: `// Returns integer USD value scaled by 10^8 using latest Onyx RingBuffer round
// Storage overhead to consumer: 0 bytes`,
      },
      {
        id: "push-ts",
        tabLabel: "TypeScript SDK",
        language: "ts",
        title: "Read Live On-Chain Feeds & Historical Rounds via ABCI",
        description:
          "Query exported RingBuffer rounds and live feed configurations directly from Gno.land Onyx RPC using zero-dependency @astrooracle/sdk.",
        prerequisites: ["Onyx RPC reachable or edge Pull-API proxy enabled (/api/pull/v1/rpc)"],
        buildCode: () => `import { AstroOracleClient } from "@astrooracle/sdk";

const astro = AstroOracleClient.forOnyx();
const state = await astro.getOnChainState();

for (const feed of state.feeds) {
  console.log(
    \`\${feed.feed_id} | $\${feed.formatted_price} | round #\${feed.round_id} | storage slots \${feed.history_count}/\${feed.history_cap}\`
  );
}

const history = await astro.getFeedHistory("BTC/USD", 10);
console.log("Recent BTC rounds:", history.rounds.length);`,
        expectedOutput: `BTC/USD | $96,420.50 | round #142 | storage slots 32/32
ETH/USD | $2,740.15 | round #142 | storage slots 32/32
GNOT/USD | $0.0378 | round #142 | storage slots 32/32`,
      },
      {
        id: "push-cli",
        tabLabel: "CLI / ABCI Query",
        language: "bash",
        title: "Query Canonical State Directly via Tendermint ABCI RPC",
        description:
          "Inspect live pushed RingBuffer state via raw JSON-RPC vm/qeval from any monitoring script or backend service.",
        prerequisites: ["curl and base64/jq available in terminal"],
        buildCode: (ctx) => `curl -s -X POST "${ctx.rpcUrl}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "abci_query",
    "params": {
      "path": "vm/qeval",
      "data": "'"$(printf '%s' "${ctx.oracleRealm}.ExportStateJSON()" | base64 -w0)"'"
    }
  }' | jq -r '.result.response.Value' | base64 -d | jq '.feeds[] | {feed_id, formatted_price, round_id}'`,
        expectedOutput: `{ "feed_id": "BTC/USD", "formatted_price": "96420.50", "round_id": 142 }
{ "feed_id": "ETH/USD", "formatted_price": "2740.15", "round_id": 142 }`,
      },
    ],
  },

  "astro-twap": {
    applications: [
      {
        id: "twap-thin-pool",
        sector: "DEX & Spot Manipulation Defense",
        title: "Dual-Source GnoSwap CLMM Tick Anchoring",
        protocolArchetype: "GnoSwap v3 Integrated Markets",
        challenge:
          "If compromised CEX APIs flash-report an outlier price, purely off-chain feeds could trigger wrongful liquidations unless anchored to on-chain DEX liquidity.",
        solution:
          "Astro TWAP Guard computes exact 1.0001^tick geometric mean prices over GnoSwap CLMM accumulators in pure U128 math and rejects divergent updates.",
        benefitMetric: "Zero Floating-Point Risk",
        flowSteps: [
          "Admin binds feed ID (e.g. GNOT/USD) to GnoSwap pool key and TWAP window.",
          "During UpdatePrice, gnoswap_twap checks pool harmonic liquidity exceeds floor.",
          "If CEX median diverges > max_deviation_bps, ErrTWAPDivergence aborts update.",
        ],
        ctaTab: "governance",
        ctaLabel: "Open Guard Governance",
      },
      {
        id: "twap-cex-outage",
        sector: "Resilience & Safety",
        title: "CEX Outage & Fat-Finger Circuit Breaker",
        protocolArchetype: "Institutional Margin Engines",
        challenge:
          "Exchange API brownouts or flash wicks on thin quote books can briefly distort CEX medians before human guardians react.",
        solution:
          "Per-feed U128 deviation caps enforce bounded price movement per round and cross-check on-chain DEX depth deterministically.",
        benefitMetric: "Deterministic math/bits U128",
        flowSteps: [
          "Off-chain median checks 300 bps cross-exchange spread limit first.",
          "On-chain oracle compares incoming median vs previous round & GnoSwap TWAP.",
          "Sudden abnormal jumps halt automatically before hitting lending vaults.",
        ],
        ctaTab: "governance",
        ctaLabel: "Inspect Deviation Config",
      },
      {
        id: "twap-harmonic",
        sector: "Illiquid Token Protection",
        title: "Harmonic Liquidity Depth Gating",
        protocolArchetype: "Long-Tail Collateral Onboarding",
        challenge:
          "Low-liquidity DEX pools can be temporarily tilted right before oracle sampling if TWAP checks ignore underlying pool depth.",
        solution:
          "Verifies minimum harmonic mean liquidity across the GnoSwap observation window, automatically ignoring manipulated micro-pools.",
        benefitMetric: "Attack-Cost Multiplication",
        flowSteps: [
          "Configure minHarmonicLiquidity and twapWindowSec (e.g. 1800s).",
          "gnoswap_twap computes harmonic mean liquidity directly from CLMM ticks.",
          "Thin pools failing depth checks do not override CEX quorum feeds.",
        ],
        ctaTab: "developers",
        ctaLabel: "Read Math Specs",
      },
    ],
    examples: [
      {
        id: "twap-gno-config",
        tabLabel: "GnoVM Config",
        language: "gno",
        title: "Bind a Feed to GnoSwap CLMM Pool with Max Divergence Guard",
        description:
          "Attach a GnoSwap v3 pool observation accumulator and harmonic liquidity floor directly to an active AstroOracle feed.",
        prerequisites: [
          "Caller must be Oracle Admin or Guardian",
          "Target GnoSwap pool must have >= 1800s observation history",
        ],
        buildCode: () => `// Called by Admin/Guardian inside governance proposal or gnokey
oracle.ConfigureFeedTWAP(
    cross,
    "GNOT/USD",
    "gno.land/r/gnoswap/pool", // GnoSwap CLMM pool realm
    "GNOT_USDC_3000",          // 0.30% fee tier pool key
    1800,                      // 30-minute TWAP observation window
    500,                       // Max 5.00% divergence between CEX & CLMM
)`,
        expectedOutput: `// Event emitted: FeedTWAPConfigured(feed_id="GNOT/USD", window_sec="1800", max_div_bps="500")
// Subsequent UpdatePrice calls validate CEX vs GnoSwap 1.0001^tick price atomically`,
      },
      {
        id: "twap-u128",
        tabLabel: "U128 Math Library",
        language: "gno",
        title: "Pure Integer Tick-to-Price Computation in p/astrooracle/gnoswap_twap",
        description:
          "Convert signed CLMM tick averages into exact 10^8 scaled USD prices using pure 64/128-bit integer shifts with zero floating point operations.",
        prerequisites: ["Import p/astrooracle/gnoswap_twap and p/astrooracle/types"],
        buildCode: () => `package main

import (
    "gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/gnoswap_twap"
    "gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/types"
)

func ValidateTickAgainstSpot(avgTick int32, cexMedianScaled uint64) bool {
    // Compute Q96 sqrtPrice from integer tick -> convert to 1e8 scaled USD
    dexPriceScaled, ok := gnoswap_twap.TickToPrice1e8(avgTick, 6, 6, true)
    if !ok {
        return false
    }
    divBps := types.DeviationBps(dexPriceScaled, cexMedianScaled)
    return divBps <= 500 // Enforce <= 5.00% divergence
}`,
        expectedOutput: `// Bit-identical across every GnoVM validator node
// Zero float64 instructions -> deterministic gas & state`,
      },
      {
        id: "twap-cli",
        tabLabel: "CLI Governance",
        language: "bash",
        title: "Update Deviation Circuit Breaker via gnokey",
        description:
          "Configure GnoSwap TWAP cross-checking or tighten per-feed max deviation thresholds from an operator multisig or CLI.",
        prerequisites: ["Admin key loaded in gnokey", "Active feed exists on Onyx"],
        buildCode: (ctx) => `gnokey maketx call \\
  -pkgpath "${ctx.oracleRealm}" \\
  -func "ConfigureFeedTWAP" \\
  -args "GNOT/USD" \\
  -args "gno.land/r/gnoswap/pool" \\
  -args "GNOT_USDC_3000" \\
  -args "1800" \\
  -args "500" \\
  -gas-fee 1000000ugnot \\
  -gas-wanted 20000000 \\
  -chainid "${ctx.chainId}" \\
  -remote "${ctx.rpcUrl}" \\
  <admin-key-name>`,
        expectedOutput: `OK! Feed GNOT/USD anchored to GNOT_USDC_3000 (window=1800s, maxDiv=500 bps)`,
      },
    ],
  },

  "astro-bolt": {
    applications: [
      {
        id: "bolt-perps",
        sector: "Perpetual Futures",
        title: "Front-Run Proof Perp Order Settlement (AstroDex)",
        protocolArchetype: "Orderbook / Pool Perp DEX",
        challenge:
          "Traders monitoring pending oracle streams can back-run upcoming price ticks and extract risk-free toxic arbitrage from LP pools.",
        solution:
          "Astro Bolt v2 enforces 2-phase execution: CommitOrder locks directional acceptablePrice at Block N, then SettleOrder settles at Block >= N+1 with strict causal timestamp proof.",
        benefitMetric: "Zero Toxic Oracle Arbitrage",
        flowSteps: [
          "Trader inspects /api/bolt/v1/stream and submits CommitOrder at Block N.",
          "Contract locks feed, side, leverage, and directional acceptablePrice.",
          "At Block >= N+1, keeper settles using a newer signed tick (tick.ts > commit_time).",
        ],
        ctaTab: "bolt",
        ctaLabel: "Open Bolt Trading Terminal",
      },
      {
        id: "bolt-options",
        sector: "On-Chain Options",
        title: "High-Frequency Short-Expiry Binary & Vanilla Options",
        protocolArchetype: "Options Clearing Vaults",
        challenge:
          "5-minute and 15-minute expiry options cannot rely on 15-minute background push updates for fair strike settlement.",
        solution:
          "Monotonic stream_seq + composite Mark/Bid/Ask quotes deliver high-resolution M-of-N signed settlement ticks directly when options expire.",
        benefitMetric: "Bid / Ask ±2 bps Quote",
        flowSteps: [
          "Protocol reads live Bid/Ask skew from Go RFC 6455 WS or /api/bolt SSE.",
          "At option expiry block, keeper submits signed Bolt tick matching expiry time.",
          "Settlement verifies strict timestamp causality & slippage guard.",
        ],
        ctaTab: "bolt",
        ctaLabel: "Inspect Live Bolt Tape",
      },
      {
        id: "bolt-liquidations",
        sector: "Margin Risk Engine",
        title: "Sub-Second Cross-Margin Liquidation Triggers",
        protocolArchetype: "High-Leverage Margin DEX",
        challenge:
          "During sudden volatility cascades, 50x positions become insolvent before standard interval feeds publish.",
        solution:
          "Low-latency Bolt streams alert keepers immediately via WebSocket/SSE with ready-to-broadcast packed_observations.",
        benefitMetric: "< 200ms Go WS / SSE",
        flowSteps: [
          "Keeper subscribes to /v1/bolt/ws?feeds=BTC/USD,ETH/USD.",
          "Every tick already carries packed_observations signed by 3-of-3 quorum.",
          "Keeper triggers immediate on-chain settlement/liquidation without extra signing roundtrips.",
        ],
        ctaTab: "bolt",
        ctaLabel: "Stream Live Ticks",
      },
    ],
    examples: [
      {
        id: "bolt-gno",
        tabLabel: "GnoVM Commit-Reveal",
        language: "gno",
        title: "2-Phase Perpetual Commit -> Reveal Settlement on Gno.land",
        description:
          "Eliminate toxic oracle front-running by splitting order submission (Block N) from causal Bolt tick settlement (Block >= N+1).",
        prerequisites: [
          "Live Bolt realm deployed (gnoland-1 or onyx-1)",
          "Minimum 1-block commit delay & 180s settlement window",
        ],
        buildCode: (ctx) => `package astrodex_adapter

import (
    "${ctx.boltRealm.replace(/^gno\.land\//, "gno.land/")}"
)

// Step 1 (Block N): Lock trader directional limit before future price is revealed
func OpenPerpIntent(cur realm, maxAcceptablePrice uint64) uint64 {
    return bolt_v2.CommitOrder(
        cross,
        "BTC/USD",
        "LONG",
        100000000000,      // $1,000 collateral (1e8)
        100000,            // 10x leverage (10000 = 1x)
        maxAcceptablePrice, // LONG: fill <= limit; SHORT: fill >= limit
    )
}

// Step 2 (Block >= N+1): Settle concurrently-safely with post-commit signed Bolt tick
func SettlePerpIntent(cur realm, orderID uint64, packedObs string) (uint64, uint64) {
    return bolt_v2.SettleOrder(cross, orderID, packedObs)
}`,
        expectedOutput: `// Live Onyx bolt_v2 Verification (Height #1,772,690+):
// BoltOrderSettled(order_id="1", feed_id="BTC/USD", fill_price="4673791000000")`,
      },
      {
        id: "bolt-ts",
        tabLabel: "SSE / SDK Stream",
        language: "ts",
        title: "Subscribe to Sub-Second Signed Ticks via SDK & Browser EventSource",
        description:
          "Consume real-time M-of-N signed Mark, Bid, and Ask ticks in TypeScript and prepare Settlement payloads instantly.",
        prerequisites: ["@astrooracle/sdk or native browser EventSource"],
        buildCode: (ctx) => `import { AstroOracleClient } from "@astrooracle/sdk";

const astro = new AstroOracleClient({
  chainId: "${ctx.chainId}",
  rpcUrl: "${ctx.rpcUrl}",
  oracleRealm: "${ctx.oracleRealm}",
  aggregatorUrl: "${originHint(ctx.aggregatorUrl)}",
  boltUrl: "${originHint(ctx.boltUrl)}",
});

const stream = astro.subscribeBoltStream(["BTC/USD", "ETH/USD", "GNOT/USD"], (tick) => {
  console.log(
    \`[\${tick.feed_id}] seq=\${tick.stream_seq} mark=$\${(tick.mark_price / 1e8).toFixed(4)} bid=$\${(tick.bid_price / 1e8).toFixed(4)}\`
  );
  // Ready for bolt_v2.SettleOrder(cross, orderID, tick.packed_observations)
});

// Close stream cleanly on unmount:
// stream.close();`,
        expectedOutput: `[BTC/USD] seq=104 mark=$96420.5000 bid=$96401.2159
[ETH/USD] seq=105 mark=$2740.1500 bid=$2739.6020`,
      },
      {
        id: "bolt-cli",
        tabLabel: "CLI / WS Test",
        language: "bash",
        title: "Poll Bolt Ticks & Execute Phase-2 Settle via gnokey",
        description:
          "Test SSE/HTTP tick snapshots from /api/bolt/v1/ticks and settle a committed perp order from the command line.",
        prerequisites: ["Existing COMMITTED orderID and commit_time from CommitOrder"],
        buildCode: (ctx) => `# 1. Fetch earliest causal Bolt tick strictly after commit_time
TICK_JSON=$(curl -s "${originHint(ctx.boltUrl)}/v1/ticks/at?feed=BTC/USD&after_ts=$COMMIT_TS")
PACKED=$(echo "$TICK_JSON" | jq -r '.packed_observations')

# 2. Settle committed Order #1 at Block >= commit_height + 1
gnokey maketx call \\
  -pkgpath "${ctx.boltRealm}" \\
  -func "SettleOrder" \\
  -args "1" \\
  -args "$PACKED" \\
  -gas-fee 1000000ugnot \\
  -gas-wanted 60000000 \\
  -chainid "${ctx.chainId}" \\
  -remote "${ctx.rpcUrl}" \\
  <your-key-name>`,
        expectedOutput: `OK! Settled Bolt Order #1 | causal tick > commit_time`,
      },
    ],
  },

  "astro-por": {
    applications: [
      {
        id: "por-lst",
        sector: "Liquid Staking (stGNOT)",
        title: "Validator Delegation Backing Verification",
        protocolArchetype: "Gno Liquid Staking Protocols",
        challenge:
          "Liquid staking tokens risk de-pegging or over-issuance if smart contracts mint stGNOT without verifying bonded validator delegations.",
        solution:
          "Astro PoR attests delegated GNOT + accrued rewards against total stGNOT liabilities, automatically freezing mints if backing ratio dips below 100%.",
        benefitMetric: "1:1+ Solvency Guard",
        flowSteps: [
          "M-of-N signers attest total bonded GNOT vs outstanding stGNOT supply.",
          "UpdateReservePacked computes backing_ratio_bps and updates RingBuffer history.",
          "stGNOT realm runs por.AssertMintAllowed(\"stGNOT/GNOT\", amt) prior to minting.",
        ],
        ctaTab: "por",
        ctaLabel: "Test stGNOT Mint Guard",
      },
      {
        id: "por-bridge",
        sector: "Bridged Assets (wBTC / wUSDC)",
        title: "Pre-Mint Bridge Infinite-Mint Circuit Breaker",
        protocolArchetype: "IBC & Cross-Chain Bridges",
        challenge:
          "Compromised relayer keys on cross-chain bridges have historically caused catastrophic unbacked wrapped token mints.",
        solution:
          "Gating token minting behind por.AssertMintAllowed checks both custodian escrow backing and MintCapScaled limits deterministically inside GnoVM.",
        benefitMetric: "Blocks Unbacked Mints",
        flowSteps: [
          "Signers independently verify origin custody balances (BTC UTXOs / Circle escrow).",
          "Post-mint simulation checks reserves / (liabilities + mintAmount) >= MinBackingBps.",
          "Any single giant mint breaking 100% backing reverts with mint_breaches_backing_ratio.",
        ],
        ctaTab: "por",
        ctaLabel: "Open PoR Monitor",
      },
      {
        id: "por-rwa",
        sector: "Tokenized RWA & T-Bills",
        title: "Custodial Treasury NAV & Issuance Cap",
        protocolArchetype: "Tokenized Fixed-Income Funds",
        challenge:
          "RWA tokens backed by off-chain short-duration T-Bills require transparent daily NAV attestations and strict issuance caps on-chain.",
        solution:
          "ASTRO_POR_V1 bundles publish both backing reserves and net asset value (nav_scaled) natively to Onyx, alerting users if attestations expire.",
        benefitMetric: "Automated Expiry Halt",
        flowSteps: [
          "Audited off-chain custody metrics produce signed nav_scaled and reserves_scaled.",
          "On-chain PoR enforces maxAgeSec staleness window before approving RWA mints.",
          "Guardian or automatic breaker pauses issuance on any collateral shortfall.",
        ],
        ctaTab: "por",
        ctaLabel: "Inspect USTB-RWA Proof",
      },
    ],
    examples: [
      {
        id: "por-gno",
        tabLabel: "GnoVM Mint Guard",
        language: "gno",
        title: "Pre-Mint Circuit Breaker Inside a Wrapped / LST Token Realm",
        description:
          "Protect any GRC20 bridge wrapper, liquid staking token, or RWA vault from unbacked issuance with one deterministic check.",
        prerequisites: [
          "Reserve ID configured in r/.../astrooracle/por (e.g. stGNOT/GNOT)",
          "Mint amount scaled to match reserve decimals",
        ],
        buildCode: (ctx) => `package stgnot

import (
    "${ctx.porRealm.replace(/^gno\.land\//, "gno.land/")}"
)

func MintWrapped(cur realm, recipient address, amountScaled uint64) {
    // Blocks execution if ManualPaused, AutoPaused, expired, > MintCap,
    // or if (reserves / (liabilities + amountScaled)) < MinBackingBps (10000 = 100%)
    allowed, reason := por.AssertMintAllowed("stGNOT/GNOT", amountScaled)
    if !allowed {
        panic("mint blocked by Astro PoR circuit breaker: " + reason)
    }

    // Safe to issue new tokens after solvency passes
    mintGRC20(recipient, amountScaled)
}`,
        expectedOutput: `// Safe mint: allowed = true, reason = "ok"
// Excess mint: panic("mint blocked by Astro PoR circuit breaker: mint_breaches_backing_ratio")`,
      },
      {
        id: "por-ts",
        tabLabel: "TypeScript API",
        language: "ts",
        title: "Fetch Signed PoR Bundles & Verify Solvency Ratios",
        description:
          "Query live ASTRO_POR_V1 proofs and push a reserve attestation to Onyx before letting users mint wrapped assets.",
        prerequisites: ["Access to /api/por/v1/reserves and @astrooracle/sdk"],
        buildCode: (ctx) => `const resp = await fetch("${originHint(ctx.porUrl)}/v1/reserves");
const { reserves } = await resp.json();

const stgnot = reserves.find((r) => r.reserve_id === "stGNOT/GNOT");
if (stgnot) {
  console.log({
    custodian: stgnot.custodian,
    backingPct: (stgnot.backing_ratio_bps / 100).toFixed(2) + "%",
    quorum: \`\${stgnot.signer_count}/\${stgnot.threshold}\`,
    readyForTx: stgnot.quorum_met,
  });
  // Submit packed_attestations via Adena:
  // por.UpdateReservePacked(stgnot.reserve_id, stgnot.packed_attestations)
}`,
        expectedOutput: `{
  custodian: "Onyx Validator Delegation Escrow",
  backingPct: "101.24%",
  quorum: "3/3",
  readyForTx: true
}`,
      },
      {
        id: "por-cli",
        tabLabel: "CLI / Attest",
        language: "bash",
        title: "Fetch Signed PoR Bundle & Push Reserve Proof On-Chain",
        description:
          "Retrieve packed_attestations from /api/por/v1/reserves and publish a fresh reserve round on Onyx via gnokey.",
        prerequisites: ["curl, jq, and gnokey installed"],
        buildCode: (ctx) => `# 1. Pull latest ASTRO_POR_V1 proof for stGNOT/GNOT
PACKED_POR=$(curl -s "${originHint(ctx.porUrl)}/v1/reserves/stGNOT%2FGNOT" | jq -r '.packed_attestations')

# 2. Submit on-chain proof to Astro PoR realm
gnokey maketx call \\
  -pkgpath "${ctx.porRealm}" \\
  -func "UpdateReservePacked" \\
  -args "stGNOT/GNOT" \\
  -args "$PACKED_POR" \\
  -gas-fee 1000000ugnot \\
  -gas-wanted 40000000 \\
  -chainid "${ctx.chainId}" \\
  -remote "${ctx.rpcUrl}" \\
  <your-key-name>`,
        expectedOutput: `OK! EVENTS: [{"type":"PoRReserveUpdated","attrs":[{"key":"reserve_id","value":"stGNOT/GNOT"},{"key":"auto_paused","value":"false"}]}]`,
      },
    ],
  },

  "astro-sdk": {
    applications: [
      {
        id: "sdk-frontend",
        sector: "React & Vite dApps",
        title: "Zero-Dependency Pull & Adena Wallet Integration",
        protocolArchetype: "DeFi Web Interfaces",
        challenge:
          "Writing custom Tendermint ABCI vm/qeval decoders, Ed25519 freshness guards, and Adena MsgCall payloads slows down dApp launches.",
        solution:
          "AstroOracleClient.forOnyx() gives frontend teams typed state readers and single-call executeWithPullViaAdena helpers with 0 npm dependencies.",
        benefitMetric: "0 External npm Deps",
        flowSteps: [
          "Instantiate AstroOracleClient.forOnyx() in one line.",
          "Verify bundle freshness & quorum count locally before opening Adena.",
          "Submit atomic Pull transaction and parse live feed/PoR state updates.",
        ],
        ctaTab: "developers",
        ctaLabel: "Open Developer Docs",
      },
      {
        id: "sdk-bots",
        sector: "Backend & Bots",
        title: "Headless Go & TypeScript Liquidation Keepers",
        protocolArchetype: "Automated Off-Chain Daemons",
        challenge:
          "Autonomous bots need reliable typed polling across multiple CEX sources, Bolt streams, and Onyx RPC endpoints without memory bloat.",
        solution:
          "Both @astrooracle/sdk (TS) and offchain/pkg/client (Go stdlib) expose clean typed endpoints with built-in staleness validation.",
        benefitMetric: "Zero-CGO Go Stdlib",
        flowSteps: [
          "Poll /api/pull/v1/prices or stream /api/bolt/v1/stream in keeper loop.",
          "Evaluate on-chain Vault/Bolt state via typed vm/qeval helpers.",
          "Dispatch signed transactions only when opportunity exceeds gas threshold.",
        ],
        ctaTab: "developers",
        ctaLabel: "Inspect API Reference",
      },
      {
        id: "sdk-observability",
        sector: "DevOps & SRE",
        title: "Prometheus Metrics & Signer Liveness Alerting",
        protocolArchetype: "Node Operators & Risk Teams",
        challenge:
          "Oracle consumers need automated alerting whenever feed age climbs, exchange spread widens, or signer quorum degrades.",
        solution:
          "/api/pull/metrics exports Prometheus gauges for round age, active signers, rejection counts, and live medians ready for Grafana.",
        benefitMetric: "Native Prometheus Format",
        flowSteps: [
          "Scrape /api/pull/metrics every 15s from Prometheus or Grafana monitoring.",
          "Trigger Slack/PagerDuty alert if astrooracle_feed_signers < threshold.",
          "Correlate off-chain spread metrics with on-chain Onyx block heights.",
        ],
        ctaTab: "signers",
        ctaLabel: "View Live Signer Telemetry",
      },
    ],
    examples: [
      {
        id: "sdk-ts",
        tabLabel: "TypeScript SDK",
        language: "ts",
        title: "Unified Multi-Module Query (Pull + On-Chain + Bolt + PoR)",
        description:
          "Inspect live CEX bundles, canonical Onyx Push state, Bolt orders, and PoR reserves from one unified TypeScript client.",
        prerequisites: ["Node.js 18+ or Vite/Next browser runtime"],
        buildCode: (ctx) => `import { AstroOracleClient } from "@astrooracle/sdk";

const astro = new AstroOracleClient({
  chainId: "${ctx.chainId}",
  rpcUrl: "${ctx.rpcUrl}",
  oracleRealm: "${ctx.oracleRealm}",
  aggregatorUrl: "${originHint(ctx.aggregatorUrl)}",
  boltUrl: "${originHint(ctx.boltUrl)}",
  porUrl: "${originHint(ctx.porUrl)}",
});

const [onChain, pullAll, porState] = await Promise.all([
  astro.getOnChainState(),
  astro.fetchAllPullBundles({ maxAgeSec: 60 }),
  astro.getPoRState(),
]);

console.log("Block height:", onChain.block_height);
console.log("Pull feeds ready:", pullAll.length);
console.log("PoR reserves active:", porState.reserves.length);`,
        expectedOutput: `Block height: 1708450
Pull feeds ready: 5
PoR reserves active: 4`,
      },
      {
        id: "sdk-go",
        tabLabel: "Go Off-Chain Client",
        language: "gno",
        title: "Fetch Verified Bundles Using Zero-CGO Go Client",
        description:
          "Integrate AstroOracle's offchain/pkg/client into Go keepers, relayers, or risk monitors without external dependencies.",
        prerequisites: ["Go 1.22+", "github.com/astrooracle/offchain module"],
        buildCode: (ctx) => `package main

import (
    "context"
    "fmt"
    "time"

    "github.com/astrooracle/offchain/pkg/client"
)

func main() {
    c := client.New("${originHint(ctx.aggregatorUrl)}")
    ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
    defer cancel()

    bundle, err := c.FetchPriceBundle(ctx, "BTC/USD")
    if err != nil {
        panic(err)
    }
    fmt.Printf("BTC/USD median=%d signers=%d/%d\\n",
        bundle.MedianPrice, bundle.SignerCount, bundle.Threshold)
}`,
        expectedOutput: `BTC/USD median=9642050000000 signers=3/3`,
      },
      {
        id: "sdk-metrics",
        tabLabel: "Prometheus & Health",
        language: "bash",
        title: "Scrape Health & Prometheus Metrics Endpoints",
        description:
          "Monitor live signer quorum, feed staleness, and aggregator availability from terminal or Prometheus scrape configs.",
        prerequisites: ["curl installed"],
        buildCode: (ctx) => `# 1. Check Pull-API quorum health
curl -s "${originHint(ctx.aggregatorUrl)}/health" | jq

# 2. Scrape Prometheus gauges for feed age & active signers
curl -s "${originHint(ctx.aggregatorUrl)}/metrics" | grep "^astrooracle_"`,
        expectedOutput: `{ "status": "ok", "chain_id": "onyx-1", "threshold": 3, "allowed_signers": 3 }
astrooracle_feed_price{feed_id="BTC/USD"} 9642050000000
astrooracle_feed_signers{feed_id="BTC/USD"} 3`,
      },
    ],
  },

  "astro-atom": {
    applications: [
      {
        id: "atom-lending",
        sector: "Lending Pool Revenue",
        title: "Capturing Liquidation MEV Back to Lenders",
        protocolArchetype: "OEV-Enabled Money Markets",
        challenge:
          "Traditional oracle updates drop actionable liquidation prices straight into public mempools, letting external MEV searchers keep 100% of liquidation bonuses.",
        solution:
          "Astro Atom conducts a millisecond sealed-bid OEV auction for a 1-block exclusive liquidation right and routes 60–80% of winning bids back to the lending pool.",
        benefitMetric: "60–80% MEV Rebated",
        flowSteps: [
          "Aggregator detects price update pushes an active position below maintenance LTV.",
          "Registered searchers bid in sealed auction for the exclusive 1-block bundle.",
          "Rebate flows atomically into protocol bad-debt reserve / supplier yield.",
        ],
        ctaTab: "roadmap",
        ctaLabel: "View Phase I Spec",
      },
      {
        id: "atom-cdp",
        sector: "CDP Vaults",
        title: "Reduced Borrower Liquidation Penalties",
        protocolArchetype: "Capital-Efficient Stablecoins",
        challenge:
          "High liquidation penalties compensate searchers for priority gas wars rather than protecting borrowers or protocol solvency.",
        solution:
          "Structured OEV auctions convert competitive backrun value into deterministic treasury insurance, enabling tighter penalties for borrowers.",
        benefitMetric: "1-Block Exclusivity",
        flowSteps: [
          "Winning bidder submits ExecuteWithOEVBid inside target block window.",
          "Protocol splits rebate proportionally between bad-debt buffer and vault LPs.",
          "If winner fails to land tx in 1 block, bundle automatically releases publicly.",
        ],
        ctaTab: "roadmap",
        ctaLabel: "Inspect Liveness Fallback",
      },
      {
        id: "atom-lp",
        sector: "Yield & Staking",
        title: "Sustainable Real Yield for Oracle Stakers",
        protocolArchetype: "Gno DeFi Ecosystem",
        challenge:
          "Pure token-emission subsidies dilute long-term sustainability unless oracle networks share real protocol cashflows.",
        solution:
          "A transparent fee slice (e.g. 20% of auctioned OEV) compensates AstroOracle signers and node operators based on uptime.",
        benefitMetric: "Zero Custody Risk",
        flowSteps: [
          "Searcher attaches bidAmountUgnot inside atomic liquidation call.",
          "OEV Auction realm splits 80% to Lending Vault and 20% to Signer Treasury.",
          "All bids and rebates are auditable via Onyx chain events.",
        ],
        ctaTab: "roadmap",
        ctaLabel: "Explore Economic Model",
      },
    ],
    examples: [
      {
        id: "atom-gno",
        tabLabel: "Proposed GnoVM Interface",
        language: "gno",
        title: "Lending Pool Rebate Receiver + Atomic Liquidation Auction",
        description:
          "Target Phase I contract pattern allowing integrated lending protocols to accept atomic OEV rebates during borrower liquidations.",
        prerequisites: ["Phase I Roadmap design preview", "Vault implements IOEVRebateReceiver"],
        buildCode: (ctx) => `// Proposed Phase I Astro Atom OEV Receiver Pattern
package oev_vault_hook

import (
    "${ctx.oracleRealm.replace(/^gno\.land\//, "gno.land/")}"
)

func ExecuteWithOEVBid(
    cur realm,
    borrower address,
    feedID string,
    packedObs string,
    lenderRebateTreasury address,
) {
    // 1. Verify exclusive 1-block searcher bid + fresh M-of-N price bundle
    oracle_v2.UpdatePricePacked(cross, feedID, packedObs)

    // 2. Execute borrower liquidation using verified oracle price
    liquidateBorrower(borrower)

    // 3. Route 80% of winning OEV bid sent in Coins directly to lender pool buffer
    routeCoinsToBadDebtReserve(lenderRebateTreasury)
}`,
        expectedOutput: `// Proposed Event: OEVRebateDistributed(vault="gno.land/r/...", rebate_ugnot="42000000", block="N")`,
      },
      {
        id: "atom-ts",
        tabLabel: "Searcher Bid Payload",
        language: "ts",
        title: "Constructing a Sealed-Bid OEV Bundle Preview (TypeScript)",
        description:
          "Preview how liquidation searchers inspect pending liquidation triggers and attach sealed OEV bids for exclusive 1-block execution.",
        prerequisites: ["Phase I Auction Gateway specification preview"],
        buildCode: () => `// Proposed Phase I OEV Searcher Flow
const opportunity = {
  vaultRealm: "gno.land/r/lending/main",
  borrower: "g1exampleborrower...",
  collateralUsd: 100_000,
  liquidationBonusBps: 800, // $8,000 max bonus
};

const searcherBidBps = 7500; // Bid 75% of bonus ($6,000) to win exclusive block
const protocolRebateShare = 0.80; // 80% ($4,800) rebated back to lending pool

console.log({
  grossBonusUsd: (opportunity.collateralUsd * opportunity.liquidationBonusBps) / 10000,
  winningBidUsd: 6000,
  lendingPoolRebateUsd: 6000 * protocolRebateShare,
  searcherNetUsd: 2000,
});`,
        expectedOutput: `{ grossBonusUsd: 8000, winningBidUsd: 6000, lendingPoolRebateUsd: 4800, searcherNetUsd: 2000 }`,
      },
      {
        id: "atom-fallback",
        tabLabel: "Liveness Architecture",
        language: "bash",
        title: "Permissionless Mempool Fallback Guarantee",
        description:
          "Understand the fail-safe liveness timeline guaranteeing liquidations never stall even if OEV searchers go offline.",
        prerequisites: ["1-block OEV exclusivity timeout policy"],
        buildCode: () => `# Astro Atom OEV Auction Timeline (Per Actionable Liquidation Tick)
T +   0 ms : Threshold update detected -> 1-block exclusive auction opens
T +  80 ms : Winning searcher receives time-locked OEV signature bundle
Block N    : Searcher settles liquidation + pays 60-80% rebate to Vault
Block N+1  : If Block N has NO fill -> bundle automatically unlocks to ALL public keepers`,
        expectedOutput: `Guaranteed 100% fallback liveness within 1 block if auction winner misses inclusion`,
      },
    ],
  },

  "astro-vrf": {
    applications: [
      {
        id: "vrf-gaming",
        sector: "On-Chain Gaming",
        title: "Provably Fair Loot Boxes & Combat Rolls",
        protocolArchetype: "Fully On-Chain Gno Games",
        challenge:
          "Using predictable block hashes or timestamps lets validators or bots selectively submit moves only when winning outcomes appear.",
        solution:
          "Astro VRF combines a player's committed requestID & userSeed with future block entropy signed by M-of-N threshold Ed25519 signers.",
        benefitMetric: "Unbiasable Threshold RNG",
        flowSteps: [
          "Player calls game.OpenLootChest() -> vrf.RequestRandomness(cross, userSeed).",
          "Next block locks commit height so neither player nor node knows future seed.",
          "Quorum fulfills FulfillRandom(reqID, entropy) to mint provably fair loot.",
        ],
        ctaTab: "roadmap",
        ctaLabel: "View Phase J Spec",
      },
      {
        id: "vrf-nft",
        sector: "NFTs & Raffles",
        title: "Transparent Allowlist Draws & Trait Reveals",
        protocolArchetype: "NFT Collections & Launchpads",
        challenge:
          "Off-chain raffle spreadsheets damage community trust when high-rarity NFT traits or whitelist slots are assigned privately.",
        solution:
          "Single-tx request + cryptographic callback verifies random seed provenance directly on-chain for every community member to audit.",
        benefitMetric: "Replay-Safe Nonces",
        flowSteps: [
          "Collection locks mint supply and submits RequestRandomness.",
          "Callback emits verified seed shuffling tokenID -> metadata offset on-chain.",
          "Every holder can re-verify exact signature over requestID + blockHash.",
        ],
        ctaTab: "roadmap",
        ctaLabel: "Explore VRF Roadmap",
      },
      {
        id: "vrf-governance",
        sector: "DAO & Jury Selection",
        title: "Unbiased Committee & Audit Sampling",
        protocolArchetype: "Governance & Dispute Realms",
        challenge:
          "Rotating validator or dispute jury pools manually creates collusion vectors if selection order is known in advance.",
        solution:
          "Deterministic VRF entropy selects k random jury seats from registered DAO delegates without external randomness bias.",
        benefitMetric: "Isolated Callback Gas",
        flowSteps: [
          "Governance triggers committee selection request.",
          "FulfillRandom uses modulo-bias-free rejection sampling over bytes32 entropy.",
          "Selected jury addresses are recorded immutably in realm state.",
        ],
        ctaTab: "roadmap",
        ctaLabel: "Read Security Guarantees",
      },
    ],
    examples: [
      {
        id: "vrf-gno",
        tabLabel: "Proposed GnoVM Consumer",
        language: "gno",
        title: "Request-Callback Verifiable Randomness in a Gno Game Realm",
        description:
          "Proposed Phase J consumer interface for unpredictable loot rolls, fair raffles, and unbiased committee selection.",
        prerequisites: ["Phase J Roadmap preview", "Pre-funded callback gas deposit"],
        buildCode: () => `// Proposed Phase J Astro VRF Consumer Lifecycle
package lootbox

var pendingChests = make(map[uint64]address)

// 1. Player opens chest -> commits requestID before future entropy is signed
func OpenLootChest(cur realm, userSeed string) uint64 {
    caller := cur.Previous().Address()
    reqID := vrf.RequestRandomness(cross, userSeed, "FulfillLootRoll")
    pendingChests[reqID] = caller
    return reqID
}

// 2. Quorum callback executes only when signed by verified VRF realm
func FulfillLootRoll(cur realm, reqID uint64, randomWords []uint64) {
    assertCallerIsVRF(cur)
    player := pendingChests[reqID]
    roll := randomWords[0] % 10000 // 0..9999 fair percentile
    grantItemByRarity(player, roll)
    delete(pendingChests, reqID)
}`,
        expectedOutput: `// Proposed Event: VRFFulfilled(req_id="18", roll="9842", tier="LEGENDARY")`,
      },
      {
        id: "vrf-ts",
        tabLabel: "Verification Helper",
        language: "ts",
        title: "Client-Side Proof Verification Concept (WebCrypto SHA-256)",
        description:
          "Verify how domain-separated randomness binding (ASTRO_VRF_V1 || requestID || userSeed || blockHash) prevents outcome grinding.",
        prerequisites: ["WebCrypto SubtleCrypto available in modern browsers"],
        buildCode: () => `async function previewDomainSeed(requestID: number, userSeed: string): Promise<string> {
  const payload = new TextEncoder().encode(\`ASTRO_VRF_V1|\${requestID}|\${userSeed}\`);
  const digest = await crypto.subtle.digest("SHA-256", payload);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const entropyHex = await previewDomainSeed(42, "astro-knight-007");
const roll = Number(BigInt("0x" + entropyHex.slice(0, 12)) % 10000n);
console.log({ entropyHex, roll });`,
        expectedOutput: `{ entropyHex: "7f4e9c...", roll: 8314 }`,
      },
      {
        id: "vrf-flow",
        tabLabel: "Lifecycle CLI Spec",
        language: "bash",
        title: "End-to-End VRF Request -> Fulfillment Sequence",
        description:
          "Summary of block-separated threshold randomness generation designed to prevent validator/miner entropy manipulation.",
        prerequisites: ["Phase J VRF Committee active on Onyx/Mainnet"],
        buildCode: () => `# Step 1 (Block N): Consumer realm calls vrf.RequestRandomness(userSeed, callback)
# Step 2 (Block N+1): Committee hashes ("ASTRO_VRF_V1" || chainID || reqID || blockHash(N+1) || userSeed)
# Step 3 (Block N+2): Quorum aggregates signatures -> calls vrf.FulfillRandomWords(reqID, sigs) -> invokes FulfillLootRoll()`,
        expectedOutput: `Deterministic, publicly auditable randomness with zero single-node bias`,
      },
    ],
  },

  "astro-automation": {
    applications: [
      {
        id: "auto-limit",
        sector: "DEX Limit & Stop Orders",
        title: "Trustless Conditional Swaps on GnoSwap",
        protocolArchetype: "Non-Custodial Trading Terminals",
        challenge:
          "On-chain AMMs only support instant swaps; limit orders and stop-losses fail to execute unless users stay online or trust centralized bots.",
        solution:
          "Realms expose CheckUpkeep() evaluated via zero-gas ABCI vm/qeval; whenever price hits target, Astro Keepers trigger PerformUpkeep() automatically.",
        benefitMetric: "0-Gas Condition Polling",
        flowSteps: [
          "User deposits funds into limit-order realm and specifies targetPrice.",
          "Astro Automation keeper polls CheckUpkeep() across multi-RPC failover nodes.",
          "When true, keeper bundles fresh Pull price + PerformUpkeep() in one tx.",
        ],
        ctaTab: "roadmap",
        ctaLabel: "View Phase I Roadmap",
      },
      {
        id: "auto-compound",
        sector: "Yield Aggregators",
        title: "Gas-Optimal Vault Auto-Compounding",
        protocolArchetype: "Gno Yield & Staking Vaults",
        challenge:
          "Manual reward harvesting wastes gas when rewards are small and misses compounding windows during busy periods.",
        solution:
          "Upkeep predicate triggers only when pending rewards exceed gasFee * safetyMultiplier, ensuring net-positive APY compounding.",
        benefitMetric: "Pre-Paid GNOT Escrow",
        flowSteps: [
          "Vault deposits GNOT into upkeep escrow registry.",
          "CheckUpkeep computes pendingRewards > minProfitableHarvest.",
          "Relayer triggers HarvestAndCompound() with auto-calibrated gas fees.",
        ],
        ctaTab: "roadmap",
        ctaLabel: "Inspect Auto-Gas Spec",
      },
      {
        id: "auto-risk",
        sector: "Lending Risk Guard",
        title: "Automated Debt Rebalancing & LTV Defense",
        protocolArchetype: "Self-Healing Smart Vaults",
        challenge:
          "Borrowers asleep during overnight volatility face 10% liquidation penalties before they can top up collateral or repay partial debt.",
        solution:
          "Conditional keepers watch user LTV ratios and trigger gentle partial repayments or collateral top-ups prior to liquidation.",
        benefitMetric: "Multi-RPC Failover",
        flowSteps: [
          "Borrower configures auto-deleverage rule (e.g. LTV >= 68%).",
          "CheckUpkeep returns (true, borrowerAddr) before 75% liquidation zone.",
          "PerformUpkeep rebalances debt safely from user's reserve account.",
        ],
        ctaTab: "roadmap",
        ctaLabel: "Explore Automation Plan",
      },
    ],
    examples: [
      {
        id: "auto-gno",
        tabLabel: "Proposed Keeper Realm",
        language: "gno",
        title: "CheckUpkeep / PerformUpkeep Interface for Gno Limit Orders",
        description:
          "Standardized deterministic predicate polled off-chain via ABCI vm/qeval and executed only when on-chain conditions re-verify.",
        prerequisites: ["Phase I Keepers Registry preview", "Pre-paid GNOT upkeep balance"],
        buildCode: (ctx) => `// Proposed Phase I Conditional Keeper Realm
package limit_keeper

import (
    "${ctx.oracleRealm.replace(/^gno\.land\//, "gno.land/")}"
)

var targetLimitPrice uint64 = 3500000 // $0.035 GNOT/USD

// Evaluated off-chain every block via zero-gas ABCI vm/qeval
func CheckUpkeep() (bool, string) {
    pd, err := oracle.GetPriceStrict("GNOT/USD", 300)
    if err != nil || pd.Price > targetLimitPrice {
        return false, ""
    }
    return true, "execute_buy_order_#14"
}

// Executed by Astro Automation relayer when CheckUpkeep returns true
func PerformUpkeep(cur realm, performData string) {
    needed, _ := CheckUpkeep() // Always re-verify condition on-chain
    if !needed {
        panic("upkeep condition no longer met")
    }
    executeLimitSwap(performData)
}`,
        expectedOutput: `// ABCI vm/qeval -> (true, "execute_buy_order_#14") -> Relayer broadcasts PerformUpkeep tx`,
      },
      {
        id: "auto-ts",
        tabLabel: "Keeper Registration",
        language: "ts",
        title: "Register & Fund an Upkeep Job (SDK Preview)",
        description:
          "Estimate GNOT escrow requirements and monitor automated execution logs using the proposed Keeper client extension.",
        prerequisites: ["Pre-funded GNOT escrow account"],
        buildCode: () => `// Proposed Phase I Keeper Job Payload
const upkeepSpec = {
  targetRealm: "gno.land/r/user/limit_keeper",
  checkFunc: "CheckUpkeep",
  performFunc: "PerformUpkeep",
  maxGasWanted: 15_000_000,
  escrowDepositUgnot: "5000000ugnot", // 5 GNOT auto-deducted per tx
  minIntervalSec: 30,
};
console.log("Ready to register conditional upkeep:", upkeepSpec.targetRealm);`,
        expectedOutput: `Ready to register conditional upkeep: gno.land/r/user/limit_keeper`,
      },
      {
        id: "auto-cli",
        tabLabel: "ABCI Dry-Run",
        language: "bash",
        title: "Simulate Keeper Condition Locally via vm/qeval",
        description:
          "Test any deterministic predicate function against live Onyx state before registering an automated relayer task.",
        prerequisites: ["Target realm deployed with CheckUpkeep()"],
        buildCode: (ctx) => `# Evaluate CheckUpkeep() off-chain with zero gas cost
curl -s -X POST "${ctx.rpcUrl}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "abci_query",
    "params": {
      "path": "vm/qeval",
      "data": "'"$(printf '%s' "${ctx.oracleRealm}.ExportStateJSON()" | base64 -w0)"'"
    }
  }' | jq '.result.response.ResponseBase.Error // "ABCI ok"'`,
        expectedOutput: `"ABCI ok"`,
      },
    ],
  },

  "astro-functions": {
    applications: [
      {
        id: "fn-dao",
        sector: "DAO Grants & Governance",
        title: "Verifiable GitHub & Contributor Reputation",
        protocolArchetype: "Gno Grants & Developer DAOs",
        challenge:
          "Grant programs want milestone-based token streaming tied to merged PRs or public API telemetry without trusting a single coordinator.",
        solution:
          "Quorum workers fetch HTTPS GitHub/telemetry JSON independently, extract the JSONPath value, and sign only when M-of-N outputs agree.",
        benefitMetric: "M-of-N Exact Consensus",
        flowSteps: [
          "DAO realm calls functions.RequestHTTP(url, \"$.merged_prs\").",
          "Independent signer sandboxes execute HTTPS request + deterministic transform.",
          "Signed consensus result fulfills DAO milestone unlock automatically.",
        ],
        ctaTab: "roadmap",
        ctaLabel: "View Phase J Spec",
      },
      {
        id: "fn-fx",
        sector: "Global FX & Commodities",
        title: "Bringing Non-Crypto Macro Feeds On-Chain",
        protocolArchetype: "Synthetic FX & Gold Markets",
        challenge:
          "EUR/USD, JPY/USD, Gold, and Treasury yield curves live behind institutional Web2 JSON endpoints rather than crypto spot exchanges.",
        solution:
          "Sandbox JSONPath adapters fetch public macro/FX APIs across quorum nodes with outlier filtering before posting signed integers.",
        benefitMetric: "Any Public HTTPS JSON",
        flowSteps: [
          "Configure JSONPath selector + integer decimal multiplier (e.g. 1e8).",
          "Signers verify timestamps and enforce max spread across fetched responses.",
          "Synthetic FX vault settles positions using verified off-chain macro rates.",
        ],
        ctaTab: "roadmap",
        ctaLabel: "Inspect Web2 Bridge Plan",
      },
      {
        id: "fn-risk",
        sector: "Underwriting & Credit",
        title: "Off-Chain Risk Scores & Insurance Claims",
        protocolArchetype: "DeFi Parametric Insurance",
        challenge:
          "Parametric flight-delay, uptime, or protocol-exploit coverage requires tamper-proof off-chain event confirmation.",
        solution:
          "Payload hash commitments bind URL templates and JSONPath outputs directly to requestID so signers attest authentic external events.",
        benefitMetric: "Hash-Committed Proofs",
        flowSteps: [
          "Policy contract emits claim verification RequestHTTP call.",
          "Committee reaches quorum agreement on downtime/claim boolean.",
          "Smart contract releases payout only upon verified FulfillBytes callback.",
        ],
        ctaTab: "roadmap",
        ctaLabel: "Read Security Guarantees",
      },
    ],
    examples: [
      {
        id: "fn-gno",
        tabLabel: "Proposed GnoVM Request",
        language: "gno",
        title: "Fetch Verified Web2 Treasury NAV via Astro Functions",
        description:
          "Proposed Phase J trust-minimized HTTP bridge letting Gno realms query external JSON APIs with M-of-N consensus.",
        prerequisites: ["Phase J Astro Functions gateway preview", "Deterministic JSONPath selector"],
        buildCode: () => `// Proposed Phase J Astro Functions Consumer
package rwa_treasury

var latestNavScaled uint64

func RefreshTreasuryNAV(cur realm) uint64 {
    return functions.RequestHTTP(
        cross,
        "https://api.example.com/v1/treasury/tbill",
        "$.data.nav_per_share_usd",
        8, // scale response to 10^8 fixed integer
        "FulfillTreasuryNAV",
    )
}

func FulfillTreasuryNAV(cur realm, reqID uint64, valScaled uint64) {
    assertCallerIsFunctions(cur)
    latestNavScaled = valScaled
}`,
        expectedOutput: `// Consensus across 3/3 signers -> latestNavScaled = 104250000 ($1.0425)`,
      },
      {
        id: "fn-ts",
        tabLabel: "JSONPath Spec",
        language: "ts",
        title: "Validate Deterministic JSONPath Transform Locally",
        description:
          "Define strict URL templates, JSONPath extraction, and integer scaling rules that every independent signer executes identically.",
        prerequisites: ["Deterministic numeric scaling rule"],
        buildCode: () => `const functionJob = {
  url: "https://api.frankfurter.app/latest?from=EUR&to=USD",
  jsonPath: "$.rates.USD",
  scaleDecimals: 8,
  quorum: "3/3",
  maxDeviationBps: 50,
};

// Example simulated API JSON: { "rates": { "USD": 1.0842 } }
const simulatedRaw = 1.0842;
const scaledInt = Math.round(simulatedRaw * 10 ** functionJob.scaleDecimals);
console.log({ url: functionJob.url, scaledInt });`,
        expectedOutput: `{ url: "https://api.frankfurter.app/latest?from=EUR&to=USD", scaledInt: 108420000 }`,
      },
      {
        id: "fn-cli",
        tabLabel: "Worker Consensus Spec",
        language: "bash",
        title: "Inspect Off-Chain HTTPS Consensus Pipeline",
        description:
          "Observe how multiple independent AstroOracle signer nodes eliminate single-server API spoofing before touching GnoVM.",
        prerequisites: ["Independent HTTPS fetch across >= M quorum signers"],
        buildCode: () => `# 1. Consumer realm hashes (requestID, URL, JSONPath, scaleDecimals)
# 2. Signers 1..N independently execute HTTPS GET inside network sandbox
# 3. Signer median rejects any single compromised API response > maxDeviationBps
# 4. Quorum emits ASTRO_FN_V1 Ed25519 signature bundle -> FulfillTreasuryNAV()`,
        expectedOutput: `Tamper-proof Web2 JSON response delivered deterministically into GnoVM`,
      },
    ],
  },
};

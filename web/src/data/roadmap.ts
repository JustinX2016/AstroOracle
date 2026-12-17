import type { ActiveTab } from "../types/oracle";

export type PhaseStatus = "completed" | "upcoming";

export interface RoadmapPhase {
  id: string;
  phase: string;
  title: string;
  quarter: string;
  status: PhaseStatus;
  statusLabel: string;
  summary: string;
  deliverables: string[];
  onyxProof?: string;
  actionTab?: ActiveTab;
  actionLabel?: string;
}

export interface CompactRoadmapMilestone {
  phaseRange: string;
  title: string;
  status: PhaseStatus;
  badge: string;
  summary: string;
}

export const COMPACT_ROADMAP: CompactRoadmapMilestone[] = [
  {
    phaseRange: "Phases A – C",
    title: "Core Oracle & Security Foundation",
    status: "completed",
    badge: "COMPLETED",
    summary:
      "GnoVM native Ed25519 quorum verifier, bounded RingBuffer storage, GnoSwap CLMM TWAP guard, 2-step Admin/Guardian RBAC & 4.14M+ fuzz runs.",
  },
  {
    phaseRange: "Phases D – E",
    title: "Multi-Network Deployment + Edge Pull & Relayer",
    status: "completed",
    badge: "LIVE · MULTI-NET",
    summary:
      "Full suite deployed across Mainnet (`gnoland-1`) & Onyx (`onyx-1`), GitHub CI/CD, 24/7 Automated Push Relayer, `/api/mainnet/pull` HTTP API & institutional Web Terminal.",
  },
  {
    phaseRange: "Phases F – G",
    title: "Astro Bolt Streams, PoR & Signer Portal",
    status: "completed",
    badge: "LIVE ON MAINNET",
    summary:
      "`r/astrooracle/bolt_v2` 2-phase Perp Commit-Reveal, Go WS/SSE gateway, `r/astrooracle/por_v2` Mint-Guard, and `r/astrooracle/registry_v2` onboarding.",
  },
  {
    phaseRange: "Phases H – J",
    title: "VRF, Functions & gnoland-1 Mainnet",
    status: "completed",
    badge: "16/16 MAINNET LIVE",
    summary:
      "All 16/16 nym-astro000 packages live on Gno.land Mainnet (`gnoland-1`): 3/3 multi-host Ed25519 validators, `oracle_v3` Merkle Batch (-97.1% gas) + dedicated relayer, VRF & Functions.",
  },
];

export const ROADMAP_PHASES: RoadmapPhase[] = [
  {
    id: "phase-a",
    phase: "Phase A",
    title: "GnoVM Core Contracts & Overflow-Safe Math",
    quarter: "Core Protocol",
    status: "completed",
    statusLabel: "LIVE ON MAINNET",
    summary:
      "Built modular Gno packages with zero external dependencies: canonical binary payload codecs, 128-bit U128 arithmetic, bounded RingBuffer storage, and Ed25519 M-of-N verification.",
    deliverables: [
      "p/astrooracle/types: ASTRO_ORACLE_V1 domain-separated SHA-256 codec & MulDiv64",
      "p/astrooracle/ringbuf: Fixed-capacity circular history eliminating unbounded AVL bloat",
      "p/astrooracle/verifier: Anti-replay, spread bounds & deterministic median quorum",
    ],
    onyxProof: "Deployed at #1,687,276 – #1,687,290",
    actionTab: "developers",
    actionLabel: "Inspect Contracts",
  },
  {
    id: "phase-b",
    phase: "Phase B",
    title: "DEX Sanity Protection & Two-Step Governance",
    quarter: "Security Hardening",
    status: "completed",
    statusLabel: "LIVE ON MAINNET",
    summary:
      "Added dual-source validation anchoring off-chain CEX medians against on-chain GnoSwap v3 CLMM pool TWAP ticks with ProposeAdmin -> AcceptAdmin governance.",
    deliverables: [
      "p/astrooracle/gnoswap_twap: Pure integer 1.0001^tick math & harmonic liquidity guard",
      "Emergency Guardian pause isolation separate from full Admin authority",
      "r/astrooracle/demo_vault: Atomic EvaluatePositionWithPull reference consumer",
    ],
    onyxProof: "demo_vault verified at 30.99M gas (76 B delta)",
    actionTab: "governance",
    actionLabel: "Open Governance",
  },
  {
    id: "phase-c",
    phase: "Phase C",
    title: "Go Off-Chain Engine, Fuzzing & TypeScript SDK",
    quarter: "Off-Chain & Audit",
    status: "completed",
    statusLabel: "VERIFIED",
    summary:
      "Implemented multi-venue Go fetcher (8 CEX venues), independent signer daemon, gas-calibrated batch relayer, and zero-dependency @astrooracle/sdk.",
    deliverables: [
      "4.14M+ Go Fuzz Executions with zero panics or memory issues",
      "Batch Push Relayer achieving 63.5% gas cost optimization on 5 feeds",
      "@astrooracle/sdk with Adena Wallet & TM2 ABCI client helpers",
    ],
    actionTab: "developers",
    actionLabel: "View SDK Docs",
  },
  {
    id: "phase-d",
    phase: "Phase D",
    title: "GitHub Open Source Release & Automated CI/CD",
    quarter: "Quality Gates",
    status: "completed",
    statusLabel: "ACTIVE",
    summary:
      "Public release with GnoVM regression tests, Go race & fuzz checks, TypeScript SDK build matrix, and zero-vulnerability npm audits.",
    deliverables: [
      "Cross-runtime test suite: GnoVM, Go (CGO-free), Node ESM & Vite",
      "Static security checks, strict API TypeScript checking & Secret scanning",
      "Deterministic vector parity shared across Go, TypeScript & Gno",
    ],
    actionTab: "signers",
    actionLabel: "Inspect Quorum",
  },
  {
    id: "phase-e",
    phase: "Phase E",
    title: "Multi-Network Deployment & Serverless Edge Stack",
    quarter: "Edge Infrastructure",
    status: "completed",
    statusLabel: "LIVE · MULTI-NET",
    summary:
      "Launched production Pull-API (/api/mainnet/pull & /api/pull), 24/7 Heartbeat Relayer, and live institutional dashboard.",
    deliverables: [
      "Live /api/mainnet/pull/v1/prices signing 5 pairs with 2-of-3 multi-host Ed25519 quorum",
      "Automated relayer keeping baseline feeds fresh on gnoland-1 & onyx-1",
      "Interactive Markets, Pull Vault Simulator & GnoRPC ABCI proxy",
    ],
    onyxProof: "https://www.astroteam.site/api/mainnet/pull/health",
    actionTab: "pull",
    actionLabel: "Try Pull Vault",
  },
  {
    id: "phase-f",
    phase: "Phase F",
    title: "Astro Bolt High-Frequency Streams for AstroDex",
    quarter: "Perps & Streams",
    status: "completed",
    statusLabel: "LIVE ON MAINNET",
    summary:
      "Shipped sub-second signed streaming gateway (Go RFC 6455 WS + /api/mainnet/bolt SSE) paired with 2-phase Perp Commit -> Reveal settlement.",
    deliverables: [
      "r/nym-astro000/astrooracle/bolt_v2 live on gnoland-1 & Onyx (#1,703,492)",
      "Live verified settlement TX #1 on Onyx (BTC/USD LONG $1,000 filled at $46,918.20)",
      "Go astro-bolt WebSocket multiplexer & /api/mainnet/bolt/v1/stream SSE relay",
    ],
    onyxProof: "Mainnet gnoland-1 (#2,222,312) · Onyx Fill #1 @ 1,703,524",
    actionTab: "bolt",
    actionLabel: "Open Bolt Streams",
  },
  {
    id: "phase-g",
    phase: "Phase G",
    title: "Astro Proof of Reserve (PoR) & Signer Onboarding",
    quarter: "RWA & Validator Mesh",
    status: "completed",
    statusLabel: "LIVE ON MAINNET",
    summary:
      "Launched verifiable M-of-N collateral reserve attestations with automated Pre-Mint Circuit Breakers plus on-chain validator registration.",
    deliverables: [
      "r/nym-astro000/astrooracle/por_v2 active on Mainnet & Onyx (#1,705,973)",
      "r/nym-astro000/astrooracle/registry_v2 active on Mainnet & Onyx (#1,780,210)",
      "Serverless /api/por/v1/reserves endpoint signing live ASTRO_POR_V1 bundles",
    ],
    onyxProof: "Mainnet por_v2 @ #2,222,318 · Onyx PoR @ #1,705,973",
    actionTab: "por",
    actionLabel: "Open PoR Monitor",
  },
  {
    id: "phase-h",
    phase: "Phase H",
    title: "3-of-5 -> 5-of-9 Independent Validator Expansion",
    quarter: "Q1 Milestone",
    status: "upcoming",
    statusLabel: "INFRA LIVE · RECRUITING",
    summary:
      "Expand active Ed25519 committee across independent ecosystem validator teams with federated push ingestion, live RPC committee sync, and slashing-free reputation telemetry.",
    deliverables: [
      "r/astrooracle/registry_v2 realm + federated POST /v1/submit & ?trim=1 Pull-API support",
      "Slashing-free uptime, accuracy & regional failover telemetry (/v1/validators)",
      "Hardened Docker + Linux systemd (LoadCredential/TPM2) & multi-region mesh onboarding kit",
    ],
    onyxProof: "registry_v2 @ #1,780,210 · VPS relayer & keeper active 24/7",
    actionTab: "become-signer",
    actionLabel: "Apply as Signer",
  },
  {
    id: "phase-i",
    phase: "Phase I",
    title: "Astro Atom (OEV Auction) & Keeper Automation",
    quarter: "Q2 Milestone",
    status: "upcoming",
    statusLabel: "ROADMAP",
    summary:
      "Capture liquidation Extractable Value via sealed-bid 1-block searcher auctions and generalize upkeep keepers for DEX limit orders and vaults.",
    deliverables: [
      "r/astrooracle/oev_auction returning 60–80% OEV rebates directly to Lending pools",
      "r/astrooracle/keepers evaluating CheckUpkeep() predicates over vm/qeval",
      "Sub-second OEV bundle builder for liquidators & searcher bots",
    ],
    actionTab: "products",
    actionLabel: "Inspect Architecture",
  },
  {
    id: "phase-j",
    phase: "Phase J",
    title: "Astro VRF, Astro Functions & Gno.land Mainnet",
    quarter: "16/16 Mainnet Live",
    status: "completed",
    statusLabel: "16/16 LIVE ON MAINNET",
    summary:
      "All 16/16 nym-astro000 packages (types_v2, ringbuf_v2, codec_v3, verifier_v3, committee, fee_escrow, oracle_v3, oracle_v2, bolt_v2, por_v2, registry_v2, vrf, functions, demo_vault_v2) are active on Gno.land Mainnet (gnoland-1), with 2-of-3 multi-host validators & dedicated oracle_v3 relayer live.",
    deliverables: [
      "16/16 verified packages active on gnoland-1 under gno.land/{p,r}/nym-astro000/astrooracle/*",
      "oracle_v3 Single-Verification Merkle Batch (-97.1% gas) + 3/3 multi-host validators + astro-relayer-v3",
      "r/astrooracle/vrf & r/astrooracle/functions live on Mainnet & verified E2E on Onyx (#1,782,227 / #1,782,229)",
    ],
    onyxProof: "Mainnet 16/16 Active (#2,222,281–#2,324,062) · Onyx E2E Verified",
    actionTab: "vrf",
    actionLabel: "Open VRF Playground",
  },
];

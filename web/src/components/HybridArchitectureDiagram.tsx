import React, { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  Clock,
  Cpu,
  Database,
  Globe,
  KeyRound,
  Layers,
  Lock,
  Radio,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { formatFixed } from "../lib/format";
import { AnimatedTabs } from "./animate-ui";
import type { ActiveTab, AggregatorHealth, NetworkConfig, OnChainState } from "../types/oracle";

interface HybridArchitectureDiagramProps {
  network?: NetworkConfig;
  onChainState: OnChainState | null;
  aggHealth?: AggregatorHealth | null;
  onNavigateTab: (tab: ActiveTab) => void;
}

type ArchMode = "hybrid" | "pull" | "push";
type NodeKey = "sources" | "signers" | "pull" | "push" | "gnovm" | "consumers";

const MODE_TABS = [
  { id: "hybrid", label: "Hybrid Overview" },
  { id: "pull", label: "Pull + Bolt Fast Path" },
  { id: "push", label: "Push Heartbeat Path" },
];

interface NodeDetails {
  title: string;
  primitive: string;
  description: string;
  ctaLabel: string;
  ctaTab: ActiveTab;
}

export const HybridArchitectureDiagram: React.FC<HybridArchitectureDiagramProps> = ({
  network,
  onChainState,
  aggHealth,
  onNavigateTab,
}) => {
  const reduced = useReducedMotion();
  const [mode, setMode] = useState<ArchMode>("hybrid");
  const [selectedNode, setSelectedNode] = useState<NodeKey>("pull");

  const chainLabel = network?.label || "Gno.land Mainnet";
  const chainId = network?.chainId || "gnoland-1";
  const pullBase = network?.aggregatorUrl || "/api/mainnet/pull";
  const boltBase = network?.boltUrl || "/api/mainnet/bolt";
  const threshold = onChainState?.threshold ?? aggHealth?.threshold ?? 2;
  const signerCount = onChainState?.signer_count ?? aggHealth?.allowed_signers ?? 3;
  const blockHeight = onChainState?.block_height ?? 0;

  const btcFeed = onChainState?.feeds?.find((f) => f.feed_id === "BTC/USD");
  const gnotFeed = onChainState?.feeds?.find((f) => f.feed_id === "GNOT/USD");
  const sampleFeed = btcFeed?.has_price ? btcFeed : gnotFeed;

  const pullDimmed = mode === "push";
  const pushDimmed = mode === "pull";

  const NODE_INSPECTOR: Record<NodeKey, NodeDetails> = {
    sources: {
      title: "Multi-Venue Spot & Custody Sources",
      primitive: "offchain/pkg/fetcher · 8 Public CEX + RWA APIs",
      description:
        "Samples Binance, Coinbase, OKX, Kraken, Bybit, KuCoin, Gate & HTX in parallel, computing a trimmed median with <= 300 bps outlier protection.",
      ctaLabel: "Inspect Live Markets",
      ctaTab: "feeds",
    },
    signers: {
      title: "M-of-N Ed25519 Quorum Signers",
      primitive: `${threshold}/${signerCount} Quorum · SHA256(ASTRO_ORACLE_V3 | V1 | POR_V1)`,
      description:
        `Independent signer workers produce canonical domain-separated Ed25519 signatures bound to ${chainId} and target realm paths.`,
      ctaLabel: "Open Signer Monitor",
      ctaTab: "signers",
    },
    pull: {
      title: "On-Demand Pull & Astro Bolt Streams",
      primitive: `${pullBase} + ${boltBase} -> UpdateBatchBase64 / UpdatePricePacked`,
      description:
        "Users and liquidators attach packed Ed25519 observations inside their own MsgCall with zero idle background push gas (< 4s Pull / < 200ms Go WS).",
      ctaLabel: "Open Bolt Streams",
      ctaTab: "bolt",
    },
    push: {
      title: "24/7 Scheduled Heartbeat Push Relayer",
      primitive: "astro-relayer-v3 -> oracle_v3.UpdateBatchBase64",
      description:
        `Monitors heartbeat & deviation triggers across ${chainId} feeds, batching all 5 markets via single Merkle verification (~18.4M Mainnet gas / 0.025 GNOT on v3) plus bounded RingBuffer v2 fallback.`,
      ctaLabel: "Inspect Batch Feeds",
      ctaTab: "feeds",
    },
    gnovm: {
      title: "On-Chain GnoVM Deterministic Verifier Core",
      primitive: "r/oracle_v3 · r/oracle_v2 · r/bolt_v2 · r/por_v2 · p/gnoswap_twap",
      description:
        "Validates native stdlib crypto/ed25519 signatures, monotonic timestamps, GnoSwap v3 CLMM U128 TWAP sanity, and RingBuffer bounded deposits.",
      ctaLabel: "Governance & Guards",
      ctaTab: "governance",
    },
    consumers: {
      title: `${chainLabel} DeFi, Perps & RWA Consumers`,
      primitive: "demo_vault_v2 · AstroDex Bolt Perps · PoR Mint-Guard",
      description:
        "Read verified prices atomically via GetPriceStrict(), settle 2-phase perp orders without front-running, and enforce >= 100% PoR collateral backing.",
      ctaLabel: "Try Pull Vault",
      ctaTab: "pull",
    },
  };

  const activeDetails = NODE_INSPECTOR[selectedNode];

  const handleModeChange = (next: string) => {
    const m = next as ArchMode;
    setMode(m);
    if (m === "pull") setSelectedNode("pull");
    if (m === "push") setSelectedNode("push");
  };

  return (
    <div className="hybrid-arch-shell">
      {/* Top Bar: Interactive Delivery Mode Switcher + Live Telemetry */}
      <div className="hybrid-arch-toolbar">
        <AnimatedTabs
          items={MODE_TABS}
          value={mode}
          onChange={handleModeChange}
          layoutId="arch-mode-glider"
          variant="segmented"
          ariaLabel="Switch delivery architecture view"
        />

        <div className="row-gap" style={{ gap: 8 }}>
          <span className="arch-live-badge mono">
            <span className="live-dot" />
            {blockHeight > 0 ? `${chainId} #${blockHeight.toLocaleString()}` : chainId}
          </span>
          {sampleFeed?.has_price && (
            <span className="arch-live-badge mono">
              {sampleFeed.feed_id} ${formatFixed(sampleFeed.price, sampleFeed.decimals)}
            </span>
          )}
        </div>
      </div>

      {/* 3-Zone Swimlane Architecture Canvas */}
      <div className="hybrid-arch-canvas">
        {/* ZONE 1: Off-Chain Data & Quorum Signers */}
        <div className="arch-zone">
          <div className="arch-zone-label">
            <Globe size={12} color="var(--cyan)" />
            <span>1 · Off-Chain Committee</span>
          </div>

          <button
            type="button"
            onClick={() => setSelectedNode("sources")}
            className={`arch-node ${selectedNode === "sources" ? "selected" : ""}`}
          >
            <div className="arch-node-head">
              <span className="arch-node-icon cyan">
                <Activity size={14} />
              </span>
              <span className="arch-node-title">8 CEX Spot Venues</span>
              <span className="arch-node-tag mono">MEDIAN</span>
            </div>
            <div className="arch-node-sub">
              Binance · Coinbase · OKX · Kraken · Bybit + 3
            </div>
            <div className="arch-node-meta mono">&lt;= 300 bps outlier guard</div>
          </button>

          <div className="arch-vertical-link" aria-hidden="true">
            <span className="arch-v-line" />
            <ArrowDown size={13} className="arch-v-arrow" />
          </div>

          <button
            type="button"
            onClick={() => setSelectedNode("signers")}
            className={`arch-node ${selectedNode === "signers" ? "selected" : ""}`}
          >
            <div className="arch-node-head">
              <span className="arch-node-icon blue">
                <KeyRound size={14} />
              </span>
              <span className="arch-node-title">M-of-N Ed25519 Signers</span>
              <span className="arch-node-tag mono">
                {threshold}/{signerCount}
              </span>
            </div>
            <div className="arch-node-sub">
              SHA256 domain-separated attestations
            </div>
            <div className="arch-node-meta mono">ASTRO_ORACLE_V1 · ASTRO_POR_V1</div>
          </button>
        </div>

        {/* CONNECTOR SVG 1: Fork from Committee to Pull & Push Swimlanes */}
        <div className="arch-svg-bridge" aria-hidden="true">
          <svg viewBox="0 0 60 220" preserveAspectRatio="none" className="arch-bridge-svg">
            {/* Upper curve -> Pull / Bolt Lane */}
            <path
              d="M 0 110 C 28 110, 26 52, 60 52"
              fill="none"
              stroke={pullDimmed ? "rgba(148,163,184,0.18)" : "rgba(59,130,246,0.65)"}
              strokeWidth={pullDimmed ? "1.4" : "2.2"}
              strokeDasharray="4 4"
            />
            {/* Lower curve -> Push Lane */}
            <path
              d="M 0 110 C 28 110, 26 168, 60 168"
              fill="none"
              stroke={pushDimmed ? "rgba(148,163,184,0.18)" : "rgba(16,185,129,0.65)"}
              strokeWidth={pushDimmed ? "1.4" : "2.2"}
              strokeDasharray="4 4"
            />
            {!reduced && !pullDimmed && (
              <motion.circle
                r="3.8"
                fill="#3b82f6"
                animate={{ cx: [2, 22, 42, 58], cy: [110, 92, 62, 52], opacity: [0, 1, 1, 0] }}
                transition={{ duration: 1.9, repeat: Infinity, ease: "easeInOut" }}
              />
            )}
            {!reduced && !pushDimmed && (
              <motion.circle
                r="3.8"
                fill="#10b981"
                animate={{ cx: [2, 22, 42, 58], cy: [110, 128, 158, 168], opacity: [0, 1, 1, 0] }}
                transition={{ duration: 2.3, repeat: Infinity, ease: "easeInOut", delay: 0.45 }}
              />
            )}
          </svg>
        </div>

        {/* ZONE 2: Dual Hybrid Delivery Swimlanes */}
        <div className="arch-zone arch-zone-lanes">
          <div className="arch-zone-label">
            <Layers size={12} color="var(--brand-light)" />
            <span>2 · Dual Delivery Channels</span>
          </div>

          {/* Upper Lane: Pull + Bolt */}
          <button
            type="button"
            onClick={() => setSelectedNode("pull")}
            className={`arch-node arch-lane-card lane-pull ${
              selectedNode === "pull" ? "selected" : ""
            } ${pullDimmed ? "dimmed" : ""}`}
          >
            <div className="arch-node-head">
              <span className="arch-node-icon blue">
                <Zap size={14} />
              </span>
              <span className="arch-node-title">On-Demand Pull &amp; Bolt</span>
              <span className="badge badge-info mono" style={{ fontSize: 9.5, padding: "2px 7px" }}>
                FAST PATH
              </span>
            </div>
            <div className="arch-node-sub">
              /api/pull · /api/bolt SSE + Go RFC 6455 WS
            </div>
            <div className="arch-chip-row">
              <span className="arch-mini-chip mono">&lt; 4s Pull / 200ms WS</span>
              <span className="arch-mini-chip mono">0 Idle Push Gas</span>
            </div>
            <div className="arch-node-meta mono">
              UpdatePricePacked · VerifyAndUpdateIfNewer · SettleOrder
            </div>
          </button>

          {/* Lower Lane: 24/7 Push Relayer */}
          <button
            type="button"
            onClick={() => setSelectedNode("push")}
            className={`arch-node arch-lane-card lane-push ${
              selectedNode === "push" ? "selected" : ""
            } ${pushDimmed ? "dimmed" : ""}`}
          >
            <div className="arch-node-head">
              <span className="arch-node-icon emerald">
                <Clock size={14} />
              </span>
              <span className="arch-node-title">24/7 Scheduled Push</span>
              <span className="badge badge-ok mono" style={{ fontSize: 9.5, padding: "2px 7px" }}>
                BASELINE
              </span>
            </div>
            <div className="arch-node-sub">
              /api/relayer Cron + Failover Go Relayer
            </div>
            <div className="arch-chip-row">
              <span className="arch-mini-chip mono">158 B / 5 Feeds</span>
              <span className="arch-mini-chip mono">63.5% Gas Saved</span>
            </div>
            <div className="arch-node-meta mono">UpdatePricesBatchPacked</div>
          </button>
        </div>

        {/* CONNECTOR SVG 2: Merge Pull & Push Swimlanes into GnoVM Core */}
        <div className="arch-svg-bridge" aria-hidden="true">
          <svg viewBox="0 0 60 220" preserveAspectRatio="none" className="arch-bridge-svg">
            <path
              d="M 0 52 C 34 52, 32 110, 60 110"
              fill="none"
              stroke={pullDimmed ? "rgba(148,163,184,0.18)" : "rgba(59,130,246,0.65)"}
              strokeWidth={pullDimmed ? "1.4" : "2.2"}
              strokeDasharray="4 4"
            />
            <path
              d="M 0 168 C 34 168, 32 110, 60 110"
              fill="none"
              stroke={pushDimmed ? "rgba(148,163,184,0.18)" : "rgba(16,185,129,0.65)"}
              strokeWidth={pushDimmed ? "1.4" : "2.2"}
              strokeDasharray="4 4"
            />
            {!reduced && !pullDimmed && (
              <motion.circle
                r="3.8"
                fill="#22d3ee"
                animate={{ cx: [2, 22, 42, 58], cy: [52, 62, 92, 110], opacity: [0, 1, 1, 0] }}
                transition={{ duration: 1.9, repeat: Infinity, ease: "easeInOut", delay: 0.9 }}
              />
            )}
            {!reduced && !pushDimmed && (
              <motion.circle
                r="3.8"
                fill="#10b981"
                animate={{ cx: [2, 22, 42, 58], cy: [168, 158, 128, 110], opacity: [0, 1, 1, 0] }}
                transition={{ duration: 2.3, repeat: Infinity, ease: "easeInOut", delay: 1.2 }}
              />
            )}
          </svg>
        </div>

        {/* ZONE 3: On-Chain GnoVM Execution Boundary */}
        <div className="arch-zone arch-zone-gno">
          <div className="arch-zone-label">
            <ShieldCheck size={12} color="var(--emerald)" />
            <span>3 · On-Chain GnoVM ({chainId})</span>
          </div>

          <button
            type="button"
            onClick={() => setSelectedNode("gnovm")}
            className={`arch-node ${selectedNode === "gnovm" ? "selected" : ""}`}
          >
            <div className="arch-node-head">
              <span className="arch-node-icon emerald">
                <Cpu size={14} />
              </span>
              <span className="arch-node-title">GnoVM Verification Core</span>
              <span className="arch-node-tag mono">DETERMINISTIC</span>
            </div>
            <div className="arch-chip-row" style={{ marginTop: 4 }}>
              <span className="arch-mini-chip mono">stdlib ed25519</span>
              <span className="arch-mini-chip mono">CLMM TWAP</span>
              <span className="arch-mini-chip mono">RingBuffer</span>
            </div>
            <div className="arch-node-meta mono">r/oracle_v2 · r/bolt_v2 · r/por</div>
          </button>

          <div className="arch-vertical-link" aria-hidden="true">
            <span className="arch-v-line" />
            <ArrowDown size={13} className="arch-v-arrow" />
          </div>

          <div
            role="button"
            tabIndex={0}
            onClick={() => setSelectedNode("consumers")}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") setSelectedNode("consumers");
            }}
            className={`arch-node ${selectedNode === "consumers" ? "selected" : ""}`}
          >
            <div className="arch-node-head">
              <span className="arch-node-icon amber">
                <Database size={14} />
              </span>
              <span className="arch-node-title">DeFi &amp; RWA Consumers</span>
            </div>
            <div className="arch-chip-row" style={{ marginTop: 4 }}>
              <button
                type="button"
                className="arch-consumer-btn mono"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigateTab("pull");
                }}
              >
                Pull Vault
              </button>
              <button
                type="button"
                className="arch-consumer-btn mono"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigateTab("bolt");
                }}
              >
                <Radio size={10} /> AstroDex Perps
              </button>
              <button
                type="button"
                className="arch-consumer-btn mono"
                onClick={(e) => {
                  e.stopPropagation();
                  onNavigateTab("por");
                }}
              >
                <Lock size={10} /> PoR Mint-Guard
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Packet / Layer Inspector Footer */}
      <AnimatePresence mode="wait">
        <motion.div
          key={selectedNode}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.14 }}
          className="arch-inspector-bar"
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="row-gap" style={{ gap: 8, marginBottom: 3 }}>
              <strong style={{ fontSize: 13 }}>{activeDetails.title}</strong>
              <span className="badge badge-info mono" style={{ fontSize: 10.5 }}>
                {activeDetails.primitive}
              </span>
            </div>
            <div className="small muted">{activeDetails.description}</div>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onNavigateTab(activeDetails.ctaTab)}
          >
            {activeDetails.ctaLabel} <ArrowRight size={12} />
          </button>
        </motion.div>
      </AnimatePresence>
    </div>
  );
};

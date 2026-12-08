import React from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  Activity,
  ArrowRight,
  Blocks,
  CheckCircle2,
  Code2,
  Copy,
  Database,
  ExternalLink,
  Layers,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { copyToClipboard, formatFixed } from "../lib/format";
import { TokenAvatar } from "./TokenAvatar";
import {
  CountingNumber,
  GradientText,
  RippleButton,
  SlidingNumber,
  SpotlightCard,
  StarsBackground,
} from "./animate-ui";
import type {
  ActiveTab,
  ChainStatus,
  NetworkConfig,
  OnChainState,
} from "../types/oracle";

interface LandingHomeProps {
  network: NetworkConfig;
  chainStatus: ChainStatus | null;
  onChainState: OnChainState | null;
  onNavigateTab: (tab: ActiveTab) => void;
  onSelectFeedAndOpen: (feedId: string) => void;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

const FLOW_NODES = [
  { x: 56, y: 78, label: "6 CEX WS", sub: "< 1s ticks", color: "#22d3ee" },
  { x: 205, y: 78, label: "M-of-N Signers", sub: "Ed25519", color: "#818cf8" },
  { x: 356, y: 78, label: "Pull-API / Relay", sub: "0.365 GNOT", color: "#a5b4fc" },
  { x: 506, y: 78, label: "r/oracle", sub: "TWAP + U128", color: "#34d399" },
  { x: 648, y: 78, label: "DeFi Vault", sub: "Atomic LTV", color: "#fcd34d" },
];

const ArchitectureFlowDiagram: React.FC = () => {
  const reduced = useReducedMotion();

  return (
    <div className="flow-diagram-box">
      <svg viewBox="0 0 704 150" className="flow-svg" role="img" aria-label="AstroOracle Pull and Push Hybrid Architecture Flow">
        <defs>
          <linearGradient id="flowLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.6" />
            <stop offset="50%" stopColor="#6366f1" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.7" />
          </linearGradient>
          <filter id="pulseGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Connector track */}
        <line
          x1="56"
          y1="78"
          x2="648"
          y2="78"
          stroke="rgba(148,163,184,0.18)"
          strokeWidth="2"
          strokeDasharray="4 4"
        />

        {/* Upper Pull fast-path arc */}
        <path
          id="pullFastPath"
          d="M 356 54 C 410 18, 590 18, 648 54"
          fill="none"
          stroke="rgba(34,211,238,0.34)"
          strokeWidth="1.6"
          strokeDasharray="3 4"
        />
        <text x="502" y="21" textAnchor="middle" fill="#67e8f9" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
          Atomic Pull Payload (&lt;1s off-chain)
        </text>

        {/* Animated traveling signal dots */}
        {!reduced && (
          <>
            <motion.circle
              r="4"
              fill="#818cf8"
              filter="url(#pulseGlow)"
              animate={{ cx: [56, 648], cy: [78, 78], opacity: [0, 1, 1, 0] }}
              transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut" }}
            />
            <motion.circle
              r="3.2"
              fill="#22d3ee"
              filter="url(#pulseGlow)"
              animate={{
                cx: [356, 428, 502, 576, 648],
                cy: [54, 29, 25, 29, 54],
                opacity: [0, 1, 1, 1, 0],
              }}
              transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut", delay: 0.7 }}
            />
          </>
        )}

        {/* Architecture Nodes */}
        {FLOW_NODES.map((n) => (
          <g key={n.label}>
            <rect
              x={n.x - 52}
              y={n.y - 24}
              width="104"
              height="48"
              rx="10"
              fill="#080d1a"
              stroke={n.color}
              strokeOpacity="0.45"
              strokeWidth="1.2"
            />
            <text
              x={n.x}
              y={n.y - 4}
              textAnchor="middle"
              fill="#f1f5f9"
              fontSize="11"
              fontWeight="600"
              fontFamily="Inter, sans-serif"
            >
              {n.label}
            </text>
            <text
              x={n.x}
              y={n.y + 13}
              textAnchor="middle"
              fill={n.color}
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
            >
              {n.sub}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};

export function LandingHome({
  network,
  chainStatus,
  onChainState,
  onNavigateTab,
  onSelectFeedAndOpen,
  onNotify,
}: LandingHomeProps) {
  const feeds = onChainState?.feeds ?? [];
  const latestBlock = chainStatus?.latestBlockHeight ?? onChainState?.block_height ?? 0;

  return (
    <div className="landing-stack">
      {/* Hero with Animate UI StarsBackground */}
      <StarsBackground className="landing-hero">
        <div className="hero-inner">
          <div className="hero-badges-row">
            <button
              type="button"
              className="hero-status-pill"
              onClick={() => onNavigateTab("feeds")}
            >
              <span className={chainStatus || onChainState ? "live-dot" : "live-dot-off"} />
              <span>Live on {network.chainId}</span>
              {latestBlock > 0 && (
                <>
                  <span className="muted">·</span>
                  <SlidingNumber number={latestBlock} prefix="#" />
                </>
              )}
              <ArrowRight size={12} />
            </button>

            <span className="badge badge-info mono">
              Quorum {onChainState ? `${onChainState.threshold}/${onChainState.signer_count}` : "3/3"} Ed25519
            </span>
          </div>

          <h1 className="landing-h1">
            <GradientText>Sub-Second Pull &amp; Push Oracle</GradientText>
            <br />
            Built Natively for Gno.land
          </h1>

          <p className="landing-lead">
            Institutional price feeds combining <strong>&lt;1s WebSocket multi-CEX aggregation</strong>,
            GnoVM-native <strong>Ed25519</strong> verification, bounded <strong>RingBuffer</strong> storage deposits,
            and live <strong>GnoSwap CLMM TWAP</strong> cross-checks.
          </p>

          <div className="hero-cta-row">
            <RippleButton variant="primary" onClick={() => onNavigateTab("feeds")}>
              <Activity size={15} />
              Explore Live Markets
              <ArrowRight size={14} />
            </RippleButton>

            <RippleButton variant="secondary" onClick={() => onNavigateTab("pull")}>
              <Zap size={15} color="var(--cyan)" />
              Try Atomic Pull Vault
            </RippleButton>

            <a
              href="https://github.com/JustinX2016/AstroOracle"
              target="_blank"
              rel="noreferrer"
              className="btn"
            >
              GitHub <ExternalLink size={13} />
            </a>

            <button
              type="button"
              className="btn"
              onClick={() => onNavigateTab("developers")}
            >
              <Code2 size={14} /> SDK &amp; Contracts
            </button>
          </div>

          {/* Live Clickable Ticker Strip */}
          {feeds.length > 0 && (
            <div className="ticker-strip" aria-label="Live Onyx feed prices">
              {feeds.map((f) => (
                <button
                  key={f.feed_id}
                  type="button"
                  className="ticker-pill"
                  onClick={() => onSelectFeedAndOpen(f.feed_id)}
                >
                  <TokenAvatar feedId={f.feed_id} size="sm" />
                  <div className="ticker-pill-info">
                    <div className="ticker-pill-id">{f.feed_id}</div>
                    <div className="ticker-pill-price mono">
                      {f.has_price ? `$${formatFixed(f.price, f.decimals)}` : "Pending"}
                    </div>
                  </div>
                  <span className="ticker-pill-round mono">#{f.round_id}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </StarsBackground>

      {/* Benchmark KPIs with CountingNumber */}
      <div className="kpi-grid">
        <SpotlightCard className="kpi-card" delay={0.02} glowColor="rgba(34,211,238,0.15)">
          <div className="kpi-label">
            <span>CEX Price Sources</span>
            <Activity size={13} color="var(--cyan)" />
          </div>
          <div className="kpi-value">
            <CountingNumber number={6} /> <span className="small muted">exchanges</span>
          </div>
          <div className="kpi-sub">&lt;1ms WS cache + REST failover</div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" delay={0.06} glowColor="rgba(99,102,241,0.16)">
          <div className="kpi-label">
            <span>Steady Storage Delta</span>
            <Database size={13} color="var(--indigo)" />
          </div>
          <div className="kpi-value">
            <CountingNumber number={158} suffix=" B" />
          </div>
          <div className="kpi-sub">Per 5-feed batch via RingBuffer</div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" delay={0.1} glowColor="rgba(16,185,129,0.16)">
          <div className="kpi-label">
            <span>Go Fuzz Verified</span>
            <ShieldCheck size={13} color="var(--emerald)" />
          </div>
          <div className="kpi-value">
            <CountingNumber number={4.14} decimalPlaces={2} suffix="M+" />
          </div>
          <div className="kpi-sub">Zero crashes · 0 npm vulnerabilities</div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" delay={0.14} glowColor="rgba(245,158,11,0.15)">
          <div className="kpi-label">
            <span>Onyx Batch Gas Saving</span>
            <Zap size={13} color="var(--amber)" />
          </div>
          <div className="kpi-value">
            <CountingNumber number={63.5} decimalPlaces={1} suffix="%" />
          </div>
          <div className="kpi-sub">0.365 GNOT auto-fee (vs 1.0 GNOT)</div>
        </SpotlightCard>
      </div>

      {/* Product Highlights Bento Grid */}
      <section aria-labelledby="highlights-heading">
        <div className="section-head">
          <div>
            <div className="hero-eyebrow">Architecture &amp; Key Differentiators</div>
            <h2 id="highlights-heading" className="section-title">
              Engineered for GnoVM Economics &amp; Institutional DeFi
            </h2>
          </div>
        </div>

        <div className="bento-grid">
          <SpotlightCard className="card bento-wide" delay={0.04} glowColor="rgba(99,102,241,0.18)">
            <div className="card-header">
              <div className="card-title">
                <Layers size={16} color="var(--cyan)" />
                Pull + Push Hybrid Delivery Architecture
              </div>
              <span className="badge badge-cyan mono">30.99M gas atomic Pull</span>
            </div>
            <p className="small muted" style={{ marginTop: 0, marginBottom: 12 }}>
              DeFi borrowers and liquidators attach fresh M-of-N Ed25519 observations directly inside
              their transaction (<code className="mono">UpdatePricePacked</code> +{" "}
              <code className="mono">GetPriceStrict</code>), while the relayer only broadcasts on heartbeat
              or price deviation triggers.
            </p>
            <ArchitectureFlowDiagram />
          </SpotlightCard>

          <SpotlightCard className="card" delay={0.08} glowColor="rgba(16,185,129,0.16)">
            <div className="card-header">
              <div className="card-title">
                <ShieldCheck size={16} color="var(--emerald)" />
                Native Ed25519 &amp; 2-Step Governance
              </div>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              Domain-separated <code className="mono">ASTRO_ORACLE_V1</code> digests verified via GnoVM stdlib{" "}
              <code className="mono">crypto/ed25519</code>. Duplicate-signer guards, timestamp-spread bounds,
              128-bit <code className="mono">U128</code> circuit breakers, and Two-Step{" "}
              <code className="mono">ProposeAdmin</code> -&gt; <code className="mono">AcceptAdmin</code> handover.
            </p>
          </SpotlightCard>

          <SpotlightCard className="card" delay={0.12} glowColor="rgba(99,102,241,0.16)">
            <div className="card-header">
              <div className="card-title">
                <Database size={16} color="var(--indigo)" />
                Bounded Storage Deposits &amp; Native TWAP
              </div>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              Unbounded AVL history growth punishes long-lived realms with rising Gno storage deposits.
              AstroOracle preallocates a fixed <code className="mono">ringbuf</code> per feed, overwriting oldest
              rounds in-place while computing time-weighted averages natively on-chain.
            </p>
          </SpotlightCard>

          <SpotlightCard className="card" delay={0.16} glowColor="rgba(34,211,238,0.16)">
            <div className="card-header">
              <div className="card-title">
                <Blocks size={16} color="var(--cyan)" />
                GnoSwap CLMM TWAP Cross-Check
              </div>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              Built directly against <code className="mono">gno.land/r/gnoswap/pool.OracleConsult</code>{" "}
              with deterministic 64-bit <code className="mono">math/bits</code> tick math and harmonic
              liquidity floor checks to reject manipulated CEX or thin-pool spikes.
            </p>
          </SpotlightCard>

          <SpotlightCard className="card" delay={0.2} glowColor="rgba(245,158,11,0.15)">
            <div className="card-header">
              <div className="card-title">
                <Code2 size={16} color="var(--amber)" />
                Zero-Dep Client Pull-SDK (`@astrooracle/sdk`)
              </div>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              Drop-in TypeScript &amp; Go Pull-SDKs fetch validated quorum bundles and invoke{" "}
              <code className="mono">executeWithPullViaAdena()</code> in 5 lines of code — plus a
              1-command validator kit (<code className="mono">onboard-validator.sh</code>) for 3-of-5 decentralization.
            </p>
          </SpotlightCard>
        </div>
      </section>

      {/* Comparison Matrix */}
      <SpotlightCard className="card" delay={0.08}>
        <div className="card-header">
          <div className="card-title">Why AstroOracle on Gno.land</div>
          <span className="badge badge-ok">Zero External Gno Deps · Zero CGO</span>
        </div>
        <div className="table-wrap">
          <table className="compare-table">
            <thead>
              <tr>
                <th>Capability</th>
                <th style={{ color: "#a5b4fc" }}>AstroOracle (Pull + Push)</th>
                <th>Push-Only Oracles</th>
                <th>Single-DEX TWAP</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Price Freshness Latency</strong></td>
                <td className="mono" style={{ color: "#6ee7b7" }}>&lt; 1s WebSocket Pull</td>
                <td className="muted">1–5 min heartbeat / block lag</td>
                <td className="muted">Window lag (5–30 min)</td>
              </tr>
              <tr>
                <td><strong>On-Chain Storage Deposit</strong></td>
                <td style={{ color: "#6ee7b7" }}>Bounded (`158 B` / 5 feeds via RingBuffer)</td>
                <td className="muted">Unbounded linear growth</td>
                <td className="muted">Pool cardinality fixed</td>
              </tr>
              <tr>
                <td><strong>Off-Chain + DEX Sanity Check</strong></td>
                <td style={{ color: "#6ee7b7" }}>6 CEX Median + GnoSwap CLMM TWAP</td>
                <td className="muted">CEX only</td>
                <td className="muted">Vulnerable on thin pools</td>
              </tr>
              <tr>
                <td><strong>GnoVM Native Verification</strong></td>
                <td style={{ color: "#6ee7b7" }}>Stdlib Ed25519 + Domain Sep (`ASTRO_ORACLE_V1`)</td>
                <td className="muted">Costly `ecrecover` emulation if EVM-ported</td>
                <td className="muted">N/A</td>
              </tr>
            </tbody>
          </table>
        </div>
      </SpotlightCard>

      {/* Live Verified Contracts Banner */}
      <div className="cta-footer-card">
        <div>
          <div className="row-gap">
            <CheckCircle2 size={16} color="var(--emerald)" />
            <strong>Verified Live on Onyx Testnet (`onyx-1`)</strong>
          </div>
          <div className="small muted mono" style={{ marginTop: 4 }}>
            {network.oracleRealm}
          </div>
        </div>
        <div className="row-gap">
          <button
            type="button"
            className="btn btn-sm"
            onClick={async () => {
              const ok = await copyToClipboard(network.oracleRealm);
              onNotify(ok ? "info" : "error", ok ? "Copied Onyx Oracle Realm" : "Copy failed");
            }}
          >
            <Copy size={12} /> Copy Realm
          </button>
          <RippleButton variant="primary" size="sm" onClick={() => onNavigateTab("developers")}>
            Contracts &amp; SDK <ArrowRight size={13} />
          </RippleButton>
        </div>
      </div>
    </div>
  );
}

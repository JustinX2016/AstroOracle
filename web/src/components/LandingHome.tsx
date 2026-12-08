import React, { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  Activity,
  ArrowRight,
  Blocks,
  Boxes,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Database,
  ExternalLink,
  Flag,
  Github,
  Layers,
  Lock,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Zap,
} from "lucide-react";
import { ASTRO_PRODUCTS, DEFI_USE_CASES } from "../data/products";
import { COMPACT_ROADMAP } from "../data/roadmap";
import { CORE_DEVELOPERS, FOUNDER_PROFILE } from "../data/team";
import { copyToClipboard, formatFixed } from "../lib/format";
import { TokenAvatar } from "./TokenAvatar";
import {
  AnimatedTabs,
  CountingNumber,
  GradientText,
  RippleButton,
  SlidingNumber,
  SpotlightCard,
  StarsBackground,
} from "./animate-ui";
import type {
  ActiveTab,
  AggregatorBundle,
  AggregatorHealth,
  ChainStatus,
  NetworkConfig,
  OnChainState,
} from "../types/oracle";

interface LandingHomeProps {
  network: NetworkConfig;
  chainStatus: ChainStatus | null;
  onChainState: OnChainState | null;
  aggHealth?: AggregatorHealth | null;
  bundles?: AggregatorBundle[];
  onNavigateTab: (tab: ActiveTab) => void;
  onOpenProductDetail: (productId: string) => void;
  onSelectFeedAndOpen: (feedId: string) => void;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

const FLOW_NODES = [
  { x: 56, y: 78, label: "8 CEX Feeds", sub: "REST + WS", color: "#22d3ee" },
  { x: 205, y: 78, label: "M-of-N Signers", sub: "Ed25519", color: "#3b82f6" },
  { x: 356, y: 78, label: "Pull + Bolt API", sub: "/api/pull · /api/bolt", color: "#60a5fa" },
  { x: 506, y: 78, label: "r/oracle & r/bolt", sub: "TWAP + Commit-Reveal", color: "#34d399" },
  { x: 648, y: 78, label: "DeFi / AstroDex", sub: "Atomic Settle", color: "#fcd34d" },
];

const USE_CASE_TABS = DEFI_USE_CASES.map((u) => ({
  id: u.id,
  label: u.label,
}));

const LIVE_PRODUCTS = ASTRO_PRODUCTS.filter((p) => p.status !== "roadmap");
const ROADMAP_PRODUCTS = ASTRO_PRODUCTS.filter((p) => p.status === "roadmap");

const ArchitectureFlowDiagram: React.FC = () => {
  const reduced = useReducedMotion();

  return (
    <div className="flow-diagram-box">
      <svg
        viewBox="0 0 704 150"
        className="flow-svg"
        role="img"
        aria-label="AstroOracle Pull and Push Hybrid Architecture Flow"
      >
        <defs>
          <filter id="pulseGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <line
          x1="56"
          y1="78"
          x2="648"
          y2="78"
          stroke="rgba(148,163,184,0.18)"
          strokeWidth="2"
          strokeDasharray="4 4"
        />

        <path
          id="pullFastPath"
          d="M 356 54 C 410 18, 590 18, 648 54"
          fill="none"
          stroke="rgba(34,211,238,0.34)"
          strokeWidth="1.6"
          strokeDasharray="3 4"
        />
        <text
          x="502"
          y="21"
          textAnchor="middle"
          fill="#67e8f9"
          fontSize="9.5"
          fontFamily="JetBrains Mono, monospace"
        >
          Atomic Pull Payload (/api/pull)
        </text>

        {!reduced && (
          <>
            <motion.circle
              r="4"
              fill="#3b82f6"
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
  aggHealth,
  bundles,
  onNavigateTab,
  onOpenProductDetail,
  onSelectFeedAndOpen,
  onNotify,
}: LandingHomeProps) {
  const [activeUseCaseId, setActiveUseCaseId] = useState<(typeof DEFI_USE_CASES)[number]["id"]>("lending");

  const feeds = onChainState?.feeds ?? [];
  const latestBlock = chainStatus?.latestBlockHeight ?? onChainState?.block_height ?? 0;
  const activeUseCase =
    DEFI_USE_CASES.find((u) => u.id === activeUseCaseId) ?? DEFI_USE_CASES[0];
  const pullLiveCount = bundles?.length ?? 0;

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

            {aggHealth && (
              <button
                type="button"
                className="badge badge-ok mono"
                style={{ cursor: "pointer" }}
                onClick={() => onNavigateTab("pull")}
              >
                <span className="live-dot" />
                Pull-API Live{pullLiveCount > 0 ? ` · ${pullLiveCount} feeds` : ""}
              </button>
            )}
          </div>

          <h1 className="landing-h1">
            <GradientText>Modular Pull &amp; Push Oracle</GradientText>
            <br />
            Standard for Gno.land Finance
          </h1>

          <p className="landing-lead">
            Institutional market data, OEV capital efficiency, and verifiable compute built natively
            for GnoVM — combining <strong>8 multi-CEX venues</strong>, native{" "}
            <strong>Ed25519</strong> verification, bounded <strong>RingBuffer</strong> deposits, and{" "}
            <strong>GnoSwap CLMM TWAP</strong> protection.
          </p>

          <div className="hero-cta-row">
            <RippleButton variant="primary" onClick={() => onNavigateTab("products")}>
              <Boxes size={15} />
              Explore Product Suite
              <ArrowRight size={14} />
            </RippleButton>

            <RippleButton variant="secondary" onClick={() => onNavigateTab("feeds")}>
              <Activity size={15} color="var(--cyan)" />
              Explore Live Markets
            </RippleButton>

            <button
              type="button"
              className="btn"
              onClick={() => onNavigateTab("pull")}
            >
              <Zap size={14} color="var(--amber)" /> Pull Vault
            </button>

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
            <CountingNumber number={8} /> <span className="small muted">exchanges</span>
          </div>
          <div className="kpi-sub">4s Vercel edge cache + &lt;1s WS relayer</div>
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

      {/* Section 1: Modular Product Stack Showcase */}
      <section aria-labelledby="products-stack-heading">
        <div className="section-head" style={{ flexWrap: "wrap", gap: 12 }}>
          <div>
            <div className="hero-eyebrow">Modular Oracle Platform</div>
            <h2 id="products-stack-heading" className="section-title">
              One Cryptographic Core. Every Oracle Delivery Model.
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onNavigateTab("products")}
          >
            All {ASTRO_PRODUCTS.length} Products &amp; Deep Specs <ArrowRight size={12} />
          </button>
        </div>

        <div className="products-stack-grid-3">
          {LIVE_PRODUCTS.map((product, idx) => (
            <SpotlightCard
              key={product.id}
              className="card stack-product-card"
              delay={0.04 + idx * 0.04}
              glowColor={
                product.status === "live"
                  ? "rgba(8, 71, 247, 0.16)"
                  : "rgba(34,211,238,0.15)"
              }
            >
              <div className="product-card-head">
                <span className="small muted">{product.pillarLabel}</span>
                <span
                  className={
                    product.status === "live"
                      ? "badge status-pill-live"
                      : "badge status-pill-beta"
                  }
                >
                  {product.statusLabel}
                </span>
              </div>
              <h3 style={{ margin: "6px 0 4px", fontSize: 16 }}>{product.name}</h3>
              <div className="product-ref-tag mono">{product.architectureTag}</div>
              <p className="small muted" style={{ margin: "8px 0 12px", flex: 1 }}>
                {product.tagline}
              </p>
              <div className="row-gap" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onOpenProductDetail(product.id)}
                >
                  Full Details
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onNavigateTab(product.actionTab ?? "products")}
                >
                  {product.actionLabel} <ArrowRight size={12} />
                </button>
              </div>
            </SpotlightCard>
          ))}
        </div>

        {/* Next-Gen Proposed Roadmap Strip */}
        <div className="products-roadmap-strip">
          <div className="row-gap" style={{ flexShrink: 0 }}>
            <Sparkles size={14} color="var(--brand-light)" />
            <span className="small" style={{ fontWeight: 600 }}>
              Upcoming Protocol Modules
            </span>
          </div>
          <div className="roadmap-chips-wrap">
            {ROADMAP_PRODUCTS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="roadmap-chip"
                onClick={() => onOpenProductDetail(item.id)}
                title={`${item.name}: ${item.tagline}`}
              >
                <span className="roadmap-chip-name">{item.name}</span>
                <span className="roadmap-chip-ref mono">{item.architectureTag}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Section 2: Built for Every DeFi Vertical */}
      <SpotlightCard className="card" delay={0.06} glowColor="rgba(34,211,238,0.14)">
        <div className="section-head" style={{ marginBottom: 14, flexWrap: "wrap", gap: 12 }}>
          <div>
            <div className="hero-eyebrow">Built for Every DeFi Vertical</div>
            <h2 className="section-title">How Gno.land Protocols Integrate AstroOracle</h2>
          </div>
          <AnimatedTabs
            items={USE_CASE_TABS}
            value={activeUseCaseId}
            onChange={(id) => setActiveUseCaseId(id as (typeof DEFI_USE_CASES)[number]["id"])}
            layoutId="home-usecase-glider"
            variant="segmented"
            ariaLabel="DeFi use cases"
          />
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeUseCase.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="usecase-grid"
          >
            <div>
              <h3 style={{ margin: "0 0 8px", fontSize: 18 }}>{activeUseCase.headline}</h3>
              <p className="small muted" style={{ margin: "0 0 14px" }}>
                {activeUseCase.description}
              </p>

              <div className="product-chips" style={{ marginBottom: 14 }}>
                {activeUseCase.recommendedProducts.map((name) => (
                  <span key={name} className="badge badge-info">
                    {name}
                  </span>
                ))}
              </div>

              <div className="usecase-metrics-row">
                {activeUseCase.metrics.map((m) => (
                  <div key={m.label} className="stat-pill">
                    <div className="stat-pill-label">{m.label}</div>
                    <div className="stat-pill-val mono">{m.value}</div>
                  </div>
                ))}
              </div>

              <div className="row-gap" style={{ marginTop: 14 }}>
                <RippleButton
                  variant="primary"
                  size="sm"
                  onClick={() => onNavigateTab(activeUseCase.ctaTab)}
                >
                  {activeUseCase.ctaLabel} <ArrowRight size={13} />
                </RippleButton>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onNavigateTab("products")}
                >
                  Compare All Models
                </button>
              </div>
            </div>

            <div>
              <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                <span className="small muted mono">{activeUseCase.codeTitle}</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    const ok = await copyToClipboard(activeUseCase.code);
                    onNotify(ok ? "info" : "error", ok ? "Copied integration snippet" : "Copy failed");
                  }}
                >
                  <Copy size={12} /> Copy
                </button>
              </div>
              <pre className="code-block" style={{ margin: 0 }}>
                {activeUseCase.code}
              </pre>
            </div>
          </motion.div>
        </AnimatePresence>
      </SpotlightCard>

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
          <SpotlightCard className="card bento-wide" delay={0.04} glowColor="rgba(8,71,247,0.18)">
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
              <code className="mono">GetPriceStrict</code>), while the Vercel Scheduled relayer keeps
              baseline feeds fresh on heartbeat and deviation triggers.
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

          <SpotlightCard className="card" delay={0.12} glowColor="rgba(8,71,247,0.16)">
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
              Drop-in TypeScript &amp; Go Pull-SDKs fetch validated quorum bundles from{" "}
              <code className="mono">/api/pull</code> and invoke{" "}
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
                <th style={{ color: "var(--brand-light)" }}>AstroOracle (Pull + Push)</th>
                <th>Push-Only Oracles</th>
                <th>Single-DEX TWAP</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><strong>Price Freshness Latency</strong></td>
                <td className="mono" style={{ color: "#6ee7b7" }}>4s Edge Pull / &lt;1s WS</td>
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
                <td style={{ color: "#6ee7b7" }}>8 CEX Median + GnoSwap CLMM TWAP</td>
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

      {/* Compact Development Roadmap Overview */}
      <section aria-labelledby="compact-roadmap-heading">
        <div className="section-head" style={{ flexWrap: "wrap", gap: 12 }}>
          <div>
            <div className="hero-eyebrow">Execution Progress</div>
            <h2 id="compact-roadmap-heading" className="section-title">
              Development Roadmap (Phases A–G Live · H–J Next)
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onNavigateTab("roadmap")}
          >
            <Flag size={12} /> View Detailed Roadmap <ArrowRight size={12} />
          </button>
        </div>

        <div className="roadmap-mini-grid">
          {COMPACT_ROADMAP.map((m, idx) => (
            <SpotlightCard
              key={m.phaseRange}
              delay={0.03 + idx * 0.04}
              glowColor={m.status === "completed" ? "rgba(16,185,129,0.14)" : "rgba(8,71,247,0.18)"}
              className="card roadmap-mini-card"
            >
              <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                <span className="mono small" style={{ color: "var(--brand-tint)", fontWeight: 700 }}>
                  {m.phaseRange}
                </span>
                <span className={m.status === "completed" ? "badge status-pill-live" : "badge status-pill-roadmap"}>
                  {m.status === "completed" ? <CheckCircle2 size={10} /> : <Clock size={10} />}
                  {m.badge}
                </span>
              </div>
              <h3 style={{ margin: "0 0 6px", fontSize: 15 }}>{m.title}</h3>
              <p className="small muted" style={{ margin: 0 }}>
                {m.summary}
              </p>
            </SpotlightCard>
          ))}
        </div>
      </section>

      {/* Core Team & Builders — Editorial Fashion Noir Showcase */}
      <section aria-labelledby="team-heading" className="team-section">
        <div className="section-head" style={{ flexWrap: "wrap", gap: 12 }}>
          <div>
            <div className="hero-eyebrow">Builders &amp; Protocol Contributors</div>
            <h2 id="team-heading" className="section-title">
              Core Engineering Team
            </h2>
          </div>
          <div className="row-gap">
            <a
              href="https://github.com/JustinX2016/AstroOracle"
              target="_blank"
              rel="noreferrer"
              className="btn btn-sm"
            >
              <Github size={13} /> Open Source Repo <ExternalLink size={11} />
            </a>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onNavigateTab("become-signer")}
            >
              <UserPlus size={13} /> Join Validator Committee
            </button>
          </div>
        </div>

        {/* Featured Co-Founder Noir Cutout Card */}
        <motion.div
          className="team-founder-card"
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          whileHover={{ y: -3 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="team-founder-visual">
            <div className="team-noir-aura" aria-hidden="true" />
            <motion.img
              src={FOUNDER_PROFILE.avatar}
              alt={`${FOUNDER_PROFILE.name} — ${FOUNDER_PROFILE.role}`}
              className="team-founder-cutout"
              whileHover={{ scale: 1.03, y: -4 }}
              transition={{ type: "spring", stiffness: 220, damping: 20 }}
            />
          </div>

          <div className="team-founder-body">
            <div className="row-gap" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
              <span className="badge badge-info mono">{FOUNDER_PROFILE.titleTag}</span>
              {FOUNDER_PROFILE.githubUrl && (
                <a
                  href={FOUNDER_PROFILE.githubUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="team-github-pill mono"
                >
                  <Github size={13} />
                  {FOUNDER_PROFILE.githubHandle}
                  <ExternalLink size={11} />
                </a>
              )}
            </div>

            <h3 className="team-founder-name">{FOUNDER_PROFILE.name}</h3>
            <div className="team-founder-role">{FOUNDER_PROFILE.role}</div>
            <p className="small muted" style={{ margin: "10px 0 14px", maxWidth: 620 }}>
              {FOUNDER_PROFILE.bio}
            </p>

            <div className="product-chips">
              {FOUNDER_PROFILE.highlights.map((h) => (
                <span key={h} className="badge mono">
                  {h}
                </span>
              ))}
            </div>
          </div>
        </motion.div>

        {/* 4 Core Developers Noir Portrait Grid */}
        <div className="team-grid-4">
          {CORE_DEVELOPERS.map((dev, idx) => (
            <motion.div
              key={dev.id}
              className="team-dev-card"
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              whileHover={{ y: -5 }}
              transition={{ duration: 0.3, delay: idx * 0.05, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="team-dev-portrait-wrap">
                <img
                  src={dev.avatar}
                  alt={`${dev.name} — ${dev.role}`}
                  className="team-dev-portrait"
                  loading="lazy"
                />
                <span className="team-dev-tag mono">{dev.titleTag}</span>
              </div>

              <div className="team-dev-body">
                <div className="team-dev-name">{dev.name}</div>
                <div className="team-dev-role">{dev.role}</div>
                <p className="small muted" style={{ margin: "6px 0 10px" }}>
                  {dev.bio}
                </p>
                <div className="product-chips">
                  {dev.highlights.map((h) => (
                    <span key={h} className="badge badge-info mono" style={{ fontSize: 10 }}>
                      {h}
                    </span>
                  ))}
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* Security & Verifiability Trust Strip */}
      <div className="trust-strip">
        <div className="trust-pill">
          <ShieldCheck size={15} color="var(--emerald)" />
          <span>4.14M+ Go Fuzz Runs (0 Crashes)</span>
        </div>
        <div className="trust-pill">
          <CheckCircle2 size={15} color="var(--cyan)" />
          <span>0 High / Critical npm Vulnerabilities</span>
        </div>
        <div className="trust-pill">
          <Lock size={15} color="var(--brand-light)" />
          <span>2-Step Admin Handover + Guardian Pause</span>
        </div>
        <div className="trust-pill">
          <Activity size={15} color="var(--amber)" />
          <span>Live Pull · Bolt · PoR Telemetry</span>
        </div>
      </div>

      {/* Live Verified Contracts & Validator CTA Banner */}
      <div className="cta-footer-card">
        <div>
          <div className="row-gap">
            <CheckCircle2 size={16} color="var(--emerald)" />
            <strong>Verified Live on Onyx Testnet (`onyx-1`) · 5 Deployed Realms</strong>
          </div>
          <div className="small muted mono" style={{ marginTop: 4 }}>
            {network.oracleRealm}
          </div>
        </div>
        <div className="row-gap">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onNavigateTab("become-signer")}
          >
            <UserPlus size={12} /> Become a Signer
          </button>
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

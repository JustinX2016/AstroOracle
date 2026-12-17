import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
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
  Maximize2,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
  Zap,
} from "lucide-react";
import { ASTRO_PRODUCTS, DEFI_USE_CASES } from "../data/products";
import { COMPACT_ROADMAP } from "../data/roadmap";
import { CORE_DEVELOPERS, FOUNDER_PROFILE } from "../data/team";
import { copyToClipboard, formatFixed } from "../lib/format";
import { UI_COPY, type Locale } from "../lib/i18n";
import { TokenAvatar } from "./TokenAvatar";
import { HybridArchitectureDiagram } from "./HybridArchitectureDiagram";
import { MofNEd25519Explainer } from "./MofNEd25519Explainer";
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
  locale?: Locale;
  onNavigateTab: (tab: ActiveTab) => void;
  onOpenProductDetail: (productId: string) => void;
  onSelectFeedAndOpen: (feedId: string) => void;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

interface LightboxVisual {
  src: string;
  title: string;
  caption: string;
}

const USE_CASE_TABS = DEFI_USE_CASES.map((u) => ({
  id: u.id,
  label: u.label,
}));

const ARCH_VIEW_TABS = [
  { id: "visual", label: "Architecture Diagram" },
  { id: "interactive", label: "Interactive Telemetry Flow" },
];

const LIVE_PRODUCTS = ASTRO_PRODUCTS.filter((p) => p.status !== "roadmap");
const ROADMAP_PRODUCTS = ASTRO_PRODUCTS.filter((p) => p.status === "roadmap");

export function LandingHome({
  network,
  chainStatus,
  onChainState,
  aggHealth,
  bundles,
  locale = "en",
  onNavigateTab,
  onOpenProductDetail,
  onSelectFeedAndOpen,
  onNotify,
}: LandingHomeProps) {
  const [activeUseCaseId, setActiveUseCaseId] =
    useState<(typeof DEFI_USE_CASES)[number]["id"]>("lending");
  const [archViewMode, setArchViewMode] = useState<"visual" | "interactive">("visual");
  const [lightboxImage, setLightboxImage] = useState<LightboxVisual | null>(null);

  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxImage(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxImage]);

  const isVi = locale === "vi";
  const heroCopy = UI_COPY[locale].hero;
  const feeds = onChainState?.feeds ?? [];
  const bundleList = bundles ?? [];
  const latestBlock = chainStatus?.latestBlockHeight ?? onChainState?.block_height ?? 0;
  const activeUseCase =
    DEFI_USE_CASES.find((u) => u.id === activeUseCaseId) ?? DEFI_USE_CASES[0];
  const pullLiveCount = bundleList.length;

  const isMainnet = network.id === "mainnet" || network.chainId === "gnoland-1";
  const hasOnChainSigners = Boolean(onChainState && onChainState.signer_count > 0);
  const quorumBadgeText = hasOnChainSigners
    ? `Quorum ${onChainState!.threshold}/${onChainState!.signer_count} Ed25519`
    : aggHealth
    ? `Edge Quorum ${aggHealth.threshold}/${aggHealth.allowed_signers} Ed25519`
    : "Quorum 3/4 Ed25519";

  const tickerItems =
    feeds.length > 0
      ? feeds.map((f) => ({
          feed_id: f.feed_id,
          priceText: f.has_price ? `$${formatFixed(f.price, f.decimals)}` : "Pending",
          tagText: `#${f.round_id}`,
        }))
      : bundleList.slice(0, 5).map((b) => ({
          feed_id: b.feed_id,
          priceText: `$${formatFixed(b.median_price, b.decimals)}`,
          tagText: "Pull Live",
        }));

  const openVisual = (src: string, title: string, caption: string) => {
    setLightboxImage({ src, title, caption });
  };

  return (
    <div className="landing-stack">
      {/* Chapter 01 — Hero Split & Live Market Strip */}
      <div>
        <StarsBackground className="landing-hero">
          <div className="hero-inner">
            <div className="hero-split">
              <div className="hero-copy-col">
                <div className="hero-badges-row">
                  <button
                    type="button"
                    className="hero-status-pill"
                    onClick={() => onNavigateTab("feeds")}
                  >
                    <span className={chainStatus || onChainState ? "live-dot" : "live-dot-off"} />
                    <span>
                      {heroCopy.liveOn} {network.chainId}
                    </span>
                    {latestBlock > 0 && (
                      <>
                        <span className="muted">·</span>
                        <SlidingNumber number={latestBlock} prefix="#" />
                      </>
                    )}
                    <ArrowRight size={12} />
                  </button>

                  {isMainnet && (
                    <button
                      type="button"
                      className="badge badge-ok mono"
                      style={{ cursor: "pointer" }}
                      onClick={() => onNavigateTab("status")}
                    >
                      <CheckCircle2 size={11} />
                      16/16 Live · nym-astro000
                    </button>
                  )}

                  <span className="badge badge-info mono">{quorumBadgeText}</span>

                  {aggHealth && (
                    <button
                      type="button"
                      className="badge badge-ok mono"
                      style={{ cursor: "pointer" }}
                      onClick={() => onNavigateTab("pull")}
                    >
                      <span className="live-dot" />
                      {heroCopy.pullLive}
                      {pullLiveCount > 0 ? ` · ${pullLiveCount} feeds` : ""}
                    </button>
                  )}
                </div>

                <h1 className="landing-h1">
                  <GradientText>{heroCopy.titleGradient}</GradientText>
                  <br />
                  {heroCopy.titleRest}
                </h1>

                <p className="landing-lead">{heroCopy.lead}</p>

                <div className="hero-cta-row">
                  <RippleButton variant="primary" onClick={() => onNavigateTab("products")}>
                    <Boxes size={15} />
                    {heroCopy.ctaProducts}
                    <ArrowRight size={14} />
                  </RippleButton>

                  <RippleButton variant="secondary" onClick={() => onNavigateTab("feeds")}>
                    <Activity size={15} color="var(--cyan)" />
                    {heroCopy.ctaFeeds}
                  </RippleButton>

                  <button
                    type="button"
                    className="btn"
                    onClick={() => onNavigateTab("pull")}
                  >
                    <Zap size={14} color="var(--amber)" /> {heroCopy.ctaPull}
                  </button>

                  <button
                    type="button"
                    className="btn"
                    onClick={() => onNavigateTab("developers")}
                  >
                    <Code2 size={14} /> {heroCopy.ctaDocs}
                  </button>
                </div>
              </div>

              <div className="hero-visual-col">
                <button
                  type="button"
                  className="home-visual-frame"
                  onClick={() =>
                    openVisual(
                      "/visuals/hero-oracle-core.png",
                      "AstroOracle Cryptographic Core",
                      "Suspended sapphire-blue astrolabe and faceted prism core synchronizing multi-source streams into Gno.land Mainnet (gnoland-1) and Onyx."
                    )
                  }
                >
                  <img
                    src="/visuals/hero-oracle-core.png"
                    alt="AstroOracle Cryptographic Astrolabe Core"
                    className="home-visual-img"
                    loading="eager"
                  />
                  <div className="home-visual-bar">
                    <span className="mono">AstroOracle · gnoland-1 &amp; onyx-1</span>
                    <span className="home-visual-zoom-pill">
                      <Maximize2 size={10} /> {isVi ? "Phóng to" : "Expand"}
                    </span>
                  </div>
                </button>
              </div>
            </div>

            {tickerItems.length > 0 && (
              <div className="ticker-strip" aria-label="Live Oracle feed prices">
                {tickerItems.map((item) => (
                  <button
                    key={item.feed_id}
                    type="button"
                    className="ticker-pill"
                    onClick={() => onSelectFeedAndOpen(item.feed_id)}
                  >
                    <TokenAvatar feedId={item.feed_id} size="sm" />
                    <div className="ticker-pill-info">
                      <div className="ticker-pill-id">{item.feed_id}</div>
                      <div className="ticker-pill-price mono">{item.priceText}</div>
                    </div>
                    <span className="ticker-pill-round mono">{item.tagText}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </StarsBackground>

        {/* Hero KPI Strip */}
        <div className="kpi-grid" style={{ marginTop: 18 }}>
          <SpotlightCard className="kpi-card" delay={0.02} glowColor="rgba(16,185,129,0.16)">
            <div className="kpi-label">
              <span>oracle_v3 Merkle Batch</span>
              <Zap size={13} color="var(--emerald)" />
            </div>
            <div className="kpi-value">
              <CountingNumber number={34.4} decimalPlaces={1} suffix="×" />{" "}
              <span className="small muted">-97.1% gas</span>
            </div>
            <div className="kpi-sub">4.61M vs 158.58M gas in oracle_v2</div>
          </SpotlightCard>

          <SpotlightCard className="kpi-card" delay={0.06} glowColor="rgba(34,211,238,0.15)">
            <div className="kpi-label">
              <span>Steady Storage Delta</span>
              <Database size={13} color="var(--cyan)" />
            </div>
            <div className="kpi-value">
              <CountingNumber number={158} suffix=" B" />
            </div>
            <div className="kpi-sub">Fixed RingBuffer across 5 live feeds</div>
          </SpotlightCard>

          <SpotlightCard className="kpi-card" delay={0.1} glowColor="rgba(8,71,247,0.18)">
            <div className="kpi-label">
              <span>Mainnet (nym-astro000)</span>
              <CheckCircle2 size={13} color="var(--brand-light)" />
            </div>
            <div className="kpi-value">
              15<span className="small muted"> / 16 Live</span>
            </div>
            <div className="kpi-sub">6 p/* + 9 r/* live · oracle_v3 GPAS passed</div>
          </SpotlightCard>

          <SpotlightCard className="kpi-card" delay={0.14} glowColor="rgba(99,102,241,0.16)">
            <div className="kpi-label">
              <span>Go Fuzz Verified</span>
              <ShieldCheck size={13} color="var(--indigo)" />
            </div>
            <div className="kpi-value">
              <CountingNumber number={4.14} decimalPlaces={2} suffix="M+" />
            </div>
            <div className="kpi-sub">Zero crashes · 24/24 GnoVM tests pass</div>
          </SpotlightCard>
        </div>
      </div>

      {/* Chapter 02 — Modular Oracle Platform */}
      <section className="home-section-band" aria-labelledby="products-stack-heading">
        <div className="section-head" style={{ flexWrap: "wrap", gap: 12, marginBottom: 0 }}>
          <div>
            <div className="section-title-row">
              <span className="section-index-pill">02</span>
              <div className="hero-eyebrow" style={{ marginBottom: 0 }}>
                {isVi ? "Nền tảng Oracle Mô-đun" : "Modular Oracle Platform"}
              </div>
            </div>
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

        <button
          type="button"
          className="home-visual-frame"
          onClick={() =>
            openVisual(
              "/visuals/modules-crystal-suite.png",
              "Six Production Modules on GnoVM",
              "Six interconnected cryptographic primitives: Astro Pull & Push v3/v2, Bolt Streams, Proof of Reserve, GnoSwap CLMM TWAP Guard, Astro VRF, and Astro Functions."
            )
          }
        >
          <img
            src="/visuals/modules-crystal-suite.png"
            alt="AstroOracle 6 Modular Protocol Cubes"
            className="home-visual-img home-visual-img--banner"
            loading="lazy"
          />
          <div className="home-visual-bar">
            <span className="mono">
              6 Production Modules · Zero External Gno Deps · Live on gnoland-1 &amp; onyx-1
            </span>
            <span className="home-visual-zoom-pill">
              <Maximize2 size={10} /> {isVi ? "Xem chi tiết" : "Inspect"}
            </span>
          </div>
        </button>

        <div className="products-stack-grid-3">
          {LIVE_PRODUCTS.map((product, idx) => (
            <SpotlightCard
              key={product.id}
              className="card stack-product-card"
              delay={0.04 + idx * 0.04}
              glowColor={
                product.status === "live" ? "rgba(8, 71, 247, 0.16)" : "rgba(34,211,238,0.15)"
              }
            >
              <div className="product-card-head">
                <span className="small muted">{product.pillarLabel}</span>
                <span
                  className={
                    product.status === "live" ? "badge status-pill-live" : "badge status-pill-beta"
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
                  Use Cases &amp; Examples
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

        <div className="products-roadmap-strip" style={{ marginTop: 0 }}>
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

      {/* Chapter 03 — Pull + Push Hybrid Architecture & M-of-N Quorum */}
      <section
        className="home-section-band home-section-band--alt"
        aria-labelledby="highlights-heading"
      >
        <div className="section-head" style={{ flexWrap: "wrap", gap: 12, marginBottom: 0 }}>
          <div>
            <div className="section-title-row">
              <span className="section-index-pill">03</span>
              <div className="hero-eyebrow" style={{ marginBottom: 0 }}>
                Architecture &amp; Key Differentiators
              </div>
            </div>
            <h2 id="highlights-heading" className="section-title">
              Pull + Push Hybrid Delivery Architecture
            </h2>
          </div>

          <AnimatedTabs
            items={ARCH_VIEW_TABS}
            value={archViewMode}
            onChange={(id) => setArchViewMode(id as "visual" | "interactive")}
            layoutId="home-arch-view-glider"
            variant="segmented"
            ariaLabel="Architecture view mode"
          />
        </div>

        <AnimatePresence mode="wait">
          {archViewMode === "visual" ? (
            <motion.div
              key="arch-visual"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
            >
              <button
                type="button"
                className="home-visual-frame"
                onClick={() =>
                  openVisual(
                    "/visuals/architecture-hybrid-mesh.png",
                    "Pull + Push Hybrid Architecture",
                    "Multi-exchange data streams converging through the M-of-N Ed25519 validator ring into dual sub-second Pull and scheduled Push highways for GnoVM consumers."
                  )
                }
              >
                <img
                  src="/visuals/architecture-hybrid-mesh.png"
                  alt="Pull and Push Hybrid Architecture Flow Sculpture"
                  className="home-visual-img home-visual-img--banner"
                  loading="lazy"
                />
                <div className="home-visual-bar">
                  <span className="mono">
                    5-Stage Data Pipeline · fee_escrow 80/20 · 2-Epoch Committee Rotation
                  </span>
                  <span className="home-visual-zoom-pill">
                    <Maximize2 size={10} /> {isVi ? "Phóng to sơ đồ" : "Expand"}
                  </span>
                </div>
              </button>
            </motion.div>
          ) : (
            <motion.div
              key="arch-interactive"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="card"
            >
              <HybridArchitectureDiagram
                network={network}
                onChainState={onChainState}
                aggHealth={aggHealth}
                onNavigateTab={onNavigateTab}
              />
            </motion.div>
          )}
        </AnimatePresence>

        <div className="home-section-divider" />

        <MofNEd25519Explainer
          threshold={hasOnChainSigners ? onChainState!.threshold : 3}
          totalSigners={hasOnChainSigners ? onChainState!.signer_count : 4}
          signerLabels={onChainState?.signers?.map((s) => s.label || "signer")}
          onNavigateTab={onNavigateTab}
        />

        <div className="home-pillar-grid-4">
          <SpotlightCard className="card" delay={0.04} glowColor="rgba(16,185,129,0.16)">
            <div className="card-header">
              <div className="card-title" style={{ fontSize: 14 }}>
                <ShieldCheck size={15} color="var(--emerald)" />
                Native Ed25519
              </div>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              Domain-separated <code className="mono">ASTRO_ORACLE_V1/V3</code> digests verified via
              stdlib <code className="mono">crypto/ed25519</code> and 2-step Admin handover.
            </p>
          </SpotlightCard>

          <SpotlightCard className="card" delay={0.08} glowColor="rgba(8,71,247,0.16)">
            <div className="card-header">
              <div className="card-title" style={{ fontSize: 14 }}>
                <Database size={15} color="var(--indigo)" />
                Bounded RingBuffer
              </div>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              Preallocated <code className="mono">ringbuf_v2</code> overwrites oldest rounds in-place
              at <code className="mono">158 B</code> while serving strict on-chain TWAPs.
            </p>
          </SpotlightCard>

          <SpotlightCard className="card" delay={0.12} glowColor="rgba(34,211,238,0.16)">
            <div className="card-header">
              <div className="card-title" style={{ fontSize: 14 }}>
                <Blocks size={15} color="var(--cyan)" />
                GnoSwap TWAP Guard
              </div>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              Anchored to <code className="mono">r/gnoswap/pool.OracleConsult</code> via pure{" "}
              <code className="mono">math/bits</code> tick math &amp; liquidity floor checks.
            </p>
          </SpotlightCard>

          <SpotlightCard className="card" delay={0.16} glowColor="rgba(245,158,11,0.15)">
            <div className="card-header">
              <div className="card-title" style={{ fontSize: 14 }}>
                <Code2 size={15} color="var(--amber)" />
                @astrooracle/sdk
              </div>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              Zero-dependency TypeScript &amp; Go Pull-SDKs supporting{" "}
              <code className="mono">forMainnet()</code>, <code className="mono">forOnyx()</code>, and
              Adena batching.
            </p>
          </SpotlightCard>
        </div>
      </section>

      {/* Chapter 04 — Verified Benchmarks & Security Proof */}
      <section className="home-section-band" aria-labelledby="benchmarks-heading">
        <div className="section-head" style={{ flexWrap: "wrap", gap: 12, marginBottom: 0 }}>
          <div>
            <div className="section-title-row">
              <span className="section-index-pill">04</span>
              <div className="hero-eyebrow" style={{ marginBottom: 0 }}>
                Verified Engineering Metrics
              </div>
            </div>
            <h2 id="benchmarks-heading" className="section-title">
              Gas Benchmarks, Storage Economics &amp; Security Scorecard
            </h2>
          </div>
          <span className="badge badge-ok">Zero External Gno Deps · Zero CGO</span>
        </div>

        <div className="visual-split-grid">
          <button
            type="button"
            className="home-visual-frame"
            onClick={() =>
              openVisual(
                "/visuals/security-merkle-vault.png",
                "Merkle Batch Compression & Armored Security",
                "Crystalline Merkle verification core enclosed inside bounded RingBuffer rings — delivering 34.4x gas compression in oracle_v3 and 4.14M+ fuzz-tested execution safety."
              )
            }
          >
            <img
              src="/visuals/security-merkle-vault.png"
              alt="Armored Merkle Lattice Cryptographic Vault"
              className="home-visual-img"
              loading="lazy"
            />
            <div className="home-visual-bar">
              <span className="mono">4.61M vs 158.58M Gas · 4.14M+ Fuzz Runs</span>
              <span className="home-visual-zoom-pill">
                <Maximize2 size={10} /> {isVi ? "Phóng to" : "Expand"}
              </span>
            </div>
          </button>

          <SpotlightCard
            className="card"
            delay={0.08}
            style={{ display: "flex", flexDirection: "column", justifyContent: "space-between" }}
          >
            <div className="card-header">
              <div className="card-title">
                <Layers size={15} color="var(--brand-light)" />
                Why AstroOracle on Gno.land
              </div>
            </div>
            <div className="table-wrap">
              <table className="compare-table">
                <thead>
                  <tr>
                    <th>Capability</th>
                    <th style={{ color: "var(--brand-light)" }}>AstroOracle (Pull + Push)</th>
                    <th>Push-Only / Single-DEX</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <strong>Freshness Latency</strong>
                    </td>
                    <td className="mono" style={{ color: "#6ee7b7" }}>
                      4s Edge Pull / &lt;1s WS
                    </td>
                    <td className="muted">1–30 min heartbeat / window lag</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Storage Deposit</strong>
                    </td>
                    <td style={{ color: "#6ee7b7" }}>Bounded (158 B via RingBuffer)</td>
                    <td className="muted">Unbounded linear AVL bloat</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>Batch Gas (`oracle_v3`)</strong>
                    </td>
                    <td className="mono" style={{ color: "#6ee7b7" }}>
                      4.61M gas (34.4× less)
                    </td>
                    <td className="muted">158.58M+ per-feed sig loops</td>
                  </tr>
                  <tr>
                    <td>
                      <strong>DEX + CEX Sanity</strong>
                    </td>
                    <td style={{ color: "#6ee7b7" }}>8 CEX + GnoSwap CLMM TWAP</td>
                    <td className="muted">Single source / thin-pool risk</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </SpotlightCard>
        </div>

        <div className="trust-strip">
          <div className="trust-pill">
            <ShieldCheck size={15} color="var(--emerald)" />
            <span>4.14M+ Go Fuzz Runs (0 Crashes)</span>
          </div>
          <div className="trust-pill">
            <CheckCircle2 size={15} color="var(--cyan)" />
            <span>24/24 GnoVM · 9/9 Go · 9/9 TS SDK</span>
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
      </section>

      {/* Chapter 05 — Built for Every DeFi Vertical */}
      <section className="home-section-band home-section-band--alt" aria-labelledby="verticals-heading">
        <div className="section-head" style={{ marginBottom: 0, flexWrap: "wrap", gap: 12 }}>
          <div>
            <div className="section-title-row">
              <span className="section-index-pill">05</span>
              <div className="hero-eyebrow" style={{ marginBottom: 0 }}>
                Built for Every DeFi Vertical
              </div>
            </div>
            <h2 id="verticals-heading" className="section-title">
              How Gno.land Protocols Integrate AstroOracle
            </h2>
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
      </section>

      {/* Chapter 06 — Mainnet Deployments & Roadmap */}
      <section className="home-section-band" aria-labelledby="compact-roadmap-heading">
        <div className="section-head" style={{ flexWrap: "wrap", gap: 12, marginBottom: 0 }}>
          <div>
            <div className="section-title-row">
              <span className="section-index-pill">06</span>
              <div className="hero-eyebrow" style={{ marginBottom: 0 }}>
                Deployments &amp; Execution Progress
              </div>
            </div>
            <h2 id="compact-roadmap-heading" className="section-title">
              gnoland-1 Mainnet Status &amp; Development Roadmap
            </h2>
          </div>
          <div className="row-gap">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigateTab("status")}
            >
              <CheckCircle2 size={12} color="var(--emerald)" /> Live 16-Package Manifest
            </button>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigateTab("roadmap")}
            >
              <Flag size={12} /> Full Roadmap <ArrowRight size={12} />
            </button>
          </div>
        </div>

        <button
          type="button"
          className="home-visual-frame"
          onClick={() =>
            openVisual(
              "/visuals/mainnet-constellation-roadmap.png",
              "Mainnet Validator Mesh & Orbital Expansion",
              "Gno.land Mainnet (gnoland-1) 16/16 active packages under nym-astro000 with 2-of-3 multi-host cluster + Onyx Testnet staging and 5-of-9 validator expansion."
            )
          }
        >
          <img
            src="/visuals/mainnet-constellation-roadmap.png"
            alt="Global Mainnet Validator Beacon Constellation"
            className="home-visual-img home-visual-img--banner"
            loading="lazy"
          />
          <div className="home-visual-bar">
            <span className="mono">
              gnoland-1 Mainnet (16/16 Live · nym-astro000) · 2-of-3 Live Cluster · 5-of-9 Expansion Next
            </span>
            <span className="home-visual-zoom-pill">
              <Maximize2 size={10} /> {isVi ? "Phóng to" : "Expand"}
            </span>
          </div>
        </button>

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
                <span
                  className={
                    m.status === "completed"
                      ? "badge status-pill-live"
                      : "badge status-pill-roadmap"
                  }
                >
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

      {/* Chapter 07 — Core Engineering Team & Live Network Footer */}
      <section
        aria-labelledby="team-heading"
        className="home-section-band home-section-band--accent team-section"
      >
        <div className="section-head" style={{ flexWrap: "wrap", gap: 12, marginBottom: 0 }}>
          <div>
            <div className="section-title-row">
              <span className="section-index-pill">07</span>
              <div className="hero-eyebrow" style={{ marginBottom: 0 }}>
                Builders &amp; Protocol Contributors
              </div>
            </div>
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

        {/* Network-Aware Contract CTA Footer */}
        <div className="cta-footer-card">
          <div>
            <div className="row-gap">
              <CheckCircle2 size={16} color="var(--emerald)" />
              <strong>
                {isMainnet
                  ? "Verified Live on Gno.land Mainnet (gnoland-1) · 16/16 Packages Active (nym-astro000)"
                  : `Verified Live on ${network.label} (${network.chainId})`}
              </strong>
            </div>
            <div className="small muted mono" style={{ marginTop: 4 }}>
              {network.oracleRealm}
            </div>
          </div>
          <div className="row-gap" style={{ flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigateTab("status")}
            >
              <Activity size={12} /> System Status
            </button>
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
                onNotify(ok ? "info" : "error", ok ? "Copied Oracle Realm Path" : "Copy failed");
              }}
            >
              <Copy size={12} /> Copy Realm
            </button>
            <RippleButton variant="primary" size="sm" onClick={() => onNavigateTab("developers")}>
              Contracts &amp; SDK <ArrowRight size={13} />
            </RippleButton>
          </div>
        </div>
      </section>

      {/* Visual Lightbox Modal */}
      {lightboxImage && (
        <div
          className="lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.title}
          onClick={() => setLightboxImage(null)}
        >
          <div className="lightbox-panel" onClick={(e) => e.stopPropagation()}>
            <div className="lightbox-head">
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{lightboxImage.title}</div>
                <div className="small muted">{lightboxImage.caption}</div>
              </div>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setLightboxImage(null)}
                aria-label="Close image preview"
              >
                <X size={16} />
              </button>
            </div>
            <div className="lightbox-body">
              <img
                src={lightboxImage.src}
                alt={lightboxImage.title}
                className="lightbox-img"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Cpu,
  ExternalLink,
  Layers,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import {
  ASTRO_PRODUCTS,
  DELIVERY_MODELS,
  type ProductPillar,
} from "../data/products";
import { copyToClipboard } from "../lib/format";
import {
  AnimatedTabs,
  GradientText,
  RippleButton,
  SpotlightCard,
  StarsBackground,
} from "./animate-ui";
import type {
  ActiveTab,
  AggregatorHealth,
  NetworkConfig,
  OnChainState,
} from "../types/oracle";

interface ProductsPageProps {
  network: NetworkConfig;
  aggHealth: AggregatorHealth | null;
  onChainState: OnChainState | null;
  onNavigateTab: (tab: ActiveTab) => void;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

type FilterKey = "all" | "live" | ProductPillar;

const MODEL_TABS = DELIVERY_MODELS.map((m) => ({
  id: m.id,
  label: m.name,
}));

const FILTER_TABS: Array<{ id: FilterKey; label: string }> = [
  { id: "all", label: `All (${ASTRO_PRODUCTS.length})` },
  {
    id: "live",
    label: `Live Now (${ASTRO_PRODUCTS.filter((p) => p.status !== "roadmap").length})`,
  },
  { id: "market-data", label: "Market Data" },
  { id: "capital-efficiency", label: "Capital & OEV" },
  { id: "verifiable-compute", label: "RWA & Compute" },
];

function statusClassName(status: string): string {
  if (status === "live") return "badge status-pill-live";
  if (status === "beta") return "badge status-pill-beta";
  return "badge status-pill-roadmap";
}

export function ProductsPage({
  network,
  aggHealth,
  onChainState,
  onNavigateTab,
  onNotify,
}: ProductsPageProps) {
  const [selectedModel, setSelectedModel] = useState<(typeof DELIVERY_MODELS)[number]["id"]>("pull");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [expandedSpecs, setExpandedSpecs] = useState<Record<string, boolean>>({});

  const activeModel =
    DELIVERY_MODELS.find((m) => m.id === selectedModel) ?? DELIVERY_MODELS[0];

  const filteredProducts = useMemo(() => {
    if (filter === "all") return ASTRO_PRODUCTS;
    if (filter === "live") return ASTRO_PRODUCTS.filter((p) => p.status !== "roadmap");
    return ASTRO_PRODUCTS.filter((p) => p.pillar === filter);
  }, [filter]);

  const toggleSpec = (id: string) => {
    setExpandedSpecs((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="landing-stack">
      {/* Products Hero */}
      <StarsBackground className="landing-hero">
        <div className="hero-inner" style={{ paddingTop: 36, paddingBottom: 30 }}>
          <div className="hero-badges-row">
            <span className="badge status-pill-live mono">
              <span className="live-dot" />4 Live Modules on {network.chainId}
            </span>
            <span className="badge status-pill-roadmap mono">
              <Sparkles size={11} />6 Proposed Roadmap Modules
            </span>
            <span className={`badge ${aggHealth ? "badge-ok" : "badge-info"} mono`}>
              {aggHealth
                ? `Pull-API Live (${aggHealth.threshold}/${aggHealth.allowed_signers})`
                : `Quorum ${onChainState ? `${onChainState.threshold}/${onChainState.signer_count}` : "3/3"}`}
            </span>
          </div>

          <h1 className="landing-h1">
            <GradientText>Modular Oracle Suite</GradientText>
            <br />
            for Gno.land Finance
          </h1>

          <p className="landing-lead">
            Inspired by modular Pull/Push &amp; multi-service oracle standards (RedStone &amp; Chainlink)
            and engineered from the ground up for GnoVM determinism across <strong>Market Data</strong>,{" "}
            <strong>Capital Efficiency &amp; OEV</strong>, and <strong>Verifiable Compute &amp; RWA</strong>.
          </p>

          <div className="hero-cta-row">
            <RippleButton variant="primary" onClick={() => onNavigateTab("pull")}>
              <Zap size={14} />
              Try Atomic Pull Vault
              <ArrowRight size={13} />
            </RippleButton>
            <RippleButton variant="secondary" onClick={() => onNavigateTab("feeds")}>
              <Activity size={14} color="var(--cyan)" />
              View Live Markets
            </RippleButton>
            <button
              type="button"
              className="btn"
              onClick={() => onNavigateTab("developers")}
            >
              <Code2 size={14} />
              SDK &amp; Contracts
            </button>
          </div>
        </div>
      </StarsBackground>

      {/* Delivery Model Spotlight (RedStone Core / Classic / Bolt / Atom style) */}
      <SpotlightCard className="card" delay={0.04} glowColor="rgba(99,102,241,0.16)">
        <div className="section-head" style={{ marginBottom: 14, flexWrap: "wrap", gap: 12 }}>
          <div>
            <div className="hero-eyebrow">Delivery &amp; Value Capture Models</div>
            <h2 className="section-title">Choose the Exact Oracle Architecture Your Protocol Needs</h2>
          </div>
          <AnimatedTabs
            items={MODEL_TABS}
            value={selectedModel}
            onChange={(id) => setSelectedModel(id as (typeof DELIVERY_MODELS)[number]["id"])}
            layoutId="products-model-glider"
            variant="segmented"
            ariaLabel="Delivery architecture selector"
          />
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={activeModel.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="model-spotlight-grid"
          >
            <div className="model-left-col">
              <div className="row-gap" style={{ marginBottom: 8 }}>
                <span className="badge badge-cyan mono">{activeModel.badge}</span>
              </div>
              <h3 style={{ margin: "0 0 6px", fontSize: 19 }}>{activeModel.name}</h3>
              <p className="small muted" style={{ margin: "0 0 14px" }}>
                {activeModel.subtitle}
              </p>

              <div className="stat-grid-2" style={{ marginBottom: 14 }}>
                <div className="stat-pill">
                  <div className="stat-pill-label">Latency</div>
                  <div className="stat-pill-val mono">{activeModel.latency}</div>
                </div>
                <div className="stat-pill">
                  <div className="stat-pill-label">Gas Profile</div>
                  <div className="stat-pill-val mono">{activeModel.gasProfile}</div>
                </div>
                <div className="stat-pill">
                  <div className="stat-pill-label">Storage Deposit</div>
                  <div className="stat-pill-val mono">{activeModel.storageProfile}</div>
                </div>
                <div className="stat-pill">
                  <div className="stat-pill-label">Best Fit</div>
                  <div className="stat-pill-val">{activeModel.bestFor}</div>
                </div>
              </div>

              <ol className="model-steps-list">
                {activeModel.steps.map((step, idx) => (
                  <li key={idx}>
                    <span className="step-num mono">0{idx + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>

              <div className="row-gap" style={{ marginTop: 14 }}>
                <RippleButton
                  variant="primary"
                  size="sm"
                  onClick={() => onNavigateTab(activeModel.targetTab)}
                >
                  {activeModel.ctaLabel} <ArrowRight size={13} />
                </RippleButton>
              </div>
            </div>

            <div className="model-right-col">
              <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                <span className="small muted mono">Integration Pattern</span>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    const ok = await copyToClipboard(activeModel.snippet);
                    onNotify(ok ? "info" : "error", ok ? `Copied ${activeModel.name} snippet` : "Copy failed");
                  }}
                >
                  <Copy size={12} /> Copy
                </button>
              </div>
              <pre className="code-block" style={{ margin: 0, height: "100%" }}>
                {activeModel.snippet}
              </pre>
            </div>
          </motion.div>
        </AnimatePresence>
      </SpotlightCard>

      {/* Filterable Product Catalog */}
      <section aria-labelledby="catalog-heading">
        <div className="section-head" style={{ flexWrap: "wrap", gap: 12 }}>
          <div>
            <div className="hero-eyebrow">Full Product Catalog</div>
            <h2 id="catalog-heading" className="section-title">
              Core Infrastructure &amp; Proposed Ecosystem Modules
            </h2>
          </div>
          <AnimatedTabs
            items={FILTER_TABS}
            value={filter}
            onChange={(id) => setFilter(id as FilterKey)}
            layoutId="products-filter-glider"
            variant="segmented"
            ariaLabel="Filter products by pillar or live status"
          />
        </div>

        <div className="product-card-grid">
          {filteredProducts.map((product, idx) => {
            const isExpanded = Boolean(expandedSpecs[product.id]);
            return (
              <SpotlightCard
                key={product.id}
                className="card product-card"
                delay={Math.min(0.24, idx * 0.03)}
                glowColor={
                  product.status === "roadmap"
                    ? "rgba(129, 140, 248, 0.14)"
                    : "rgba(16, 185, 129, 0.15)"
                }
              >
                <div className="product-card-head">
                  <div className="row-gap">
                    <Boxes
                      size={16}
                      color={product.status === "roadmap" ? "var(--indigo)" : "var(--emerald)"}
                    />
                    <span className="small muted">{product.pillarLabel}</span>
                  </div>
                  <span className={statusClassName(product.status)}>{product.statusLabel}</span>
                </div>

                <h3 className="product-card-title">{product.name}</h3>
                <div className="product-card-tagline">{product.tagline}</div>
                <div className="product-ref-tag mono">Model Ref: {product.benchmarkRef}</div>

                <p className="small muted" style={{ margin: "10px 0 12px" }}>
                  {product.summary}
                </p>

                <div className="product-chips">
                  {product.metrics.map((m) => (
                    <span key={m} className="badge badge-info mono">
                      {m}
                    </span>
                  ))}
                </div>

                <div className="small muted" style={{ marginTop: 10 }}>
                  <strong>Target Use Cases:</strong> {product.targetUseCases.join(" · ")}
                </div>

                {isExpanded && (
                  <div className="product-spec-box">
                    <div className="small" style={{ marginBottom: 6 }}>
                      <strong>GnoVM Surface:</strong>{" "}
                      <code className="mono">{product.gnoPrimitive}</code>
                    </div>
                    <p className="small muted" style={{ margin: "0 0 10px" }}>
                      {product.architectureSpec}
                    </p>
                    <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                      <span className="small muted mono">Quick Snippet</span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={async () => {
                          const ok = await copyToClipboard(product.codeSnippet);
                          onNotify(ok ? "info" : "error", ok ? `Copied ${product.name} code` : "Copy failed");
                        }}
                      >
                        <Copy size={11} /> Copy
                      </button>
                    </div>
                    <pre className="code-block" style={{ margin: 0, fontSize: 11.5 }}>
                      {product.codeSnippet}
                    </pre>
                  </div>
                )}

                <div className="product-card-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => toggleSpec(product.id)}
                  >
                    <Cpu size={12} />
                    {isExpanded ? "Hide Technical Spec" : "Technical Spec"}
                    {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                  </button>

                  {product.actionTab ? (
                    <RippleButton
                      variant="primary"
                      size="sm"
                      onClick={() => onNavigateTab(product.actionTab!)}
                    >
                      {product.actionLabel} <ArrowRight size={12} />
                    </RippleButton>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={async () => {
                        const ok = await copyToClipboard(product.codeSnippet);
                        onNotify(
                          ok ? "info" : "error",
                          ok ? `${product.name} spec copied` : "Copy failed"
                        );
                      }}
                    >
                      <Copy size={12} /> Copy Interface
                    </button>
                  )}
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      </section>

      {/* Product Matrix Comparison Table */}
      <SpotlightCard className="card" delay={0.08}>
        <div className="card-header">
          <div className="card-title">
            <Layers size={16} color="var(--cyan)" />
            AstroOracle Modular Product Matrix
          </div>
          <span className="badge badge-ok">GnoVM Native · Zero CGO</span>
        </div>
        <div className="table-wrap">
          <table className="compare-table">
            <thead>
              <tr>
                <th>Product</th>
                <th>Pillar</th>
                <th>Status</th>
                <th>Industry Parallel</th>
                <th>Primary GnoVM Mechanism</th>
              </tr>
            </thead>
            <tbody>
              {ASTRO_PRODUCTS.map((p) => (
                <tr key={p.id}>
                  <td><strong>{p.name}</strong></td>
                  <td className="small muted">{p.pillarLabel}</td>
                  <td>
                    <span className={statusClassName(p.status)}>{p.statusLabel}</span>
                  </td>
                  <td className="small muted">{p.benchmarkRef}</td>
                  <td className="mono small">{p.gnoPrimitive}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SpotlightCard>

      {/* Builder Footer CTA */}
      <div className="cta-footer-card">
        <div>
          <div className="row-gap">
            <ShieldCheck size={16} color="var(--emerald)" />
            <strong>Build on AstroOracle Live Onyx Infrastructure</strong>
          </div>
          <div className="small muted" style={{ marginTop: 4 }}>
            Pull live Ed25519 bundles today at{" "}
            <code className="mono">/api/pull/v1/prices</code> or integrate{" "}
            <code className="mono">@astrooracle/sdk</code>.
          </div>
        </div>
        <div className="row-gap">
          <a
            href="https://github.com/JustinX2016/AstroOracle"
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm"
          >
            GitHub <ExternalLink size={12} />
          </a>
          <RippleButton variant="primary" size="sm" onClick={() => onNavigateTab("developers")}>
            <CheckCircle2 size={13} /> SDK &amp; Contracts <ArrowRight size={13} />
          </RippleButton>
        </div>
      </div>
    </div>
  );
}

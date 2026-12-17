import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Code2,
  Copy,
  Cpu,
  ExternalLink,
  Layers,
  Play,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import { ASTRO_PRODUCTS } from "../data/products";
import { PRODUCT_RICH_CONTENT, type ProductExampleContext } from "../data/productExamples";
import { copyToClipboard } from "../lib/format";
import { AnimatedTabs, GradientText, RippleButton, SpotlightCard, StarsBackground } from "./animate-ui";
import { ProductLivePlayground } from "./ProductLivePlayground";
import type {
  ActiveTab,
  AggregatorBundle,
  BoltRealmState,
  NetworkConfig,
  OnChainState,
  PoRRealmState,
} from "../types/oracle";

interface ProductDetailViewProps {
  productId: string;
  network: NetworkConfig;
  onChainState?: OnChainState | null;
  bundles?: AggregatorBundle[];
  boltState?: BoltRealmState | null;
  porState?: PoRRealmState | null;
  onSelectProduct: (id: string) => void;
  onNavigateTab: (tab: ActiveTab) => void;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

export function ProductDetailView({
  productId,
  network,
  onChainState = null,
  bundles = [],
  boltState = null,
  porState = null,
  onSelectProduct,
  onNavigateTab,
  onNotify,
}: ProductDetailViewProps) {
  const product = ASTRO_PRODUCTS.find((p) => p.id === productId) ?? ASTRO_PRODUCTS[0];
  const richContent = PRODUCT_RICH_CONTENT[product.id];
  const [activeExampleIdx, setActiveExampleIdx] = useState<number>(0);

  useEffect(() => {
    setActiveExampleIdx(0);
  }, [product.id]);

  const resolveContractPath = (): string | undefined => {
    if (!product.contractPath) return undefined;
    if (product.id === "astro-pull") return network.oracleV3Realm || network.oracleRealm;
    if (product.id === "astro-push") return network.oracleV3Realm || network.oracleRealm;
    if (product.id === "astro-bolt") return network.boltRealm || product.contractPath;
    if (product.id === "astro-por") return network.porRealm || product.contractPath;
    if (product.id === "astro-vrf") return network.vrfRealm || product.contractPath;
    if (product.id === "astro-functions") return network.functionsRealm || product.contractPath;
    if (product.id === "astro-twap") {
      const prefix = network.oracleRealm.startsWith("gno.land/r/nym-astro000/")
        ? "gno.land/p/nym-astro000/astrooracle/gnoswap_twap"
        : network.id === "local"
        ? "gno.land/p/astrooracle/gnoswap_twap"
        : "gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/gnoswap_twap";
      return prefix;
    }
    return product.contractPath;
  };
  const resolvedContractPath = resolveContractPath();

  const ctx: ProductExampleContext = {
    chainId: network.chainId,
    rpcUrl: network.rpcUrl,
    oracleRealm: network.oracleRealm,
    vaultRealm: network.vaultRealm,
    boltRealm:
      network.boltRealm ||
      "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2",
    porRealm:
      network.porRealm ||
      "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por",
    registryRealm:
      network.registryRealm ||
      "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry_v2",
    aggregatorUrl: network.aggregatorUrl || "/api/pull",
    boltUrl: network.boltUrl || "/api/bolt",
    porUrl: network.porUrl || "/api/por",
  };

  const examples = richContent?.examples ?? [
    {
      id: "fallback-gno",
      tabLabel: "GnoVM Realm",
      language: "gno" as const,
      title: `Integrate ${product.name}`,
      description: product.overview,
      prerequisites: [product.gnoPrimitive],
      buildCode: () => product.codeSnippet,
      expectedOutput: "Verified deterministic GnoVM execution",
    },
  ];
  const safeIdx = activeExampleIdx < examples.length ? activeExampleIdx : 0;
  const activeExample = examples[safeIdx];
  const renderedExampleCode = activeExample.buildCode(ctx);

  const exampleTabItems = examples.map((ex, idx) => ({
    id: String(idx),
    label: ex.tabLabel,
  }));

  const copyText = async (label: string, val: string) => {
    const ok = await copyToClipboard(val);
    onNotify(ok ? "info" : "error", ok ? `Copied ${label}` : "Copy failed");
  };

  const scrollToPlayground = () => {
    const el = document.getElementById("product-live-playground");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="landing-stack">
      {/* Top Back + All-10 Product Switcher Bar */}
      <div className="product-switcher-bar">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onNavigateTab("products")}
        >
          <ArrowLeft size={13} /> All Products
        </button>

        <div className="row-gap" style={{ flexWrap: "wrap", gap: 6 }}>
          {ASTRO_PRODUCTS.map((p) => {
            const isCurrent = p.id === product.id;
            return (
              <button
                key={p.id}
                type="button"
                className={`product-switch-pill ${isCurrent ? "active" : ""}`}
                onClick={() => onSelectProduct(p.id)}
              >
                <span
                  className={`product-switch-dot ${p.status === "roadmap" ? "roadmap" : "live"}`}
                />
                <span>{p.name.replace("Astro ", "")}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Product Detail Hero */}
      <StarsBackground className="landing-hero">
        <div
          className="hero-inner"
          style={{ alignItems: "flex-start", textAlign: "left", padding: "32px 32px 28px" }}
        >
          <div className="hero-badges-row" style={{ justifyContent: "flex-start", marginBottom: 12 }}>
            <span
              className={`badge ${
                product.status === "live"
                  ? "status-pill-live"
                  : product.status === "beta"
                  ? "status-pill-beta"
                  : "status-pill-roadmap"
              }`}
            >
              {product.statusLabel}
            </span>
            <span className="badge badge-info mono">{product.phase}</span>
            <span className="badge mono">{product.architectureTag}</span>
          </div>

          <h1 className="landing-h1" style={{ maxWidth: "none" }}>
            <GradientText>{product.name}</GradientText>
          </h1>

          <p className="landing-lead" style={{ maxWidth: 800, margin: "12px 0 20px" }}>
            {product.overview}
          </p>

          <div className="hero-cta-row" style={{ justifyContent: "flex-start" }}>
            {product.actionTab && product.actionTab !== "product-detail" && (
              <RippleButton variant="primary" onClick={() => onNavigateTab(product.actionTab!)}>
                {product.actionLabel} <ArrowRight size={14} />
              </RippleButton>
            )}
            <button type="button" className="btn" onClick={scrollToPlayground}>
              <Play size={14} color="var(--brand-light)" /> Try Interactive Example
            </button>
            <button type="button" className="btn" onClick={() => onNavigateTab("developers")}>
              <Code2 size={14} /> SDK &amp; Contracts
            </button>
            <button type="button" className="btn" onClick={() => onNavigateTab("roadmap")}>
              <Layers size={14} /> Full Roadmap
            </button>
          </div>
        </div>
      </StarsBackground>

      {/* Key Specs Grid */}
      <div className="kpi-grid">
        {product.specs.map((sp) => (
          <SpotlightCard key={sp.label} className="kpi-card" glowColor="rgba(8,71,247,0.16)">
            <div className="kpi-label">
              <span>{sp.label}</span>
              <Cpu size={13} color="var(--brand-light)" />
            </div>
            <div
              className="kpi-sub"
              style={{ color: "var(--text)", fontWeight: 600, fontSize: 13.5, marginTop: 10 }}
            >
              {sp.value}
            </div>
          </SpotlightCard>
        ))}
      </div>

      {/* NEW SECTION 1: Practical Real-World Applications */}
      {richContent && (
        <section aria-labelledby="practical-usecases-heading">
          <div className="section-head" style={{ flexWrap: "wrap", gap: 12 }}>
            <div>
              <div className="hero-eyebrow">Real-World Applications &amp; Protocol Patterns</div>
              <h2 id="practical-usecases-heading" className="section-title">
                How Protocols Apply {product.name}
              </h2>
            </div>
            <span className="badge badge-info mono">
              <Sparkles size={11} />
              {richContent.applications.length}{" "}
              {product.status === "roadmap" ? "Target Patterns" : "Production Patterns"}
            </span>
          </div>

          <div className="usecase-app-grid">
            {richContent.applications.map((app, idx) => (
              <SpotlightCard
                key={app.id}
                className="card usecase-app-card"
                delay={0.03 + idx * 0.04}
                glowColor="rgba(8,71,247,0.16)"
              >
                <div className="usecase-app-head">
                  <span className="badge badge-info">{app.sector}</span>
                  <span className="badge badge-ok mono">{app.benefitMetric}</span>
                </div>

                <h3 style={{ margin: "10px 0 3px", fontSize: 16.5 }}>{app.title}</h3>
                <div className="small muted mono" style={{ marginBottom: 12 }}>
                  Archetype: {app.protocolArchetype}
                </div>

                <div className="usecase-kv-stack">
                  <div className="usecase-kv-item">
                    <span className="usecase-kv-label">Problem</span>
                    <p className="small muted" style={{ margin: 0 }}>
                      {app.challenge}
                    </p>
                  </div>
                  <div className="usecase-kv-item solution">
                    <span className="usecase-kv-label">With {product.name}</span>
                    <p className="small" style={{ margin: 0 }}>
                      {app.solution}
                    </p>
                  </div>
                </div>

                <ol className="usecase-flow-list">
                  {app.flowSteps.map((st, sIdx) => (
                    <li key={sIdx}>
                      <span className="mono">{sIdx + 1}.</span>
                      <span>{st}</span>
                    </li>
                  ))}
                </ol>

                {app.ctaTab && (
                  <div style={{ marginTop: "auto", paddingTop: 12 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onNavigateTab(app.ctaTab!)}
                    >
                      {app.ctaLabel || "Try Pattern"} <ArrowRight size={12} />
                    </button>
                  </div>
                )}
              </SpotlightCard>
            ))}
          </div>
        </section>
      )}

      {/* NEW SECTION 2: Interactive Live Sandbox / Simulator */}
      <section id="product-live-playground" aria-label={`Interactive ${product.name} sandbox`}>
        <ProductLivePlayground
          productId={product.id}
          network={network}
          onChainState={onChainState}
          bundles={bundles}
          boltState={boltState}
          porState={porState}
          onNavigateTab={onNavigateTab}
          onNotify={onNotify}
        />
      </section>

      {/* NEW SECTION 3: Multi-Language Ready-to-Use Code & CLI Examples */}
      <SpotlightCard className="card" glowColor="rgba(8,71,247,0.14)">
        <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <div className="card-title">
              <Terminal size={16} color="var(--brand-light)" />
              Ready-to-Use Integration Examples ({product.gnoPrimitive})
            </div>
            <div className="small muted" style={{ marginTop: 4 }}>
              Pre-configured for <strong>{network.label}</strong> (<span className="mono">{network.chainId}</span>)
            </div>
          </div>

          <div className="row-gap" style={{ flexWrap: "wrap" }}>
            <AnimatedTabs
              items={exampleTabItems}
              value={String(safeIdx)}
              onChange={(v) => setActiveExampleIdx(Number(v) || 0)}
              layoutId={`product-example-tab-${product.id}`}
              variant="segmented"
              ariaLabel="Select usage example format"
            />
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() =>
                void copyText(`${product.name} ${activeExample.tabLabel}`, renderedExampleCode)
              }
            >
              <Copy size={12} /> Copy Example
            </button>
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <h3 style={{ margin: "0 0 4px", fontSize: 15.5 }}>{activeExample.title}</h3>
          <p className="small muted" style={{ margin: "0 0 10px" }}>
            {activeExample.description}
          </p>
          <div className="example-prereqs">
            {activeExample.prerequisites.map((pre) => (
              <span key={pre} className="example-prereq-chip">
                <CheckCircle2 size={12} color="var(--emerald)" />
                <span>{pre}</span>
              </span>
            ))}
          </div>
        </div>

        <pre className="code-block" style={{ margin: 0 }}>
          {renderedExampleCode}
        </pre>

        <div className="example-output-box">
          <div className="example-output-label mono">Expected Output / Emitted Event</div>
          <pre className="example-output-pre mono">{activeExample.expectedOutput}</pre>
        </div>
      </SpotlightCard>

      {/* Execution Pipeline + Cryptographic Guarantees */}
      <div className="grid-2">
        <SpotlightCard className="card" glowColor="rgba(8,71,247,0.16)">
          <div className="card-header">
            <div className="card-title">
              <Boxes size={16} color="var(--brand-light)" />
              Execution Pipeline
            </div>
            <span className="badge badge-info">{product.pillarLabel}</span>
          </div>
          <ol className="model-steps-list">
            {product.howItWorks.map((step, i) => (
              <li key={i}>
                <span className="step-num mono">0{i + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>

          <div className="product-spec-box" style={{ marginTop: 16 }}>
            <div className="small" style={{ marginBottom: 4 }}>
              <strong>Architecture Summary:</strong>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              {product.architectureSpec}
            </p>
          </div>
        </SpotlightCard>

        <SpotlightCard className="card" glowColor="rgba(16,185,129,0.15)">
          <div className="card-header">
            <div className="card-title">
              <ShieldCheck size={16} color="var(--emerald)" />
              Cryptographic &amp; Economic Guarantees
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
            {product.securityGuarantees.map((item, idx) => (
              <div
                key={idx}
                className="stat-pill"
                style={{ display: "flex", alignItems: "flex-start", gap: 9 }}
              >
                <CheckCircle2
                  size={15}
                  color="var(--emerald)"
                  style={{ flexShrink: 0, marginTop: 2 }}
                />
                <span className="small">{item}</span>
              </div>
            ))}
          </div>

          <div className="stat-pill">
            <div className="stat-pill-label">Target Verticals</div>
            <div className="product-chips" style={{ marginTop: 6 }}>
              {product.targetUseCases.map((u) => (
                <span key={u} className="badge badge-info">
                  {u}
                </span>
              ))}
            </div>
          </div>

          {resolvedContractPath && (
            <div className="stat-pill" style={{ marginTop: 10 }}>
              <div className="row-gap" style={{ justifyContent: "space-between" }}>
                <div className="stat-pill-label">Live {network.label} Realm ({network.chainId})</div>
                {product.deployHeight && network.id === "mainnet" && (
                  <span className="mono small" style={{ color: "var(--emerald)" }}>
                    Height #{product.deployHeight}
                  </span>
                )}
              </div>
              <div className="row-gap" style={{ justifyContent: "space-between", marginTop: 4 }}>
                <code className="mono small" style={{ wordBreak: "break-all" }}>
                  {resolvedContractPath}
                </code>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void copyText("Contract Path", resolvedContractPath)}
                >
                  <Copy size={12} />
                </button>
              </div>
            </div>
          )}
        </SpotlightCard>
      </div>

      {/* Cross-Product Navigator Footer */}
      <div className="cta-footer-card">
        <div>
          <strong>Explore Other Modules in the AstroOracle Suite</strong>
          <div className="small muted" style={{ marginTop: 3 }}>
            All modules share one unified M-of-N Ed25519 committee on Gno.land.
          </div>
        </div>
        <div className="row-gap" style={{ flexWrap: "wrap" }}>
          <button type="button" className="btn btn-sm" onClick={() => onNavigateTab("products")}>
            Compare All Products
          </button>
          <a
            href="https://github.com/JustinX2016/AstroOracle"
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm"
          >
            Source on GitHub <ExternalLink size={12} />
          </a>
        </div>
      </div>
    </div>
  );
}

import { useState } from "react";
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
  ShieldCheck,
} from "lucide-react";
import { ASTRO_PRODUCTS } from "../data/products";
import { copyToClipboard } from "../lib/format";
import { AnimatedTabs, GradientText, RippleButton, SpotlightCard, StarsBackground } from "./animate-ui";
import type { ActiveTab, NetworkConfig } from "../types/oracle";

interface ProductDetailViewProps {
  productId: string;
  network: NetworkConfig;
  onSelectProduct: (id: string) => void;
  onNavigateTab: (tab: ActiveTab) => void;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

export function ProductDetailView({
  productId,
  network,
  onSelectProduct,
  onNavigateTab,
  onNotify,
}: ProductDetailViewProps) {
  const product = ASTRO_PRODUCTS.find((p) => p.id === productId) ?? ASTRO_PRODUCTS[0];
  const [codeMode, setCodeMode] = useState<"gno" | "ts">("gno");

  const codeItems = product.tsSnippet
    ? [
        { id: "gno", label: "GnoVM Realm" },
        { id: "ts", label: "@astrooracle/sdk" },
      ]
    : [{ id: "gno", label: "GnoVM Realm" }];

  const displayedCode = codeMode === "ts" && product.tsSnippet ? product.tsSnippet : product.codeSnippet;

  const copyText = async (label: string, val: string) => {
    const ok = await copyToClipboard(val);
    onNotify(ok ? "info" : "error", ok ? `Copied ${label}` : "Copy failed");
  };

  return (
    <div className="landing-stack">
      <div className="row-gap" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onNavigateTab("products")}
        >
          <ArrowLeft size={13} /> Back to All Products
        </button>

        <div className="row-gap" style={{ flexWrap: "wrap" }}>
          {ASTRO_PRODUCTS.slice(0, 6).map((p) => (
            <button
              key={p.id}
              type="button"
              className={`btn btn-sm ${p.id === product.id ? "btn-primary" : ""}`}
              onClick={() => onSelectProduct(p.id)}
            >
              {p.name.replace("Astro ", "")}
            </button>
          ))}
        </div>
      </div>

      {/* Product Detail Hero */}
      <StarsBackground className="landing-hero">
        <div className="hero-inner" style={{ alignItems: "flex-start", textAlign: "left", padding: "32px 32px 28px" }}>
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

          <p className="landing-lead" style={{ maxWidth: 780, margin: "12px 0 20px" }}>
            {product.overview}
          </p>

          <div className="hero-cta-row" style={{ justifyContent: "flex-start" }}>
            {product.actionTab && product.actionTab !== "product-detail" && (
              <RippleButton variant="primary" onClick={() => onNavigateTab(product.actionTab!)}>
                {product.actionLabel} <ArrowRight size={14} />
              </RippleButton>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => onNavigateTab("roadmap")}
            >
              <Layers size={14} /> View Full Roadmap
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => onNavigateTab("developers")}
            >
              <Code2 size={14} /> SDK &amp; Contracts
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
            <div className="kpi-sub" style={{ color: "var(--text)", fontWeight: 600, fontSize: 13.5, marginTop: 10 }}>
              {sp.value}
            </div>
          </SpotlightCard>
        ))}
      </div>

      {/* How it works + Security Guarantees */}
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
              <div key={idx} className="stat-pill" style={{ display: "flex", alignItems: "flex-start", gap: 9 }}>
                <CheckCircle2 size={15} color="var(--emerald)" style={{ flexShrink: 0, marginTop: 2 }} />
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

          {product.contractPath && (
            <div className="stat-pill" style={{ marginTop: 10 }}>
              <div className="row-gap" style={{ justifyContent: "space-between" }}>
                <div className="stat-pill-label">Live Onyx Realm ({network.chainId})</div>
                {product.deployHeight && (
                  <span className="mono small" style={{ color: "var(--emerald)" }}>
                    Height #{product.deployHeight}
                  </span>
                )}
              </div>
              <div className="row-gap" style={{ justifyContent: "space-between", marginTop: 4 }}>
                <code className="mono small" style={{ wordBreak: "break-all" }}>
                  {product.contractPath}
                </code>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void copyText("Contract Path", product.contractPath!)}
                >
                  <Copy size={12} />
                </button>
              </div>
            </div>
          )}
        </SpotlightCard>
      </div>

      {/* Integration Snippet Card */}
      <SpotlightCard className="card" glowColor="rgba(8,71,247,0.14)">
        <div className="card-header">
          <div className="card-title">
            <Code2 size={16} color="var(--brand-light)" />
            Developer Integration Code ({product.gnoPrimitive})
          </div>
          <div className="row-gap">
            {codeItems.length > 1 && (
              <AnimatedTabs
                items={codeItems}
                value={codeMode}
                onChange={(v) => setCodeMode(v as "gno" | "ts")}
                layoutId="product-detail-code-tab"
                variant="segmented"
              />
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void copyText(`${product.name} snippet`, displayedCode)}
            >
              <Copy size={12} /> Copy Code
            </button>
          </div>
        </div>
        <pre className="code-block">{displayedCode}</pre>
      </SpotlightCard>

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

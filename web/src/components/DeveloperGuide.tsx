import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Copy,
  ExternalLink,
  FileCode2,
  Globe,
  HelpCircle,
  KeyRound,
  Layers,
  Play,
  Rocket,
  RotateCcw,
  Search,
  ShieldCheck,
  Terminal,
  UserCheck,
  Wrench,
} from "lucide-react";
import {
  ABI_ENTRIES,
  ACTIVE_SIGNERS,
  CRYPTO_SPEC_DIAGRAM,
  DELIVERY_COMPARISON,
  DOCS_COPY,
  DOCS_SECTIONS,
  GITHUB_DOC_LINKS,
  LIVE_CONTRACTS,
  MIGRATION_CHECKLIST,
  MIGRATION_ROWS,
  ONCHAIN_ERROR_REF,
  QUICKSTART_STEPS,
  REGISTERED_FEEDS,
  SECURITY_CHECKLIST,
  WIRE_FORMAT_SAMPLE,
  buildIntegrationSnippets,
  pickText,
  type AbiRealmFilter,
  type CookbookTabId,
  type DocSectionMeta,
} from "../data/developerDocs";
import {
  DEVELOPER_TRACKS,
  FAQ_ITEMS,
  GLOSSARY_ITEMS,
  USER_TRACKS,
  WALKTHROUGH_UI_COPY,
  type WalkthroughAudience,
} from "../data/developerWalkthroughs";
import { copyToClipboard, truncateMiddle } from "../lib/format";
import { qRender } from "../lib/gnoRpc";
import { UI_COPY, type Locale } from "../lib/i18n";
import type { ActiveTab, NetworkConfig } from "../types/oracle";

interface DeveloperGuideProps {
  network: NetworkConfig;
  locale?: Locale;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
  onNavigateTab?: (tab: ActiveTab) => void;
}

interface EndpointTestResult {
  id: string;
  status: number;
  latencyMs: number;
  preview: string;
  ok: boolean;
}

type RenderRealmId = "oracle_v2" | "bolt_v2" | "demo_vault_v2" | "por" | "registry";

export function DeveloperGuide({
  network,
  locale = "en",
  onNotify,
  onNavigateTab,
}: DeveloperGuideProps) {
  const devCopy = UI_COPY[locale].dev;
  const t = DOCS_COPY[locale];

  const [activeSection, setActiveSection] = useState<DocSectionMeta["id"]>("walkthroughs");
  const [audience, setAudience] = useState<WalkthroughAudience>("user");
  const [selectedTrackId, setSelectedTrackId] = useState<string>(USER_TRACKS[0].id);
  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>({});
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [abiRealmFilter, setAbiRealmFilter] = useState<AbiRealmFilter>("all");
  const [abiSearch, setAbiSearch] = useState("");
  const [cookbookTab, setCookbookTab] = useState<CookbookTabId>("gnolang");
  const [namespace, setNamespace] = useState("g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x");
  const [keyName, setKeyName] = useState("astro_onyx");

  const [testingEndpoint, setTestingEndpoint] = useState<string | null>(null);
  const [endpointResult, setEndpointResult] = useState<EndpointTestResult | null>(null);
  const [errorSearch, setErrorSearch] = useState("");

  const [renderRealm, setRenderRealm] = useState<RenderRealmId>("oracle_v2");
  const [renderPath, setRenderPath] = useState("");
  const [renderOutput, setRenderOutput] = useState<string>("");
  const [renderErr, setRenderErr] = useState<string>("");
  const [loadingRender, setLoadingRender] = useState(false);

  const originBase =
    typeof window !== "undefined" ? window.location.origin : "https://www.astroteam.site";

  const sdkAggregatorUrl = network.aggregatorUrl.startsWith("/")
    ? `${originBase}${network.aggregatorUrl}`
    : network.aggregatorUrl.replace(/\/+$/, "");

  const boltApiBase = (network.boltUrl || "/api/bolt").startsWith("/")
    ? `${originBase}${network.boltUrl || "/api/bolt"}`
    : (network.boltUrl || `${originBase}/api/bolt`).replace(/\/+$/, "");

  const porApiBase = (network.porUrl || "/api/por").startsWith("/")
    ? `${originBase}${network.porUrl || "/api/por"}`
    : (network.porUrl || `${originBase}/api/por`).replace(/\/+$/, "");

  const rBase = "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle";
  const resolvedRealms: Record<RenderRealmId, string> = {
    oracle_v2: network.oracleRealm || `${rBase}/oracle_v2`,
    bolt_v2: network.boltRealm || `${rBase}/bolt_v2`,
    demo_vault_v2: network.vaultRealm || `${rBase}/demo_vault_v2`,
    por: network.porRealm || `${rBase}/por`,
    registry: network.registryRealm || `${rBase}/registry`,
  };

  const cookbookEntries = useMemo(
    () =>
      buildIntegrationSnippets({
        chainId: network.chainId,
        rpcUrl: network.rpcUrl,
        oracleRealm: network.oracleRealm,
        boltRealm: resolvedRealms.bolt_v2,
        vaultRealm: resolvedRealms.demo_vault_v2,
        porRealm: resolvedRealms.por,
        registryRealm: resolvedRealms.registry,
        aggregatorUrl: sdkAggregatorUrl,
        boltUrl: boltApiBase,
        porUrl: porApiBase,
        namespace: namespace.trim() || "g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x",
        keyName: keyName.trim() || "astro_onyx",
      }),
    [
      network.chainId,
      network.rpcUrl,
      network.oracleRealm,
      resolvedRealms.bolt_v2,
      resolvedRealms.demo_vault_v2,
      resolvedRealms.por,
      resolvedRealms.registry,
      sdkAggregatorUrl,
      boltApiBase,
      porApiBase,
      namespace,
      keyName,
    ]
  );

  const activeCookbook =
    cookbookEntries.find((c) => c.id === cookbookTab) ?? cookbookEntries[0];

  const filteredAbi = useMemo(() => {
    const q = abiSearch.trim().toLowerCase();
    return ABI_ENTRIES.filter((entry) => {
      if (abiRealmFilter !== "all" && entry.realm !== abiRealmFilter) return false;
      if (!q) return true;
      return (
        entry.name.toLowerCase().includes(q) ||
        entry.signature.toLowerCase().includes(q) ||
        entry.realm.toLowerCase().includes(q) ||
        entry.summary.en.toLowerCase().includes(q) ||
        entry.summary.vi.toLowerCase().includes(q)
      );
    });
  }, [abiRealmFilter, abiSearch]);

  const filteredErrors = useMemo(() => {
    const q = errorSearch.trim().toLowerCase();
    if (!q) return ONCHAIN_ERROR_REF;
    return ONCHAIN_ERROR_REF.filter(
      (item) =>
        item.code.toLowerCase().includes(q) ||
        item.realm.toLowerCase().includes(q) ||
        item.cause.en.toLowerCase().includes(q) ||
        item.cause.vi.toLowerCase().includes(q) ||
        item.fix.en.toLowerCase().includes(q) ||
        item.fix.vi.toLowerCase().includes(q)
    );
  }, [errorSearch]);

  const apiEndpoints = [
    {
      id: "pull-health",
      group: "Pull-API",
      method: "GET",
      url: `${sdkAggregatorUrl}/health`,
      note:
        locale === "vi"
          ? "Trạng thái Pull-API, realm oracle_v2, threshold & danh sách signer (cache 15s)"
          : "Pull status, oracle_v2 realm, threshold & signer counts (s-maxage=15)",
      testKind: "get" as const,
    },
    {
      id: "pull-prices",
      group: "Pull-API",
      method: "GET",
      url: `${sdkAggregatorUrl}/v1/prices`,
      note:
        locale === "vi"
          ? "Toàn bộ 5 bundle chữ ký M-of-N (?fresh=1 bỏ qua cache 4s; giới hạn 3000ms/IP)"
          : "All 5 signed M-of-N bundles (?fresh=1 bypasses 4s cache; 3000ms/IP X-Astro-Fresh cooldown)",
      testKind: "get" as const,
    },
    {
      id: "pull-rpc",
      group: "Pull-API",
      method: "POST",
      url: `${sdkAggregatorUrl}/v1/rpc`,
      note:
        locale === "vi"
          ? "Proxy JSON-RPC chỉ cho phép status, health, abci_query, block (chặn method khác với 403)"
          : "Hardened JSON-RPC proxy whitelisting status, health, abci_query, block (403 otherwise)",
      testKind: "post-rpc" as const,
    },
    {
      id: "bolt-health",
      group: "Bolt",
      method: "GET",
      url: `${boltApiBase}/health`,
      note:
        locale === "vi"
          ? "Trạng thái stream Bolt v2, chu kỳ ms & số thuê bao WS"
          : "Bolt v2 realm status, interval_ms & active subscriber metrics",
      testKind: "get" as const,
    },
    {
      id: "bolt-ticks-at",
      group: "Bolt",
      method: "GET",
      url: `${boltApiBase}/v1/ticks/at?feed=BTC%2FUSD&after_ts=${Math.floor(Date.now() / 1000) - 30}`,
      note:
        locale === "vi"
          ? "Truy vấn tick nhân quả đầu tiên có timestamp > after_ts cho SettleOrder"
          : "Causal Bolt tick lookup (tick.timestamp > after_ts) for bolt_v2.SettleOrder",
      testKind: "get" as const,
    },
    {
      id: "bolt-ws",
      group: "Bolt",
      method: "WS",
      url: "wss://bolt.astroteam.site/v1/bolt/ws?feeds=BTC/USD,ETH/USD",
      note:
        locale === "vi"
          ? "Stream WebSocket RFC 6455 24/7 (tối đa 256 kết nối tổng / 16 mỗi IP -> 429)"
          : "24/7 RFC 6455 WebSocket stream (max 256 subscribers total / 16 per IP -> 429)",
      testKind: "none" as const,
    },
    {
      id: "bolt-obs",
      group: "Bolt",
      method: "POST",
      url: "https://bolt.astroteam.site/v1/bolt/observations",
      note:
        locale === "vi"
          ? "Cổng nộp chữ ký cho validator độc lập (Bearer token, body tối đa 64 KiB)"
          : "Federated signer ingestion endpoint (Authorization: Bearer <token>, 64 KiB cap)",
      testKind: "none" as const,
    },
    {
      id: "por-health",
      group: "PoR",
      method: "GET",
      url: `${porApiBase}/health`,
      note:
        locale === "vi"
          ? "Kiểm tra API Proof of Reserve (chế độ mô phỏng demo simulated: true)"
          : "Proof of Reserve API health (hosted endpoint serves simulated: true demo presets)",
      testKind: "get" as const,
    },
  ];

  const handleCopy = async (label: string, val: string) => {
    const ok = await copyToClipboard(val);
    onNotify(ok ? "info" : "error", ok ? `Copied ${label}` : "Copy failed");
  };

  const scrollToSection = (id: DocSectionMeta["id"]) => {
    setActiveSection(id);
    const el = document.getElementById(`doc-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const testApiEndpoint = async (
    id: string,
    url: string,
    kind: "get" | "post-rpc"
  ) => {
    setTestingEndpoint(id);
    const started = performance.now();
    try {
      const resp =
        kind === "post-rpc"
          ? await fetch(url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "status", params: {} }),
            })
          : await fetch(url);
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      const text = await resp.text();
      let formatted = text;
      try {
        formatted = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // keep plain text
      }
      setEndpointResult({
        id,
        status: resp.status,
        latencyMs,
        ok: resp.ok,
        preview: formatted.length > 900 ? `${formatted.slice(0, 900)}\n... (truncated)` : formatted,
      });
    } catch (err) {
      setEndpointResult({
        id,
        status: 0,
        latencyMs: Math.max(1, Math.round(performance.now() - started)),
        ok: false,
        preview: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTestingEndpoint(null);
    }
  };

  const fetchRender = async (argPath: string, realmOverride?: RenderRealmId) => {
    const targetId = realmOverride ?? renderRealm;
    setLoadingRender(true);
    setRenderErr("");
    try {
      const txt = await qRender(network, resolvedRealms[targetId], argPath);
      setRenderOutput(txt);
    } catch (err) {
      setRenderOutput("");
      setRenderErr(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingRender(false);
    }
  };

  const currentTracks = audience === "user" ? USER_TRACKS : DEVELOPER_TRACKS;
  const activeTrack =
    currentTracks.find((tr) => tr.id === selectedTrackId) ?? currentTracks[0];
  const activeTrackIdx = currentTracks.findIndex((tr) => tr.id === activeTrack.id);
  const completedCount = activeTrack.steps.filter(
    (s) => !!completedSteps[`${activeTrack.id}:${s.stepNumber}`]
  ).length;
  const prevTrack = activeTrackIdx > 0 ? currentTracks[activeTrackIdx - 1] : null;
  const nextTrack =
    activeTrackIdx < currentTracks.length - 1 ? currentTracks[activeTrackIdx + 1] : null;

  const switchAudience = (nextAudience: WalkthroughAudience) => {
    setAudience(nextAudience);
    setSelectedTrackId(
      nextAudience === "user" ? USER_TRACKS[0].id : DEVELOPER_TRACKS[0].id
    );
  };

  const toggleWalkthroughStep = (trackId: string, stepNumber: number) => {
    const key = `${trackId}:${stepNumber}`;
    setCompletedSteps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const resetTrackSteps = (trackId: string) => {
    setCompletedSteps((prev) => {
      const next: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(`${trackId}:`)) next[k] = v;
      }
      return next;
    });
  };

  const quickRenderPaths =
    renderRealm === "oracle_v2"
      ? ["", "signers", "feed/GNOT/USD", "feed/BTC/USD"]
      : [""];

  return (
    <div className="landing-stack" style={{ gap: 18 }}>
      {/* Hero Header */}
      <div className="hero-bar" style={{ marginBottom: 0 }}>
        <div>
          <div className="hero-eyebrow">{devCopy.eyebrow}</div>
          <h1 className="hero-title">{devCopy.title}</h1>
          <div className="hero-sub">{devCopy.sub}</div>
        </div>
        <div className="row-gap">
          {network.faucetUrl && (
            <a href={network.faucetUrl} target="_blank" rel="noreferrer" className="btn btn-sm">
              {devCopy.faucet} <ExternalLink size={12} />
            </a>
          )}
          {network.gnowebUrl && (
            <a
              href={`${network.gnowebUrl}/${network.oracleRealm.replace("gno.land/", "")}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-sm btn-primary"
            >
              {devCopy.openGnoweb} <ExternalLink size={12} />
            </a>
          )}
        </div>
      </div>

      {/* GitHub Deep-Dive Markdown Reference Strip */}
      <div className="docs-github-strip">
        <span className="muted small" style={{ fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6 }}>
          <BookOpen size={14} color="var(--brand-light)" />
          {t.githubRefs}:
        </span>
        {GITHUB_DOC_LINKS.map((doc) => (
          <a
            key={doc.label}
            href={doc.href}
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm mono"
            style={{ fontSize: 11.5 }}
          >
            {doc.label} <ExternalLink size={11} />
          </a>
        ))}
      </div>

      {/* 2-Column Docs Layout */}
      <div className="docs-layout">
        {/* Sticky Left TOC */}
        <aside className="docs-toc">
          <div className="card" style={{ padding: 14 }}>
            <div className="small muted" style={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 8 }}>
              {t.quickNavTitle}
            </div>
            <nav className="docs-toc-list" aria-label="Documentation sections">
              {DOCS_SECTIONS.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  className={`docs-toc-btn ${activeSection === sec.id ? "active" : ""}`}
                  onClick={() => scrollToSection(sec.id)}
                >
                  <span>{pickText(sec.label, locale)}</span>
                </button>
              ))}
            </nav>
          </div>

          <div className="card" style={{ padding: 14 }}>
            <div className="small muted" style={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 10 }}>
              {t.specsTitle}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }} className="small">
              <div className="row-gap" style={{ justifyContent: "space-between" }}>
                <span className="muted">Chain ID</span>
                <span className="badge badge-ok mono">{network.chainId}</span>
              </div>
              <div className="row-gap" style={{ justifyContent: "space-between" }}>
                <span className="muted">Quorum</span>
                <span className="mono" style={{ fontWeight: 600 }}>3 / 4 Ed25519</span>
              </div>
              <div className="row-gap" style={{ justifyContent: "space-between" }}>
                <span className="muted">Contracts</span>
                <span className="badge badge-info mono">8 / 8 Live</span>
              </div>
              <div className="row-gap" style={{ justifyContent: "space-between" }}>
                <span className="muted">TS SDK</span>
                <span className="mono">@astrooracle/sdk v0.2.0</span>
              </div>
              <div className="row-gap" style={{ justifyContent: "space-between" }}>
                <span className="muted">Spec Tag</span>
                <span className="mono">ASTRO_ORACLE_V1</span>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Docs Content Column */}
        <div className="docs-main">
          {/* 0. Interactive Step-by-Step Walkthroughs (Users & Developers) */}
          <section id="doc-walkthroughs" className="card docs-section">
            <div className="card-header">
              <div>
                <div className="hero-eyebrow" style={{ marginBottom: 6 }}>
                  {pickText(WALKTHROUGH_UI_COPY.sectionEyebrow, locale)}
                </div>
                <div className="card-title">
                  <Rocket size={17} color="var(--brand-light)" />
                  {pickText(WALKTHROUGH_UI_COPY.sectionTitle, locale)}
                </div>
                <div className="muted small" style={{ marginTop: 4, maxWidth: 740, lineHeight: 1.55 }}>
                  {pickText(WALKTHROUGH_UI_COPY.sectionLead, locale)}
                </div>
              </div>
              <div className="row-gap">
                <span className="badge badge-info mono">
                  {pickText(WALKTHROUGH_UI_COPY.progressLabel, locale)}: {completedCount}/{activeTrack.steps.length}
                </span>
                {completedCount > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => resetTrackSteps(activeTrack.id)}
                  >
                    <RotateCcw size={12} />
                    {pickText(WALKTHROUGH_UI_COPY.resetProgress, locale)}
                  </button>
                )}
              </div>
            </div>

            {/* Audience Selector */}
            <div className="docs-audience-bar" role="tablist" aria-label="Guide audience">
              <button
                type="button"
                role="tab"
                aria-selected={audience === "user"}
                className={`docs-audience-btn ${audience === "user" ? "active" : ""}`}
                onClick={() => switchAudience("user")}
              >
                <span className="docs-audience-icon">
                  <UserCheck size={17} />
                </span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    {pickText(WALKTHROUGH_UI_COPY.audienceUserLabel, locale)}
                  </div>
                  <div className="muted small" style={{ marginTop: 3, lineHeight: 1.45 }}>
                    {pickText(WALKTHROUGH_UI_COPY.audienceUserHint, locale)}
                  </div>
                </div>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={audience === "developer"}
                className={`docs-audience-btn ${audience === "developer" ? "active" : ""}`}
                onClick={() => switchAudience("developer")}
              >
                <span className="docs-audience-icon">
                  <Wrench size={17} />
                </span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    {pickText(WALKTHROUGH_UI_COPY.audienceDevLabel, locale)}
                  </div>
                  <div className="muted small" style={{ marginTop: 3, lineHeight: 1.45 }}>
                    {pickText(WALKTHROUGH_UI_COPY.audienceDevHint, locale)}
                  </div>
                </div>
              </button>
            </div>

            {/* Track Pills */}
            <div className="docs-track-grid">
              {currentTracks.map((tr) => {
                const doneInTrack = tr.steps.filter(
                  (s) => !!completedSteps[`${tr.id}:${s.stepNumber}`]
                ).length;
                return (
                  <button
                    key={tr.id}
                    type="button"
                    className={`docs-track-pill ${activeTrack.id === tr.id ? "active" : ""}`}
                    onClick={() => setSelectedTrackId(tr.id)}
                  >
                    <span className="docs-track-badge">{pickText(tr.badge, locale)}</span>
                    <span>{pickText(tr.title, locale)}</span>
                    {doneInTrack === tr.steps.length && (
                      <CheckCircle2 size={14} color="var(--emerald)" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Active Track Summary */}
            <div className="docs-walk-header">
              <div style={{ flex: "1 1 420px" }}>
                <div style={{ fontSize: 16, fontWeight: 700 }}>
                  {pickText(activeTrack.title, locale)}
                </div>
                <div className="muted small" style={{ marginTop: 4, lineHeight: 1.55 }}>
                  {pickText(activeTrack.subtitle, locale)}
                </div>
                <div className="docs-walk-meta">
                  <span>
                    <strong>{pickText(WALKTHROUGH_UI_COPY.durationLabel, locale)}</strong>{" "}
                    {pickText(activeTrack.duration, locale)}
                  </span>
                  <span>
                    <strong>{pickText(WALKTHROUGH_UI_COPY.prerequisitesLabel, locale)}</strong>{" "}
                    {pickText(activeTrack.prerequisites, locale)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  if (activeTrack.targetTab === "developers") {
                    scrollToSection(activeTrack.id === "dev-gnolang" ? "contracts" : "api");
                  } else {
                    onNavigateTab?.(activeTrack.targetTab);
                  }
                }}
              >
                {pickText(activeTrack.targetTabLabel, locale)}
                <ArrowRight size={13} />
              </button>
            </div>

            {/* Step Cards */}
            <div className="docs-walk-list">
              {activeTrack.steps.map((step) => {
                const isDone = !!completedSteps[`${activeTrack.id}:${step.stepNumber}`];
                return (
                  <div
                    key={`${activeTrack.id}-${step.stepNumber}`}
                    className={`docs-walk-step ${isDone ? "done" : ""}`}
                  >
                    <div className="docs-walk-step-top">
                      <div className="row-gap" style={{ gap: 10 }}>
                        <span className="docs-step-num">
                          {String(step.stepNumber).padStart(2, "0")}
                        </span>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14.5 }}>
                            {pickText(step.title, locale)}
                          </div>
                          <div className="muted small" style={{ marginTop: 2, lineHeight: 1.5 }}>
                            {pickText(step.summary, locale)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className={`docs-walk-check ${isDone ? "checked" : ""}`}
                        onClick={() => toggleWalkthroughStep(activeTrack.id, step.stepNumber)}
                      >
                        <Check size={13} />
                        <span>
                          {isDone
                            ? pickText(WALKTHROUGH_UI_COPY.completedBadge, locale)
                            : pickText(WALKTHROUGH_UI_COPY.markDone, locale)}
                        </span>
                      </button>
                    </div>

                    <ul className="docs-walk-bullets">
                      {step.bullets[locale].map((b, bIdx) => (
                        <li key={bIdx}>{b}</li>
                      ))}
                    </ul>

                    {step.code && (
                      <div style={{ marginBottom: 12 }}>
                        <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                          <span className="small muted mono">
                            {step.codeLabel ? pickText(step.codeLabel, locale) : step.codeLanguage || "bash"}
                          </span>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() =>
                              handleCopy(
                                step.codeLabel ? pickText(step.codeLabel, locale) : "command",
                                step.code || ""
                              )
                            }
                          >
                            <Copy size={12} />
                            Copy
                          </button>
                        </div>
                        <pre className="code-block" style={{ margin: 0 }}>{step.code}</pre>
                      </div>
                    )}

                    <div className="docs-walk-expected">
                      <strong>{pickText(WALKTHROUGH_UI_COPY.expectedLabel, locale)}</strong>{" "}
                      {pickText(step.expectedOutcome, locale)}
                    </div>

                    {step.tip && (
                      <div className="docs-walk-tip">
                        <strong>{pickText(WALKTHROUGH_UI_COPY.tipLabel, locale)}</strong>{" "}
                        {pickText(step.tip, locale)}
                      </div>
                    )}

                    {step.ctaTab && onNavigateTab && (
                      <div style={{ marginTop: 10 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onNavigateTab(step.ctaTab!)}
                        >
                          {step.ctaLabel
                            ? pickText(step.ctaLabel, locale)
                            : pickText(WALKTHROUGH_UI_COPY.openProductBtn, locale)}
                          <ArrowRight size={12} />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Prev / Next Track Controls */}
            <div className="docs-walk-actions">
              <button
                type="button"
                className="btn btn-sm"
                disabled={!prevTrack}
                onClick={() => prevTrack && setSelectedTrackId(prevTrack.id)}
              >
                <ArrowLeft size={13} />
                {prevTrack
                  ? `${pickText(WALKTHROUGH_UI_COPY.prevTrack, locale)}: ${pickText(prevTrack.badge, locale)}`
                  : pickText(WALKTHROUGH_UI_COPY.prevTrack, locale)}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={!nextTrack}
                onClick={() => nextTrack && setSelectedTrackId(nextTrack.id)}
              >
                {nextTrack
                  ? `${pickText(WALKTHROUGH_UI_COPY.nextTrack, locale)}: ${pickText(nextTrack.badge, locale)}`
                  : pickText(WALKTHROUGH_UI_COPY.nextTrack, locale)}
                <ArrowRight size={13} />
              </button>
            </div>
          </section>

          {/* 1. Quickstart Guide & Delivery Comparison */}
          <section id="doc-quickstart" className="card docs-section">
            <div className="card-header">
              <div>
                <div className="card-title">
                  <Rocket size={16} color="var(--brand-light)" />
                  {t.quickstartTitle}
                </div>
                <div className="muted small" style={{ marginTop: 4 }}>
                  {t.quickstartSub}
                </div>
              </div>
              <span className="badge badge-ok mono">~8 min</span>
            </div>

            <div className="docs-step-grid" style={{ marginBottom: 18 }}>
              {QUICKSTART_STEPS.map((st) => (
                <div key={st.step} className="docs-step-card">
                  <div className="row-gap" style={{ justifyContent: "space-between" }}>
                    <div className="row-gap" style={{ gap: 8 }}>
                      <span className="badge badge-brand mono">STEP {st.step}</span>
                      <span style={{ fontWeight: 700, fontSize: 14 }}>
                        {pickText(st.title, locale)}
                      </span>
                    </div>
                    <span className="muted mono small">{st.duration}</span>
                  </div>
                  <p className="muted small" style={{ margin: 0, lineHeight: 1.5 }}>
                    {pickText(st.detail, locale)}
                  </p>
                  <div className="row-gap" style={{ justifyContent: "space-between", gap: 8, marginTop: "auto" }}>
                    <code className="codebox" style={{ flex: 1, padding: "7px 10px", fontSize: 11.5 }}>
                      {st.command}
                    </code>
                    <button
                      type="button"
                      className="btn btn-sm"
                      title="Copy command"
                      onClick={() => void handleCopy(`Step ${st.step}`, st.command)}
                    >
                      <Copy size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="small" style={{ fontWeight: 700, marginBottom: 8 }}>
              {t.comparisonTitle}
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>Latency</th>
                    <th>Gas &amp; Storage</th>
                    <th>Entrypoint</th>
                    <th>Best For</th>
                  </tr>
                </thead>
                <tbody>
                  {DELIVERY_COMPARISON.map((row) => (
                    <tr key={row.model}>
                      <td style={{ fontWeight: 600 }}>{row.model}</td>
                      <td className="mono small">{row.latency}</td>
                      <td className="small muted">{pickText(row.gasModel, locale)}</td>
                      <td className="mono small" style={{ color: "var(--brand-light)" }}>
                        {row.entrypoint}
                      </td>
                      <td className="small">{pickText(row.bestFor, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 2. Contracts & ABI Reference */}
          <section id="doc-contracts" className="card docs-section">
            <div className="card-header">
              <div>
                <div className="card-title">
                  <Layers size={16} color="var(--cyan)" />
                  {t.contractsTitle}
                </div>
                <div className="muted small" style={{ marginTop: 4 }}>
                  {t.contractsSub}
                </div>
              </div>
              <span className="badge badge-ok mono">
                {LIVE_CONTRACTS.length} / {LIVE_CONTRACTS.length} Live
              </span>
            </div>

            <div className="table-wrap" style={{ marginBottom: 20 }}>
              <table>
                <thead>
                  <tr>
                    <th>Module</th>
                    <th>Import / Realm Path</th>
                    <th>Addpkg / Enabled</th>
                    <th>Gas</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {LIVE_CONTRACTS.map((c) => (
                    <tr key={c.path}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{c.name}</div>
                        <div className="muted small">{pickText(c.role, locale)}</div>
                      </td>
                      <td className="mono small" style={{ color: "var(--brand-light)", wordBreak: "break-all" }}>
                        {c.path}
                        {c.txHash && (
                          <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
                            TX: {truncateMiddle(c.txHash, 12, 8)}
                          </div>
                        )}
                      </td>
                      <td className="mono small">
                        #{c.height}
                        <div className="muted" style={{ fontSize: 11 }}>
                          en: #{c.enabledHeight}
                        </div>
                      </td>
                      <td className="mono small muted">{c.gas}</td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <div className="row-gap" style={{ justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            title="Copy package path"
                            onClick={() => void handleCopy(c.name, c.path)}
                          >
                            <Copy size={12} />
                          </button>
                          {c.txHash && (
                            <button
                              type="button"
                              className="btn btn-sm mono"
                              title="Copy deploy TX hash"
                              onClick={() => void handleCopy("TX hash", c.txHash!)}
                            >
                              TX
                            </button>
                          )}
                          {network.gnowebUrl && (
                            <a
                              href={`${network.gnowebUrl}/${c.path.replace("gno.land/", "")}`}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-sm"
                              title="Open on GnoWeb"
                            >
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="docs-search-row">
              <div className="card-title" style={{ fontSize: 14 }}>
                <FileCode2 size={15} color="var(--brand-light)" />
                {t.abiTitle}
              </div>
              <div className="row-gap" style={{ flexWrap: "wrap" }}>
                {(["all", "oracle_v2", "bolt_v2", "demo_vault_v2", "por", "registry"] as AbiRealmFilter[]).map(
                  (rf) => (
                    <button
                      key={rf}
                      type="button"
                      className={`btn btn-sm mono ${abiRealmFilter === rf ? "btn-primary" : ""}`}
                      onClick={() => setAbiRealmFilter(rf)}
                    >
                      {rf === "all" ? "All" : rf}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="row-gap" style={{ marginBottom: 12 }}>
              <Search size={14} color="var(--text-muted)" />
              <input
                className="input mono"
                style={{ flex: 1 }}
                placeholder={t.abiSearchPlaceholder}
                value={abiSearch}
                onChange={(e) => setAbiSearch(e.target.value)}
              />
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Realm</th>
                    <th>Function &amp; Signature</th>
                    <th>Returns / Role</th>
                    <th>Description</th>
                    <th style={{ textAlign: "right" }}>Copy</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAbi.map((fn) => (
                    <tr key={`${fn.realm}-${fn.name}`}>
                      <td>
                        <span className="badge badge-info mono">{fn.realm}</span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }} className="mono small">
                          {fn.name}
                        </div>
                        <div className="muted mono" style={{ fontSize: 11, wordBreak: "break-all" }}>
                          {fn.signature}
                        </div>
                      </td>
                      <td className="small">
                        <span
                          className={`badge mono ${
                            fn.access === "Admin"
                              ? "badge-warn"
                              : fn.access === "Query"
                              ? "badge-ok"
                              : "badge-cyan"
                          }`}
                        >
                          {fn.access}
                        </span>
                        <div className="muted mono" style={{ fontSize: 11, marginTop: 3 }}>
                          {fn.returns}
                        </div>
                      </td>
                      <td className="small muted">{pickText(fn.summary, locale)}</td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          title="Copy signature"
                          onClick={() => void handleCopy(fn.name, fn.signature)}
                        >
                          <Copy size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filteredAbi.length === 0 && (
                    <tr>
                      <td colSpan={5} className="muted small" style={{ textAlign: "center", padding: 18 }}>
                        No matching contract entrypoints.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* 3. Integration Cookbook (8 Copy-Ready Tabs) */}
          <section id="doc-guides" className="card docs-section">
            <div className="card-header">
              <div>
                <div className="card-title">
                  <Code2 size={16} color="var(--brand-light)" />
                  {t.guidesTitle}
                </div>
                <div className="muted small" style={{ marginTop: 4 }}>
                  {t.guidesSub}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => void handleCopy(activeCookbook.tabLabel, activeCookbook.code)}
              >
                <Copy size={12} /> Copy
              </button>
            </div>

            <div className="docs-tabs-wrap" style={{ marginBottom: 14 }}>
              {cookbookEntries.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={`btn btn-sm ${cookbookTab === entry.id ? "btn-primary" : ""}`}
                  onClick={() => setCookbookTab(entry.id)}
                >
                  {entry.tabLabel}
                </button>
              ))}
            </div>

            <div style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 4 }}>
                {pickText(activeCookbook.title, locale)}
              </div>
              <div className="muted small" style={{ marginBottom: 10 }}>
                {pickText(activeCookbook.description, locale)}
              </div>
              <div className="docs-callout">
                <CheckCircle2 size={15} color="var(--brand-light)" style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {activeCookbook.notes.map((n, idx) => (
                    <span key={idx}>{pickText(n, locale)}</span>
                  ))}
                </div>
              </div>
            </div>

            {cookbookTab === "deploy" && (
              <div className="grid-2" style={{ gap: 10, marginBottom: 12 }}>
                <div className="field">
                  <label>Namespace (g1...)</label>
                  <input
                    className="input mono"
                    value={namespace}
                    onChange={(e) => setNamespace(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>gnokey Name</label>
                  <input
                    className="input mono"
                    value={keyName}
                    onChange={(e) => setKeyName(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div className="codebox codebox-pre">{activeCookbook.code}</div>
          </section>

          {/* 4. Interactive REST / SSE / WS API Reference */}
          <section id="doc-api" className="card docs-section">
            <div className="card-header">
              <div>
                <div className="card-title">
                  <Globe size={16} color="var(--cyan)" />
                  {t.apiTitle}
                </div>
                <div className="muted small" style={{ marginTop: 4 }}>
                  {t.apiSub}
                </div>
              </div>
              <span className="badge badge-cyan mono">CORS *</span>
            </div>

            <div className="table-wrap" style={{ marginBottom: 12 }}>
              <table>
                <thead>
                  <tr>
                    <th>Service</th>
                    <th>Method</th>
                    <th>Endpoint &amp; Rate Limits / Caching</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {apiEndpoints.map((ep) => (
                    <tr key={ep.id}>
                      <td>
                        <span className="badge badge-info mono">{ep.group}</span>
                      </td>
                      <td>
                        <span className="badge badge-brand mono">{ep.method}</span>
                      </td>
                      <td>
                        <div className="mono small" style={{ color: "var(--brand-light)", wordBreak: "break-all" }}>
                          {ep.url}
                        </div>
                        <div className="muted small">{ep.note}</div>
                      </td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <div className="row-gap" style={{ justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            title="Copy endpoint URL"
                            onClick={() => void handleCopy(ep.id, ep.url)}
                          >
                            <Copy size={12} />
                          </button>
                          {ep.testKind !== "none" && (
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={testingEndpoint === ep.id}
                              onClick={() =>
                                void testApiEndpoint(
                                  ep.id,
                                  ep.url,
                                  ep.testKind === "post-rpc" ? "post-rpc" : "get"
                                )
                              }
                            >
                              <Play size={11} /> {testingEndpoint === ep.id ? "..." : "Test"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {endpointResult && (
              <div>
                <div className="row-gap" style={{ marginBottom: 6 }}>
                  <span className={`badge mono ${endpointResult.ok ? "badge-ok" : "badge-err"}`}>
                    HTTP {endpointResult.status}
                  </span>
                  <span className="mono small muted">
                    {endpointResult.id} · {endpointResult.latencyMs} ms
                  </span>
                </div>
                <div className="codebox codebox-pre" style={{ minHeight: 110 }}>
                  {endpointResult.preview}
                </div>
              </div>
            )}
          </section>

          {/* 5. Cryptographic Payload, Active Quorum & Feed Bounds */}
          <section id="doc-crypto" className="card docs-section">
            <div className="card-header">
              <div>
                <div className="card-title">
                  <KeyRound size={16} color="var(--brand-light)" />
                  {t.cryptoTitle}
                </div>
                <div className="muted small" style={{ marginTop: 4 }}>
                  {t.cryptoSub}
                </div>
              </div>
              <span className="badge badge-ok mono">Ed25519 + SHA-256</span>
            </div>

            <div className="docs-callout docs-callout-warn" style={{ marginBottom: 14 }}>
              <AlertTriangle size={16} color="var(--amber)" style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                {locale === "vi"
                  ? "Tách biệt Domain: Chữ ký gắn liền với (chainID, realmPath, feedID). Chữ ký tạo cho realm v1 sẽ bị từ chối trên oracle_v2."
                  : "Domain Isolation: Every signature binds to (chainID, realmPath, feedID). Signatures generated for v1 are cryptographically rejected on oracle_v2."}
              </span>
            </div>

            <div className="grid-2" style={{ marginBottom: 18 }}>
              <div>
                <div className="small muted" style={{ fontWeight: 600, marginBottom: 6 }}>
                  Canonical Binary Payload Layout
                </div>
                <div className="codebox codebox-pre">{CRYPTO_SPEC_DIAGRAM}</div>
              </div>
              <div>
                <div className="small muted" style={{ fontWeight: 600, marginBottom: 6 }}>
                  MsgCall Packed Wire Format &amp; Time-Scaled Breaker Formula
                </div>
                <div className="codebox codebox-pre" style={{ marginBottom: 10 }}>
                  {WIRE_FORMAT_SAMPLE}
                </div>
                <div className="codebox" style={{ fontSize: 12 }}>
                  {"effectiveMaxDevBps = min(baseMaxDevBps + floor((now - latestTs) / 3600) * stepBpsPerHr, min(ceilingBps, 5000))"}
                </div>
              </div>
            </div>

            <div className="small" style={{ fontWeight: 700, marginBottom: 8 }}>
              {t.signersTitle}
            </div>
            <div className="table-wrap" style={{ marginBottom: 18 }}>
              <table>
                <thead>
                  <tr>
                    <th>Label</th>
                    <th>Ed25519 Public Key (Hex)</th>
                    <th>Role</th>
                    <th>Added</th>
                    <th style={{ textAlign: "right" }}>Copy</th>
                  </tr>
                </thead>
                <tbody>
                  {ACTIVE_SIGNERS.map((s) => (
                    <tr key={s.pubKeyHex}>
                      <td style={{ fontWeight: 600 }}>{s.label}</td>
                      <td className="mono small" style={{ color: "var(--brand-light)", wordBreak: "break-all" }}>
                        {s.pubKeyHex}
                      </td>
                      <td className="small muted">{pickText(s.role, locale)}</td>
                      <td className="mono small">{s.height}</td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void handleCopy(s.label, s.pubKeyHex)}
                        >
                          <Copy size={12} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="small" style={{ fontWeight: 700, marginBottom: 8 }}>
              {t.feedsTitle}
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Feed ID</th>
                    <th>Decimals</th>
                    <th>Base Dev</th>
                    <th>Ceiling Dev</th>
                    <th>Step / Hr</th>
                    <th>Heartbeat</th>
                    <th>Max Age / Skew / Spread</th>
                    <th>History Cap</th>
                  </tr>
                </thead>
                <tbody>
                  {REGISTERED_FEEDS.map((f) => (
                    <tr key={f.feedId}>
                      <td style={{ fontWeight: 700 }} className="mono">{f.feedId}</td>
                      <td className="mono">{f.decimals}</td>
                      <td className="mono">{f.baseMaxDevBps} bps</td>
                      <td className="mono">{f.ceilingBps} bps</td>
                      <td className="mono">+{f.stepBpsPerHr} bps</td>
                      <td className="mono">{f.heartbeatSec}s</td>
                      <td className="mono small">{f.maxAgeSec}s / {f.skewSec}s / {f.spreadSec}s</td>
                      <td className="mono">{f.historyCap} rounds</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 6. Migration v1 -> v2 */}
          <section id="doc-migration" className="card docs-section">
            <div className="card-header">
              <div>
                <div className="card-title">
                  <ArrowRightLeft size={16} color="var(--cyan)" />
                  {t.migrationTitle}
                </div>
                <div className="muted small" style={{ marginTop: 4 }}>
                  {t.migrationSub}
                </div>
              </div>
              <span className="badge badge-info mono">v1 -&gt; v2</span>
            </div>

            <div className="table-wrap" style={{ marginBottom: 16 }}>
              <table>
                <thead>
                  <tr>
                    <th>Component / Interface</th>
                    <th>Legacy v1</th>
                    <th>Hardened v2</th>
                    <th>Impact &amp; Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {MIGRATION_ROWS.map((m) => (
                    <tr key={m.area}>
                      <td style={{ fontWeight: 600 }}>{m.area}</td>
                      <td className="mono small muted">{m.v1}</td>
                      <td className="mono small" style={{ color: "var(--emerald)" }}>
                        {m.v2}
                      </td>
                      <td className="small muted">{pickText(m.note, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="small" style={{ fontWeight: 700, marginBottom: 8 }}>
              {t.migrationChecklistTitle}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {MIGRATION_CHECKLIST.map((item, idx) => (
                <div key={idx} className="docs-callout">
                  <span className="badge badge-brand mono">0{idx + 1}</span>
                  <span>{pickText(item, locale)}</span>
                </div>
              ))}
            </div>
          </section>

          {/* 7. Searchable Error Reference & Security Checklist */}
          <section id="doc-errors" className="card docs-section">
            <div className="card-header">
              <div>
                <div className="card-title">
                  <AlertTriangle size={16} color="var(--amber)" />
                  {t.errorsTitle}
                </div>
                <div className="muted small" style={{ marginTop: 4 }}>
                  {t.errorsSub}
                </div>
              </div>
              <span className="badge badge-warn mono">{filteredErrors.length} entries</span>
            </div>

            <div className="row-gap" style={{ marginBottom: 12 }}>
              <Search size={14} color="var(--text-muted)" />
              <input
                className="input mono"
                style={{ flex: 1 }}
                placeholder={t.errorSearchPlaceholder}
                value={errorSearch}
                onChange={(e) => setErrorSearch(e.target.value)}
              />
            </div>

            <div className="table-wrap" style={{ marginBottom: 18 }}>
              <table>
                <thead>
                  <tr>
                    <th>Error / Panic</th>
                    <th>Realm</th>
                    <th>Cause</th>
                    <th>Resolution</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredErrors.map((item) => (
                    <tr key={item.code}>
                      <td className="mono small" style={{ color: "var(--brand-light)", fontWeight: 600 }}>
                        {item.code}
                      </td>
                      <td>
                        <span className="badge badge-ok mono">{item.realm}</span>
                      </td>
                      <td className="small">{pickText(item.cause, locale)}</td>
                      <td className="small muted">{pickText(item.fix, locale)}</td>
                    </tr>
                  ))}
                  {filteredErrors.length === 0 && (
                    <tr>
                      <td colSpan={4} className="muted small" style={{ textAlign: "center", padding: 18 }}>
                        No matching error codes.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="card-title" style={{ fontSize: 14, marginBottom: 10 }}>
              <ShieldCheck size={15} color="var(--emerald)" />
              {t.securityTitle}
            </div>
            <div className="docs-checklist">
              {SECURITY_CHECKLIST.map((item, idx) => (
                <div key={idx} className="docs-step-card">
                  <div className="row-gap" style={{ gap: 8 }}>
                    <CheckCircle2 size={14} color="var(--emerald)" style={{ flexShrink: 0 }} />
                    <span style={{ fontWeight: 600, fontSize: 13.5 }}>
                      {pickText(item.title, locale)}
                    </span>
                  </div>
                  <p className="muted small" style={{ margin: 0, lineHeight: 1.5 }}>
                    {pickText(item.detail, locale)}
                  </p>
                </div>
              ))}
            </div>
          </section>

          {/* 7b. Plain-Language Glossary & FAQ */}
          <section id="doc-faq" className="card docs-section">
            <div className="card-header">
              <div>
                <div className="hero-eyebrow" style={{ marginBottom: 6 }}>
                  {pickText(WALKTHROUGH_UI_COPY.glossaryEyebrow, locale)}
                </div>
                <div className="card-title">
                  <HelpCircle size={17} color="var(--cyan)" />
                  {pickText(WALKTHROUGH_UI_COPY.glossaryTitle, locale)}
                </div>
                <div className="muted small" style={{ marginTop: 4, maxWidth: 740, lineHeight: 1.55 }}>
                  {pickText(WALKTHROUGH_UI_COPY.glossaryLead, locale)}
                </div>
              </div>
            </div>

            <div className="docs-glossary-grid">
              {GLOSSARY_ITEMS.map((item) => (
                <div key={item.term} className="docs-glossary-card">
                  <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>{item.term}</span>
                    <span className="badge badge-info">{pickText(item.plainLabel, locale)}</span>
                  </div>
                  <p className="muted small" style={{ margin: 0, lineHeight: 1.55 }}>
                    {pickText(item.explanation, locale)}
                  </p>
                </div>
              ))}
            </div>

            <div className="card-title" style={{ fontSize: 15, marginBottom: 10 }}>
              <HelpCircle size={15} color="var(--brand-light)" />
              {pickText(WALKTHROUGH_UI_COPY.faqHeading, locale)}
            </div>
            <div className="docs-faq-list">
              {FAQ_ITEMS.map((faq, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={idx} className="docs-faq-item">
                    <button
                      type="button"
                      className="docs-faq-trigger"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    >
                      <span>{pickText(faq.question, locale)}</span>
                      <ChevronDown
                        size={16}
                        className={`docs-faq-chevron ${isOpen ? "open" : ""}`}
                      />
                    </button>
                    {isOpen && (
                      <div className="docs-faq-body">{pickText(faq.answer, locale)}</div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* 8. Multi-Realm Live vm/qrender Explorer */}
          <section id="doc-inspector" className="card docs-section">
            <div className="card-header">
              <div>
                <div className="card-title">
                  <Terminal size={16} color="var(--emerald)" />
                  {t.inspectorTitle}
                </div>
                <div className="muted small" style={{ marginTop: 4 }}>
                  {t.inspectorSub}
                </div>
              </div>
              <div className="row-gap" style={{ flexWrap: "wrap" }}>
                <select
                  className="input mono"
                  style={{ width: "auto", padding: "5px 10px", fontSize: 12 }}
                  value={renderRealm}
                  onChange={(e) => {
                    const nextRealm = e.target.value as RenderRealmId;
                    setRenderRealm(nextRealm);
                    setRenderPath("");
                    void fetchRender("", nextRealm);
                  }}
                >
                  <option value="oracle_v2">oracle_v2</option>
                  <option value="bolt_v2">bolt_v2</option>
                  <option value="demo_vault_v2">demo_vault_v2</option>
                  <option value="por">por</option>
                  <option value="registry">registry</option>
                </select>
                {quickRenderPaths.map((p) => (
                  <button
                    key={p || "root"}
                    type="button"
                    className="btn btn-sm mono"
                    onClick={() => {
                      setRenderPath(p);
                      void fetchRender(p);
                    }}
                  >
                    :{p || "root"}
                  </button>
                ))}
                {renderOutput && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleCopy("Render output", renderOutput)}
                  >
                    <Copy size={12} /> Copy
                  </button>
                )}
              </div>
            </div>

            <div className="small mono muted" style={{ marginBottom: 8, wordBreak: "break-all" }}>
              {resolvedRealms[renderRealm]}
            </div>

            <div className="row-gap" style={{ marginBottom: 12 }}>
              <input
                className="input mono"
                style={{ flex: 1 }}
                placeholder="Render path e.g. feed/GNOT/USD (leave blank for :root)"
                value={renderPath}
                onChange={(e) => setRenderPath(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={loadingRender}
                onClick={() => void fetchRender(renderPath)}
              >
                {loadingRender ? "Querying..." : "Query Render()"}
              </button>
            </div>

            {renderErr && (
              <div className="alert-banner alert-banner-err small mono">{renderErr}</div>
            )}

            <div className="codebox codebox-pre" style={{ minHeight: 200 }}>
              {renderOutput ||
                "Select a realm above and click ':root', ':signers', or ':feed/GNOT/USD' to query live Markdown rendered directly by GnoVM."}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

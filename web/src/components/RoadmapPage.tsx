import { useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, Clock, Flag, Rocket, ShieldCheck, Sparkles } from "lucide-react";
import { ROADMAP_PHASES, type PhaseStatus } from "../data/roadmap";
import { AnimatedTabs, CountingNumber, GradientText, RippleButton, SpotlightCard, StarsBackground } from "./animate-ui";
import type { ActiveTab } from "../types/oracle";

interface RoadmapPageProps {
  onNavigateTab: (tab: ActiveTab) => void;
}

type Filter = "all" | PhaseStatus;

export function RoadmapPage({ onNavigateTab }: RoadmapPageProps) {
  const [filter, setFilter] = useState<Filter>("all");

  const completedCount = ROADMAP_PHASES.filter((p) => p.status === "completed").length;
  const upcomingCount = ROADMAP_PHASES.filter((p) => p.status === "upcoming").length;
  const pct = Math.round((completedCount / ROADMAP_PHASES.length) * 100);

  const visiblePhases = useMemo(() => {
    if (filter === "all") return ROADMAP_PHASES;
    return ROADMAP_PHASES.filter((p) => p.status === filter);
  }, [filter]);

  const filterItems = [
    { id: "all", label: `All Phases (${ROADMAP_PHASES.length})` },
    { id: "completed", label: `Completed (${completedCount})` },
    { id: "upcoming", label: `Upcoming (${upcomingCount})` },
  ];

  return (
    <div className="landing-stack">
      <StarsBackground className="landing-hero">
        <div className="hero-inner" style={{ paddingTop: 34, paddingBottom: 28 }}>
          <div className="hero-badges-row">
            <span className="badge status-pill-live mono">
              <span className="live-dot" />
              {completedCount}/{ROADMAP_PHASES.length} Phases Shipped ({pct}%)
            </span>
            <span className="badge badge-info mono">16/16 Packages Live on Mainnet (gnoland-1)</span>
          </div>

          <h1 className="landing-h1">
            <GradientText>Protocol Development Roadmap</GradientText>
          </h1>

          <p className="landing-lead">
            From foundational GnoVM cryptography and fuzz verification through live Astro Bolt streams,
            Proof of Reserve Mint-Guards, decentralized committee expansion, and Gno.land Mainnet launch.
          </p>

          <div className="kpi-grid" style={{ width: "100%", maxWidth: 780, marginBottom: 0 }}>
            <div className="kpi-card">
              <div className="kpi-label">Shipped Milestones</div>
              <div className="kpi-value mono">
                <CountingNumber number={completedCount} /> / {ROADMAP_PHASES.length}
              </div>
              <div className="kpi-sub">Deployed &amp; tested end-to-end</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Live Mainnet Packages</div>
              <div className="kpi-value mono">
                <CountingNumber number={16} />
              </div>
              <div className="kpi-sub">6 p/* libs · 10 r/* realms on gnoland-1</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Next Frontier</div>
              <div className="kpi-value" style={{ fontSize: 18 }}>
                5-of-9 Mesh + OEV
              </div>
              <div className="kpi-sub">External committee &amp; Astro Atom auctions</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Committee Expansion</div>
              <div className="kpi-value" style={{ fontSize: 18 }}>
                2/3 Live &rarr; 5/9
              </div>
              <div className="kpi-sub">Open onboarding active now</div>
            </div>
          </div>
        </div>
      </StarsBackground>

      <div className="section-head" style={{ flexWrap: "wrap", gap: 12 }}>
        <div>
          <div className="hero-eyebrow">Execution Timeline</div>
          <h2 className="section-title">Phase-by-Phase Engineering Progression</h2>
        </div>

        <AnimatedTabs
          items={filterItems}
          value={filter}
          onChange={(v) => setFilter(v as Filter)}
          layoutId="roadmap-filter-glider"
          variant="segmented"
          ariaLabel="Filter roadmap phases"
        />
      </div>

      {/* Vertical Timeline */}
      <div className="roadmap-timeline">
        {visiblePhases.map((phase, idx) => {
          const isDone = phase.status === "completed";
          return (
            <SpotlightCard
              key={phase.id}
              delay={Math.min(0.24, idx * 0.03)}
              glowColor={isDone ? "rgba(16, 185, 129, 0.14)" : "rgba(8, 71, 247, 0.16)"}
              className={`card roadmap-phase-card ${isDone ? "done" : "upcoming"}`}
            >
              <div className="roadmap-phase-head">
                <div className="row-gap">
                  <span className={`roadmap-node-dot ${isDone ? "done" : "upcoming"}`}>
                    {isDone ? <CheckCircle2 size={15} /> : <Clock size={15} />}
                  </span>
                  <span className="badge badge-info mono">{phase.phase}</span>
                  <span className="small muted mono">{phase.quarter}</span>
                </div>

                <span className={isDone ? "badge status-pill-live" : "badge status-pill-roadmap"}>
                  {phase.statusLabel}
                </span>
              </div>

              <h3 style={{ margin: "10px 0 6px", fontSize: 18 }}>{phase.title}</h3>
              <p className="small muted" style={{ margin: "0 0 12px" }}>
                {phase.summary}
              </p>

              <div className="roadmap-deliverables">
                {phase.deliverables.map((d, i) => (
                  <div key={i} className="roadmap-deliv-row">
                    {isDone ? (
                      <CheckCircle2 size={14} color="var(--emerald)" style={{ flexShrink: 0, marginTop: 2 }} />
                    ) : (
                      <Sparkles size={14} color="var(--brand-light)" style={{ flexShrink: 0, marginTop: 2 }} />
                    )}
                    <span className="small">{d}</span>
                  </div>
                ))}
              </div>

              <div className="roadmap-phase-foot">
                <span className="mono small muted">
                  {phase.onyxProof ?? "Scheduled in next engineering sprint"}
                </span>

                {phase.actionTab && (
                  <button
                    type="button"
                    className={`btn btn-sm ${isDone ? "btn-primary" : ""}`}
                    onClick={() => onNavigateTab(phase.actionTab!)}
                  >
                    {phase.actionLabel} <ArrowRight size={12} />
                  </button>
                )}
              </div>
            </SpotlightCard>
          );
        })}
      </div>

      {/* Signer Recruitment Footer Banner */}
      <div className="cta-footer-card">
        <div>
          <div className="row-gap">
            <Flag size={16} color="var(--brand-light)" />
            <strong>Phase H Recruiting Open: Expand Quorum to Independent Gno.land Validators</strong>
          </div>
          <div className="small muted" style={{ marginTop: 4 }}>
            Submit your Ed25519 signer public key directly on-chain to join the M-of-N committee.
          </div>
        </div>
        <div className="row-gap">
          <RippleButton variant="primary" size="sm" onClick={() => onNavigateTab("become-signer")}>
            <ShieldCheck size={14} /> Apply as Signer <Rocket size={13} />
          </RippleButton>
        </div>
      </div>
    </div>
  );
}

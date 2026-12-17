import { useState } from "react";
import { Activity, ChevronDown, Copy, Globe, Key, Layers, ShieldCheck, UserPlus } from "lucide-react";
import { copyToClipboard, formatFixed, truncateMiddle } from "../lib/format";
import { MofNEd25519Explainer } from "./MofNEd25519Explainer";
import type {
  ActiveTab,
  AggregatorBundle,
  AggregatorHealth,
  OnChainState,
  ParsedMetrics,
  ValidatorTelemetryItem,
  ValidatorsReport,
} from "../types/oracle";

interface SignersMonitorProps {
  onChainState: OnChainState | null;
  aggHealth: AggregatorHealth | null;
  bundles: AggregatorBundle[];
  metrics: ParsedMetrics | null;
  validatorsReport?: ValidatorsReport | null;
  onNavigateTab?: (tab: ActiveTab) => void;
}

const STANDARD_REGIONS = [
  "ap-southeast",
  "ap-northeast",
  "eu-central",
  "eu-west",
  "us-east",
  "us-west",
];

function sourceLabelAndBadge(source?: ValidatorTelemetryItem["source"], isIndependentFallback?: boolean): {
  label: string;
  badgeClass: string;
} {
  if (source === "federated-push") {
    return { label: "Federated Push", badgeClass: "badge-ok" };
  }
  if (source === "federated-pull") {
    return { label: "Federated Pull", badgeClass: "badge-info" };
  }
  if (source === "hosted-quorum") {
    return { label: "Hosted Quorum", badgeClass: "" };
  }
  return isIndependentFallback
    ? { label: "Federated Pull", badgeClass: "badge-info" }
    : { label: "Hosted Quorum", badgeClass: "" };
}

function repColor(score: number): string {
  if (score >= 85) return "var(--emerald)";
  if (score >= 60) return "var(--cyan)";
  return "var(--amber)";
}

export function SignersMonitor({
  onChainState,
  aggHealth,
  bundles,
  metrics,
  validatorsReport,
  onNavigateTab,
}: SignersMonitorProps) {
  const [showRawMetrics, setShowRawMetrics] = useState(false);

  const onChainSigners = onChainState?.signers ?? [];
  interface BundleTelemetry {
    signedCount: number;
    avgDevBps: number;
    maxDevBps: number;
    latestSkewSec: number;
    hasSkew: boolean;
    sampleFeed?: string;
    samplePrice?: number;
    sampleDecimals?: number;
  }

  const bundleTelemetryByPub = new Map<string, BundleTelemetry>();
  const devAccByPub = new Map<string, number[]>();
  const skewAccByPub = new Map<string, { ts: number; skew: number; feed: string; price: number; decimals: number }>();

  for (const b of bundles) {
    for (const o of b.observations) {
      const pub = o.pub_key_hex.toLowerCase();
      const devs = devAccByPub.get(pub) ?? [];
      if (b.median_price > 0) {
        const dev = Math.round((Math.abs(o.price - b.median_price) * 10000) / b.median_price);
        devs.push(dev);
      }
      devAccByPub.set(pub, devs);

      const prev = skewAccByPub.get(pub);
      const isPreferBtc = b.feed_id === "BTC/USD";
      if (!prev || isPreferBtc || (prev.feed !== "BTC/USD" && o.timestamp > prev.ts)) {
        skewAccByPub.set(pub, {
          ts: o.timestamp,
          skew: o.timestamp - b.median_timestamp,
          feed: b.feed_id,
          price: o.price,
          decimals: b.decimals,
        });
      }
    }
  }

  for (const [pub, devs] of devAccByPub.entries()) {
    const sk = skewAccByPub.get(pub);
    const sum = devs.reduce((a, b) => a + b, 0);
    const max = devs.length > 0 ? Math.max(...devs) : 0;
    bundleTelemetryByPub.set(pub, {
      signedCount: devs.length,
      avgDevBps: devs.length > 0 ? Math.round(sum / devs.length) : 0,
      maxDevBps: max,
      latestSkewSec: sk?.skew ?? 0,
      hasSkew: Boolean(sk),
      sampleFeed: sk?.feed,
      samplePrice: sk?.price,
      sampleDecimals: sk?.decimals,
    });
  }

  const serverTelemetryByPub = new Map<string, ValidatorTelemetryItem>();
  for (const v of validatorsReport?.validators ?? []) {
    serverTelemetryByPub.set(v.pub_key_hex.toLowerCase(), v);
  }

  const activeBundleSigners = new Set<string>(devAccByPub.keys());
  const usingPullFallback = onChainSigners.length === 0 && (activeBundleSigners.size > 0 || serverTelemetryByPub.size > 0);
  const displaySigners =
    onChainSigners.length > 0
      ? onChainSigners
      : Array.from(new Set([...activeBundleSigners, ...serverTelemetryByPub.keys()]))
          .sort()
          .map((pub, idx) => {
            const sv = serverTelemetryByPub.get(pub);
            return {
              pub_key_hex: pub,
              label: sv?.label || (pub.startsWith("b71595b6") ? "AstroTeam" : `Live Signer #${idx + 1}`),
              active: true,
            };
          });

  const threshold = onChainState?.threshold ?? validatorsReport?.threshold ?? aggHealth?.threshold ?? 3;
  const totalSigners =
    onChainState?.signer_count ??
    (displaySigners.length || validatorsReport?.allowed_count || aggHealth?.allowed_signers || 0);
  const pct = totalSigners > 0 ? Math.min(100, Math.round((threshold / totalSigners) * 100)) : 0;

  const onlineCount =
    validatorsReport?.online_count ??
    displaySigners.filter((s) => (bundleTelemetryByPub.get(s.pub_key_hex.toLowerCase())?.signedCount ?? 0) > 0).length;
  const faultTolerance = validatorsReport?.fault_tolerance ?? Math.max(0, onlineCount - threshold);
  const independentOnline =
    validatorsReport?.independent_online ??
    displaySigners.filter(
      (s) =>
        s.pub_key_hex.toLowerCase().startsWith("b71595b6") &&
        (bundleTelemetryByPub.get(s.pub_key_hex.toLowerCase())?.signedCount ?? 0) > 0
    ).length;

  const expansionStages = validatorsReport?.expansion.stages ?? [
    { name: "3-of-4 Bootstrap", threshold: 3, target_n: 4, met: totalSigners >= 4 && onlineCount >= 3 },
    { name: "3-of-5 Regional Quorum", threshold: 3, target_n: 5, met: totalSigners >= 5 && threshold >= 3 && onlineCount >= 3 },
    { name: "5-of-9 Mainnet Mesh", threshold: 5, target_n: 9, met: totalSigners >= 9 && threshold >= 5 && onlineCount >= 5 },
  ];

  const regionCounts = validatorsReport?.region_distribution ?? {};

  return (
    <div>
      <div className="hero-bar">
        <div>
          <div className="hero-eyebrow">Validator Quorum &amp; Telemetry</div>
          <h1 className="hero-title">Ed25519 Signer Network</h1>
          <div className="hero-sub">
            Independent signers produce canonical SHA256 domain-separated signatures verified natively in GnoVM.
          </div>
        </div>
        <div className="row-gap">
          <span className="badge badge-info mono">
            Quorum {threshold} of {totalSigners} ({pct}%)
          </span>
          {onNavigateTab && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onNavigateTab("become-signer")}
            >
              <UserPlus size={13} /> Apply as Signer
            </button>
          )}
        </div>
      </div>

      {/* Phase H Expansion & Regional Failover Mesh Card */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-header">
          <div className="card-title">
            <Layers size={16} color="var(--brand-light)" />
            Phase H Committee Expansion &amp; Regional Failover Mesh
          </div>
          <div className="row-gap" style={{ flexWrap: "wrap" }}>
            <span className="badge badge-info mono">Fault Tolerance: f={faultTolerance}</span>
            <span className="badge badge-ok mono">Independent Online: {independentOnline}</span>
            <span className={`badge ${validatorsReport?.push_ingest_enabled !== false ? "badge-ok" : "badge-warn"}`}>
              Push Ingestion: {validatorsReport?.push_ingest_enabled !== false ? "Active" : "Standby"}
            </span>
          </div>
        </div>

        <div className="phaseh-stage-grid">
          {expansionStages.map((stage, idx) => {
            const isCurrentNext = !stage.met && expansionStages.slice(0, idx).every((prev) => prev.met);
            const progPct = Math.min(100, Math.round((totalSigners / Math.max(1, stage.target_n)) * 100));
            return (
              <div
                key={stage.name}
                className={`phaseh-stage-card ${stage.met ? "done" : isCurrentNext ? "active" : ""}`}
              >
                <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                  <strong style={{ fontSize: 13.5 }}>{stage.name}</strong>
                  <span className={`badge ${stage.met ? "badge-ok" : isCurrentNext ? "badge-info" : ""}`}>
                    {stage.met ? "MET" : isCurrentNext ? "ACTIVE TARGET" : "NEXT"}
                  </span>
                </div>
                <div className="small muted mono" style={{ marginBottom: 8 }}>
                  {Math.min(totalSigners, stage.target_n)} / {stage.target_n} nodes · M={stage.threshold}
                </div>
                <div className="rep-meter">
                  <div
                    className="rep-meter-fill"
                    style={{
                      width: `${progPct}%`,
                      background: stage.met ? "var(--emerald)" : "var(--brand-light)",
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="row-gap" style={{ marginTop: 12, justifyContent: "space-between", flexWrap: "wrap" }}>
          <span className="small muted row-gap" style={{ gap: 6 }}>
            <Globe size={13} color="var(--cyan)" /> Regional Distribution:
          </span>
          <div className="phaseh-region-row">
            {STANDARD_REGIONS.map((reg) => {
              const cnt = regionCounts[reg] ?? 0;
              return (
                <span key={reg} className={`phaseh-region-chip mono ${cnt === 0 ? "needed" : ""}`}>
                  {reg}: {cnt}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {/* Quorum Progress Card */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-header">
          <div className="card-title">
            <ShieldCheck size={16} color="var(--emerald)" />
            Byzantine Threshold &amp; Aggregator Stats
          </div>
          <span className={`badge ${aggHealth ? "badge-ok" : "badge-warn"}`}>
            {aggHealth ? `Pull-API Connected (${aggHealth.status})` : "Pull-API Standby"}
          </span>
        </div>

        <div className="kpi-label">
          <span>Required Quorum Ratio</span>
          <span className="mono">{threshold}/{totalSigners} active keys required</span>
        </div>
        <div className="progress-track" style={{ marginBottom: 16 }}>
          <div
            className="progress-fill"
            style={{ width: `${pct}%`, background: "linear-gradient(90deg, #0847f7, #22d3ee)" }}
          />
        </div>

        <div className="grid-3">
          <div className="kpi-card">
            <div className="kpi-label">On-Chain Signers</div>
            <div className="kpi-value mono">{totalSigners}</div>
            <div className="kpi-sub">
              Registered in <code>r/oracle_v2</code>
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Valid Submissions</div>
            <div className="kpi-value mono">
              {metrics ? metrics.submissionsTotal.toLocaleString() : "—"}
            </div>
            <div className="kpi-sub">Pull-API accepted</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Rejected Payloads</div>
            <div className="kpi-value mono">
              {metrics ? metrics.rejectedTotal.toLocaleString() : "—"}
            </div>
            <div className="kpi-sub">Guard violations</div>
          </div>
        </div>
      </div>

      {/* Signer Node Cards */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-header">
          <div className="card-title">
            <Key size={16} color="var(--cyan)" />
            Authorized Validator Nodes
          </div>
          {usingPullFallback && (
            <span className="badge badge-info mono">Live Pull Fallback (RPC Syncing)</span>
          )}
        </div>

        {displaySigners.length === 0 ? (
          <div className="chart-empty" style={{ padding: 28 }}>
            <div className="chart-empty-title">Syncing signers from Gno RPC &amp; Pull-API...</div>
          </div>
        ) : (
          <div className="grid-3">
            {displaySigners.map((s) => {
              const pubLower = s.pub_key_hex.toLowerCase();
              const t = bundleTelemetryByPub.get(pubLower);
              const sv = serverTelemetryByPub.get(pubLower);
              const signedCount = t?.signedCount ?? 0;
              const isIndependentFallback =
                pubLower.startsWith("b71595b6") ||
                pubLower.startsWith("02c1c1da") ||
                pubLower.startsWith("de9d7269") ||
                s.label.toLowerCase().startsWith("astroteam");

              const modeBadge = sourceLabelAndBadge(sv?.source, isIndependentFallback);
              const nodeRegion = sv?.region && sv.region !== "unreported" ? sv.region : null;
              const repScore = sv?.reputation_score;
              const uptimePct = sv?.uptime_pct;

              const isOnline = sv ? sv.online : signedCount > 0;
              const healthBadge =
                bundles.length === 0 && !sv
                  ? { cls: "", label: "Standby" }
                  : signedCount >= bundles.length && bundles.length > 0
                  ? { cls: "badge-ok", label: "Online · Signing" }
                  : isOnline
                  ? { cls: "badge-ok", label: "Online · Active" }
                  : signedCount > 0
                  ? { cls: "badge-warn", label: `Partial (${signedCount}/${bundles.length})` }
                  : { cls: "badge-err", label: "Offline" };

              const skewVal = t?.hasSkew ? t.latestSkewSec : sv?.last_skew_sec;
              const hasSkew = t?.hasSkew || Boolean(sv && sv.last_seen_ts > 0);
              const skewText = hasSkew && skewVal !== undefined ? `${skewVal >= 0 ? "+" : ""}${skewVal}s` : "—";
              const skewWarn = Boolean(hasSkew && skewVal !== undefined && Math.abs(skewVal) > 5);

              const avgDev = t ? t.avgDevBps : sv?.avg_dev_bps;
              const maxDev = t ? t.maxDevBps : sv?.max_dev_bps;

              return (
                <div key={s.pub_key_hex} className="node-card">
                  <div className="node-card-top">
                    <div className="row-gap">
                      <span
                        className={
                          s.active && (isOnline || bundles.length === 0)
                            ? "live-dot"
                            : "live-dot-off"
                        }
                      />
                      <strong className="mono">{sv?.moniker || s.label || "signer"}</strong>
                    </div>
                    <span className={`badge ${s.active ? "badge-ok" : "badge-err"}`}>
                      {usingPullFallback
                        ? "PULL LIVE"
                        : s.active
                        ? "ON-CHAIN ACTIVE"
                        : "REVOKED"}
                    </span>
                  </div>

                  <div className="row-gap" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                    <div className="row-gap" style={{ gap: 6, flexWrap: "wrap" }}>
                      <span className={`badge ${modeBadge.badgeClass}`}>{modeBadge.label}</span>
                      {nodeRegion && <span className="badge mono">{nodeRegion}</span>}
                    </div>
                    {sv?.endpoint_host && (
                      <span className="mono small muted">{sv.endpoint_host}</span>
                    )}
                  </div>

                  <div>
                    <div className="small muted">Ed25519 Public Key (Hex)</div>
                    <div className="row-gap" style={{ justifyContent: "space-between", marginTop: 4 }}>
                      <code className="mono small">{truncateMiddle(s.pub_key_hex, 12, 10)}</code>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="Copy full public key"
                        onClick={() => void copyToClipboard(s.pub_key_hex)}
                      >
                        <Copy size={11} />
                      </button>
                    </div>
                  </div>

                  {repScore !== undefined && (
                    <div>
                      <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 4 }}>
                        <span className="small muted">Reputation (Slashing-Free)</span>
                        <span className="mono small" style={{ fontWeight: 700, color: repColor(repScore) }}>
                          {repScore} / 100
                        </span>
                      </div>
                      <div className="rep-meter">
                        <div
                          className="rep-meter-fill"
                          style={{ width: `${repScore}%`, background: repColor(repScore) }}
                        />
                      </div>
                    </div>
                  )}

                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 2 }}>
                    <div className="row-gap" style={{ justifyContent: "space-between" }}>
                      <span className="small muted">Health</span>
                      <span className={`badge ${healthBadge.cls}`}>{healthBadge.label}</span>
                    </div>
                    {uptimePct !== undefined && (
                      <div className="row-gap" style={{ justifyContent: "space-between" }}>
                        <span className="small muted">Rolling Uptime (60m)</span>
                        <span className="mono small">{uptimePct.toFixed(1)}%</span>
                      </div>
                    )}
                    {sv && (
                      <div className="row-gap" style={{ justifyContent: "space-between" }}>
                        <span className="small muted">Accepted / Rejected</span>
                        <span className="mono small">
                          {sv.accepted_count.toLocaleString()} / {sv.rejected_count.toLocaleString()}
                        </span>
                      </div>
                    )}
                    <div className="row-gap" style={{ justifyContent: "space-between" }}>
                      <span className="small muted">Feeds Signed</span>
                      <span className="mono small">
                        {bundles.length > 0 ? `${signedCount} / ${bundles.length}` : "—"}
                      </span>
                    </div>
                    <div className="row-gap" style={{ justifyContent: "space-between" }}>
                      <span className="small muted">Median Dev (avg / max)</span>
                      <span className="mono small">
                        {signedCount > 0 || (sv && sv.accepted_count > 0)
                          ? `${avgDev ?? 0} / ${maxDev ?? 0} bps`
                          : "—"}
                      </span>
                    </div>
                    <div className="row-gap" style={{ justifyContent: "space-between" }}>
                      <span className="small muted">Timestamp Skew</span>
                      <span className={`mono small ${skewWarn ? "badge badge-warn" : ""}`}>
                        {skewText}
                      </span>
                    </div>
                    {t?.sampleFeed && t.samplePrice !== undefined && (
                      <div className="row-gap" style={{ justifyContent: "space-between" }}>
                        <span className="small muted">Latest Quote ({t.sampleFeed})</span>
                        <span className="mono small" style={{ fontWeight: 600 }}>
                          ${formatFixed(t.samplePrice, t.sampleDecimals ?? 8)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* M-of-N Ed25519 Quorum Explainer & Interactive Attack Simulator */}
      <div style={{ marginBottom: 18 }}>
        <MofNEd25519Explainer
          threshold={threshold}
          totalSigners={totalSigners || 4}
          signerLabels={displaySigners.map((s) => s.label || truncateMiddle(s.pub_key_hex, 6, 4))}
          onNavigateTab={onNavigateTab}
        />
      </div>

      {/* Aggregator Feed Metrics + Raw Prometheus Disclosure */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <Activity size={16} color="var(--indigo)" />
            Prometheus Feed Telemetry (<code>/metrics</code>)
          </div>
        </div>

        {metrics && Object.keys(metrics.feedPrices).length > 0 && (
          <div className="table-wrap" style={{ marginBottom: 14 }}>
            <table>
              <thead>
                <tr>
                  <th>Feed</th>
                  <th>Aggregator Median</th>
                  <th>Bundle Signers</th>
                  <th>Bundle Age</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(metrics.feedPrices).map(([fid, raw]) => (
                  <tr key={fid}>
                    <td className="mono" style={{ fontWeight: 600 }}>{fid}</td>
                    <td className="mono">${formatFixed(raw, 8)}</td>
                    <td className="mono">{metrics.feedSigners[fid] ?? 0}</td>
                    <td className="mono muted">{metrics.feedAges[fid] ?? 0}s</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="disclosure">
          <button
            type="button"
            className="disclosure-trigger"
            onClick={() => setShowRawMetrics((v) => !v)}
          >
            <span>Raw Prometheus Exposition Text</span>
            <ChevronDown
              size={14}
              style={{ transform: showRawMetrics ? "rotate(180deg)" : "none", transition: "transform 0.15s ease" }}
            />
          </button>
          {showRawMetrics && (
            <div style={{ padding: "0 14px 14px" }}>
              <div className="codebox" style={{ maxHeight: 240, overflowY: "auto" }}>
                {metrics?.rawText || "Connect off-chain aggregator on port 8080 to inspect /metrics."}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

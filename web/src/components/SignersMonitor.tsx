import { useState } from "react";
import { Activity, ChevronDown, Copy, Key, ShieldCheck, UserPlus } from "lucide-react";
import { copyToClipboard, formatFixed, truncateMiddle } from "../lib/format";
import { MofNEd25519Explainer } from "./MofNEd25519Explainer";
import type { ActiveTab, AggregatorBundle, AggregatorHealth, OnChainState, ParsedMetrics } from "../types/oracle";

interface SignersMonitorProps {
  onChainState: OnChainState | null;
  aggHealth: AggregatorHealth | null;
  bundles: AggregatorBundle[];
  metrics: ParsedMetrics | null;
  onNavigateTab?: (tab: ActiveTab) => void;
}

export function SignersMonitor({ onChainState, aggHealth, bundles, metrics, onNavigateTab }: SignersMonitorProps) {
  const [showRawMetrics, setShowRawMetrics] = useState(false);

  const onChainSigners = onChainState?.signers ?? [];
  const activeBundleSigners = new Set<string>();
  for (const b of bundles) {
    for (const o of b.observations) {
      activeBundleSigners.add(o.pub_key_hex.toLowerCase());
    }
  }

  const usingPullFallback = onChainSigners.length === 0 && activeBundleSigners.size > 0;
  const displaySigners =
    onChainSigners.length > 0
      ? onChainSigners
      : Array.from(activeBundleSigners)
          .sort()
          .map((pub, idx) => ({
            pub_key_hex: pub,
            label: pub.startsWith("b71595b6") ? "AstroTeam" : `Live Signer #${idx + 1}`,
            active: true,
          }));

  const threshold = onChainState?.threshold ?? aggHealth?.threshold ?? 3;
  const totalSigners =
    onChainState?.signer_count ?? (displaySigners.length || aggHealth?.allowed_signers || 0);
  const pct = totalSigners > 0 ? Math.min(100, Math.round((threshold / totalSigners) * 100)) : 0;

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
            <div className="kpi-sub">Registered in `r/oracle`</div>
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
            <div className="chart-empty-title">Syncing signers from Onyx RPC &amp; Pull-API...</div>
          </div>
        ) : (
          <div className="grid-3">
            {displaySigners.map((s) => {
              const live = activeBundleSigners.has(s.pub_key_hex.toLowerCase());
              return (
                <div key={s.pub_key_hex} className="node-card">
                  <div className="node-card-top">
                    <div className="row-gap">
                      <span className={s.active ? "live-dot" : "live-dot-off"} />
                      <strong className="mono">{s.label || "signer"}</strong>
                    </div>
                    <span className={`badge ${s.active ? "badge-ok" : "badge-err"}`}>
                      {usingPullFallback
                        ? "PULL LIVE"
                        : s.active
                        ? "ON-CHAIN ACTIVE"
                        : "REVOKED"}
                    </span>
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

                  <div className="row-gap" style={{ justifyContent: "space-between" }}>
                    <span className="small muted">Pull-API Live</span>
                    <span className={`badge ${live ? "badge-info" : ""}`}>
                      {live ? "Signing" : "Standby"}
                    </span>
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
            Prometheus Feed Telemetry (`/metrics`)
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

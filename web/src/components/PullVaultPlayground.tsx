import { useState } from "react";
import { Calculator, CheckCircle2, ChevronDown, Copy, KeyRound, Play, ShieldAlert } from "lucide-react";
import { buildGnokeyCallCommand } from "../lib/adena";
import { copyToClipboard, formatFixed } from "../lib/format";
import { TokenAvatar } from "./TokenAvatar";
import type { AggregatorBundle, NetworkConfig, VaultState } from "../types/oracle";

interface PullVaultPlaygroundProps {
  network: NetworkConfig;
  bundles: AggregatorBundle[];
  vaultState: VaultState | null;
  onExecuteVaultPull: (params: {
    feedId: string;
    collateralAmt: string;
    collateralDecimals: string;
    debtUsd: string;
    maxAgeSec: string;
    packedObs: string;
  }) => Promise<void>;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

export function PullVaultPlayground({
  network,
  bundles,
  vaultState,
  onExecuteVaultPull,
  onNotify,
}: PullVaultPlaygroundProps) {
  const [feedId, setFeedId] = useState<string>(bundles[0]?.feed_id || "GNOT/USD");
  const [collateralTokens, setCollateralTokens] = useState<string>("10000");
  const [collateralDecimals, setCollateralDecimals] = useState<string>("6");
  const [debtDollars, setDebtDollars] = useState<string>("180");
  const [maxAgeSec, setMaxAgeSec] = useState<string>("300");
  const [includePullPayload, setIncludePullPayload] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [showPayload, setShowPayload] = useState<boolean>(false);

  const selectedBundle = bundles.find((b) => b.feed_id === feedId) ?? bundles[0] ?? null;
  const activeFeed = selectedBundle?.feed_id ?? feedId;

  const colDecimalsNum = Math.max(0, Math.min(12, Number(collateralDecimals) || 6));
  const colRaw = Math.round((Number(collateralTokens) || 0) * Math.pow(10, colDecimalsNum));
  const debtRaw = Math.round((Number(debtDollars) || 0) * 1e8);

  const fallbackPrice = vaultState?.has_eval ? 3782500 : 151000000;
  const estPrice = selectedBundle?.median_price ?? fallbackPrice;
  const estValUSD = (colRaw * estPrice) / Math.pow(10, colDecimalsNum);
  const estLtvBps = estValUSD > 0 ? Math.round((debtRaw * 10000) / estValUSD) : 0;
  const maxLtv = vaultState?.max_ltv_bps ?? 7500;
  const estHealthy = estValUSD > 0 && estLtvBps <= maxLtv;

  const packedObs = includePullPayload && selectedBundle ? selectedBundle.packed_observations : "";
  const isVaultV1Mismatch =
    !network.vaultRealm.endsWith("_v2") && network.oracleRealm.endsWith("_v2");

  const cliCommand = buildGnokeyCallCommand({
    remote: network.rpcUrl,
    chainId: network.chainId,
    pkgPath: network.vaultRealm,
    func: "EvaluatePositionWithPull",
    args: [
      activeFeed,
      String(colRaw),
      String(colDecimalsNum),
      String(debtRaw),
      String(Number(maxAgeSec) || 300),
      packedObs || "<packed_observations_from_pull_api>",
    ],
  });

  const ltvPct = Math.min(100, Math.round(estLtvBps / 100));
  const maxLtvPct = Math.min(100, Math.round(maxLtv / 100));

  return (
    <div>
      <div className="hero-bar">
        <div>
          <div className="hero-eyebrow">Atomic Pull-Oracle Consumer Demo</div>
          <h1 className="hero-title">Pull Lending Vault Playground</h1>
          <div className="hero-sub">
            Verify M-of-N signed price observations atomically inside{" "}
            <span className="mono">{network.vaultRealm}</span>.
          </div>
        </div>
      </div>

      {isVaultV1Mismatch && (
        <div
          className="alert-banner"
          style={{
            borderColor: "rgba(245, 158, 11, 0.45)",
            background: "rgba(245, 158, 11, 0.08)",
            marginBottom: 16,
          }}
        >
          <div className="row-gap" style={{ gap: 10 }}>
            <ShieldAlert size={16} color="var(--amber)" />
            <span className="small">
              <strong>Realm Version Notice:</strong>{" "}
              <code className="mono">{network.vaultRealm}</code> is bound to legacy{" "}
              <code className="mono">oracle</code> (v1), while <code className="mono">/api/pull</code>{" "}
              signs bundles for <code className="mono">oracle_v2</code>. Submitting an atomic Pull
              bundle here will reject on <code className="mono">realmPath</code> mismatch until{" "}
              <code className="mono">demo_vault_v2</code> is active.
            </span>
          </div>
        </div>
      )}

      <div className="grid-2">
        {/* Left: Position Simulator & Execute */}
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <Calculator size={16} color="var(--indigo)" />
              Atomic Pull Parameters
            </div>
            <span className="badge badge-info mono">EvaluatePositionWithPull</span>
          </div>

          <div className="grid-2" style={{ gap: 12 }}>
            <div className="field">
              <label>Collateral Price Feed</label>
              <select
                className="select mono"
                value={activeFeed}
                onChange={(e) => setFeedId(e.target.value)}
              >
                {(bundles.length > 0
                  ? bundles.map((b) => b.feed_id)
                  : ["GNOT/USD", "BTC/USD", "ETH/USD", "USDC/USD", "ATOM/USD"]
                ).map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Max Freshness Age (seconds)</label>
              <input
                className="input mono"
                value={maxAgeSec}
                onChange={(e) => setMaxAgeSec(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Collateral Amount (tokens)</label>
              <input
                className="input mono"
                type="number"
                min="0"
                step="any"
                value={collateralTokens}
                onChange={(e) => setCollateralTokens(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Collateral Decimals</label>
              <input
                className="input mono"
                type="number"
                min="0"
                max="12"
                value={collateralDecimals}
                onChange={(e) => setCollateralDecimals(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label>Debt Principal (USD)</label>
            <input
              className="input mono"
              type="number"
              min="0"
              step="any"
              value={debtDollars}
              onChange={(e) => setDebtDollars(e.target.value)}
            />
          </div>

          <label className="row-gap small" style={{ marginBottom: 14, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={includePullPayload}
              onChange={(e) => setIncludePullPayload(e.target.checked)}
            />
            Attach signed M-of-N Pull bundle from Aggregator API
          </label>

          <div className="disclosure" style={{ marginBottom: 14 }}>
            <button
              type="button"
              className="disclosure-trigger"
              onClick={() => setShowPayload((s) => !s)}
            >
              <span className="row-gap">
                <KeyRound size={13} color="var(--cyan)" />
                Signed Pull Bundle &amp; CLI Call
                {selectedBundle && (
                  <span className="badge badge-ok mono">{selectedBundle.signer_count} sigs</span>
                )}
              </span>
              <ChevronDown
                size={14}
                style={{ transform: showPayload ? "rotate(180deg)" : "none", transition: "transform 0.15s ease" }}
              />
            </button>
            {showPayload && (
              <div style={{ padding: "0 14px 14px" }}>
                <div className="small muted" style={{ marginBottom: 6 }}>
                  Packed Wire Payload:
                </div>
                <div className="codebox" style={{ maxHeight: 110, overflowY: "auto", marginBottom: 10 }}>
                  {packedObs || "(No live Pull-API bundle attached — start aggregator locally to populate)"}
                </div>
                <div className="small muted" style={{ marginBottom: 6 }}>
                  `gnokey` CLI Command:
                </div>
                <div className="codebox">{cliCommand}</div>
              </div>
            )}
          </div>

          <div className="row-gap">
            <button
              type="button"
              className="btn btn-primary"
              disabled={submitting}
              onClick={async () => {
                setSubmitting(true);
                try {
                  await onExecuteVaultPull({
                    feedId: activeFeed,
                    collateralAmt: String(colRaw),
                    collateralDecimals: String(colDecimalsNum),
                    debtUsd: String(debtRaw),
                    maxAgeSec: String(Number(maxAgeSec) || 300),
                    packedObs,
                  });
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <Play size={14} />
              {submitting ? "Submitting via Adena..." : "Execute Pull & Evaluate"}
            </button>

            <button
              type="button"
              className="btn"
              onClick={async () => {
                const ok = await copyToClipboard(cliCommand);
                onNotify(ok ? "info" : "error", ok ? "Copied gnokey command" : "Copy failed");
              }}
            >
              <Copy size={13} />
              Copy CLI
            </button>
          </div>
        </div>

        {/* Right: LTV Simulation + Verified On-Chain Vault State */}
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div className="card">
            <div className="card-header">
              <div className="feed-cell">
                <TokenAvatar feedId={activeFeed} />
                <div>
                  <div className="card-title">LTV Simulation Preview</div>
                  <div className="small muted mono">
                    Spot ${formatFixed(estPrice, 8)} · Max LTV {(maxLtv / 100).toFixed(2)}%
                  </div>
                </div>
              </div>
              <span className={`badge ${estHealthy ? "badge-ok" : "badge-err"}`}>
                {estHealthy ? <CheckCircle2 size={12} /> : <ShieldAlert size={12} />}
                {estHealthy ? "HEALTHY" : "LIQUIDATABLE"}
              </span>
            </div>

            <div className="grid-2" style={{ gap: 12, marginBottom: 14 }}>
              <div className="kpi-card">
                <div className="kpi-label">Collateral Value</div>
                <div className="kpi-value mono tabular" style={{ fontSize: 21 }}>
                  ${formatFixed(estValUSD, 8)}
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Projected LTV</div>
                <div
                  className="kpi-value mono tabular"
                  style={{ fontSize: 21, color: estHealthy ? "#6ee7b7" : "#fca5a5" }}
                >
                  {(estLtvBps / 100).toFixed(2)}%
                </div>
              </div>
            </div>

            <div>
              <div className="kpi-label">
                <span>Utilization vs Liquidation Cap ({maxLtvPct}%)</span>
                <span className="mono">{ltvPct}%</span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width: `${ltvPct}%`,
                    background: estHealthy
                      ? "linear-gradient(90deg, #0847f7, #10b981)"
                      : "linear-gradient(90deg, #f59e0b, #ef4444)",
                  }}
                />
                <div
                  className="ltv-threshold-marker"
                  style={{ left: `${maxLtvPct}%` }}
                  title={`Max LTV ${maxLtvPct}%`}
                />
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div className="card-title">On-Chain Verified Vault State</div>
              <span className="badge badge-cyan mono">ExportVaultJSON()</span>
            </div>

            {!vaultState || !vaultState.has_eval ? (
              <div className="chart-empty" style={{ padding: "24px 16px" }}>
                <div className="chart-empty-title">No on-chain evaluation recorded yet</div>
                <div className="chart-empty-sub">
                  Execute `EvaluatePositionWithPull` to store verified position telemetry on-chain.
                </div>
              </div>
            ) : (
              <div className="grid-2" style={{ gap: 10 }}>
                <div className="kpi-card">
                  <div className="kpi-label">Verified Pair &amp; Status</div>
                  <div className="row-gap" style={{ marginTop: 6 }}>
                    <span className="mono" style={{ fontWeight: 600 }}>{vaultState.feed_id}</span>
                    <span className={`badge ${vaultState.healthy ? "badge-ok" : "badge-err"}`}>
                      {vaultState.healthy ? "HEALTHY" : "UNHEALTHY"}
                    </span>
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">On-Chain LTV</div>
                  <div className="kpi-value mono tabular" style={{ fontSize: 20 }}>
                    {(vaultState.ltv_bps / 100).toFixed(2)}%
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Collateral Value</div>
                  <div className="mono" style={{ fontSize: 15, fontWeight: 600, marginTop: 6 }}>
                    ${formatFixed(vaultState.collateral_value_usd, 8)}
                  </div>
                  <div className="small muted mono">
                    {(vaultState.collateral_amt / Math.pow(10, vaultState.collateral_decimals)).toLocaleString()} tokens
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Debt Evaluated</div>
                  <div className="mono" style={{ fontSize: 15, fontWeight: 600, marginTop: 6 }}>
                    ${formatFixed(vaultState.debt_usd, 8)}
                  </div>
                  <div className="small muted mono">Max LTV {(vaultState.max_ltv_bps / 100).toFixed(2)}%</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

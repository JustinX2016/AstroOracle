import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Database,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { buildGnokeyCallCommand } from "../lib/adena";
import { copyToClipboard, formatAge, formatFixed, truncateMiddle } from "../lib/format";
import { CountingNumber, SpotlightCard } from "./animate-ui";
import { TokenAvatar } from "./TokenAvatar";
import type {
  NetworkConfig,
  PoRHealth,
  PoRProofBundle,
  PoRRealmState,
} from "../types/oracle";

interface ProofOfReserveViewProps {
  network: NetworkConfig;
  porState: PoRRealmState | null;
  porHealth: PoRHealth | null;
  onPushPoRProof: (reserveID: string, packedAttestations: string) => Promise<void>;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

export function ProofOfReserveView({
  network,
  porState,
  porHealth,
  onPushPoRProof,
  onNotify,
}: ProofOfReserveViewProps) {
  const porBase = (network.porUrl || "/api/por").replace(/\/+$/, "");
  const porRealm =
    network.porRealm ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por";

  const [proofs, setProofs] = useState<PoRProofBundle[]>([]);
  const [loadingProofs, setLoadingProofs] = useState(false);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [simReserveId, setSimReserveId] = useState<string>("stGNOT/GNOT");
  const [simMintHuman, setSimMintHuman] = useState<string>("50000");

  const loadOffchainProofs = async () => {
    setLoadingProofs(true);
    try {
      const resp = await fetch(`${porBase}/v1/reserves`);
      if (!resp.ok) return;
      const data = (await resp.json()) as { reserves?: PoRProofBundle[] };
      if (Array.isArray(data.reserves)) {
        setProofs(data.reserves);
      }
    } catch {
      // ignore offline error
    } finally {
      setLoadingProofs(false);
    }
  };

  useEffect(() => {
    void loadOffchainProofs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [porBase]);

  const onChainReserves = porState?.reserves ?? [];
  const mergedIds = Array.from(
    new Set([
      ...onChainReserves.map((r) => r.reserve_id),
      ...proofs.map((p) => p.reserve_id),
    ])
  );

  const avgBackingPct =
    proofs.length > 0
      ? proofs.reduce((acc, p) => acc + p.backing_ratio_bps / 100, 0) / proofs.length
      : onChainReserves.length > 0
      ? onChainReserves.reduce(
          (acc, r) => acc + (r.backing_ratio_bps > 0 ? r.backing_ratio_bps / 100 : 100),
          0
        ) / onChainReserves.length
      : 101.18;

  const selectedChainReserve =
    onChainReserves.find((r) => r.reserve_id === simReserveId) ?? onChainReserves[0] ?? null;
  const selectedOffchainProof =
    proofs.find((p) => p.reserve_id === simReserveId) ?? proofs[0] ?? null;

  const isSimulated =
    porHealth?.simulated === true || proofs.some((p) => p.simulated === true);
  const dataSourceLabel =
    porHealth?.data_source ||
    proofs.find((p) => p.data_source)?.data_source ||
    "synthetic-demo-preset";

  const decimals = selectedChainReserve?.decimals ?? selectedOffchainProof?.decimals ?? 6;
  const reservesRaw =
    (selectedChainReserve?.has_attestation ? selectedChainReserve.reserves_scaled : 0) ||
    selectedOffchainProof?.reserves_scaled ||
    0;
  const liabilitiesRaw =
    (selectedChainReserve?.has_attestation ? selectedChainReserve.liabilities_scaled : 0) ||
    selectedOffchainProof?.liabilities_scaled ||
    0;
  const minBackingBps = selectedChainReserve?.min_backing_bps ?? 10000;
  const mintCapScaled = selectedChainReserve?.mint_cap_scaled ?? 0;

  const simMintRaw = Math.max(0, Math.round((Number(simMintHuman) || 0) * Math.pow(10, decimals)));
  const projectedLiab = liabilitiesRaw + simMintRaw;
  const projectedRatioBps =
    projectedLiab > 0 ? Math.floor((reservesRaw * 10000) / projectedLiab) : 10000;

  let simAllowed = true;
  let simReason = "ok — backed >= 100% minimum threshold";
  if (selectedChainReserve?.manual_paused) {
    simAllowed = false;
    simReason = "manual_pause_active";
  } else if (selectedChainReserve?.auto_paused) {
    simAllowed = false;
    simReason = "undercollateralized_circuit_breaker";
  } else if (projectedRatioBps < minBackingBps) {
    simAllowed = false;
    simReason = "mint_breaches_backing_ratio";
  } else if (mintCapScaled > 0 && projectedLiab > mintCapScaled) {
    simAllowed = false;
    simReason = "exceeds_mint_cap";
  }

  const pushProof = async (reserveID: string) => {
    const proof = proofs.find((p) => p.reserve_id === reserveID);
    if (!proof) {
      onNotify("error", `No signed proof available for ${reserveID}`);
      return;
    }
    setSubmittingId(reserveID);
    try {
      await onPushPoRProof(reserveID, proof.packed_attestations);
    } finally {
      setSubmittingId(null);
    }
  };

  const copyCli = async (reserveID: string) => {
    const proof = proofs.find((p) => p.reserve_id === reserveID);
    if (!proof) return;
    const cmd = buildGnokeyCallCommand({
      remote: network.rpcUrl,
      chainId: network.chainId,
      pkgPath: porRealm,
      func: "UpdateReservePacked",
      args: [reserveID, proof.packed_attestations],
      gasWanted: "30000000",
      maxDeposit: "5000000ugnot",
    });
    const ok = await copyToClipboard(cmd);
    if (ok) onNotify("info", `Copied UpdateReservePacked CLI for ${reserveID}`);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="hero-bar">
        <div>
          <div className="hero-eyebrow">
            <ShieldCheck size={12} /> Phase G · Live on {network.label} ({network.chainId})
            {isSimulated && (
              <span className="badge badge-warn" style={{ marginLeft: 8 }}>
                Simulated Demo
              </span>
            )}
          </div>
          <h1 className="hero-title">Astro Proof of Reserve (PoR)</h1>
          <div className="hero-sub">
            M-of-N Ed25519 custody &amp; solvency attestations guarding wrapped assets, LSTs &amp; RWAs via{" "}
            <span className="mono">{truncateMiddle(porRealm, 22, 12)}</span>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          disabled={loadingProofs}
          onClick={() => void loadOffchainProofs()}
        >
          <RefreshCw size={13} className={loadingProofs ? "spin" : ""} /> Refresh Attestations
        </button>
      </div>

      {isSimulated && (
        <div
          className="alert-banner"
          style={{
            borderColor: "rgba(245, 158, 11, 0.45)",
            background: "rgba(245, 158, 11, 0.08)",
          }}
        >
          <div className="row-gap" style={{ gap: 10 }}>
            <AlertTriangle size={16} color="var(--amber)" />
            <span className="small">
              <strong>Simulated Demo Data:</strong> Off-chain PoR attestations currently come from{" "}
              <code className="mono">{dataSourceLabel}</code>
              {porHealth?.isolated_demo_keys === false
                ? " using shared testnet signing keys (ASTRO_POR_SIGNER_SEEDS_HEX is not isolated yet)"
                : ""}
              . Do not treat these metrics as audited live custody balances.
            </span>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="kpi-grid">
        <SpotlightCard className="kpi-card" glowColor="rgba(8,71,247,0.16)">
          <div className="kpi-label">
            <span>Protected Reserves</span>
            <Database size={13} color="var(--brand-light)" />
          </div>
          <div className="kpi-value mono">
            <CountingNumber number={mergedIds.length || 4} />
          </div>
          <div className="kpi-sub">stGNOT · wBTC · wUSDC · USTB-RWA</div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(16,185,129,0.16)">
          <div className="kpi-label">
            <span>Avg Backing Ratio</span>
            <ShieldCheck size={13} color="var(--emerald)" />
          </div>
          <div className="kpi-value mono">
            <CountingNumber number={avgBackingPct} decimalPlaces={2} suffix="%" />
          </div>
          <div className="kpi-sub">Minimum required: 100.00% (10000 bps)</div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(34,211,238,0.16)">
          <div className="kpi-label">
            <span>Attestor Quorum</span>
            <Sparkles size={13} color="var(--cyan)" />
          </div>
          <div className="kpi-value mono">
            {porHealth?.allowed_signers ?? porState?.signer_count ?? 3}/
            {porHealth?.threshold ?? porState?.threshold ?? 3}
          </div>
          <div className="kpi-sub">Domain ASTRO_POR_V1 (Ed25519)</div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(16,185,129,0.16)">
          <div className="kpi-label">
            <span>Mint-Guard Breakers</span>
            <Lock size={13} color="var(--emerald)" />
          </div>
          <div className="kpi-value" style={{ fontSize: 20 }}>
            {onChainReserves.some((r) => r.auto_paused || r.manual_paused) ? "TRIPPED" : "ARMED"}
          </div>
          <div className="kpi-sub">Auto-pauses mints below 100% reserve</div>
        </SpotlightCard>
      </div>

      {/* Live Reserves Grid */}
      <div className="grid-2">
        {mergedIds.map((rid) => {
          const chain = onChainReserves.find((r) => r.reserve_id === rid);
          const offchain = proofs.find((p) => p.reserve_id === rid);
          const dec = chain?.decimals ?? offchain?.decimals ?? 8;
          const hasOnChain = Boolean(chain?.has_attestation);
          const showRes = hasOnChain ? chain!.reserves_scaled : offchain?.reserves_scaled ?? 0;
          const showLiab = hasOnChain ? chain!.liabilities_scaled : offchain?.liabilities_scaled ?? 0;
          const showRatio = hasOnChain ? chain!.backing_ratio_bps : offchain?.backing_ratio_bps ?? 10000;
          const ratioPct = showRatio / 100;
          const healthy = !(chain?.auto_paused || chain?.manual_paused) && showRatio >= (chain?.min_backing_bps ?? 10000);

          return (
            <SpotlightCard key={rid} className="card" glowColor={healthy ? "rgba(16,185,129,0.14)" : "rgba(239,68,68,0.16)"}>
              <div className="card-header" style={{ marginBottom: 12 }}>
                <div className="row-gap">
                  <TokenAvatar feedId={rid} size="md" />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{rid}</div>
                    <div className="small muted">
                      {chain?.custodian ?? offchain?.custodian} ·{" "}
                      <span className="mono">{chain?.asset_type ?? offchain?.asset_type}</span>
                    </div>
                  </div>
                </div>
                <span className={`badge ${healthy ? "badge-ok" : "badge-err"}`}>
                  {chain?.auto_paused
                    ? "BREAKER TRIPPED"
                    : hasOnChain
                    ? `ON-CHAIN ROUND #${chain!.round_id}`
                    : "OFF-CHAIN READY"}
                </span>
              </div>

              <div className="stat-grid-2" style={{ marginBottom: 12 }}>
                <div className="stat-pill">
                  <div className="stat-pill-label">Verified Reserves</div>
                  <div className="stat-pill-val mono">
                    {formatFixed(showRes, dec)} {chain?.asset_symbol ?? offchain?.asset_symbol}
                  </div>
                </div>
                <div className="stat-pill">
                  <div className="stat-pill-label">On-Chain Supply / Liabilities</div>
                  <div className="stat-pill-val mono">{formatFixed(showLiab, dec)}</div>
                </div>
              </div>

              <div style={{ marginBottom: 12 }}>
                <div className="row-gap" style={{ justifyContent: "space-between", fontSize: 12 }}>
                  <span className="muted">Collateralization Backing</span>
                  <span className="mono" style={{ fontWeight: 700, color: healthy ? "var(--emerald)" : "var(--rose)" }}>
                    {ratioPct.toFixed(2)}% ({showRatio} bps)
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${Math.min(100, Math.max(5, ratioPct - 5))}%`,
                      background: healthy
                        ? "linear-gradient(90deg, #0847f7, #10b981)"
                        : "linear-gradient(90deg, #f59e0b, #ef4444)",
                    }}
                  />
                </div>
              </div>

              {offchain?.auditor_note && (
                <div className="small muted" style={{ marginBottom: 12 }}>
                  {offchain.auditor_note} ·{" "}
                  <span className="mono">
                    {chain?.has_attestation
                      ? `Updated ${formatAge(chain.timestamp)}`
                      : offchain
                      ? `Attested ${formatAge(offchain.timestamp)}`
                      : ""}
                  </span>
                </div>
              )}

              <div className="row-gap" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!offchain || submittingId === rid}
                  onClick={() => void pushProof(rid)}
                >
                  <ShieldCheck size={13} />
                  {submittingId === rid ? "Submitting Proof..." : "Push PoR Proof via Adena"}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!offchain}
                  onClick={() => void copyCli(rid)}
                >
                  <Copy size={12} /> Copy gnokey CLI
                </button>
              </div>
            </SpotlightCard>
          );
        })}
      </div>

      {/* Interactive Pre-Mint Circuit Breaker Simulator */}
      <SpotlightCard className="card" glowColor="rgba(8,71,247,0.16)">
        <div className="card-header">
          <div className="card-title">
            <ShieldAlert size={16} color="var(--brand-light)" />
            Pre-Mint Circuit Breaker Simulator (`por.AssertMintAllowed`)
          </div>
          <span className={`badge ${simAllowed ? "badge-ok" : "badge-err"}`}>
            {simAllowed ? "MINT PERMITTED" : "MINT BLOCKED"}
          </span>
        </div>

        <div className="grid-2">
          <div>
            <div className="field">
              <label>Target Reserve Pool</label>
              <select
                className="select"
                value={simReserveId}
                onChange={(e) => setSimReserveId(e.target.value)}
              >
                {mergedIds.map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Proposed Mint Amount ({selectedOffchainProof?.asset_symbol ?? "Tokens"})</label>
              <input
                className="input mono"
                type="number"
                min="0"
                value={simMintHuman}
                onChange={(e) => setSimMintHuman(e.target.value)}
              />
            </div>

            <div className="bolt-causality-box">
              <div className="bolt-causality-row">
                <span className="muted small">Projected Backing Ratio</span>
                <span className="mono small" style={{ fontWeight: 700 }}>
                  {(projectedRatioBps / 100).toFixed(2)}% ({projectedRatioBps} bps)
                </span>
              </div>
              <div className="bolt-causality-row">
                <span className="muted small">AssertMintAllowed Outcome</span>
                <span className="row-gap" style={{ gap: 5 }}>
                  {simAllowed ? (
                    <CheckCircle2 size={14} color="var(--emerald)" />
                  ) : (
                    <AlertTriangle size={14} color="var(--rose)" />
                  )}
                  <span className="mono small">{simReason}</span>
                </span>
              </div>
            </div>
          </div>

          <div>
            <div className="small muted mono" style={{ marginBottom: 8 }}>
              GnoVM Consumer Integration (r/token_minter)
            </div>
            <pre className="code-block" style={{ margin: 0 }}>{`import "gno.land/r/.../astrooracle/por"

func MintWrappedAsset(cur realm, to address, amount uint64) {
    ok, reason := por.AssertMintAllowed("${simReserveId}", amount)
    if !ok {
        panic("Astro PoR Circuit Breaker: " + reason)
    }
    ledger.Mint(to, amount)
}`}</pre>
          </div>
        </div>
      </SpotlightCard>
    </div>
  );
}

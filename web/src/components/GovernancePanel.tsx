import { useState } from "react";
import { AlertTriangle, Copy, Key, Lock, PlusCircle, Shield, ShieldAlert, UserCheck } from "lucide-react";
import { buildGnokeyCallCommand } from "../lib/adena";
import { copyToClipboard, truncateMiddle } from "../lib/format";
import type { AdenaAccount, NetworkConfig, OnChainState } from "../types/oracle";

interface GovernancePanelProps {
  network: NetworkConfig;
  onChainState: OnChainState | null;
  account: AdenaAccount | null;
  onCallOracle: (func: string, args: string[], label: string) => Promise<void>;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

type GovSection = "feeds" | "signers" | "circuit" | "roles";

export function GovernancePanel({
  network,
  onChainState,
  account,
  onCallOracle,
  onNotify,
}: GovernancePanelProps) {
  const [section, setSection] = useState<GovSection>("feeds");

  const [pauseFeedId, setPauseFeedId] = useState("GNOT/USD");
  const [signerPub, setSignerPub] = useState("");
  const [signerLabel, setSignerLabel] = useState("validator-4");
  const [thresholdInput, setThresholdInput] = useState(
    String(onChainState?.threshold ?? 3)
  );

  const [newFeedId, setNewFeedId] = useState("SOL/USD");
  const [decimals, setDecimals] = useState("8");
  const [heartbeat, setHeartbeat] = useState("300");
  const [maxDev, setMaxDev] = useState("1000");
  const [maxAge, setMaxAge] = useState("60");
  const [maxSkew, setMaxSkew] = useState("15");
  const [maxSpread, setMaxSpread] = useState("30");
  const [historyCap, setHistoryCap] = useState("32");

  const [newAdmin, setNewAdmin] = useState("");
  const [newGuardian, setNewGuardian] = useState("");

  const isAdmin = Boolean(account?.address && onChainState?.admin === account.address);
  const isGuardian = Boolean(
    account?.address &&
      (onChainState?.guardian === account.address || onChainState?.admin === account.address)
  );

  const copyCli = async (func: string, args: string[]) => {
    const cmd = buildGnokeyCallCommand({
      remote: network.rpcUrl,
      chainId: network.chainId,
      pkgPath: network.oracleRealm,
      func,
      args,
    });
    const ok = await copyToClipboard(cmd);
    onNotify(ok ? "info" : "error", ok ? `Copied ${func} CLI command` : "Copy failed", cmd);
  };

  const applyPreset = (id: string) => {
    setNewFeedId(id);
    setDecimals("8");
    setHeartbeat(id === "USDC/USD" ? "600" : "300");
    setMaxDev(id === "USDC/USD" ? "200" : "1000");
    setMaxAge("60");
    setMaxSkew("15");
    setMaxSpread("30");
    setHistoryCap("32");
  };

  const feedArgs = [newFeedId, decimals, heartbeat, maxDev, maxAge, maxSkew, maxSpread, historyCap];

  return (
    <div>
      <div className="hero-bar">
        <div>
          <div className="hero-eyebrow">Two-Tier Role Security</div>
          <h1 className="hero-title">Protocol Governance</h1>
          <div className="hero-sub">
            Execute Admin &amp; Guardian transactions via Adena Wallet or copy deterministic `gnokey` commands.
          </div>
        </div>

        <div className="row-gap">
          <span className={`badge ${isAdmin ? "badge-ok" : ""}`}>
            Admin: {onChainState?.admin ? truncateMiddle(onChainState.admin, 7, 5) : "—"}
          </span>
          <span className={`badge ${isGuardian ? "badge-warn" : ""}`}>
            Guardian: {onChainState?.guardian ? truncateMiddle(onChainState.guardian, 7, 5) : "—"}
          </span>
        </div>
      </div>

      {/* Segmented Navigation */}
      <div style={{ marginBottom: 18 }}>
        <div className="segmented" role="tablist" aria-label="Governance categories">
          {[
            { id: "feeds" as GovSection, label: "Feed Registry", icon: PlusCircle },
            { id: "signers" as GovSection, label: "Signers & Quorum", icon: Key },
            { id: "circuit" as GovSection, label: "Circuit Breaker", icon: ShieldAlert },
            { id: "roles" as GovSection, label: "Admin / Guardian", icon: Shield },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={section === id}
              className={`seg-btn ${section === id ? "active" : ""}`}
              onClick={() => setSection(id)}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>
      </div>

      {section === "feeds" && (
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <PlusCircle size={16} color="var(--indigo)" />
              Register or Update Price Feed (`RegisterFeed`)
            </div>
            <div className="row-gap">
              {["GNOT/USD", "BTC/USD", "ETH/USD", "USDC/USD", "ATOM/USD", "SOL/USD"].map((p) => (
                <button key={p} type="button" className="btn btn-sm" onClick={() => applyPreset(p)}>
                  {p}
                </button>
              ))}
            </div>
          </div>

          <div className="grid-3">
            <div className="field">
              <label>Feed ID</label>
              <input className="input mono" value={newFeedId} onChange={(e) => setNewFeedId(e.target.value)} />
            </div>
            <div className="field">
              <label>Decimals</label>
              <input className="input mono" value={decimals} onChange={(e) => setDecimals(e.target.value)} />
            </div>
            <div className="field">
              <label>Heartbeat (sec)</label>
              <input className="input mono" value={heartbeat} onChange={(e) => setHeartbeat(e.target.value)} />
            </div>
            <div className="field">
              <label>Max Deviation (bps)</label>
              <input className="input mono" value={maxDev} onChange={(e) => setMaxDev(e.target.value)} />
            </div>
            <div className="field">
              <label>Max Publish Age (sec)</label>
              <input className="input mono" value={maxAge} onChange={(e) => setMaxAge(e.target.value)} />
            </div>
            <div className="field">
              <label>Max Future Skew (sec)</label>
              <input className="input mono" value={maxSkew} onChange={(e) => setMaxSkew(e.target.value)} />
            </div>
            <div className="field">
              <label>Max Signer Spread (sec)</label>
              <input className="input mono" value={maxSpread} onChange={(e) => setMaxSpread(e.target.value)} />
            </div>
            <div className="field">
              <label>RingBuffer Capacity</label>
              <input className="input mono" value={historyCap} onChange={(e) => setHistoryCap(e.target.value)} />
            </div>
          </div>

          <div className="row-gap" style={{ marginTop: 8 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void onCallOracle("RegisterFeed", feedArgs, `Register ${newFeedId}`)}
            >
              Submit `RegisterFeed` via Adena
            </button>
            <button type="button" className="btn" onClick={() => void copyCli("RegisterFeed", feedArgs)}>
              <Copy size={13} /> Copy CLI Command
            </button>
          </div>
        </div>
      )}

      {section === "signers" && (
        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <div className="card-title">
                <UserCheck size={16} color="var(--cyan)" />
                Add / Remove Validator Signer
              </div>
            </div>

            <div className="field">
              <label>Ed25519 Public Key (64 hex chars)</label>
              <input
                className="input mono"
                placeholder="201a09d1f72e..."
                value={signerPub}
                onChange={(e) => setSignerPub(e.target.value.trim())}
              />
            </div>

            <div className="field">
              <label>Validator Label</label>
              <input
                className="input mono"
                value={signerLabel}
                onChange={(e) => setSignerLabel(e.target.value)}
              />
            </div>

            <div className="row-gap">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!signerPub}
                onClick={() => void onCallOracle("AddSigner", [signerPub, signerLabel], "AddSigner")}
              >
                AddSigner (Adena)
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={!signerPub}
                onClick={() => void onCallOracle("RemoveSigner", [signerPub], "RemoveSigner")}
              >
                RemoveSigner
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!signerPub}
                onClick={() => void copyCli("AddSigner", [signerPub, signerLabel])}
              >
                <Copy size={12} /> CLI
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div className="card-title">Quorum Threshold (`SetThreshold`)</div>
              <span className="badge badge-info mono">
                Current: {onChainState?.threshold ?? "—"} / {onChainState?.signer_count ?? "—"}
              </span>
            </div>

            <div className="field">
              <label>New M-of-N Signature Threshold</label>
              <input
                className="input mono"
                type="number"
                min="1"
                value={thresholdInput}
                onChange={(e) => setThresholdInput(e.target.value)}
              />
            </div>

            <div className="row-gap">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void onCallOracle("SetThreshold", [thresholdInput], "SetThreshold")}
              >
                Update Threshold via Adena
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void copyCli("SetThreshold", [thresholdInput])}
              >
                <Copy size={12} /> Copy CLI
              </button>
            </div>
          </div>
        </div>
      )}

      {section === "circuit" && (
        <div className="grid-2">
          <div className="card">
            <div className="card-header">
              <div className="card-title">
                <ShieldAlert size={16} color="var(--amber)" />
                Global Protocol Circuit Breaker
              </div>
              <span className={`badge ${onChainState?.global_paused ? "badge-err" : "badge-ok"}`}>
                {onChainState?.global_paused ? "GLOBAL PAUSED" : "OPERATIONAL"}
              </span>
            </div>
            <p className="small muted" style={{ marginTop: 0 }}>
              Guardian can trigger immediate emergency halt without multi-sig delay; only Admin can lift pause.
            </p>
            <div className="row-gap">
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => void onCallOracle("EmergencyPause", [], "EmergencyPause")}
              >
                <AlertTriangle size={13} /> EmergencyPause
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void onCallOracle("SetPaused", ["false"], "Unpause Protocol")}
              >
                Resume Protocol (Admin)
              </button>
              <button type="button" className="btn btn-sm" onClick={() => void copyCli("EmergencyPause", [])}>
                <Copy size={12} /> CLI
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div className="card-title">Feed-Level Pause Control</div>
            </div>
            <div className="field">
              <label>Target Asset Pair</label>
              <input
                className="input mono"
                value={pauseFeedId}
                onChange={(e) => setPauseFeedId(e.target.value)}
              />
            </div>
            <div className="row-gap">
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() =>
                  void onCallOracle("EmergencyPauseFeed", [pauseFeedId], `Pause ${pauseFeedId}`)
                }
              >
                Pause {pauseFeedId}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  void onCallOracle("SetFeedPaused", [pauseFeedId, "false"], `Resume ${pauseFeedId}`)
                }
              >
                Resume {pauseFeedId}
              </button>
            </div>
          </div>
        </div>
      )}

      {section === "roles" && (
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <Lock size={16} color="var(--indigo)" />
              Two-Step Admin Handover &amp; Guardian Isolation
            </div>
            {onChainState?.pending_admin && (
              <span className="badge badge-warn mono">
                Pending Admin: {truncateMiddle(onChainState.pending_admin, 7, 5)}
              </span>
            )}
          </div>

          <div className="grid-2">
            <div>
              <div className="field">
                <label>Candidate / New Admin Address (`g1...`)</label>
                <input
                  className="input mono"
                  placeholder="g1..."
                  value={newAdmin}
                  onChange={(e) => setNewAdmin(e.target.value.trim())}
                />
              </div>
              <div className="row-gap">
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!newAdmin}
                  onClick={() => void onCallOracle("ProposeAdmin", [newAdmin], "ProposeAdmin")}
                >
                  ProposeAdmin (2-Step)
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!onChainState?.pending_admin}
                  onClick={() => void onCallOracle("AcceptAdmin", [], "AcceptAdmin")}
                >
                  AcceptAdmin
                </button>
                {onChainState?.pending_admin && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void onCallOracle("CancelPendingAdmin", [], "CancelPendingAdmin")}
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={!newAdmin}
                  onClick={() => void onCallOracle("TransferAdmin", [newAdmin], "TransferAdmin")}
                >
                  Direct Transfer
                </button>
              </div>
            </div>

            <div>
              <div className="field">
                <label>New Guardian Address (`g1...`)</label>
                <input
                  className="input mono"
                  placeholder="g1..."
                  value={newGuardian}
                  onChange={(e) => setNewGuardian(e.target.value.trim())}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!newGuardian}
                onClick={() => void onCallOracle("SetGuardian", [newGuardian], "SetGuardian")}
              >
                SetGuardian via Adena
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

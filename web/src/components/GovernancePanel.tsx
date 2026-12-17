import { useEffect, useState } from "react";
import { AlertTriangle, Copy, Fuel, Key, Lock, PlusCircle, Shield, ShieldAlert, UserCheck } from "lucide-react";
import { buildGnokeyCallCommand } from "../lib/adena";
import { copyToClipboard, truncateMiddle } from "../lib/format";
import { fetchAccountUgnotBalance } from "../lib/gnoRpc";
import { AnimatedTabs } from "./animate-ui";
import type { AdenaAccount, NetworkConfig, OnChainState, ValidatorsReport } from "../types/oracle";

interface GovernancePanelProps {
  network: NetworkConfig;
  onChainState: OnChainState | null;
  validatorsReport?: ValidatorsReport | null;
  account: AdenaAccount | null;
  onCallOracle: (func: string, args: string[], label: string) => Promise<void>;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

type GovSection = "feeds" | "signers" | "circuit" | "roles";

export function GovernancePanel({
  network,
  onChainState,
  validatorsReport,
  account,
  onCallOracle,
  onNotify,
}: GovernancePanelProps) {
  const [section, setSection] = useState<GovSection>("feeds");

  const [pauseFeedId, setPauseFeedId] = useState("GNOT/USD");
  const [signerPub, setSignerPub] = useState("");
  const [signerLabel, setSignerLabel] = useState("validator-4");
  const [rotateOldPub, setRotateOldPub] = useState("");
  const [rotateNewPub, setRotateNewPub] = useState("");
  const [thresholdInput, setThresholdInput] = useState(
    String(onChainState?.threshold ?? 3)
  );

  const [newFeedId, setNewFeedId] = useState("SOL/USD");
  const [decimals, setDecimals] = useState("8");
  const [heartbeat, setHeartbeat] = useState("300");
  const [maxDev, setMaxDev] = useState("1000");
  const [maxDevCeiling, setMaxDevCeiling] = useState("3000");
  const [devStepPerHr, setDevStepPerHr] = useState("300");
  const [maxAge, setMaxAge] = useState("60");
  const [maxSkew, setMaxSkew] = useState("15");
  const [maxSpread, setMaxSpread] = useState("30");
  const [historyCap, setHistoryCap] = useState("32");

  const [newAdmin, setNewAdmin] = useState("");
  const [newGuardian, setNewGuardian] = useState("");
  const [forceSyncPacked, setForceSyncPacked] = useState("");
  const [fetchingForceSync, setFetchingForceSync] = useState(false);
  const [relayerUgnot, setRelayerUgnot] = useState<bigint | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (network.id === "mainnet") {
      fetch("/api/mainnet/relayer/health", { cache: "no-store" })
        .then(async (resp) => {
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          return (await resp.json()) as { balance_ugnot?: number; balance_known?: boolean };
        })
        .then((d) => {
          if (!cancelled && typeof d.balance_ugnot === "number" && (d.balance_known ?? true)) {
            setRelayerUgnot(BigInt(Math.max(0, Math.floor(d.balance_ugnot))));
          } else if (!cancelled && onChainState?.admin) {
            void fetchAccountUgnotBalance(network, onChainState.admin)
              .then((bal) => {
                if (!cancelled) setRelayerUgnot(bal);
              })
              .catch(() => {
                if (!cancelled) setRelayerUgnot(null);
              });
          }
        })
        .catch(() => {
          if (!cancelled) setRelayerUgnot(null);
        });
      return () => {
        cancelled = true;
      };
    }

    const gasAddress =
      (import.meta.env.VITE_RELAYER_ADDRESS as string | undefined)?.trim() ||
      onChainState?.admin ||
      "";
    if (!gasAddress) {
      setRelayerUgnot(null);
      return;
    }
    fetchAccountUgnotBalance(network, gasAddress)
      .then((bal) => {
        if (!cancelled) setRelayerUgnot(bal);
      })
      .catch(() => {
        if (!cancelled) setRelayerUgnot(null);
      });
    return () => {
      cancelled = true;
    };
  }, [network, onChainState?.admin]);

  const formatGnotBalance = (ugnot: bigint): string => {
    const whole = ugnot / 1_000_000n;
    const cents = (ugnot % 1_000_000n) / 10_000n;
    return `${whole.toString()}.${cents.toString().padStart(2, "0")}`;
  };

  const relayerLowThreshold = network.id === "mainnet" ? 2_000_000n : 15_000_000n;
  const relayerHealthyThreshold = network.id === "mainnet" ? 5_000_000n : 50_000_000n;

  const relayerBadgeClass =
    relayerUgnot === null
      ? ""
      : relayerUgnot >= relayerHealthyThreshold
      ? "badge-ok"
      : relayerUgnot >= relayerLowThreshold
      ? "badge-warn"
      : "badge-err";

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
    setHeartbeat("300");
    setMaxDev("1000");
    setMaxDevCeiling(id === "USDC/USD" ? "2500" : "3000");
    setDevStepPerHr(id === "USDC/USD" ? "200" : "300");
    setMaxAge("60");
    setMaxSkew("15");
    setMaxSpread("30");
    setHistoryCap("32");
  };

  // oracle_v2 ABI: ceiling and step immediately follow maxDeviationBps
  const feedArgs = [
    newFeedId,
    decimals,
    heartbeat,
    maxDev,
    maxDevCeiling,
    devStepPerHr,
    maxAge,
    maxSkew,
    maxSpread,
    historyCap,
  ];
  const updateFeedArgs = [
    newFeedId,
    heartbeat,
    maxDev,
    maxDevCeiling,
    devStepPerHr,
    maxAge,
    maxSkew,
    maxSpread,
  ];

  const [recoverFeedId, setRecoverFeedId] = useState("GNOT/USD");
  const [recoverBps, setRecoverBps] = useState("2000");
  const recoverFeed = onChainState?.feeds?.find((f) => f.feed_id === recoverFeedId) ?? null;
  const buildRecoverArgs = (bps: string) => {
    const isUsdc = recoverFeedId.toUpperCase() === "USDC/USD";
    const defaultCeil = isUsdc ? 2500 : 3000;
    const defaultStep = isUsdc ? 200 : 300;
    const parsedBps = Math.max(0, Number.parseInt(bps, 10) || 0);
    const baseCeil = recoverFeed?.max_deviation_ceiling_bps ?? defaultCeil;
    const ceiling = String(Math.min(5000, Math.max(parsedBps, baseCeil)));
    const step = String(recoverFeed?.deviation_step_bps_per_hour ?? defaultStep);
    return recoverFeed
      ? [
          recoverFeedId,
          String(recoverFeed.heartbeat_sec),
          bps,
          ceiling,
          step,
          String(recoverFeed.max_publish_age_sec),
          String(recoverFeed.max_future_skew_sec),
          String(recoverFeed.max_spread_sec),
        ]
      : [recoverFeedId, "300", bps, ceiling, step, "60", "15", "30"];
  };

  const handleFetchForceSyncBundle = async () => {
    setFetchingForceSync(true);
    try {
      const aggBase = (network.aggregatorUrl || "/api/pull").replace(/\/+$/, "");
      const resp = await fetch(`${aggBase}/v1/prices/${encodeURIComponent(recoverFeedId)}?fresh=1`);
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const bundle = (await resp.json()) as {
        packed_observations?: string;
        signer_count?: number;
        threshold?: number;
      };
      if (!bundle.packed_observations) {
        throw new Error("Empty packed_observations in pull response");
      }
      setForceSyncPacked(bundle.packed_observations);
      onNotify(
        "success",
        `Fetched Fresh ${recoverFeedId} Bundle`,
        `${bundle.signer_count ?? 0}/${bundle.threshold ?? 3} signatures ready for ForceSyncPricePacked`
      );
    } catch (err) {
      onNotify(
        "error",
        `Failed to fetch ${recoverFeedId} bundle`,
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setFetchingForceSync(false);
    }
  };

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
          {relayerUgnot !== null && (
            <span
              className={`badge ${relayerBadgeClass}`}
              title={
                relayerUgnot < relayerLowThreshold
                  ? "Relayer GNOT gas balance is low — top up to keep scheduled heartbeats running"
                  : `Scheduled ${network.label} heartbeat relayer GNOT balance`
              }
            >
              <Fuel size={12} />
              Relayer Gas: {formatGnotBalance(relayerUgnot)} GNOT
            </span>
          )}
        </div>
      </div>

      {/* Segmented Navigation with Animate UI glider */}
      <div style={{ marginBottom: 18 }}>
        <AnimatedTabs
          value={section}
          onChange={setSection}
          layoutId="gov-seg-glider"
          variant="segmented"
          ariaLabel="Governance categories"
          items={[
            { id: "feeds" as GovSection, label: "Feed Registry", icon: <PlusCircle size={14} /> },
            { id: "signers" as GovSection, label: "Signers & Quorum", icon: <Key size={14} /> },
            { id: "circuit" as GovSection, label: "Circuit Breaker", icon: <ShieldAlert size={14} /> },
            { id: "roles" as GovSection, label: "Admin / Guardian", icon: <Shield size={14} /> },
          ]}
        />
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
              <label>Deviation Ceiling (bps, &le; 5000)</label>
              <input
                className="input mono"
                value={maxDevCeiling}
                onChange={(e) => setMaxDevCeiling(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Deviation Step (bps / hr)</label>
              <input
                className="input mono"
                value={devStepPerHr}
                onChange={(e) => setDevStepPerHr(e.target.value)}
              />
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
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                void onCallOracle("UpdateFeedConfig", updateFeedArgs, `Update ${newFeedId} config`)
              }
            >
              Update Existing Feed (`UpdateFeedConfig`)
            </button>
            <button type="button" className="btn" onClick={() => void copyCli("UpdateFeedConfig", updateFeedArgs)}>
              <Copy size={13} /> Copy Update CLI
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
              <div className="card-title">
                Quorum Threshold (<code>SetThreshold</code>)
              </div>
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

            <div className="row-gap" style={{ marginBottom: 12, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setThresholdInput("3")}
              >
                Set 3 (for 3-of-5)
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setThresholdInput("5")}
              >
                Set 5 (for 5-of-9)
              </button>
            </div>

            {(() => {
              const targetM = Number.parseInt(thresholdInput, 10) || 0;
              const registeredN = onChainState?.signer_count ?? 0;
              const onlineN = validatorsReport?.online_count ?? registeredN;
              if (targetM > 0 && registeredN > 0 && targetM > registeredN) {
                return (
                  <div className="badge badge-err" style={{ display: "block", marginBottom: 12, padding: "8px 10px" }}>
                    Warning: Target threshold {targetM} exceeds active registered signers ({registeredN}). Add signers first.
                  </div>
                );
              }
              if (targetM > 0 && onlineN > 0 && targetM > onlineN) {
                return (
                  <div className="badge badge-warn" style={{ display: "block", marginBottom: 12, padding: "8px 10px" }}>
                    Caution: Currently only {onlineN} validator(s) online in telemetry — raising threshold to {targetM} before nodes report online will halt updates.
                  </div>
                );
              }
              return null;
            })()}

            <div className="row-gap" style={{ marginBottom: 16 }}>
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

            <div style={{ borderTop: "1px solid var(--border)", paddingTop: 12 }}>
              <div style={{ fontWeight: 600, fontSize: 13.5, marginBottom: 8 }}>
                Zero-Downtime Key Rotation Helper
              </div>
              <div className="grid-2" style={{ gap: 8, marginBottom: 10 }}>
                <input
                  className="input mono small"
                  placeholder="Old PubKey (64 hex)"
                  value={rotateOldPub}
                  onChange={(e) => setRotateOldPub(e.target.value.trim())}
                />
                <input
                  className="input mono small"
                  placeholder="New PubKey (64 hex)"
                  value={rotateNewPub}
                  onChange={(e) => setRotateNewPub(e.target.value.trim())}
                />
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  const oldHex = rotateOldPub || "<old_64_hex_pubkey>";
                  const newHex = rotateNewPub || "<new_64_hex_pubkey>";
                  const addCmd = buildGnokeyCallCommand({
                    remote: network.rpcUrl,
                    chainId: network.chainId,
                    pkgPath: network.oracleRealm,
                    func: "AddSigner",
                    args: [newHex, "rotated-validator"],
                  });
                  const rmCmd = buildGnokeyCallCommand({
                    remote: network.rpcUrl,
                    chainId: network.chainId,
                    pkgPath: network.oracleRealm,
                    func: "RemoveSigner",
                    args: [oldHex],
                  });
                  const aggUrl = (network.aggregatorUrl || "/api/pull").replace(/\/+$/, "");
                  const healthCheckUrl = aggUrl.startsWith("http")
                    ? `${aggUrl}/v1/validators`
                    : `https://www.astroteam.site${aggUrl}/v1/validators`;
                  const runbook = `# Step 1: Whitelist replacement signer first\n${addCmd}\n\n# Step 2: Start new signer seed & verify online: true in telemetry\ncurl -s ${healthCheckUrl}\n\n# Step 3: Revoke old key only after new key is online\n${rmCmd}`;
                  void copyToClipboard(runbook).then((ok) =>
                    onNotify(ok ? "info" : "error", ok ? "Copied Key Rotation Runbook" : "Copy failed")
                  );
                }}
              >
                <Copy size={12} /> Copy 3-Step Rotation Runbook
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

          <div className="card">
            <div className="card-header">
              <div className="card-title">
                <ShieldAlert size={16} color="var(--amber)" />
                Deviation Breaker Recovery (`UpdateFeedConfig`)
              </div>
              {recoverFeed && (
                <span className="badge badge-info mono">
                  Base: {recoverFeed.max_deviation_bps} &middot; Eff:{" "}
                  {recoverFeed.effective_max_deviation_bps ?? recoverFeed.max_deviation_bps} &middot; Ceil:{" "}
                  {recoverFeed.max_deviation_ceiling_bps ?? "—"} bps (+
                  {recoverFeed.deviation_step_bps_per_hour ?? 0}/hr)
                </span>
              )}
            </div>
            <p className="small muted" style={{ marginTop: 0 }}>
              If a feed stayed stale while the market moved more than its max deviation, temporarily widen
              the limit (ceiling auto-clamped &le; 5000 bps) or use ForceSyncPricePacked below.
            </p>
            <div className="grid-2" style={{ gap: 10 }}>
              <div className="field">
                <label>Feed</label>
                <input
                  className="input mono"
                  value={recoverFeedId}
                  onChange={(e) => setRecoverFeedId(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Temporary Max Deviation (bps)</label>
                <input
                  className="input mono"
                  value={recoverBps}
                  onChange={(e) => setRecoverBps(e.target.value)}
                />
              </div>
            </div>
            <div className="row-gap" style={{ flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() =>
                  void onCallOracle(
                    "UpdateFeedConfig",
                    buildRecoverArgs(recoverBps),
                    `Widen ${recoverFeedId} breaker to ${recoverBps} bps`
                  )
                }
              >
                1. Widen to {recoverBps} bps (Adena)
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  void onCallOracle(
                    "UpdateFeedConfig",
                    buildRecoverArgs("1000"),
                    `Restore ${recoverFeedId} breaker to 1000 bps`
                  )
                }
              >
                2. Restore to 1000 bps (Adena)
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void copyCli("UpdateFeedConfig", buildRecoverArgs(recoverBps))}
              >
                <Copy size={12} /> CLI
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div className="card-title">
                <ShieldAlert size={16} color="var(--brand-light)" />
                Emergency Force Sync (`ForceSyncPricePacked`)
              </div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={fetchingForceSync}
                onClick={() => void handleFetchForceSyncBundle()}
              >
                {fetchingForceSync ? "Fetching..." : `Fetch Fresh ${recoverFeedId} Bundle`}
              </button>
            </div>
            <p className="small muted" style={{ marginTop: 0 }}>
              Admin-only recovery on <span className="mono">oracle_v2</span>: bypasses deviation and TWAP
              bounds for one sync while still verifying fresh M-of-N Ed25519 signatures and per-signer
              anti-replay.
            </p>
            <div className="field">
              <label>Packed M-of-N Observations ({recoverFeedId})</label>
              <textarea
                className="input mono"
                rows={3}
                placeholder="Paste or fetch packed M-of-N observations (price,ts,pub,sig;...)"
                value={forceSyncPacked}
                onChange={(e) => setForceSyncPacked(e.target.value)}
              />
            </div>
            <div className="row-gap" style={{ flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!forceSyncPacked.trim()}
                onClick={() =>
                  void onCallOracle(
                    "ForceSyncPricePacked",
                    [recoverFeedId, forceSyncPacked.trim()],
                    `ForceSync ${recoverFeedId}`
                  )
                }
              >
                Submit ForceSyncPricePacked (Adena)
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  void copyCli("ForceSyncPricePacked", [
                    recoverFeedId,
                    forceSyncPacked.trim() || "<packed-observations>",
                  ])
                }
              >
                <Copy size={12} /> Copy CLI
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

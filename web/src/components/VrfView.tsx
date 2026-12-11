import { useState } from "react";
import {
  CheckCircle2,
  Copy,
  Dices,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
} from "lucide-react";
import { CountingNumber, SpotlightCard } from "./animate-ui";
import { buildGnokeyCallCommand } from "../lib/adena";
import { copyToClipboard, formatAge, truncateMiddle } from "../lib/format";
import { requestVrfProof, verifyVrfProof } from "../lib/vrfApi";
import type {
  AdenaAccount,
  NetworkConfig,
  VrfHealth,
  VrfProveResponse,
  VrfRealmState,
  VrfVerifyResponse,
} from "../types/oracle";

interface VrfViewProps {
  network: NetworkConfig;
  account: AdenaAccount | null;
  vrfHealth: VrfHealth | null;
  vrfState: VrfRealmState | null;
  chainHeight?: number;
  onRequestRandomWords: (seed: string, numWords: number, memo: string) => Promise<void>;
  onFulfillRandomWords: (requestId: string | number, packedProofs: string) => Promise<void>;
  onCancelExpiredRequest: (requestId: number) => Promise<void>;
  onRefresh: () => void;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

function generateRandomHexSeed(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function computeRollPreview(wordStr?: string): {
  d100: number;
  d20: number;
  rarity: string;
  color: string;
} | null {
  if (!wordStr) return null;
  try {
    const val = BigInt(wordStr);
    const d100 = Number((val % 100n) + 1n);
    const d20 = Number(((val >> 8n) % 20n) + 1n);
    let rarity = "Common";
    let color = "var(--text-secondary)";
    if (d100 === 100) {
      rarity = "Mythic";
      color = "var(--amber)";
    } else if (d100 >= 95) {
      rarity = "Legendary";
      color = "#f59e0b";
    } else if (d100 >= 80) {
      rarity = "Epic";
      color = "#a855f7";
    } else if (d100 >= 50) {
      rarity = "Rare";
      color = "var(--cyan)";
    }
    return { d100, d20, rarity, color };
  } catch {
    return null;
  }
}

export function VrfView({
  network,
  account,
  vrfHealth,
  vrfState,
  chainHeight,
  onRequestRandomWords,
  onFulfillRandomWords,
  onCancelExpiredRequest,
  onRefresh,
  onNotify,
}: VrfViewProps) {
  const vrfRealm =
    network.vrfRealm ||
    vrfHealth?.vrf_realm ||
    network.vaultRealm.replace(/\/demo_vault(_v2)?$/, "/vrf") ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/vrf";

  const [requestId, setRequestId] = useState("1");
  const [seed, setSeed] = useState("lootbox-season-1");
  const [memo, setMemo] = useState("");
  const [requester, setRequester] = useState(
    account?.address || "g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x"
  );
  const [requestHeight, setRequestHeight] = useState(String(chainHeight || 1778128));
  const [numWords, setNumWords] = useState("4");

  const [proving, setProving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [proveResult, setProveResult] = useState<VrfProveResponse | null>(null);
  const [verifyResult, setVerifyResult] = useState<VrfVerifyResponse | null>(null);

  const threshold = vrfState?.threshold ?? vrfHealth?.threshold ?? 3;
  const signerCount = vrfState?.signer_count ?? vrfHealth?.allowed_signers ?? 3;
  const rollPreview = computeRollPreview(proveResult?.words?.[0]);

  const allRequests = [
    ...(vrfState?.active_requests ?? []),
    ...(vrfState?.recent_requests ?? []),
  ];

  const handleProve = async () => {
    setProving(true);
    setVerifyResult(null);
    try {
      const reqIdNum = Math.max(1, Number.parseInt(requestId, 10) || 1);
      const reqHNum = Math.max(1, Number.parseInt(requestHeight, 10) || 1);
      const wordsNum = Math.min(8, Math.max(1, Number.parseInt(numWords, 10) || 1));
      const res = await requestVrfProof(network.vrfUrl, {
        request_id: reqIdNum,
        seed: seed.trim() || "astro-vrf-seed",
        requester: requester.trim() || account?.address || "g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x",
        request_height: reqHNum,
        num_words: wordsNum,
        vrf_realm: vrfRealm,
      });
      setProveResult(res);
      onNotify(
        "success",
        "M-of-N VRF proof generated",
        `Request #${res.request_id} · ${res.signer_count}/${res.threshold} signers`
      );
    } catch (err) {
      onNotify("error", "VRF proof generation failed", err instanceof Error ? err.message : String(err));
    } finally {
      setProving(false);
    }
  };

  const handleVerify = async () => {
    if (!proveResult) {
      onNotify("error", "Generate a VRF proof first");
      return;
    }
    setVerifying(true);
    try {
      const res = await verifyVrfProof(network.vrfUrl, proveResult);
      setVerifyResult(res);
      onNotify(
        res.valid ? "success" : "error",
        res.valid ? "VRF proof verified" : "VRF verification failed",
        `${res.verified_count}/${res.threshold} valid signatures · output_matched=${String(res.output_matched)}`
      );
    } catch (err) {
      onNotify("error", "VRF verification error", err instanceof Error ? err.message : String(err));
    } finally {
      setVerifying(false);
    }
  };

  const handleOnChainRequest = async () => {
    setSubmitting("request");
    try {
      const wordsNum = Math.min(8, Math.max(1, Number.parseInt(numWords, 10) || 1));
      await onRequestRandomWords(seed.trim() || "astro-vrf-seed", wordsNum, memo.trim());
    } finally {
      setSubmitting(null);
    }
  };

  const handleOnChainFulfill = async () => {
    if (!proveResult) {
      onNotify("error", "Generate an off-chain VRF proof before fulfilling");
      return;
    }
    setSubmitting("fulfill");
    try {
      await onFulfillRandomWords(proveResult.request_id, proveResult.packed_proofs);
    } finally {
      setSubmitting(null);
    }
  };

  const handleCopyCli = async (mode: "request" | "fulfill") => {
    if (mode === "request") {
      const wordsNum = Math.min(8, Math.max(1, Number.parseInt(numWords, 10) || 1));
      const cmd = buildGnokeyCallCommand({
        remote: network.rpcUrl,
        chainId: network.chainId,
        pkgPath: vrfRealm,
        func: "RequestRandomWords",
        args: [seed.trim() || "astro-vrf-seed", String(wordsNum), memo.trim()],
      });
      const ok = await copyToClipboard(cmd);
      if (ok) onNotify("info", "Copied RequestRandomWords gnokey command");
      return;
    }
    if (!proveResult) {
      onNotify("error", "Generate a VRF proof first");
      return;
    }
    const cmd = buildGnokeyCallCommand({
      remote: network.rpcUrl,
      chainId: network.chainId,
      pkgPath: vrfRealm,
      func: "FulfillRandomWords",
      args: [String(proveResult.request_id), proveResult.packed_proofs],
    });
    const ok = await copyToClipboard(cmd);
    if (ok) onNotify("info", "Copied FulfillRandomWords gnokey command");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="hero-bar">
        <div>
          <div className="hero-eyebrow">
            <Dices size={12} /> Phase J · Astro VRF ({network.chainId})
            <span className="badge badge-ok" style={{ marginLeft: 8 }}>
              API Live
            </span>
          </div>
          <h1 className="hero-title">Astro VRF (Verifiable Randomness)</h1>
          <div className="hero-sub">
            Commit-then-fulfill verifiable random words for gaming, raffles, and lotteries via{" "}
            <span className="mono">{truncateMiddle(vrfRealm, 24, 12)}</span>
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={onRefresh}>
          <RefreshCw size={13} /> Refresh State
        </button>
      </div>

      {/* Cryptographic Scheme Transparency Notice */}
      <div
        className="alert-banner"
        style={{
          borderColor: "rgba(34, 211, 238, 0.35)",
          background: "rgba(34, 211, 238, 0.06)",
        }}
      >
        <div className="row-gap" style={{ gap: 10 }}>
          <ShieldCheck size={16} color="var(--cyan)" />
          <span className="small">
            <strong>Cryptographic Mode:</strong> Today <code className="mono">ASTRO_VRF_V1</code> uses{" "}
            <strong>deterministic RFC 8032 M-of-N Ed25519 quorum hashing</strong> on GnoVM (canonical ascending{" "}
            <code className="mono">pubKeyHex</code> ordering + <code className="mono">sig[63]&amp;0xe0 == 0</code>{" "}
            malleability rejection + domain <code className="mono">ASTRO_VRF_OUT_V1</code>).{" "}
            <strong>BLS12-381 unique threshold signatures</strong> will be added once GnoVM pairing precompiles arrive.
          </span>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="kpi-grid">
        <SpotlightCard className="kpi-card" glowColor="rgba(8,71,247,0.16)">
          <div className="kpi-label">
            <span>VRF Domain</span>
            <Dices size={13} color="var(--brand-light)" />
          </div>
          <div className="kpi-value mono" style={{ fontSize: 18 }}>
            {vrfHealth?.domain ?? "ASTRO_VRF_V1"}
          </div>
          <div className="kpi-sub">Deterministic Ed25519 Quorum</div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(34,211,238,0.16)">
          <div className="kpi-label">
            <span>Quorum Threshold</span>
            <Sparkles size={13} color="var(--cyan)" />
          </div>
          <div className="kpi-value mono">
            {threshold}/{signerCount}
          </div>
          <div className="kpi-sub">
            {vrfHealth?.isolated_keys ? "Isolated VRF keys" : "Shared quorum dev keys"}
          </div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(16,185,129,0.16)">
          <div className="kpi-label">
            <span>On-Chain Requests</span>
            <CheckCircle2 size={13} color="var(--emerald)" />
          </div>
          <div className="kpi-value mono">
            <CountingNumber number={vrfState?.total_requests ?? 0} />
          </div>
          <div className="kpi-sub">
            {vrfState
              ? `${vrfState.active_count} pending · ${vrfState.fulfilled_count} fulfilled`
              : "Realm staged for deployment"}
          </div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(245,158,11,0.16)">
          <div className="kpi-label">
            <span>Delay &amp; Window</span>
            <Terminal size={13} color="var(--amber)" />
          </div>
          <div className="kpi-value mono" style={{ fontSize: 18 }}>
            {vrfState?.min_confirm_blocks ?? 1} / {vrfState?.max_fulfill_blocks ?? 200} blks
          </div>
          <div className="kpi-sub">Min confirm delay / max fulfill window</div>
        </SpotlightCard>
      </div>

      {/* Interactive Playground */}
      <div className="grid-2">
        <SpotlightCard className="card" glowColor="rgba(8,71,247,0.15)">
          <div className="card-header" style={{ marginBottom: 14 }}>
            <div>
              <div className="card-title">Off-Chain VRF Quorum Playground</div>
              <div className="card-sub">
                Call <code className="mono">POST /api/vrf/v1/prove</code> &amp;{" "}
                <code className="mono">/v1/verify</code> matching <code className="mono">vrf.gno</code>
              </div>
            </div>
          </div>

          <div style={{ display: "grid", gap: 10 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div className="field">
                <label>Request ID</label>
                <input
                  className="input mono"
                  value={requestId}
                  onChange={(e) => setRequestId(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Num Words (1–8)</label>
                <input
                  className="input mono"
                  type="number"
                  min={1}
                  max={8}
                  value={numWords}
                  onChange={(e) => setNumWords(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <div className="row-between" style={{ marginBottom: 4 }}>
                <label style={{ marginBottom: 0 }}>Commit Seed</label>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={() => setSeed(`seed-${generateRandomHexSeed()}`)}
                >
                  Randomize Seed
                </button>
              </div>
              <input
                className="input mono"
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                placeholder="lootbox-season-1"
              />
            </div>

            <div className="field">
              <label>On-Chain Memo (optional)</label>
              <input
                className="input"
                value={memo}
                onChange={(e) => setMemo(e.target.value)}
                placeholder="optional memo"
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 10 }}>
              <div className="field">
                <label>Requester Address</label>
                <input
                  className="input mono"
                  value={requester}
                  onChange={(e) => setRequester(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Commit Height</label>
                <input
                  className="input mono"
                  value={requestHeight}
                  onChange={(e) => setRequestHeight(e.target.value)}
                />
              </div>
            </div>

            <div className="row-gap" style={{ flexWrap: "wrap", gap: 8, marginTop: 4 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={proving}
                onClick={() => void handleProve()}
              >
                <Play size={13} /> {proving ? "Signing..." : "Generate M-of-N Proof"}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!proveResult || verifying}
                onClick={() => void handleVerify()}
              >
                <ShieldCheck size={13} /> {verifying ? "Verifying..." : "Verify Proof Quorum"}
              </button>
            </div>

            <div className="row-gap" style={{ flexWrap: "wrap", gap: 8, paddingTop: 6, borderTop: "1px solid var(--border)" }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!account || submitting !== null}
                onClick={() => void handleOnChainRequest()}
              >
                <Dices size={13} />{" "}
                {submitting === "request" ? "Signing..." : "RequestRandomWords (Adena)"}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void handleCopyCli("request")}>
                <Copy size={13} /> Request CLI
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!account || !proveResult || submitting !== null}
                onClick={() => void handleOnChainFulfill()}
              >
                <CheckCircle2 size={13} />{" "}
                {submitting === "fulfill" ? "Submitting..." : "FulfillRandomWords (Adena)"}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={!proveResult}
                onClick={() => void handleCopyCli("fulfill")}
              >
                <Copy size={13} /> Fulfill CLI
              </button>
            </div>
          </div>
        </SpotlightCard>

        {/* Proof Output & Game Roll Preview */}
        <SpotlightCard className="card" glowColor="rgba(34,211,238,0.14)">
          <div className="card-header" style={{ marginBottom: 12 }}>
            <div>
              <div className="card-title">Proof Output &amp; Game Roll Preview</div>
              <div className="card-sub">
                Exact SHA-256 expansion of <code className="mono">ASTRO_VRF_OUT_V1</code> across sorted Ed25519 signers
              </div>
            </div>
            {proveResult && (
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={async () => {
                  const ok = await copyToClipboard(proveResult.packed_proofs);
                  if (ok) onNotify("info", "Copied packed_proofs hex");
                }}
              >
                <Copy size={12} /> packed_proofs
              </button>
            )}
          </div>

          {!proveResult ? (
            <div className="small muted" style={{ padding: "24px 0" }}>
              Click <strong>Generate M-of-N Proof</strong> to derive deterministic verifiable random words and inspect the packed on-chain proof payload.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {rollPreview && (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(3, 1fr)",
                    gap: 10,
                    padding: 12,
                    borderRadius: 10,
                    background: "rgba(255,255,255,0.03)",
                    border: "1px solid var(--border)",
                  }}
                >
                  <div>
                    <div className="small muted">d100 Roll</div>
                    <div className="mono" style={{ fontSize: 22, fontWeight: 700 }}>
                      {rollPreview.d100}
                    </div>
                  </div>
                  <div>
                    <div className="small muted">d20 Roll</div>
                    <div className="mono" style={{ fontSize: 22, fontWeight: 700 }}>
                      {rollPreview.d20}
                    </div>
                  </div>
                  <div>
                    <div className="small muted">Lootbox Tier</div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: rollPreview.color }}>
                      {rollPreview.rarity}
                    </div>
                  </div>
                </div>
              )}

              <div>
                <div className="small muted">Output Seed Digest (<code className="mono">output_hex</code>)</div>
                <div className="mono small" style={{ wordBreak: "break-all" }}>
                  {proveResult.output_hex}
                </div>
              </div>

              <div>
                <div className="small muted">Derived Random Words (<code className="mono">uint64[]</code>)</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
                  {proveResult.words.map((w, idx) => (
                    <span key={idx} className="badge mono">
                      #{idx}: {w}
                    </span>
                  ))}
                </div>
              </div>

              {verifyResult && (
                <div
                  className="small"
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    border: `1px solid ${verifyResult.valid ? "rgba(16,185,129,0.4)" : "rgba(239,68,68,0.4)"}`,
                    background: verifyResult.valid ? "rgba(16,185,129,0.08)" : "rgba(239,68,68,0.08)",
                  }}
                >
                  <strong>Verify Result:</strong> valid={String(verifyResult.valid)} · quorum_met={String(verifyResult.quorum_met)} · output_matched={String(verifyResult.output_matched)} ({verifyResult.verified_count}/{verifyResult.threshold})
                </div>
              )}

              <div>
                <div className="small muted">Sorted Quorum Signers ({proveResult.proofs.length})</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
                  {proveResult.proofs.map((p) => (
                    <div key={p.pub_key_hex} className="row-between mono small">
                      <span>{truncateMiddle(p.pub_key_hex, 12, 10)}</span>
                      <span className="muted">{truncateMiddle(p.signature_hex, 12, 10)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </SpotlightCard>
      </div>

      {/* On-Chain VRF Requests Table */}
      <div className="card">
        <div className="card-header" style={{ marginBottom: 12 }}>
          <div>
            <div className="card-title">On-Chain VRF Requests</div>
            <div className="card-sub">
              Active pending requests and recent bounded RingBuffer fulfillments from <code className="mono">ExportVRFJSON()</code>
            </div>
          </div>
          {!vrfState && (
            <span className="badge badge-warn">
              Onyx Realm Staged (deploy-phase-hj.ps1)
            </span>
          )}
        </div>

        {allRequests.length === 0 ? (
          <div className="small muted" style={{ padding: "14px 0" }}>
            {vrfState
              ? "No on-chain VRF requests yet. Connect Adena and click RequestRandomWords to create request #1."
              : "On-chain vrf realm is staged in scripts/deploy-phase-hj.ps1; off-chain M-of-N VRF proving and verification are live above."}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Status</th>
                  <th>Requester</th>
                  <th>Seed</th>
                  <th>Words</th>
                  <th>Height / Age</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {allRequests.map((req) => (
                  <tr key={`${req.id}-${req.status}`}>
                    <td className="mono">#{req.id}</td>
                    <td>
                      <span
                        className={`badge ${
                          req.status === "FULFILLED"
                            ? "badge-ok"
                            : req.status === "PENDING"
                            ? "badge-warn"
                            : "badge-info"
                        }`}
                      >
                        {req.status}
                      </span>
                    </td>
                    <td className="mono small">{truncateMiddle(req.requester, 10, 6)}</td>
                    <td className="mono small">{truncateMiddle(req.seed, 16, 8)}</td>
                    <td className="mono">{req.words?.length ?? req.num_words}</td>
                    <td className="mono small">
                      #{req.request_height} · {formatAge(req.request_time)}
                    </td>
                    <td>
                      <div className="row-gap" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() => {
                            setRequestId(String(req.id));
                            setSeed(req.seed);
                            setRequester(req.requester);
                            setRequestHeight(String(req.request_height));
                            setNumWords(String(req.num_words));
                            setMemo(req.memo ?? "");
                            onNotify("info", `Loaded request #${req.id} into VRF playground`);
                          }}
                        >
                          Prefill
                        </button>
                        {req.status === "PENDING" && account && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-xs"
                            onClick={() => void onCancelExpiredRequest(req.id)}
                          >
                            <Trash2 size={12} /> Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

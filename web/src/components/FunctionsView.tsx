import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Lock,
  Play,
  RefreshCw,
  ShieldCheck,
  Terminal,
  Trash2,
  Webhook,
} from "lucide-react";
import { CountingNumber, SpotlightCard } from "./animate-ui";
import { buildGnokeyCallCommand } from "../lib/adena";
import { copyToClipboard, formatAge, truncateMiddle } from "../lib/format";
import {
  executeAstroFunction,
  fetchFunctionsPresets,
  verifyAstroFunction,
} from "../lib/functionsApi";
import type {
  AdenaAccount,
  FunctionPresetItem,
  FunctionsExecuteResponse,
  FunctionsHealth,
  FunctionsRealmState,
  FunctionsVerifyResponse,
  NetworkConfig,
} from "../types/oracle";

interface FunctionsViewProps {
  network: NetworkConfig;
  account: AdenaAccount | null;
  functionsHealth: FunctionsHealth | null;
  functionsState: FunctionsRealmState | null;
  onSendRequest: (
    url: string,
    jsonPath: string,
    valueType: "STRING" | "UINT64" | "INT64" | "BOOL",
    memo: string
  ) => Promise<void>;
  onFulfillRequest: (
    requestId: string | number,
    httpStatus: number,
    resultValue: string,
    packedAttestations: string
  ) => Promise<void>;
  onCancelExpiredRequest: (requestId: number) => Promise<void>;
  onRefresh: () => void;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

export function FunctionsView({
  network,
  account,
  functionsHealth,
  functionsState,
  onSendRequest,
  onFulfillRequest,
  onCancelExpiredRequest,
  onRefresh,
  onNotify,
}: FunctionsViewProps) {
  const functionsRealm =
    network.functionsRealm ||
    functionsHealth?.functions_realm ||
    network.vaultRealm.replace(/\/demo_vault(_v2)?$/, "/functions") ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/functions";

  const [presets, setPresets] = useState<FunctionPresetItem[]>([]);
  const [allowedHosts, setAllowedHosts] = useState<string[]>(
    functionsHealth?.allowed_hosts ?? []
  );
  const [requestId, setRequestId] = useState("1");
  const [url, setUrl] = useState("https://api.exchange.coinbase.com/products/BTC-USD/ticker");
  const [jsonPath, setJsonPath] = useState("$.price");
  const [valueType, setValueType] = useState<"STRING" | "UINT64" | "INT64" | "BOOL">("STRING");
  const [memo, setMemo] = useState("");

  const [executing, setExecuting] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [execResult, setExecResult] = useState<FunctionsExecuteResponse | null>(null);
  const [verifyResult, setVerifyResult] = useState<FunctionsVerifyResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetchFunctionsPresets(network.functionsUrl)
      .then((res) => {
        if (!active) return;
        setPresets(res.presets ?? []);
        if (res.allowed_hosts?.length) {
          setAllowedHosts(res.allowed_hosts);
        }
      })
      .catch(() => {
        // Keep existing state if presets call is unavailable
      });
    return () => {
      active = false;
    };
  }, [network.functionsUrl]);

  const effectiveHosts = allowedHosts.length
    ? allowedHosts
    : functionsHealth?.allowed_hosts ?? [];

  const threshold = functionsState?.threshold ?? functionsHealth?.threshold ?? 3;
  const signerCount = functionsState?.signer_count ?? functionsHealth?.allowed_signers ?? 3;

  const allRequests = [
    ...(functionsState?.active_requests ?? []),
    ...(functionsState?.recent_requests ?? []),
  ];

  const handleExecute = async () => {
    if (!jsonPath.trim()) {
      onNotify("error", "Missing JSONPath", "JSONPath is required (1–128 chars; use $ for root scalar).");
      return;
    }
    setExecuting(true);
    setVerifyResult(null);
    try {
      const reqIdNum = Math.max(1, Number.parseInt(requestId, 10) || 1);
      const res = await executeAstroFunction(network.functionsUrl, {
        request_id: reqIdNum,
        url: url.trim(),
        json_path: jsonPath.trim(),
        value_type: valueType,
        functions_realm: functionsRealm,
      });
      setExecResult(res);
      onNotify(
        "success",
        "HTTPS function attested",
        `${res.result_value} (HTTP ${res.http_status} · ${res.latency_ms}ms · ${res.signer_count}/${res.threshold} signers)`
      );
    } catch (err) {
      onNotify(
        "error",
        "Function execution failed",
        err instanceof Error ? err.message : String(err)
      );
    } finally {
      setExecuting(false);
    }
  };

  const handleVerify = async () => {
    if (!execResult) {
      onNotify("error", "Execute a function attestation first");
      return;
    }
    setVerifying(true);
    try {
      const res = await verifyAstroFunction(network.functionsUrl, execResult);
      setVerifyResult(res);
      onNotify(
        res.valid ? "success" : "error",
        res.valid ? "Function attestation verified" : "Verification failed",
        `${res.verified_count}/${res.threshold} signatures · spread ${res.spread_sec}s`
      );
    } catch (err) {
      onNotify("error", "Verification error", err instanceof Error ? err.message : String(err));
    } finally {
      setVerifying(false);
    }
  };

  const handleOnChainSend = async () => {
    if (!jsonPath.trim()) {
      onNotify("error", "Missing JSONPath", "JSONPath is required (1–128 chars; use $ for root scalar).");
      return;
    }
    setSubmitting("send");
    try {
      await onSendRequest(url.trim(), jsonPath.trim(), valueType, memo.trim());
    } finally {
      setSubmitting(null);
    }
  };

  const handleOnChainFulfill = async () => {
    if (!execResult) {
      onNotify("error", "Execute an off-chain function attestation first");
      return;
    }
    setSubmitting("fulfill");
    try {
      await onFulfillRequest(
        execResult.request_id,
        execResult.http_status,
        execResult.result_value,
        execResult.packed_attestations
      );
    } finally {
      setSubmitting(null);
    }
  };

  const handleCopyCli = async (mode: "send" | "fulfill") => {
    if (mode === "send") {
      const cmd = buildGnokeyCallCommand({
        remote: network.rpcUrl,
        chainId: network.chainId,
        pkgPath: functionsRealm,
        func: "SendRequest",
        args: [url.trim(), jsonPath.trim() || "$", valueType, memo.trim()],
      });
      const ok = await copyToClipboard(cmd);
      if (ok) onNotify("info", "Copied SendRequest gnokey command");
      return;
    }
    if (!execResult) {
      onNotify("error", "Execute an attestation first");
      return;
    }
    const cmd = buildGnokeyCallCommand({
      remote: network.rpcUrl,
      chainId: network.chainId,
      pkgPath: functionsRealm,
      func: "FulfillRequest",
      args: [
        String(execResult.request_id),
        String(execResult.http_status),
        execResult.result_value,
        execResult.packed_attestations,
      ],
    });
    const ok = await copyToClipboard(cmd);
    if (ok) onNotify("info", "Copied FulfillRequest gnokey command");
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="hero-bar">
        <div>
          <div className="hero-eyebrow">
            <Webhook size={12} /> Phase J · Astro Functions ({network.chainId})
            <span className="badge badge-ok" style={{ marginLeft: 8 }}>
              API Live
            </span>
          </div>
          <h1 className="hero-title">Astro Functions (HTTPS Attestations)</h1>
          <div className="hero-sub">
            SSRF-guarded off-chain REST &amp; JSONPath execution attested by M-of-N Ed25519 committee for{" "}
            <span className="mono">{truncateMiddle(functionsRealm, 24, 12)}</span>
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={onRefresh}>
          <RefreshCw size={13} /> Refresh State
        </button>
      </div>

      {/* SSRF Allowlist Notice */}
      <div
        className="alert-banner"
        style={{
          borderColor: "rgba(16, 185, 129, 0.35)",
          background: "rgba(16, 185, 129, 0.06)",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 8,
        }}
      >
        <div className="row-gap" style={{ gap: 10 }}>
          <Lock size={15} color="var(--emerald)" />
          <span className="small">
            <strong>SSRF-Hardened Execution Sandbox:</strong> Enforces <code className="mono">https://</code> only,
            rejects IP literals / <code className="mono">localhost</code> / <code className="mono">.internal</code> /
            redirect chains, caps response bodies at <code className="mono">128 KiB</code>, and blocks prototype
            pollution keys in JSONPath extraction.
          </span>
        </div>
        {effectiveHosts.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {effectiveHosts.map((host) => (
              <span key={host} className="badge mono">
                {host}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="kpi-grid">
        <SpotlightCard className="kpi-card" glowColor="rgba(8,71,247,0.16)">
          <div className="kpi-label">
            <span>Attestation Domain</span>
            <Webhook size={13} color="var(--brand-light)" />
          </div>
          <div className="kpi-value mono" style={{ fontSize: 18 }}>
            {functionsHealth?.domain ?? "ASTRO_FUNC_V1"}
          </div>
          <div className="kpi-sub">STRING · UINT64 · INT64 · BOOL</div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(16,185,129,0.16)">
          <div className="kpi-label">
            <span>Committee Quorum</span>
            <ShieldCheck size={13} color="var(--emerald)" />
          </div>
          <div className="kpi-value mono">
            {threshold}/{signerCount}
          </div>
          <div className="kpi-sub">
            Max spread {functionsState?.max_spread_sec ?? 30}s · max age{" "}
            {functionsState?.max_age_sec ?? 300}s
          </div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(34,211,238,0.16)">
          <div className="kpi-label">
            <span>Allowlisted Hosts</span>
            <Lock size={13} color="var(--cyan)" />
          </div>
          <div className="kpi-value mono">
            <CountingNumber number={effectiveHosts.length || 6} />
          </div>
          <div className="kpi-sub">Public market, RWA &amp; Astro endpoints</div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(245,158,11,0.16)">
          <div className="kpi-label">
            <span>On-Chain Requests</span>
            <Terminal size={13} color="var(--amber)" />
          </div>
          <div className="kpi-value mono">
            <CountingNumber number={functionsState?.total_requests ?? 0} />
          </div>
          <div className="kpi-sub">
            {functionsState
              ? `${functionsState.active_count} pending · ${functionsState.fulfilled_count} fulfilled`
              : "Realm staged for deployment"}
          </div>
        </SpotlightCard>
      </div>

      {/* Presets Strip */}
      {presets.length > 0 && (
        <div className="card">
          <div className="card-header" style={{ marginBottom: 10 }}>
            <div className="card-title">Quick Function Presets</div>
            <div className="card-sub">Click any preset to prefill URL, JSONPath, and typed schema</div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                className="btn"
                style={{
                  justifyContent: "flex-start",
                  textAlign: "left",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: 4,
                  height: "auto",
                  padding: "10px 12px",
                }}
                onClick={() => {
                  setUrl(p.url);
                  setJsonPath(p.json_path);
                  setValueType(p.value_type);
                  onNotify("info", `Loaded preset: ${p.label}`);
                }}
              >
                <div className="row-between" style={{ width: "100%" }}>
                  <strong style={{ fontSize: 13 }}>{p.label}</strong>
                  <span className="badge mono">{p.value_type}</span>
                </div>
                <span className="small muted">{p.description}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Playground & Result */}
      <div className="grid-2">
        <SpotlightCard className="card" glowColor="rgba(8,71,247,0.15)">
          <div className="card-header" style={{ marginBottom: 14 }}>
            <div>
              <div className="card-title">Execute &amp; Sign HTTPS Request</div>
              <div className="card-sub">
                Run live query through <code className="mono">POST /api/functions/v1/execute</code>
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
                <label>Value Type</label>
                <select
                  className="select mono"
                  value={valueType}
                  onChange={(e) =>
                    setValueType(e.target.value as "STRING" | "UINT64" | "INT64" | "BOOL")
                  }
                >
                  <option value="STRING">STRING</option>
                  <option value="UINT64">UINT64</option>
                  <option value="INT64">INT64</option>
                  <option value="BOOL">BOOL</option>
                </select>
              </div>
            </div>

            <div className="field">
              <label>Allowlisted HTTPS URL</label>
              <input
                className="input mono"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://api.exchange.coinbase.com/products/BTC-USD/ticker"
              />
            </div>

            <div className="field">
              <label>JSONPath * (required, 1–128 chars; use $ for root scalar)</label>
              <input
                className="input mono"
                value={jsonPath}
                onChange={(e) => setJsonPath(e.target.value)}
                placeholder="$.price"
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

            <div className="row-gap" style={{ flexWrap: "wrap", gap: 8, marginTop: 4 }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={executing}
                onClick={() => void handleExecute()}
              >
                <Play size={13} /> {executing ? "Fetching & Signing..." : "Execute & Sign"}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!execResult || verifying}
                onClick={() => void handleVerify()}
              >
                <ShieldCheck size={13} /> {verifying ? "Verifying..." : "Verify Attestations"}
              </button>
            </div>

            <div className="row-gap" style={{ flexWrap: "wrap", gap: 8, paddingTop: 6, borderTop: "1px solid var(--border)" }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!account || submitting !== null}
                onClick={() => void handleOnChainSend()}
              >
                <Webhook size={13} /> {submitting === "send" ? "Sending..." : "SendRequest (Adena)"}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void handleCopyCli("send")}>
                <Copy size={13} /> Send CLI
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={!account || !execResult || submitting !== null}
                onClick={() => void handleOnChainFulfill()}
              >
                <CheckCircle2 size={13} />{" "}
                {submitting === "fulfill" ? "Fulfilling..." : "FulfillRequest (Adena)"}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={!execResult}
                onClick={() => void handleCopyCli("fulfill")}
              >
                <Copy size={13} /> Fulfill CLI
              </button>
            </div>
          </div>
        </SpotlightCard>

        <SpotlightCard className="card" glowColor="rgba(16,185,129,0.14)">
          <div className="card-header" style={{ marginBottom: 12 }}>
            <div>
              <div className="card-title">Attested Result &amp; Signatures</div>
              <div className="card-sub">
                Canonical payload matching <code className="mono">VerifyFunctionAttestation</code> in <code className="mono">functions.gno</code>
              </div>
            </div>
            {execResult && (
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={async () => {
                  const ok = await copyToClipboard(execResult.packed_attestations);
                  if (ok) onNotify("info", "Copied packed_attestations hex");
                }}
              >
                <Copy size={12} /> packed_attestations
              </button>
            )}
          </div>

          {!execResult ? (
            <div className="small muted" style={{ padding: "24px 0" }}>
              Pick a preset or enter an allowlisted HTTPS endpoint, then click <strong>Execute &amp; Sign</strong> to obtain an M-of-N Ed25519 attestation bundle.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: "rgba(255,255,255,0.03)",
                  border: "1px solid var(--border)",
                }}
              >
                <div className="row-between">
                  <span className="small muted">Extracted Result ({execResult.value_type})</span>
                  <span className="badge badge-ok mono">
                    HTTP {execResult.http_status} · {execResult.latency_ms}ms
                  </span>
                </div>
                <div className="mono" style={{ fontSize: 20, fontWeight: 700, marginTop: 6, wordBreak: "break-all" }}>
                  {execResult.result_value}
                </div>
              </div>

              <div>
                <div className="small muted">Canonical Digest (<code className="mono">digest_hex</code>)</div>
                <div className="mono small" style={{ wordBreak: "break-all" }}>
                  {execResult.digest_hex}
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
                  <strong>Verify Result:</strong> valid={String(verifyResult.valid)} · quorum_met={String(verifyResult.quorum_met)} · spread={verifyResult.spread_sec}s ({verifyResult.verified_count}/{verifyResult.threshold})
                </div>
              )}

              <div>
                <div className="small muted">Signer Attestations ({execResult.attestations.length})</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
                  {execResult.attestations.map((a) => (
                    <div key={a.pub_key_hex} className="row-between mono small">
                      <span>{truncateMiddle(a.pub_key_hex, 12, 10)}</span>
                      <span className="muted">{truncateMiddle(a.signature_hex, 12, 10)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </SpotlightCard>
      </div>

      {/* On-Chain Requests Table */}
      <div className="card">
        <div className="card-header" style={{ marginBottom: 12 }}>
          <div>
            <div className="card-title">On-Chain Function Requests</div>
            <div className="card-sub">
              State synced from <code className="mono">ExportFunctionsJSON()</code>
            </div>
          </div>
          {!functionsState && (
            <span className="badge badge-warn">
              Onyx Realm Staged (deploy-phase-hj.ps1)
            </span>
          )}
        </div>

        {allRequests.length === 0 ? (
          <div className="small muted" style={{ padding: "14px 0" }}>
            {functionsState
              ? "No on-chain function requests yet. Connect Adena and click SendRequest."
              : "On-chain functions realm is staged in scripts/deploy-phase-hj.ps1; off-chain SSRF-guarded execution & verification are live above."}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Status</th>
                  <th>URL</th>
                  <th>JSONPath</th>
                  <th>Type</th>
                  <th>Result</th>
                  <th>Age</th>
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
                    <td className="mono small">{truncateMiddle(req.url, 22, 14)}</td>
                    <td className="mono small">{req.json_path || "$"}</td>
                    <td className="mono small">{req.value_type}</td>
                    <td className="mono small">{req.result_value ?? "-"}</td>
                    <td className="mono small">{formatAge(req.request_time)}</td>
                    <td>
                      <div className="row-gap" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-xs"
                          onClick={() => {
                            setRequestId(String(req.id));
                            setUrl(req.url);
                            setJsonPath(req.json_path);
                            setValueType(req.value_type);
                            setMemo(req.memo ?? "");
                            onNotify("info", `Loaded request #${req.id} into playground`);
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

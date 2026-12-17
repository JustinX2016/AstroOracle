import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Globe,
  KeyRound,
  Layers,
  Server,
  ShieldCheck,
  Terminal,
  UserPlus,
  XCircle,
} from "lucide-react";
import { buildGnokeyCallCommand } from "../lib/adena";
import { copyToClipboard, formatAge, truncateMiddle } from "../lib/format";
import { SpotlightCard } from "./animate-ui";
import { MofNEd25519Explainer } from "./MofNEd25519Explainer";
import type {
  AdenaAccount,
  NetworkConfig,
  OnChainState,
  RegistryRealmState,
  ValidatorsReport,
} from "../types/oracle";

interface BecomeSignerPageProps {
  network: NetworkConfig;
  onChainState: OnChainState | null;
  registryState: RegistryRealmState | null;
  validatorsReport?: ValidatorsReport | null;
  account: AdenaAccount | null;
  onApplyAsSigner: (params: {
    pubKeyHex: string;
    moniker: string;
    organization: string;
    region: string;
    contact: string;
    infraSpec: string;
    endpointUrl?: string;
  }) => Promise<void>;
  onReviewApplication: (pubKeyHex: string, status: "APPROVED" | "REJECTED", note: string) => Promise<void>;
  onWithdrawApplication?: (pubKeyHex: string) => Promise<void>;
  onAddOracleSigner: (pubKeyHex: string, label: string) => Promise<void>;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

const REGIONS = [
  "Singapore (ap-southeast-1)",
  "Tokyo (ap-northeast-1)",
  "Frankfurt (eu-central-1)",
  "London (eu-west-2)",
  "Virginia (us-east-1)",
  "Oregon (us-west-2)",
];

const STANDARD_REGION_SLUGS = [
  "ap-southeast",
  "ap-northeast",
  "eu-central",
  "eu-west",
  "us-east",
  "us-west",
];

function extractRegionSlug(label: string): string {
  const low = label.toLowerCase();
  if (low.includes("ap-southeast")) return "ap-southeast";
  if (low.includes("ap-northeast")) return "ap-northeast";
  if (low.includes("eu-central")) return "eu-central";
  if (low.includes("eu-west")) return "eu-west";
  if (low.includes("us-east")) return "us-east";
  if (low.includes("us-west")) return "us-west";
  return "ap-southeast";
}

type SetupKitTab = "docker" | "systemd" | "windows";

export function BecomeSignerPage({
  network,
  onChainState,
  registryState,
  validatorsReport,
  account,
  onApplyAsSigner,
  onReviewApplication,
  onWithdrawApplication,
  onAddOracleSigner,
  onNotify,
}: BecomeSignerPageProps) {
  const registryRealm =
    network.registryRealm ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry_v2";
  const isV2Registry = registryRealm.endsWith("/registry_v2");

  const [pubKeyHex, setPubKeyHex] = useState("");
  const [moniker, setMoniker] = useState("");
  const [organization, setOrganization] = useState("");
  const [region, setRegion] = useState(REGIONS[0]);
  const [contact, setContact] = useState("");
  const [infraSpec, setInfraSpec] = useState("4 vCPU · 8 GB RAM · systemd + HSM Ed25519");
  const [endpointUrl, setEndpointUrl] = useState("");
  const [kitTab, setKitTab] = useState<SetupKitTab>("docker");
  const [submitting, setSubmitting] = useState(false);

  const normalizedKey = pubKeyHex.trim().toLowerCase().replace(/^0x/, "");
  const isValidKey = /^[0-9a-f]{64}$/.test(normalizedKey);
  const alreadyActiveSigner = useMemo(
    () =>
      Boolean(
        onChainState?.signers?.some((s) => s.pub_key_hex.toLowerCase() === normalizedKey)
      ),
    [onChainState, normalizedKey]
  );

  const isAdmin = Boolean(
    account?.address && onChainState?.admin && account.address === onChainState.admin
  );

  const cleanMoniker = moniker.trim() || "my-validator-01";
  const regionSlug = extractRegionSlug(region);

  const applyCli = buildGnokeyCallCommand({
    remote: network.rpcUrl,
    chainId: network.chainId,
    pkgPath: registryRealm,
    func: "ApplyAsSigner",
    args: isV2Registry
      ? [
          normalizedKey || "<64-hex-ed25519-pubkey>",
          cleanMoniker,
          organization.trim() || "Independent Validator",
          region,
          contact.trim() || "github.com/handle",
          infraSpec.trim(),
          endpointUrl.trim(),
        ]
      : [
          normalizedKey || "<64-hex-ed25519-pubkey>",
          cleanMoniker,
          organization.trim() || "Independent Validator",
          region,
          contact.trim() || "github.com/handle",
          infraSpec.trim(),
        ],
    gasWanted: "15000000",
    maxDeposit: "3000000ugnot",
  });

  const setupSnippet = useMemo(() => {
    if (kitTab === "systemd") {
      return `# Run as root / sudo on Ubuntu or Debian VPS:
git clone https://github.com/JustinX2016/AstroOracle.git
cd AstroOracle
sudo bash ./offchain/deploy/systemd-install-validator.sh \\
  --chain-id ${network.chainId} \\
  --oracle ${network.oracleRealm} \\
  --moniker "${cleanMoniker}" \\
  --region "${regionSlug}" \\
  --aggregators "https://www.astroteam.site/api/pull,https://pull.astroteam.site" \\
  --bolt-urls "https://bolt.astroteam.site"`;
    }
    if (kitTab === "windows") {
      return `# Windows PowerShell (generates offchain\\deploy\\secrets\\signer.seed + .env.validator):
powershell -ExecutionPolicy Bypass -File .\\scripts\\onboard-validator.ps1 \`
  -ChainId "${network.chainId}" \`
  -Oracle "${network.oracleRealm}" \`
  -Moniker "${cleanMoniker}" \`
  -Region "${regionSlug}" \`
  -Aggregators "https://www.astroteam.site/api/pull,https://pull.astroteam.site" \`
  -BoltUrls "https://bolt.astroteam.site"`;
    }
    return `# 1. Generate isolated Ed25519 keypair into offchain/deploy/secrets/signer.seed:
bash ./scripts/onboard-validator.sh \\
  --chain-id ${network.chainId} \\
  --oracle ${network.oracleRealm} \\
  --moniker "${cleanMoniker}" \\
  --region "${regionSlug}" \\
  --aggregators "https://www.astroteam.site/api/pull,https://pull.astroteam.site" \\
  --bolt-urls "https://bolt.astroteam.site"

# 2. Launch hardened read-only non-root container:
cd offchain/deploy && docker compose -f docker-compose.validator.yml up -d --build`;
  }, [kitTab, network.chainId, network.oracleRealm, cleanMoniker, regionSlug]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValidKey) {
      onNotify("error", "Invalid Ed25519 Public Key", "Enter exactly 64 hex characters (32 bytes).");
      return;
    }
    if (alreadyActiveSigner) {
      onNotify("error", "Already Registered", "This public key is already active in r/astrooracle/oracle_v2.");
      return;
    }
    if (!moniker.trim() || !infraSpec.trim()) {
      onNotify("error", "Missing Validator Metadata", "Moniker and infrastructure spec are required.");
      return;
    }
    setSubmitting(true);
    try {
      await onApplyAsSigner({
        pubKeyHex: normalizedKey,
        moniker: moniker.trim(),
        organization: organization.trim() || "Independent Operator",
        region,
        contact: contact.trim() || "Unspecified",
        infraSpec: infraSpec.trim(),
        endpointUrl: isV2Registry ? endpointUrl.trim() : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const copyText = async (label: string, val: string) => {
    const ok = await copyToClipboard(val);
    if (ok) onNotify("info", `Copied ${label}`);
  };

  const apps = registryState?.applications ?? [];
  const activeCount = onChainState?.signer_count ?? validatorsReport?.allowed_count ?? 3;
  const activeThreshold = onChainState?.threshold ?? validatorsReport?.threshold ?? 3;
  const regionDist = validatorsReport?.region_distribution ?? {};

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="hero-bar">
        <div>
          <div className="hero-eyebrow">
            <UserPlus size={12} /> Phase H · Decentralized Committee Onboarding
          </div>
          <h1 className="hero-title">Become an AstroOracle Signer &amp; Validator</h1>
          <div className="hero-sub">
            Join the M-of-N Ed25519 threshold quorum ({activeThreshold} of {activeCount} active &rarr; scaling to 3/5 and 5/9). On-chain registry:{" "}
            <span className="mono">{truncateMiddle(registryRealm, 22, 12)}</span>
          </div>
        </div>
        <span className="badge status-pill-live">APPLICATIONS OPEN</span>
      </div>

      {/* Phase H Committee Slots & Priority Regions */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <Layers size={16} color="var(--cyan)" />
            Phase H Committee Slots &amp; Priority Regions
          </div>
          <div className="row-gap" style={{ flexWrap: "wrap" }}>
            <span className="badge badge-info mono">
              Current: {activeThreshold}-of-{activeCount}
            </span>
            <span className="badge badge-ok mono">
              Target: {activeCount < 5 ? "3-of-5" : "5-of-9"}
            </span>
          </div>
        </div>
        <div className="row-gap" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div className="small muted">
            Zero GNOT staking required on signing keys. Priority onboarding goes to empty regions (highlighted below) for multi-continent failover:
          </div>
          <div className="phaseh-region-row">
            {STANDARD_REGION_SLUGS.map((slug) => {
              const cnt = regionDist[slug] ?? 0;
              return (
                <span key={slug} className={`phaseh-region-chip mono ${cnt === 0 ? "needed" : ""}`}>
                  {slug}: {cnt} {cnt === 0 ? "(Needed)" : ""}
                </span>
              );
            })}
          </div>
        </div>
      </div>

      <MofNEd25519Explainer
        compact
        threshold={activeThreshold}
        totalSigners={activeCount || 4}
        signerLabels={onChainState?.signers?.map((s) => s.label || "signer")}
      />

      {/* Requirement Cards */}
      <div className="grid-3">
        <SpotlightCard className="kpi-card" glowColor="rgba(8,71,247,0.16)">
          <div className="kpi-label">
            <span>Key Isolation</span>
            <KeyRound size={14} color="var(--brand-light)" />
          </div>
          <div style={{ fontWeight: 600, marginTop: 8 }}>Dedicated 32-Byte Ed25519 Key</div>
          <div className="kpi-sub">
            Generate via <span className="mono">astro-signer -keygen</span> cleanly isolated from validator staking keys.
          </div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(34,211,238,0.15)">
          <div className="kpi-label">
            <span>Infrastructure &amp; SLA</span>
            <Server size={14} color="var(--cyan)" />
          </div>
          <div style={{ fontWeight: 600, marginTop: 8 }}>1–2 vCPU · 1–4 GB RAM · 99.9% Uptime</div>
          <div className="kpi-sub">
            Zero-CGO Go daemon samples 8 public CEX feeds with &lt;200ms signing overhead.
          </div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(16,185,129,0.16)">
          <div className="kpi-label">
            <span>Geo Diversity</span>
            <Globe size={14} color="var(--emerald)" />
          </div>
          <div style={{ fontWeight: 600, marginTop: 8 }}>Multi-Region Quorum Mesh</div>
          <div className="kpi-sub">
            Prioritizing APAC, EU, and North America operators to eliminate regional correlated outages.
          </div>
        </SpotlightCard>
      </div>

      <div className="grid-main">
        {/* Application Form */}
        <form className="card" onSubmit={(e) => void handleSubmit(e)}>
          <div className="card-header">
            <div className="card-title">
              <ShieldCheck size={16} color="var(--brand-light)" />
              Submit On-Chain Signer Application (<code>registry.ApplyAsSigner</code>)
            </div>
            <span className="badge badge-info">{network.chainId}</span>
          </div>

          <div className="field">
            <label>Ed25519 Public Key (64 hex chars)</label>
            <input
              className="input mono"
              placeholder="e.g. 201a09d1f72eb45ed308248a071f782d..."
              value={pubKeyHex}
              onChange={(e) => setPubKeyHex(e.target.value)}
            />
            {pubKeyHex.trim().length > 0 && (
              <span
                className="small"
                style={{
                  color: alreadyActiveSigner
                    ? "var(--amber)"
                    : isValidKey
                    ? "var(--emerald)"
                    : "var(--rose)",
                }}
              >
                {alreadyActiveSigner
                  ? "Key is already active in r/astrooracle/oracle_v2."
                  : isValidKey
                  ? "Valid 32-byte Ed25519 hex public key."
                  : `Expected 64 hex characters (currently ${normalizedKey.length}).`}
              </span>
            )}
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <div className="field">
              <label>Node Moniker *</label>
              <input
                className="input"
                placeholder="e.g. ap-southeast-validator-01"
                value={moniker}
                onChange={(e) => setMoniker(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Organization / Team</label>
              <input
                className="input"
                placeholder="e.g. AstroStake Lab"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
              />
            </div>
          </div>

          <div className="grid-2" style={{ gap: 10 }}>
            <div className="field">
              <label>Primary Region</label>
              <select
                className="select"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
              >
                {REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Contact / GitHub / Handle</label>
              <input
                className="input"
                placeholder="e.g. github.com/YourHandle"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label>Hardware &amp; Security Stack *</label>
            <input
              className="input mono"
              value={infraSpec}
              onChange={(e) => setInfraSpec(e.target.value)}
            />
          </div>

          {isV2Registry ? (
            <div className="field">
              <label>Validator HTTPS Endpoint (optional)</label>
              <input
                className="input mono"
                placeholder="https://validator.example.com"
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
              />
            </div>
          ) : (
            <div
              className="small muted"
              style={{
                padding: "8px 10px",
                borderRadius: 8,
                background: "rgba(34, 211, 238, 0.06)",
                border: "1px solid rgba(34, 211, 238, 0.25)",
                marginTop: 8,
              }}
            >
              Active on-chain registry uses v1 <code className="mono">registry</code> (6-arg{" "}
              <code className="mono">ApplyAsSigner</code>). Phase H{" "}
              <code className="mono">registry_v2</code> (7-arg with{" "}
              <code className="mono">endpointURL</code> +{" "}
              <code className="mono">WithdrawApplication</code>) is staged in{" "}
              <code className="mono">scripts/deploy-phase-hj.ps1</code>.
            </div>
          )}

          <div className="row-gap" style={{ justifyContent: "space-between", flexWrap: "wrap", marginTop: 14 }}>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={submitting || !isValidKey || alreadyActiveSigner}
            >
              <UserPlus size={14} />
              {submitting ? `Broadcasting to ${network.chainId}...` : "Submit Application via Adena"}
            </button>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void copyText("gnokey ApplyAsSigner CLI", applyCli)}
            >
              <Copy size={13} /> Copy gnokey Apply CLI
            </button>
          </div>
        </form>

        {/* Validator Onboarding Kit */}
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <Terminal size={16} color="var(--cyan)" />
              1-Command Signer Setup Kit
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void copyText("Onboarding Command", setupSnippet)}
            >
              <Copy size={12} /> Copy
            </button>
          </div>

          <div className="kit-tabs" role="tablist" aria-label="Onboarding setup runtime">
            <button
              type="button"
              role="tab"
              aria-selected={kitTab === "docker"}
              className={`kit-tab ${kitTab === "docker" ? "active" : ""}`}
              onClick={() => setKitTab("docker")}
            >
              Docker (Hardened)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={kitTab === "systemd"}
              className={`kit-tab ${kitTab === "systemd" ? "active" : ""}`}
              onClick={() => setKitTab("systemd")}
            >
              Linux systemd
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={kitTab === "windows"}
              className={`kit-tab ${kitTab === "windows" ? "active" : ""}`}
              onClick={() => setKitTab("windows")}
            >
              Windows PowerShell
            </button>
          </div>

          <pre className="code-block" style={{ marginBottom: 12 }}>{setupSnippet}</pre>

          <div className="bolt-causality-box" style={{ marginBottom: 10 }}>
            <div className="bolt-causality-row">
              <span className="muted small">Federated Push Endpoints</span>
              <span className="badge badge-ok">NAT / Firewall Friendly</span>
            </div>
            <div className="bolt-causality-row">
              <span className="muted small">Pull Aggregator</span>
              <code className="mono small">POST https://www.astroteam.site/api/pull/v1/submit</code>
            </div>
            <div className="bolt-causality-row">
              <span className="muted small">Bolt Gateway</span>
              <code className="mono small">POST https://bolt.astroteam.site/v1/bolt/observations</code>
            </div>
          </div>

          <div className="bolt-causality-box">
            <div className="bolt-causality-row">
              <span className="muted small">Current Committee</span>
              <span className="mono small" style={{ fontWeight: 600 }}>
                {activeThreshold}-of-{activeCount} Quorum
              </span>
            </div>
            <div className="bolt-causality-row">
              <span className="muted small">Target Phase H Quorum</span>
              <span className="mono small">3-of-5 &rarr; 5-of-9</span>
            </div>
            <div className="bolt-causality-row">
              <span className="muted small">Approval Flow</span>
              <span className="small">Apply &rarr; Review &rarr; AddSigner</span>
            </div>
          </div>
        </div>
      </div>

      {/* Live On-Chain Applications Registry Table */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <ShieldCheck size={16} color="var(--brand-light)" />
            On-Chain Signer Applications Registry ({apps.length} recorded)
            {isV2Registry && registryState?.target_stage && (
              <span className="badge badge-info mono" style={{ marginLeft: 8 }}>
                {registryState.target_stage}
              </span>
            )}
          </div>
          <span className="mono small muted">{truncateMiddle(registryRealm, 18, 12)}</span>
        </div>

        <div className="table-wrap">
          {(() => {
            const showActionsCol =
              isAdmin ||
              (isV2Registry && Boolean(onWithdrawApplication) && Boolean(account?.address));
            const emptyColSpan = 6 + (isV2Registry ? 1 : 0) + (showActionsCol ? 1 : 0);
            return (
              <table className="table">
                <thead>
                  <tr>
                    <th>ID</th>
                    <th>Moniker / Org</th>
                    <th>Ed25519 PubKey</th>
                    <th>Region</th>
                    {isV2Registry && <th>Endpoint</th>}
                    <th>Applied</th>
                    <th>Status</th>
                    {showActionsCol && <th style={{ textAlign: "right" }}>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {apps.length === 0 ? (
                    <tr>
                      <td colSpan={emptyColSpan} className="muted" style={{ textAlign: "center", padding: 20 }}>
                        No pending external applications submitted on-chain yet. Be the first node operator to apply above!
                      </td>
                    </tr>
                  ) : (
                    apps.map((app) => {
                      const canWithdraw =
                        isV2Registry &&
                        Boolean(onWithdrawApplication) &&
                        app.status === "PENDING" &&
                        Boolean(account?.address) &&
                        account?.address === app.applicant;
                      return (
                        <tr key={app.id}>
                          <td className="mono">#{app.id}</td>
                          <td>
                            <div style={{ fontWeight: 600 }}>{app.moniker}</div>
                            <div className="small muted">
                              {app.organization} · {app.contact}
                            </div>
                          </td>
                          <td className="mono small">{truncateMiddle(app.pub_key_hex, 12, 8)}</td>
                          <td className="small">{app.region}</td>
                          {isV2Registry && (
                            <td className="mono small muted">
                              {app.endpoint_url ? truncateMiddle(app.endpoint_url, 22, 10) : "push-only"}
                            </td>
                          )}
                          <td className="mono small muted">
                            #{app.applied_height} ({formatAge(app.applied_time)})
                          </td>
                          <td>
                            <span
                              className={`badge ${
                                app.status === "APPROVED"
                                  ? "badge-ok"
                                  : app.status === "REJECTED"
                                  ? "badge-err"
                                  : app.status === "WITHDRAWN"
                                  ? "badge-warn"
                                  : "badge-info"
                              }`}
                            >
                              {app.status}
                            </span>
                          </td>
                          {showActionsCol && (
                            <td style={{ textAlign: "right" }}>
                              <div className="row-gap" style={{ justifyContent: "flex-end" }}>
                                {canWithdraw && onWithdrawApplication && (
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() => void onWithdrawApplication(app.pub_key_hex)}
                                  >
                                    Withdraw
                                  </button>
                                )}
                                {isAdmin && (
                                  <>
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      onClick={() =>
                                        void onReviewApplication(app.pub_key_hex, "APPROVED", "Approved by Admin")
                                      }
                                    >
                                      <CheckCircle2 size={12} color="var(--emerald)" /> Approve
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      onClick={() => void onAddOracleSigner(app.pub_key_hex, app.moniker)}
                                    >
                                      Add to Oracle
                                    </button>
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      onClick={() =>
                                        void onReviewApplication(app.pub_key_hex, "REJECTED", "Needs SLA verification")
                                      }
                                    >
                                      <XCircle size={12} color="var(--rose)" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            );
          })()}
        </div>
      </div>
    </div>
  );
}

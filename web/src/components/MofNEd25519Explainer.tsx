import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Users,
  WifiOff,
} from "lucide-react";
import { AnimatedTabs, SpotlightCard } from "./animate-ui";
import type { ActiveTab } from "../types/oracle";

interface MofNEd25519ExplainerProps {
  threshold?: number;
  totalSigners?: number;
  signerLabels?: string[];
  compact?: boolean;
  onNavigateTab?: (tab: ActiveTab) => void;
}

type SimScenario = "normal" | "offline" | "compromised";

export function MofNEd25519Explainer({
  threshold = 3,
  totalSigners = 4,
  signerLabels,
  compact = false,
  onNavigateTab,
}: MofNEd25519ExplainerProps) {
  const [scenario, setScenario] = useState<SimScenario>("normal");

  const safeN = Math.max(3, totalSigners);
  const safeM = Math.max(1, Math.min(safeN, threshold));

  const resolvedLabels =
    signerLabels && signerLabels.length > 0
      ? signerLabels
      : ["signer-1", "signer-2", "signer-3", "AstroTeam"].slice(0, safeN);

  const samplePrices = ["$47,920", "$47,922", "$47,924", "$47,921", "$47,923", "$47,919"];

  const scenarioTabs = [
    { id: "normal", label: `Normal (${safeN}/${safeN})` },
    { id: "offline", label: "1 Node Offline" },
    { id: "compromised", label: "1 Node Hacked ($1 Spoof)" },
  ];

  const simNodes = resolvedLabels.map((label, idx) => {
    const isLast = idx === resolvedLabels.length - 1;
    if (scenario === "offline" && isLast) {
      return {
        label,
        status: "offline" as const,
        badge: "OFFLINE",
        price: "No response",
      };
    }
    if (scenario === "compromised" && idx === 0) {
      return {
        label,
        status: "spoof" as const,
        badge: "SPOOF $1",
        price: "$1.00 (Malicious)",
      };
    }
    return {
      label,
      status: "ok" as const,
      badge: "SIGNED",
      price: samplePrices[idx % samplePrices.length],
    };
  });

  const validCount = simNodes.filter((n) => n.status === "ok").length;
  const quorumReached =
    scenario === "normal"
      ? safeN >= safeM
      : scenario === "offline"
      ? validCount >= safeM
      : validCount >= safeM;

  return (
    <SpotlightCard className="card" glowColor="rgba(8,71,247,0.16)">
      <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
        <div>
          <div className="hero-eyebrow" style={{ marginBottom: 4 }}>
            Cryptographic Security Architecture
          </div>
          <div className="card-title">
            <ShieldCheck size={17} color="var(--emerald)" />
            How M-of-N Ed25519 Quorum Secures Every Price
          </div>
        </div>
        <div className="row-gap" style={{ flexWrap: "wrap" }}>
          <span className="badge badge-info mono">
            M = {safeM} required / N = {safeN} active signers
          </span>
          {onNavigateTab && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigateTab("become-signer")}
            >
              Join Committee <ArrowRight size={12} />
            </button>
          )}
        </div>
      </div>

      <div className="quorum-explain-grid">
        {/* Left: Ed25519 Cryptographic Seal */}
        <div className="quorum-concept-box">
          <div className="row-gap" style={{ marginBottom: 8 }}>
            <KeyRound size={15} color="var(--brand-light)" />
            <strong>1. Ed25519 — Unforgeable Cryptographic Seal</strong>
          </div>
          <p className="small muted" style={{ margin: "0 0 10px" }}>
            Every validator node signs spot prices locally with a secret 32-byte seed while only
            its public key lives on-chain. Modifying even a single digit invalidates the signature
            inside GnoVM.
          </p>

          <div className="quorum-seal-flow">
            <div className="quorum-seal-step">
              <span className="mono small" style={{ color: "var(--amber)", fontWeight: 700 }}>
                Private Seed (32 B)
              </span>
              <span className="small muted">Stays offline on validator host</span>
            </div>
            <span className="quorum-seal-arrow mono">→</span>
            <div className="quorum-seal-step">
              <span className="mono small" style={{ color: "var(--brand-tint)", fontWeight: 700 }}>
                SHA-256 Digest
              </span>
              <span className="small muted">ASTRO_ORACLE_V1 + chain + realm + feed</span>
            </div>
            <span className="quorum-seal-arrow mono">→</span>
            <div className="quorum-seal-step">
              <span className="mono small" style={{ color: "var(--emerald)", fontWeight: 700 }}>
                Public Key (32 B)
              </span>
              <span className="small muted">Verified natively in crypto/ed25519</span>
            </div>
          </div>

          <ul className="quorum-bullet-list">
            <li>
              <CheckCircle2 size={13} color="var(--emerald)" />
              <span>
                Native GnoVM stdlib <code className="mono">crypto/ed25519</code> — fast verification
                with zero external crypto deps.
              </span>
            </li>
            <li>
              <CheckCircle2 size={13} color="var(--emerald)" />
              <span>
                Domain separation (<code className="mono">chainID + realmPath</code>) prevents
                cross-chain or cross-contract signature replay.
              </span>
            </li>
          </ul>
        </div>

        {/* Right: M-of-N Consensus Rule */}
        <div className="quorum-concept-box">
          <div className="row-gap" style={{ marginBottom: 8 }}>
            <Users size={15} color="var(--cyan)" />
            <strong>
              2. M-of-N ({safeM}-of-{safeN}) — Majority Quorum, Zero Single Point of Trust
            </strong>
          </div>
          <p className="small muted" style={{ margin: "0 0 10px" }}>
            Instead of trusting 1 oracle server, <code className="mono">r/astrooracle/oracle_v2</code>{" "}
            authorizes <strong>N = {safeN}</strong> independent signers and commits prices only when
            at least <strong>M = {safeM}</strong> distinct signers agree.
          </p>

          <ul className="quorum-bullet-list">
            <li>
              <Lock size={13} color="var(--brand-light)" />
              <span>
                <strong>Quorum Gate:</strong> Requires <code className="mono">&gt;= {safeM}</code>{" "}
                valid Ed25519 signatures from unique authorized pubkeys (rejects duplicate keys).
              </span>
            </li>
            <li>
              <Lock size={13} color="var(--brand-light)" />
              <span>
                <strong>Timestamp &amp; Spread Guard:</strong> Rejects stale or wildly divergent
                observations exceeding allowed skew/spread limits.
              </span>
            </li>
            <li>
              <Lock size={13} color="var(--brand-light)" />
              <span>
                <strong>Median Aggregation:</strong> Computes the deterministic integer median across
                valid signatures so a single corrupted outlier cannot skew DeFi prices.
              </span>
            </li>
          </ul>
        </div>
      </div>

      {/* Interactive Fault-Tolerance & Byzantine Defense Simulator */}
      {!compact && (
        <div className="quorum-sim-box">
          <div className="quorum-sim-head">
            <div>
              <strong style={{ fontSize: 13.5 }}>
                Interactive {safeM}-of-{safeN} Fault Tolerance &amp; Attack Simulator (BTC/USD)
              </strong>
              <div className="small muted">
                Test what happens on-chain if one validator reboots or turns malicious
              </div>
            </div>
            <AnimatedTabs
              items={scenarioTabs}
              value={scenario}
              onChange={(v) => setScenario(v as SimScenario)}
              layoutId="m-of-n-sim-tabs"
              variant="segmented"
              ariaLabel="M-of-N simulation scenario"
            />
          </div>

          <div className="quorum-sim-nodes">
            {simNodes.map((n) => (
              <div key={n.label} className={`quorum-sim-node ${n.status}`}>
                <div className="row-gap" style={{ justifyContent: "space-between" }}>
                  <span className="mono small" style={{ fontWeight: 700 }}>
                    {n.label}
                  </span>
                  <span
                    className={`badge mono ${
                      n.status === "ok"
                        ? "badge-ok"
                        : n.status === "offline"
                        ? "badge-warn"
                        : "badge-err"
                    }`}
                  >
                    {n.badge}
                  </span>
                </div>
                <div className="mono small muted" style={{ marginTop: 6 }}>
                  {n.status === "offline" && (
                    <WifiOff size={12} style={{ marginRight: 4, verticalAlign: "-1px" }} />
                  )}
                  {n.status === "spoof" && (
                    <ShieldAlert size={12} style={{ marginRight: 4, verticalAlign: "-1px" }} />
                  )}
                  {n.price}
                </div>
              </div>
            ))}
          </div>

          <div
            className={`playground-verdict ${quorumReached ? "pass" : "fail"}`}
            style={{ marginTop: 12 }}
          >
            {quorumReached ? <ShieldCheck size={16} /> : <ShieldAlert size={16} />}
            <span className="small">
              {scenario === "normal" && (
                <>
                  <strong>ACCEPTED ({safeN}/{safeN} &gt;= {safeM}):</strong> All signers verified.
                  On-chain RingBuffer commits median <strong>$47,921.50</strong>.
                </>
              )}
              {scenario === "offline" && (
                <>
                  <strong>HIGH AVAILABILITY ({validCount}/{safeN} &gt;= {safeM}):</strong> Even with
                  1 node offline for maintenance or power loss, {validCount} remaining validators meet
                  quorum — zero DeFi downtime.
                </>
              )}
              {scenario === "compromised" && (
                <>
                  <strong>BYZANTINE DEFENSE ({validCount} honest vs 1 rogue):</strong> Alone, the
                  hacked key has <code className="mono">1/{safeN} &lt; {safeM}</code> signatures (
                  <strong>ErrInsufficientQuorum</strong>). Even if mixed with honest signers, Spread
                  Guard &amp; Median discard <code className="mono">$1.00</code> — an attacker must
                  breach at least <strong>{safeM} independent machines</strong> simultaneously.
                </>
              )}
            </span>
          </div>
        </div>
      )}
    </SpotlightCard>
  );
}

import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  Copy,
  Menu,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  Wallet,
} from "lucide-react";
import { copyToClipboard, truncateMiddle } from "../lib/format";
import { SlidingNumber } from "./animate-ui";
import type {
  ActiveTab,
  AdenaAccount,
  AggregatorHealth,
  BoltHealth,
  ChainStatus,
  NetworkConfig,
  OnChainState,
} from "../types/oracle";

interface HeaderProps {
  activeTab: ActiveTab;
  networks: NetworkConfig[];
  activeNetwork: NetworkConfig;
  onSelectNetwork: (id: string) => void;
  chainStatus: ChainStatus | null;
  onChainState: OnChainState | null;
  aggHealth: AggregatorHealth | null;
  boltHealth: BoltHealth | null;
  account: AdenaAccount | null;
  adenaInstalled: boolean;
  onConnectWallet: () => void;
  onOpenConfig: () => void;
  onRefresh: () => void;
  onToggleMobileNav: () => void;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
  loading: boolean;
}

const TAB_TITLES: Record<ActiveTab, { label: string; sub: string }> = {
  home: { label: "Overview", sub: "Institutional Oracle Network on Gno.land" },
  products: { label: "Products", sub: "Pull, Push, Bolt Streams & Proof of Reserve" },
  "product-detail": { label: "Product Architecture", sub: "Deep Technical Spec & SDK Code" },
  roadmap: { label: "Roadmap", sub: "Phases A–G Live · Phases H–J Mainnet Track" },
  feeds: { label: "Markets", sub: "On-Chain Spot & TWAP Guard Feeds" },
  bolt: { label: "Bolt Streams", sub: "AstroDex High-Freq Commit-Reveal" },
  por: { label: "Proof of Reserve", sub: "M-of-N Collateral Attestations & Mint Guard" },
  pull: { label: "Pull Vault", sub: "Atomic Ed25519 Collateral Evaluation" },
  signers: { label: "Signers", sub: "M-of-N Threshold Committee Health" },
  "become-signer": { label: "Become a Signer", sub: "Validator & Signer Onboarding Portal" },
  governance: { label: "Governance", sub: "Realm Parameters, Pause & Admin" },
  developers: { label: "SDK & Docs", sub: "@astrooracle/sdk & GnoVM Contracts" },
};

export function Header({
  activeTab,
  networks,
  activeNetwork,
  onSelectNetwork,
  chainStatus,
  onChainState,
  aggHealth,
  boltHealth,
  account,
  adenaInstalled,
  onConnectWallet,
  onOpenConfig,
  onRefresh,
  onToggleMobileNav,
  theme,
  onToggleTheme,
  onNotify,
  loading,
}: HeaderProps) {
  const [telemetryOpen, setTelemetryOpen] = useState(false);
  const telemetryRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!telemetryOpen) return;
    const handleOutside = (ev: MouseEvent) => {
      if (telemetryRef.current && !telemetryRef.current.contains(ev.target as Node)) {
        setTelemetryOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [telemetryOpen]);

  const isAdmin = Boolean(
    account?.address && onChainState?.admin && account.address === onChainState.admin
  );
  const isGuardian = Boolean(
    account?.address && onChainState?.guardian && account.address === onChainState.guardian
  );
  const blockHeight = chainStatus?.latestBlockHeight ?? onChainState?.block_height ?? 0;
  const pageMeta = TAB_TITLES[activeTab];
  const boltRealm =
    activeNetwork.boltRealm ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2";

  const copyValue = async (label: string, val: string) => {
    const ok = await copyToClipboard(val);
    if (ok) {
      onNotify("info", `Copied ${label}`, val);
    }
  };

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="topbar-left">
          <button
            type="button"
            className="btn-icon mobile-menu-btn"
            onClick={onToggleMobileNav}
            aria-label="Open navigation menu"
          >
            <Menu size={17} />
          </button>

          <div className="topbar-crumb">
            <span className="topbar-crumb-title">{pageMeta.label}</span>
            <span className="topbar-crumb-sep">/</span>
            <span className="topbar-crumb-sub">{pageMeta.sub}</span>
          </div>
        </div>

        <div className="topbar-controls">
          <select
            aria-label="Select network"
            className="net-select"
            value={activeNetwork.id}
            onChange={(e) => onSelectNetwork(e.target.value)}
          >
            {networks.map((n) => (
              <option key={n.id} value={n.id}>
                {n.chainId} · {n.id === "onyx" ? "Onyx Testnet" : "Local Devnet"}
              </option>
            ))}
          </select>

          <div className="telemetry-wrap" ref={telemetryRef}>
            <button
              type="button"
              className={`telemetry-pill ${telemetryOpen ? "open" : ""}`}
              onClick={() => setTelemetryOpen((v) => !v)}
              aria-expanded={telemetryOpen}
              title="Inspect live Onyx RPC, Pull-API & Bolt Stream telemetry"
            >
              <span className={chainStatus ? "live-dot" : "live-dot-off"} />
              <span className="mono">
                #{blockHeight > 0 ? <SlidingNumber number={blockHeight} /> : "..."}
              </span>
              <span className="telemetry-divider" />
              <span className="telemetry-pill-tag">
                {boltHealth?.status === "ok" || aggHealth?.status === "ok"
                  ? "API Live"
                  : "Checking"}
              </span>
              <ChevronDown size={13} />
            </button>

            {telemetryOpen && (
              <div className="telemetry-popover" role="dialog" aria-label="Network Telemetry">
                <div className="telemetry-pop-head">
                  <span style={{ fontWeight: 600 }}>Live Stack Telemetry</span>
                  <span className="mono small muted">{activeNetwork.chainId}</span>
                </div>

                <div className="telemetry-pop-rows">
                  <div className="telemetry-pop-row">
                    <span className="muted">Onyx RPC</span>
                    <span className="mono row-gap" style={{ gap: 6 }}>
                      <span className={chainStatus ? "live-dot" : "live-dot-off"} />
                      {chainStatus ? `Height #${blockHeight.toLocaleString()}` : "Offline"}
                    </span>
                  </div>
                  <div className="telemetry-pop-row">
                    <span className="muted">Pull-API (/api/pull)</span>
                    <span className="mono row-gap" style={{ gap: 6 }}>
                      <span
                        className={aggHealth?.status === "ok" ? "live-dot" : "live-dot-off"}
                      />
                      {aggHealth
                        ? `${aggHealth.allowed_signers} signers · OK`
                        : "Unreachable"}
                    </span>
                  </div>
                  <div className="telemetry-pop-row">
                    <span className="muted">Bolt Stream (/api/bolt)</span>
                    <span className="mono row-gap" style={{ gap: 6 }}>
                      <span
                        className={boltHealth?.status === "ok" ? "live-dot" : "live-dot-off"}
                      />
                      {boltHealth
                        ? `${boltHealth.interval_ms}ms SSE · OK`
                        : "Connecting"}
                    </span>
                  </div>
                  {account && (
                    <div className="telemetry-pop-row">
                      <span className="muted">Wallet Role</span>
                      <span className="badge badge-info">
                        {isAdmin ? "Admin" : isGuardian ? "Guardian" : "Connected User"}
                      </span>
                    </div>
                  )}
                </div>

                <div className="telemetry-pop-realms">
                  <button
                    type="button"
                    className="telemetry-copy-btn"
                    onClick={() => void copyValue("Oracle Realm", activeNetwork.oracleRealm)}
                  >
                    <span>
                      <span className="muted small">Oracle Realm: </span>
                      <span className="mono small">
                        {truncateMiddle(activeNetwork.oracleRealm, 20, 12)}
                      </span>
                    </span>
                    <Copy size={12} />
                  </button>
                  <button
                    type="button"
                    className="telemetry-copy-btn"
                    onClick={() => void copyValue("Bolt Realm", boltRealm)}
                  >
                    <span>
                      <span className="muted small">Bolt Realm: </span>
                      <span className="mono small">{truncateMiddle(boltRealm, 20, 10)}</span>
                    </span>
                    <Copy size={12} />
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn-icon"
            onClick={onRefresh}
            title="Refresh chain & stream state"
            aria-label="Refresh chain & stream state"
          >
            <RefreshCw size={15} className={loading ? "spin" : ""} />
          </button>

          <button
            type="button"
            className="btn-icon"
            onClick={onToggleTheme}
            title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
            aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          >
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          <button
            type="button"
            className="btn-icon"
            onClick={onOpenConfig}
            title="Configure RPC & Realm endpoints"
            aria-label="Configure RPC & Realm endpoints"
          >
            <Settings size={15} />
          </button>

          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onConnectWallet}
          >
            {account ? <CheckCircle2 size={14} /> : <Wallet size={14} />}
            <span>
              {account
                ? `${truncateMiddle(account.address, 6, 4)}${
                    isAdmin ? " · Admin" : isGuardian ? " · Guard" : ""
                  }`
                : adenaInstalled
                ? "Connect Adena"
                : "Get Adena"}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}

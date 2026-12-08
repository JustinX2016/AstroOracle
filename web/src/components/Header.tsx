import {
  Activity,
  BookOpen,
  Boxes,
  Calculator,
  Compass,
  RefreshCw,
  Settings,
  Shield,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { truncateMiddle } from "../lib/format";
import { AnimatedTabs, SlidingNumber } from "./animate-ui";
import type {
  ActiveTab,
  AdenaAccount,
  AggregatorHealth,
  ChainStatus,
  NetworkConfig,
  OnChainState,
} from "../types/oracle";

interface HeaderProps {
  networks: NetworkConfig[];
  activeNetwork: NetworkConfig;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onSelectNetwork: (id: string) => void;
  chainStatus: ChainStatus | null;
  onChainState: OnChainState | null;
  aggHealth: AggregatorHealth | null;
  account: AdenaAccount | null;
  adenaInstalled: boolean;
  onConnectWallet: () => void;
  onOpenConfig: () => void;
  onRefresh: () => void;
  loading: boolean;
}

const NAV_ITEMS = [
  { id: "home" as ActiveTab, label: "Overview", icon: <Compass size={13} /> },
  { id: "products" as ActiveTab, label: "Products", icon: <Boxes size={13} /> },
  { id: "feeds" as ActiveTab, label: "Markets", icon: <TrendingUp size={13} /> },
  { id: "pull" as ActiveTab, label: "Pull Vault", icon: <Calculator size={13} /> },
  { id: "signers" as ActiveTab, label: "Signers", icon: <Activity size={13} /> },
  { id: "governance" as ActiveTab, label: "Governance", icon: <Shield size={13} /> },
  { id: "developers" as ActiveTab, label: "SDK", icon: <BookOpen size={13} /> },
];

export function Header({
  networks,
  activeNetwork,
  activeTab,
  onSelectTab,
  onSelectNetwork,
  chainStatus,
  onChainState,
  aggHealth,
  account,
  adenaInstalled,
  onConnectWallet,
  onOpenConfig,
  onRefresh,
  loading,
}: HeaderProps) {
  const isAdmin = Boolean(
    account?.address && onChainState?.admin && account.address === onChainState.admin
  );
  const isGuardian = Boolean(
    account?.address && onChainState?.guardian && account.address === onChainState.guardian
  );
  const blockHeight = chainStatus?.latestBlockHeight ?? onChainState?.block_height ?? 0;

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <button
          type="button"
          className="brand brand-btn"
          onClick={() => onSelectTab("home")}
          title="Back to AstroOracle Overview"
        >
          <div className="brand-icon">
            <Shield size={17} />
          </div>
          <div>
            <div className="brand-title">AstroOracle</div>
            <div className="brand-sub">Gno.land Pull + Push Feeds</div>
          </div>
        </button>

        <AnimatedTabs
          items={NAV_ITEMS}
          value={activeTab}
          onChange={onSelectTab}
          layoutId="header-nav-glider"
          variant="nav"
          ariaLabel="Primary sections"
        />

        <div className="topbar-controls">
          <select
            className="select select-inline mono"
            aria-label="Select Gno network"
            value={activeNetwork.id}
            onChange={(e) => onSelectNetwork(e.target.value)}
          >
            {networks.map((n) => (
              <option key={n.id} value={n.id}>
                {n.chainId}
              </option>
            ))}
          </select>

          <span
            className={`badge ${blockHeight > 0 ? "badge-ok" : "badge-warn"}`}
            title={aggHealth ? `Pull-API active (${aggHealth.threshold}M)` : "Direct Onyx RPC mode"}
          >
            <span className={blockHeight > 0 ? "live-dot" : "live-dot-off"} />
            {blockHeight > 0 ? (
              <SlidingNumber number={blockHeight} prefix="#" />
            ) : (
              <span className="mono">Offline</span>
            )}
          </span>

          <button
            type="button"
            className="btn btn-sm"
            onClick={onOpenConfig}
            title="Configure Realms & RPC"
            aria-label="Configure Realms & RPC"
          >
            <Settings size={14} />
          </button>

          <button
            type="button"
            className="btn btn-sm"
            onClick={onRefresh}
            disabled={loading}
            title="Refresh chain state"
            aria-label="Refresh chain state"
          >
            <RefreshCw size={14} className={loading ? "spin" : ""} />
          </button>

          {account ? (
            <div className="row-gap">
              <span className="badge badge-info mono">
                <Wallet size={12} />
                {truncateMiddle(account.address, 6, 4)}
              </span>
              {isAdmin && <span className="badge badge-ok">ADMIN</span>}
              {!isAdmin && isGuardian && <span className="badge badge-warn">GUARDIAN</span>}
            </div>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={onConnectWallet}>
              <Wallet size={13} />
              {adenaInstalled ? "Connect Adena" : "Install Adena"}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

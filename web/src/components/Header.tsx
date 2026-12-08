import {
  Activity,
  BookOpen,
  Calculator,
  RefreshCw,
  Settings,
  Shield,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { truncateMiddle } from "../lib/format";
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

const NAV_ITEMS: { id: ActiveTab; label: string; icon: typeof TrendingUp }[] = [
  { id: "feeds", label: "Markets", icon: TrendingUp },
  { id: "pull", label: "Pull Vault", icon: Calculator },
  { id: "signers", label: "Signers", icon: Activity },
  { id: "governance", label: "Governance", icon: Shield },
  { id: "developers", label: "Contracts & SDK", icon: BookOpen },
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

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <div className="brand">
          <div className="brand-icon">
            <Shield size={17} />
          </div>
          <div>
            <div className="brand-title">AstroOracle</div>
            <div className="brand-sub">Gno.land Pull + Push Feeds</div>
          </div>
        </div>

        <nav className="nav-center" aria-label="Primary sections">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`nav-pill ${activeTab === id ? "active" : ""}`}
              onClick={() => onSelectTab(id)}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </nav>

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
            className={`badge ${chainStatus ? "badge-ok" : "badge-warn"}`}
            title={aggHealth ? `Pull-API active (${aggHealth.threshold}M)` : "Pull-API offline"}
          >
            <span className={chainStatus ? "live-dot" : "live-dot-off"} />
            <span className="mono">
              {chainStatus ? `#${chainStatus.latestBlockHeight.toLocaleString()}` : "Offline"}
            </span>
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

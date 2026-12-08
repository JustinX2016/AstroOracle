import {
  Activity,
  BookOpen,
  Boxes,
  Calculator,
  Compass,
  ExternalLink,
  Flag,
  Lock,
  Shield,
  TrendingUp,
  UserPlus,
  X,
  Zap,
} from "lucide-react";
import type { ActiveTab, BoltHealth, NetworkConfig, OnChainState } from "../types/oracle";

interface SidebarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  activeNetwork: NetworkConfig;
  onChainState: OnChainState | null;
  boltHealth: BoltHealth | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface SidebarSection {
  label: string;
  items: Array<{
    id: ActiveTab;
    label: string;
    icon: React.ReactNode;
    badge?: string;
    badgeTone?: "live" | "beta";
  }>;
}

const SECTIONS: SidebarSection[] = [
  {
    label: "Platform",
    items: [
      { id: "home", label: "Overview", icon: <Compass size={16} /> },
      { id: "products", label: "Products", icon: <Boxes size={16} /> },
      { id: "roadmap", label: "Roadmap", icon: <Flag size={16} /> },
    ],
  },
  {
    label: "Data & Streams",
    items: [
      { id: "feeds", label: "Markets", icon: <TrendingUp size={16} /> },
      {
        id: "bolt",
        label: "Bolt Streams",
        icon: <Zap size={16} />,
        badge: "LIVE",
        badgeTone: "live",
      },
      {
        id: "por",
        label: "Proof of Reserve",
        icon: <Lock size={16} />,
        badge: "LIVE",
        badgeTone: "live",
      },
      { id: "pull", label: "Pull Vault", icon: <Calculator size={16} /> },
    ],
  },
  {
    label: "Network",
    items: [
      { id: "signers", label: "Signers", icon: <Activity size={16} /> },
      {
        id: "become-signer",
        label: "Become a Signer",
        icon: <UserPlus size={16} />,
        badge: "JOIN",
        badgeTone: "beta",
      },
      { id: "governance", label: "Governance", icon: <Shield size={16} /> },
      { id: "developers", label: "SDK & Docs", icon: <BookOpen size={16} /> },
    ],
  },
];

export function Sidebar({
  activeTab,
  onSelectTab,
  activeNetwork,
  onChainState,
  boltHealth,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const threshold = onChainState?.threshold ?? boltHealth?.threshold ?? 3;
  const signerCount = onChainState?.signer_count ?? boltHealth?.allowed_signers ?? 3;
  const activeCount =
    onChainState?.signers?.filter((s) => s.active).length ?? signerCount;

  return (
    <>
      {mobileOpen && (
        <div
          className="sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`sidebar ${mobileOpen ? "open" : ""}`}
        aria-label="Primary sidebar navigation"
      >
        <div className="sidebar-head">
          <button
            type="button"
            className="sidebar-brand"
            onClick={() => {
              onSelectTab("home");
              onCloseMobile();
            }}
            title="AstroOracle Overview"
          >
            <span className="sidebar-brand-mark" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 2.5L20 6.2V12.2C20 16.95 16.62 20.9 12 22C7.38 20.9 4 16.95 4 12.2V6.2L12 2.5Z"
                  fill="url(#astro-shield-grad)"
                  stroke="#93C5FD"
                  strokeWidth="1.2"
                />
                <path
                  d="M13.2 7.5L9.2 12.8H12.2L10.8 16.8L15 11.4H12L13.2 7.5Z"
                  fill="#FFFFFF"
                />
                <defs>
                  <linearGradient
                    id="astro-shield-grad"
                    x1="4"
                    y1="2.5"
                    x2="20"
                    y2="22"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop stopColor="#0847F7" />
                    <stop offset="1" stopColor="#2563EB" />
                  </linearGradient>
                </defs>
              </svg>
            </span>

            <span className="sidebar-brand-text">
              <span className="sidebar-brand-row">
                <span className="sidebar-brand-name">AstroOracle</span>
                <span className="sidebar-gno-pill">GNO</span>
              </span>
              <span className="sidebar-brand-sub">Gno.land Oracle Suite</span>
            </span>
          </button>

          <button
            type="button"
            className="sidebar-mobile-close"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
          >
            <X size={16} />
          </button>
        </div>

        <nav className="sidebar-nav" aria-label="Main sections">
          {SECTIONS.map((section) => (
            <div className="sidebar-section" key={section.label}>
              <div className="sidebar-section-label">{section.label}</div>
              <div className="sidebar-section-list">
                {section.items.map((item) => {
                  const active =
                    activeTab === item.id ||
                    (item.id === "products" && activeTab === "product-detail");
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`sidebar-item ${active ? "active" : ""}`}
                      onClick={() => {
                        onSelectTab(item.id);
                        onCloseMobile();
                      }}
                      aria-current={active ? "page" : undefined}
                    >
                      <span className="sidebar-item-left">
                        <span className="sidebar-item-icon">{item.icon}</span>
                        <span>{item.label}</span>
                      </span>
                      {item.badge && (
                        <span
                          className={`sidebar-badge ${
                            item.badgeTone === "live"
                              ? "sidebar-badge-live"
                              : "sidebar-badge-beta"
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-status-card">
            <div className="sidebar-status-top">
              <span className="row-gap" style={{ gap: 7 }}>
                <span className="live-dot" />
                <span className="mono small" style={{ fontWeight: 600 }}>
                  {activeNetwork.chainId}
                </span>
              </span>
              <span className="sidebar-quorum-pill mono">
                {activeCount}/{threshold} Quorum
              </span>
            </div>
            <div className="sidebar-status-meta">
              <span>{activeNetwork.label}</span>
              <a
                href={activeNetwork.gnowebUrl}
                target="_blank"
                rel="noreferrer"
                className="sidebar-gnoweb-link"
              >
                GnoWeb Realms <ExternalLink size={11} />
              </a>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}

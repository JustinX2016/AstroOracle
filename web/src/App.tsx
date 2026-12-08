import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { ConfigModal } from "./components/ConfigModal";
import { DeveloperGuide } from "./components/DeveloperGuide";
import { FeedsDashboard } from "./components/FeedsDashboard";
import { GovernancePanel } from "./components/GovernancePanel";
import { Header } from "./components/Header";
import { LandingHome } from "./components/LandingHome";
import { ProductsPage } from "./components/ProductsPage";
import { PullVaultPlayground } from "./components/PullVaultPlayground";
import { SignersMonitor } from "./components/SignersMonitor";
import { ToastStack } from "./components/Toast";
import { callRealmViaAdena, connectAdena, isAdenaInstalled, switchAdenaNetwork } from "./lib/adena";
import { fetchAggregatorHealth, fetchAggregatorMetrics, fetchAggregatorPrices } from "./lib/aggregator";
import { fetchChainStatus, fetchOracleState, fetchVaultState } from "./lib/gnoRpc";
import type {
  ActiveTab,
  AdenaAccount,
  AggregatorBundle,
  AggregatorHealth,
  ChainStatus,
  NetworkConfig,
  NetworkPresetsFile,
  OnChainState,
  ParsedMetrics,
  ToastMessage,
  VaultState,
} from "./types/oracle";

const ENV_AGG_URL = import.meta.env.VITE_AGGREGATOR_URL?.trim();
const ENV_ORACLE_REALM = import.meta.env.VITE_ORACLE_REALM?.trim();
const ENV_VAULT_REALM = import.meta.env.VITE_VAULT_REALM?.trim();

function applyEnvOverrides(list: NetworkConfig[]): NetworkConfig[] {
  return list.map((n) => {
    if (n.id !== "onyx") return n;
    return {
      ...n,
      oracleRealm: ENV_ORACLE_REALM || n.oracleRealm,
      vaultRealm: ENV_VAULT_REALM || n.vaultRealm,
      aggregatorUrl: ENV_AGG_URL || n.aggregatorUrl,
    };
  });
}

const FALLBACK_NETWORKS: NetworkConfig[] = applyEnvOverrides([
  {
    id: "onyx",
    label: "Gno.land Onyx Testnet",
    chainId: "onyx-1",
    rpcUrl: "https://rpc.onyx.testnets.gno.land:443",
    proxyRpcPath: "/api/onyx-rpc",
    gnowebUrl: "https://onyx.testnets.gno.land",
    faucetUrl: "https://onyx.testnets.gno.land/faucet",
    explorerUrl: "https://gnoscan.io",
    oracleRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle",
    vaultRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault",
    aggregatorUrl: "/api/pull",
  },
  {
    id: "local",
    label: "Local Devnet (gnodev)",
    chainId: "dev",
    rpcUrl: "http://127.0.0.1:26657",
    proxyRpcPath: "/api/local-rpc",
    gnowebUrl: "http://127.0.0.1:8888",
    faucetUrl: "",
    explorerUrl: "",
    oracleRealm: "gno.land/r/astrooracle/oracle",
    vaultRealm: "gno.land/r/astrooracle/demo_vault",
    aggregatorUrl: "http://127.0.0.1:8080",
  },
]);

const STORAGE_KEY = "astrooracle_network_overrides_v3";

export function App() {
  const [networks, setNetworks] = useState<NetworkConfig[]>(FALLBACK_NETWORKS);
  const [activeNetId, setActiveNetId] = useState<string>("onyx");
  const [activeTab, setActiveTab] = useState<ActiveTab>("home");
  const [selectedFeedId, setSelectedFeedId] = useState<string>("GNOT/USD");
  const [configOpen, setConfigOpen] = useState(false);

  const [chainStatus, setChainStatus] = useState<ChainStatus | null>(null);
  const [onChainState, setOnChainState] = useState<OnChainState | null>(null);
  const [onChainError, setOnChainError] = useState<string | null>(null);
  const [vaultState, setVaultState] = useState<VaultState | null>(null);

  const [aggHealth, setAggHealth] = useState<AggregatorHealth | null>(null);
  const [bundles, setBundles] = useState<AggregatorBundle[]>([]);
  const [metrics, setMetrics] = useState<ParsedMetrics | null>(null);

  const [account, setAccount] = useState<AdenaAccount | null>(null);
  const [loading, setLoading] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const adenaInstalled = isAdenaInstalled();
  const activeNetwork = networks.find((n) => n.id === activeNetId) ?? networks[0];

  const notify = useCallback((kind: ToastMessage["kind"], title: string, detail?: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, kind, title, detail }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5500);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadPresets = async () => {
      let base = FALLBACK_NETWORKS;
      let defId = "onyx";
      try {
        const resp = await fetch("/network-config.json");
        if (resp.ok) {
          const parsed = (await resp.json()) as NetworkPresetsFile;
          if (Array.isArray(parsed.networks) && parsed.networks.length > 0) {
            base = applyEnvOverrides(parsed.networks);
            defId = parsed.defaultNetwork || base[0].id;
          }
        }
      } catch {
        // use built-in fallback
      }

      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const overrides = JSON.parse(saved) as Record<string, Partial<NetworkConfig>>;
          base = base.map((n) => (overrides[n.id] ? { ...n, ...overrides[n.id] } : n));
        }
      } catch {
        // ignore storage errors
      }

      if (!cancelled) {
        setNetworks(base);
        setActiveNetId(defId);
      }
    };
    void loadPresets();
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [statusRes, oracleRes, vaultRes, healthRes, pricesRes, metricsRes] = await Promise.allSettled([
        fetchChainStatus(activeNetwork),
        fetchOracleState(activeNetwork),
        fetchVaultState(activeNetwork),
        fetchAggregatorHealth(activeNetwork.aggregatorUrl),
        fetchAggregatorPrices(activeNetwork.aggregatorUrl),
        fetchAggregatorMetrics(activeNetwork.aggregatorUrl),
      ]);

      setChainStatus(statusRes.status === "fulfilled" ? statusRes.value : null);

      if (oracleRes.status === "fulfilled") {
        setOnChainState(oracleRes.value);
        setOnChainError(null);
      } else {
        setOnChainState(null);
        const msg = oracleRes.reason instanceof Error ? oracleRes.reason.message : String(oracleRes.reason);
        setOnChainError(msg);
      }

      setVaultState(vaultRes.status === "fulfilled" ? vaultRes.value : null);
      setAggHealth(healthRes.status === "fulfilled" ? healthRes.value : null);
      setBundles(pricesRes.status === "fulfilled" ? pricesRes.value.feeds : []);
      setMetrics(metricsRes.status === "fulfilled" ? metricsRes.value : null);
    } finally {
      setLoading(false);
    }
  }, [activeNetwork]);

  useEffect(() => {
    void refreshAll();
    const timer = window.setInterval(() => {
      void refreshAll();
    }, 6000);
    return () => window.clearInterval(timer);
  }, [refreshAll]);

  const handleSelectNetwork = async (id: string) => {
    setActiveNetId(id);
    const target = networks.find((n) => n.id === id);
    if (target && account) {
      await switchAdenaNetwork(target.chainId);
    }
  };

  const handleConnectWallet = async () => {
    if (!adenaInstalled) {
      window.open("https://adena.app", "_blank", "noopener,noreferrer");
      return;
    }
    try {
      const acc = await connectAdena();
      await switchAdenaNetwork(activeNetwork.chainId);
      setAccount(acc);
      notify("success", "Adena Connected", `${acc.address} (${activeNetwork.chainId})`);
    } catch (err) {
      notify("error", "Wallet Connection Failed", err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveNetworkConfig = (updated: NetworkConfig) => {
    const next = networks.map((n) => (n.id === updated.id ? updated : n));
    setNetworks(next);
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      const map = saved ? (JSON.parse(saved) as Record<string, NetworkConfig>) : {};
      map[updated.id] = updated;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore storage errors
    }
    notify("info", "Endpoint Config Saved", `${updated.oracleRealm}`);
  };

  const handleResetNetworkConfig = () => {
    localStorage.removeItem(STORAGE_KEY);
    window.location.reload();
  };

  const handleCallRealm = async (pkgPath: string, func: string, args: string[], label: string) => {
    if (!adenaInstalled) {
      notify("error", "Adena Wallet Not Detected", "Install Adena browser extension or use the Copy CLI button.");
      return;
    }
    let caller = account;
    if (!caller) {
      try {
        caller = await connectAdena();
        setAccount(caller);
      } catch (err) {
        notify("error", "Wallet Connect Cancelled", err instanceof Error ? err.message : String(err));
        return;
      }
    }
    try {
      await switchAdenaNetwork(activeNetwork.chainId);
      const txHash = await callRealmViaAdena({
        caller: caller.address,
        pkgPath,
        func,
        args,
        gasWanted: 60000000,
        memo: `AstroOracle: ${label}`,
      });
      notify("success", `${label} Broadcasted`, txHash ? `Tx: ${txHash}` : "Submitted via Adena");
      window.setTimeout(() => void refreshAll(), 2200);
    } catch (err) {
      notify("error", `${label} Failed`, err instanceof Error ? err.message : String(err));
    }
  };

  const handlePullUpdate = async (feedId: string, packedObs: string) => {
    await handleCallRealm(
      activeNetwork.oracleRealm,
      "UpdatePricePacked",
      [feedId, packedObs],
      `Pull ${feedId}`
    );
  };

  const handleExecuteVaultPull = async (params: {
    feedId: string;
    collateralAmt: string;
    collateralDecimals: string;
    debtUsd: string;
    maxAgeSec: string;
    packedObs: string;
  }) => {
    await handleCallRealm(
      activeNetwork.vaultRealm,
      "EvaluatePositionWithPull",
      [
        params.feedId,
        params.collateralAmt,
        params.collateralDecimals,
        params.debtUsd,
        params.maxAgeSec,
        params.packedObs,
      ],
      `Evaluate ${params.feedId} Vault`
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell">
        <Header
          networks={networks}
          activeNetwork={activeNetwork}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onSelectNetwork={(id) => void handleSelectNetwork(id)}
          chainStatus={chainStatus}
          onChainState={onChainState}
          aggHealth={aggHealth}
          account={account}
          adenaInstalled={adenaInstalled}
          onConnectWallet={() => void handleConnectWallet()}
          onOpenConfig={() => setConfigOpen(true)}
          onRefresh={() => void refreshAll()}
          loading={loading}
        />

        <main className="container">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              {activeTab === "home" && (
                <LandingHome
                  network={activeNetwork}
                  chainStatus={chainStatus}
                  onChainState={onChainState}
                  aggHealth={aggHealth}
                  bundles={bundles}
                  onNavigateTab={setActiveTab}
                  onSelectFeedAndOpen={(fid) => {
                    setSelectedFeedId(fid);
                    setActiveTab("feeds");
                  }}
                  onNotify={notify}
                />
              )}

              {activeTab === "products" && (
                <ProductsPage
                  network={activeNetwork}
                  aggHealth={aggHealth}
                  onChainState={onChainState}
                  onNavigateTab={setActiveTab}
                  onNotify={notify}
                />
              )}

              {activeTab === "feeds" && (
                <FeedsDashboard
                  network={activeNetwork}
                  chainStatus={chainStatus}
                  onChainState={onChainState}
                  onChainError={onChainError}
                  bundles={bundles}
                  metrics={metrics}
                  selectedFeedId={selectedFeedId}
                  onSelectFeed={setSelectedFeedId}
                  onPullUpdate={handlePullUpdate}
                  onNavigateTab={setActiveTab}
                  onOpenConfig={() => setConfigOpen(true)}
                  onNotify={notify}
                />
              )}

              {activeTab === "pull" && (
                <PullVaultPlayground
                  network={activeNetwork}
                  bundles={bundles}
                  vaultState={vaultState}
                  onExecuteVaultPull={handleExecuteVaultPull}
                  onNotify={notify}
                />
              )}

              {activeTab === "signers" && (
                <SignersMonitor
                  onChainState={onChainState}
                  aggHealth={aggHealth}
                  bundles={bundles}
                  metrics={metrics}
                />
              )}

              {activeTab === "governance" && (
                <GovernancePanel
                  network={activeNetwork}
                  onChainState={onChainState}
                  account={account}
                  onCallOracle={(func, args, label) =>
                    handleCallRealm(activeNetwork.oracleRealm, func, args, label)
                  }
                  onNotify={notify}
                />
              )}

              {activeTab === "developers" && (
                <DeveloperGuide network={activeNetwork} onNotify={notify} />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

        <footer className="app-footer">
          AstroOracle · Apache-2.0 · Live on Gno.land Onyx Testnet (`onyx-1`) ·{" "}
          <span className="mono">{activeNetwork.oracleRealm}</span>
        </footer>

        {configOpen && (
          <ConfigModal
            network={activeNetwork}
            onSave={handleSaveNetworkConfig}
            onReset={handleResetNetworkConfig}
            onClose={() => setConfigOpen(false)}
          />
        )}

        <ToastStack
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </div>
    </MotionConfig>
  );
}
export default App;

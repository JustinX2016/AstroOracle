import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { Header } from "./components/Header";
import { Sidebar } from "./components/Sidebar";
import { ToastStack } from "./components/Toast";
import { ViewErrorBoundary } from "./components/ViewErrorBoundary";
import { callRealmViaAdena, connectAdena, isAdenaInstalled, switchAdenaNetwork } from "./lib/adena";
import {
  fetchAggregatorHealth,
  fetchAggregatorMetrics,
  fetchAggregatorPrices,
  fetchAggregatorValidators,
} from "./lib/aggregator";
import {
  fetchBoltState,
  fetchChainStatus,
  fetchFunctionsState,
  fetchOracleState,
  fetchPoRState,
  fetchRegistryState,
  fetchVaultState,
  fetchVrfState,
} from "./lib/gnoRpc";
import { fetchFunctionsHealth } from "./lib/functionsApi";
import { fetchVrfHealth } from "./lib/vrfApi";
import { LOCALE_STORAGE_KEY, readInitialLocale, UI_COPY, type Locale } from "./lib/i18n";
import { lazyWithRetry } from "./lib/lazyWithRetry";
import { buildRouteUrl, parseRoute } from "./lib/routing";

const BecomeSignerPage = lazyWithRetry(() =>
  import("./components/BecomeSignerPage").then((m) => ({ default: m.BecomeSignerPage }))
);
const BoltStreamsView = lazyWithRetry(() =>
  import("./components/BoltStreamsView").then((m) => ({ default: m.BoltStreamsView }))
);
const ConfigModal = lazyWithRetry(() =>
  import("./components/ConfigModal").then((m) => ({ default: m.ConfigModal }))
);
const DeveloperGuide = lazyWithRetry(() =>
  import("./components/DeveloperGuide").then((m) => ({ default: m.DeveloperGuide }))
);
const FeedsDashboard = lazyWithRetry(() =>
  import("./components/FeedsDashboard").then((m) => ({ default: m.FeedsDashboard }))
);
const FunctionsView = lazyWithRetry(() =>
  import("./components/FunctionsView").then((m) => ({ default: m.FunctionsView }))
);
const GovernancePanel = lazyWithRetry(() =>
  import("./components/GovernancePanel").then((m) => ({ default: m.GovernancePanel }))
);
const LandingHome = lazyWithRetry(() =>
  import("./components/LandingHome").then((m) => ({ default: m.LandingHome }))
);
const ProductDetailView = lazyWithRetry(() =>
  import("./components/ProductDetailView").then((m) => ({ default: m.ProductDetailView }))
);
const ProductsPage = lazyWithRetry(() =>
  import("./components/ProductsPage").then((m) => ({ default: m.ProductsPage }))
);
const ProofOfReserveView = lazyWithRetry(() =>
  import("./components/ProofOfReserveView").then((m) => ({ default: m.ProofOfReserveView }))
);
const PullVaultPlayground = lazyWithRetry(() =>
  import("./components/PullVaultPlayground").then((m) => ({ default: m.PullVaultPlayground }))
);
const RoadmapPage = lazyWithRetry(() =>
  import("./components/RoadmapPage").then((m) => ({ default: m.RoadmapPage }))
);
const SignersMonitor = lazyWithRetry(() =>
  import("./components/SignersMonitor").then((m) => ({ default: m.SignersMonitor }))
);
const StatusView = lazyWithRetry(() =>
  import("./components/StatusView").then((m) => ({ default: m.StatusView }))
);
const VrfView = lazyWithRetry(() =>
  import("./components/VrfView").then((m) => ({ default: m.VrfView }))
);
import type {
  ActiveTab,
  AdenaAccount,
  AggregatorBundle,
  AggregatorHealth,
  BoltHealth,
  BoltRealmState,
  ChainStatus,
  FunctionsHealth,
  FunctionsRealmState,
  NetworkConfig,
  NetworkPresetsFile,
  OnChainState,
  ParsedMetrics,
  PoRHealth,
  PoRRealmState,
  RegistryRealmState,
  ToastMessage,
  ValidatorsReport,
  VaultState,
  VrfHealth,
  VrfRealmState,
} from "./types/oracle";

const ENV_AGG_URL = import.meta.env.VITE_AGGREGATOR_URL?.trim();
const ENV_BOLT_URL = import.meta.env.VITE_BOLT_URL?.trim();
const ENV_POR_URL = import.meta.env.VITE_POR_URL?.trim();
const ENV_VRF_URL = import.meta.env.VITE_VRF_URL?.trim();
const ENV_FUNCTIONS_URL = import.meta.env.VITE_FUNCTIONS_URL?.trim();
const ENV_ORACLE_REALM = import.meta.env.VITE_ORACLE_REALM?.trim();
const ENV_VAULT_REALM = import.meta.env.VITE_VAULT_REALM?.trim();
const ENV_BOLT_REALM = import.meta.env.VITE_BOLT_REALM?.trim();
const ENV_POR_REALM = import.meta.env.VITE_POR_REALM?.trim();
const ENV_REGISTRY_REALM = import.meta.env.VITE_REGISTRY_REALM?.trim();
const ENV_VRF_REALM = import.meta.env.VITE_VRF_REALM?.trim();
const ENV_FUNCTIONS_REALM = import.meta.env.VITE_FUNCTIONS_REALM?.trim();

function applyEnvOverrides(list: NetworkConfig[]): NetworkConfig[] {
  return list.map((n) => {
    if (n.id !== "onyx") return n;
    return {
      ...n,
      oracleRealm: ENV_ORACLE_REALM || n.oracleRealm,
      vaultRealm: ENV_VAULT_REALM || n.vaultRealm,
      boltRealm: ENV_BOLT_REALM || n.boltRealm,
      porRealm: ENV_POR_REALM || n.porRealm,
      registryRealm: ENV_REGISTRY_REALM || n.registryRealm,
      vrfRealm: ENV_VRF_REALM || n.vrfRealm,
      functionsRealm: ENV_FUNCTIONS_REALM || n.functionsRealm,
      aggregatorUrl: ENV_AGG_URL || n.aggregatorUrl,
      boltUrl: ENV_BOLT_URL || n.boltUrl,
      porUrl: ENV_POR_URL || n.porUrl,
      vrfUrl: ENV_VRF_URL || n.vrfUrl,
      functionsUrl: ENV_FUNCTIONS_URL || n.functionsUrl,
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
    oracleRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2",
    oracleV3Realm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v3",
    committeeRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/committee",
    feeEscrowRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/fee_escrow",
    vaultRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault_v2",
    boltRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2",
    porRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por",
    registryRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry_v2",
    vrfRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/vrf",
    functionsRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/functions",
    aggregatorUrl: "/api/pull",
    boltUrl: "/api/bolt",
    porUrl: "/api/por",
    vrfUrl: "/api/vrf",
    functionsUrl: "/api/functions",
  },
  {
    id: "mainnet",
    label: "Gno.land Mainnet",
    chainId: "gnoland-1",
    rpcUrl: "https://rpc.gno.land:443",
    proxyRpcPath: "/api/mainnet-rpc",
    gnowebUrl: "https://gno.land",
    faucetUrl: "",
    explorerUrl: "https://gnoscan.io",
    oracleRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2",
    oracleV3Realm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v3",
    committeeRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/committee",
    feeEscrowRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/fee_escrow",
    vaultRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault_v2",
    boltRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2",
    porRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por_v2",
    registryRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry_v2",
    vrfRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/vrf",
    functionsRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/functions",
    aggregatorUrl: "/api/pull",
    boltUrl: "/api/bolt",
    porUrl: "/api/por",
    vrfUrl: "/api/vrf",
    functionsUrl: "/api/functions",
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
    oracleRealm: "gno.land/r/astrooracle/oracle_v2",
    oracleV3Realm: "gno.land/r/astrooracle/oracle_v3",
    committeeRealm: "gno.land/r/astrooracle/committee",
    feeEscrowRealm: "gno.land/r/astrooracle/fee_escrow",
    vaultRealm: "gno.land/r/astrooracle/demo_vault_v2",
    boltRealm: "gno.land/r/astrooracle/bolt_v2",
    porRealm: "gno.land/r/astrooracle/por",
    registryRealm: "gno.land/r/astrooracle/registry_v2",
    vrfRealm: "gno.land/r/astrooracle/vrf",
    functionsRealm: "gno.land/r/astrooracle/functions",
    aggregatorUrl: "http://127.0.0.1:8080",
    boltUrl: "http://127.0.0.1:8090",
    porUrl: "/api/por",
    vrfUrl: "/api/vrf",
    functionsUrl: "/api/functions",
  },
]);

const STORAGE_KEY = "astrooracle_network_overrides_v9";
const THEME_STORAGE_KEY = "astrooracle_theme";
const ONCHAIN_CACHE_KEY = "astrooracle_last_onchain_v1";

interface CachedOnChainSnapshot {
  netId: string;
  realm: string;
  savedAt: number;
  state: OnChainState;
}

function readCachedOnChain(netId: string, realm: string): OnChainState | null {
  try {
    const raw = localStorage.getItem(ONCHAIN_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedOnChainSnapshot;
    if (
      parsed &&
      parsed.netId === netId &&
      parsed.realm === realm &&
      Date.now() - (parsed.savedAt || 0) < 24 * 3600 * 1000 &&
      Array.isArray(parsed.state?.feeds)
    ) {
      return parsed.state;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedOnChain(netId: string, realm: string, state: OnChainState): void {
  try {
    const payload: CachedOnChainSnapshot = {
      netId,
      realm,
      savedAt: Date.now(),
      state,
    };
    localStorage.setItem(ONCHAIN_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = 6000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(
    () => controller.abort(new Error(`Request timed out after ${timeoutMs}ms`)),
    timeoutMs
  );
  try {
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} from ${url}`);
    }
    return (await resp.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

async function fetchBoltHealthSafe(boltUrl?: string): Promise<BoltHealth | null> {
  const base = (boltUrl || "/api/bolt").replace(/\/+$/, "");
  return fetchJsonWithTimeout<BoltHealth>(`${base}/health`);
}

async function fetchPoRHealthSafe(porUrl?: string): Promise<PoRHealth | null> {
  const base = (porUrl || "/api/por").replace(/\/+$/, "");
  return fetchJsonWithTimeout<PoRHealth>(`${base}/health`);
}

// Hard upper bound per data source so one hung request can never freeze the whole refresh loop.
function withDeadline<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (v) => {
        window.clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        window.clearTimeout(timer);
        reject(e);
      }
    );
  });
}

const REFRESH_SOURCE_DEADLINE_MS = 15000;
const REFRESH_STALE_LOCK_MS = 25000;

export function App() {
  const [initialRoute] = useState(() =>
    typeof window !== "undefined"
      ? parseRoute(window.location.pathname, window.location.search)
      : { tab: "home" as ActiveTab }
  );
  const [networks, setNetworks] = useState<NetworkConfig[]>(FALLBACK_NETWORKS);
  const [activeNetId, setActiveNetId] = useState<string>("onyx");
  const [activeTab, setActiveTab] = useState<ActiveTab>(initialRoute.tab);
  const [selectedFeedId, setSelectedFeedId] = useState<string>(initialRoute.feedId || "GNOT/USD");
  const [selectedProductId, setSelectedProductId] = useState<string>(
    initialRoute.productId || "astro-pull"
  );
  const [configOpen, setConfigOpen] = useState(false);
  const [locale, setLocale] = useState<Locale>(() => readInitialLocale());

  const [chainStatus, setChainStatus] = useState<ChainStatus | null>(null);
  const [onChainState, setOnChainState] = useState<OnChainState | null>(() =>
    readCachedOnChain("onyx", FALLBACK_NETWORKS[0].oracleRealm)
  );
  const [onChainError, setOnChainError] = useState<string | null>(null);
  const refreshInFlightRef = useRef(false);
  const onchainStartedAtRef = useRef(0);
  const offchainInFlightRef = useRef(0);
  const activeNetKeyRef = useRef(`${activeNetId}:${FALLBACK_NETWORKS[0].oracleRealm}`);
  const [vaultState, setVaultState] = useState<VaultState | null>(null);
  const [boltState, setBoltState] = useState<BoltRealmState | null>(null);
  const [boltHealth, setBoltHealth] = useState<BoltHealth | null>(null);
  const [porState, setPoRState] = useState<PoRRealmState | null>(null);
  const [porHealth, setPoRHealth] = useState<PoRHealth | null>(null);
  const [registryState, setRegistryState] = useState<RegistryRealmState | null>(null);
  const [vrfState, setVrfState] = useState<VrfRealmState | null>(null);
  const [vrfHealth, setVrfHealth] = useState<VrfHealth | null>(null);
  const [functionsState, setFunctionsState] = useState<FunctionsRealmState | null>(null);
  const [functionsHealth, setFunctionsHealth] = useState<FunctionsHealth | null>(null);

  const [aggHealth, setAggHealth] = useState<AggregatorHealth | null>(null);
  const [bundles, setBundles] = useState<AggregatorBundle[]>([]);
  const [metrics, setMetrics] = useState<ParsedMetrics | null>(null);
  const [validatorsReport, setValidatorsReport] = useState<ValidatorsReport | null>(null);

  const [account, setAccount] = useState<AdenaAccount | null>(null);
  const [loading, setLoading] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle("light", theme === "light");
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = `AstroOracle — ${UI_COPY[locale].tabs[activeTab].label}`;
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // ignore storage errors
    }
  }, [locale, activeTab]);

  const navigate = useCallback(
    (tab: ActiveTab, opts?: { productId?: string; feedId?: string; replace?: boolean }) => {
      if (opts?.productId) setSelectedProductId(opts.productId);
      if (opts?.feedId) setSelectedFeedId(opts.feedId);
      setActiveTab(tab);
      setMobileNavOpen(false);
      if (typeof window !== "undefined") {
        const nextUrl = buildRouteUrl(tab, {
          productId: opts?.productId ?? selectedProductId,
          feedId: opts?.feedId,
        });
        const curUrl = `${window.location.pathname}${window.location.search}`;
        if (nextUrl !== curUrl) {
          if (opts?.replace) {
            window.history.replaceState(null, "", nextUrl);
          } else {
            window.history.pushState(null, "", nextUrl);
          }
        }
      }
    },
    [selectedProductId]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handlePopState = () => {
      const parsed = parseRoute(window.location.pathname, window.location.search);
      if (parsed.productId) setSelectedProductId(parsed.productId);
      if (parsed.feedId) setSelectedFeedId(parsed.feedId);
      setActiveTab(parsed.tab);
      setMobileNavOpen(false);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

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
    // Two independent tracks: fast off-chain Pull-API prices must never wait on slow Onyx RPC.
    const now = Date.now();
    const offchainBusy =
      offchainInFlightRef.current > 0 && now - offchainInFlightRef.current < REFRESH_STALE_LOCK_MS;
    const onchainBusy =
      refreshInFlightRef.current && now - onchainStartedAtRef.current < REFRESH_STALE_LOCK_MS;

    const netKey = `${activeNetwork.id}:${activeNetwork.oracleRealm}`;
    if (activeNetKeyRef.current !== netKey) {
      activeNetKeyRef.current = netKey;
      setOnChainState(readCachedOnChain(activeNetwork.id, activeNetwork.oracleRealm));
    }

    const runOffchain = async () => {
      if (offchainBusy) return;
      offchainInFlightRef.current = Date.now();
      try {
        const [
          boltHealthRes,
          porHealthRes,
          healthRes,
          pricesRes,
          metricsRes,
          validatorsRes,
          vrfHealthRes,
          functionsHealthRes,
        ] = await Promise.allSettled([
          withDeadline(fetchBoltHealthSafe(activeNetwork.boltUrl), 8000, "Bolt health"),
          withDeadline(fetchPoRHealthSafe(activeNetwork.porUrl), 8000, "PoR health"),
          withDeadline(fetchAggregatorHealth(activeNetwork.aggregatorUrl), 8000, "Pull health"),
          withDeadline(fetchAggregatorPrices(activeNetwork.aggregatorUrl), 8000, "Pull prices"),
          withDeadline(fetchAggregatorMetrics(activeNetwork.aggregatorUrl), 8000, "Pull metrics"),
          withDeadline(fetchAggregatorValidators(activeNetwork.aggregatorUrl), 8000, "Pull validators"),
          withDeadline(
            fetchVrfHealth(activeNetwork.vrfUrl).catch(() => null),
            8000,
            "VRF health"
          ),
          withDeadline(
            fetchFunctionsHealth(activeNetwork.functionsUrl).catch(() => null),
            8000,
            "Functions health"
          ),
        ]);
        setBoltHealth(boltHealthRes.status === "fulfilled" ? boltHealthRes.value : null);
        setPoRHealth(porHealthRes.status === "fulfilled" ? porHealthRes.value : null);
        if (vrfHealthRes.status === "fulfilled") setVrfHealth(vrfHealthRes.value);
        if (functionsHealthRes.status === "fulfilled") setFunctionsHealth(functionsHealthRes.value);
        if (healthRes.status === "fulfilled") setAggHealth(healthRes.value);
        // Keep the last good bundles on a transient failure instead of blanking market prices.
        if (pricesRes.status === "fulfilled") setBundles(pricesRes.value.feeds);
        if (metricsRes.status === "fulfilled") setMetrics(metricsRes.value);
        if (validatorsRes.status === "fulfilled") setValidatorsReport(validatorsRes.value);
      } finally {
        offchainInFlightRef.current = 0;
      }
    };

    const runOnchain = async () => {
      if (onchainBusy) return;
      refreshInFlightRef.current = true;
      onchainStartedAtRef.current = Date.now();
      setLoading(true);
      try {
        const [
          statusRes,
          oracleRes,
          vaultRes,
          boltRes,
          porRes,
          registryRes,
          vrfRes,
          functionsRes,
        ] = await Promise.allSettled([
          withDeadline(fetchChainStatus(activeNetwork), REFRESH_SOURCE_DEADLINE_MS, "Chain status"),
          withDeadline(fetchOracleState(activeNetwork), REFRESH_SOURCE_DEADLINE_MS, "Oracle state"),
          withDeadline(fetchVaultState(activeNetwork), REFRESH_SOURCE_DEADLINE_MS, "Vault state"),
          withDeadline(fetchBoltState(activeNetwork), REFRESH_SOURCE_DEADLINE_MS, "Bolt state"),
          withDeadline(fetchPoRState(activeNetwork), REFRESH_SOURCE_DEADLINE_MS, "PoR state"),
          withDeadline(fetchRegistryState(activeNetwork), REFRESH_SOURCE_DEADLINE_MS, "Registry state"),
          withDeadline(fetchVrfState(activeNetwork), REFRESH_SOURCE_DEADLINE_MS, "VRF state"),
          withDeadline(fetchFunctionsState(activeNetwork), REFRESH_SOURCE_DEADLINE_MS, "Functions state"),
        ]);

        if (statusRes.status === "fulfilled") {
          setChainStatus(statusRes.value);
        }

        if (oracleRes.status === "fulfilled") {
          setOnChainState(oracleRes.value);
          setOnChainError(null);
          writeCachedOnChain(activeNetwork.id, activeNetwork.oracleRealm, oracleRes.value);
        } else {
          const rawMsg =
            oracleRes.reason instanceof Error ? oracleRes.reason.message : String(oracleRes.reason);
          const cleanMsg =
            activeNetwork.id === "mainnet" &&
            /package is not available|not found|unknown package|failed to load/i.test(rawMsg)
              ? "Gno.land Mainnet (gnoland-1) packages are submitted in the inert queue and awaiting GPAO MsgEnablePackage activation."
              : /aborted|timeout|timed out/i.test(rawMsg)
              ? `${activeNetwork.label} RPC timed out — showing live Pull-API & last synced prices while retrying.`
              : rawMsg;
          setOnChainError(cleanMsg);
        }

        if (vaultRes.status === "fulfilled") setVaultState(vaultRes.value);
        if (boltRes.status === "fulfilled") setBoltState(boltRes.value);
        if (porRes.status === "fulfilled") setPoRState(porRes.value);
        if (registryRes.status === "fulfilled") setRegistryState(registryRes.value);
        if (vrfRes.status === "fulfilled") setVrfState(vrfRes.value);
        if (functionsRes.status === "fulfilled") setFunctionsState(functionsRes.value);
      } finally {
        refreshInFlightRef.current = false;
        setLoading(false);
      }
    };

    await Promise.all([runOffchain(), runOnchain()]);
  }, [activeNetwork]);

  useEffect(() => {
    void refreshAll();
    const timer = window.setInterval(() => {
      void refreshAll();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [refreshAll]);

  const handleSelectNetwork = async (id: string) => {
    setActiveNetId(id);
    const target = networks.find((n) => n.id === id);
    if (target && account) {
      const sw = await switchAdenaNetwork(target.chainId);
      if (!sw.switched && !sw.unsupported) {
        notify("info", "Switch Network in Adena", sw.error || `Please switch Adena to ${target.chainId}.`);
      }
    }
  };

  const handleConnectWallet = async () => {
    if (!adenaInstalled) {
      window.open("https://adena.app", "_blank", "noopener,noreferrer");
      return;
    }
    try {
      const acc = await connectAdena();
      const sw = await switchAdenaNetwork(activeNetwork.chainId);
      setAccount(acc);
      if (!sw.switched && !sw.unsupported) {
        notify("info", "Adena Connected (Check Network)", `${acc.address} — switch Adena to ${activeNetwork.chainId}`);
      } else {
        notify("success", "Adena Connected", `${acc.address} (${activeNetwork.chainId})`);
      }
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
      await switchAdenaNetwork(activeNetwork.chainId, { strict: true });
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

  const resolvedBoltRealm =
    activeNetwork.boltRealm ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2";

  const handleBoltCommit = async (params: {
    feedID: string;
    side: "LONG" | "SHORT";
    sizeUSD: string;
    leverageBps: string;
    acceptablePrice: string;
  }) => {
    await handleCallRealm(
      resolvedBoltRealm,
      "CommitOrder",
      [
        params.feedID,
        params.side,
        params.sizeUSD,
        params.leverageBps,
        params.acceptablePrice,
      ],
      `Commit ${params.feedID} ${params.side}`
    );
  };

  const handleBoltSettle = async (params: {
    orderID: string;
    packedObservations: string;
  }) => {
    await handleCallRealm(
      resolvedBoltRealm,
      "SettleOrder",
      [params.orderID, params.packedObservations],
      `Settle Bolt #${params.orderID}`
    );
  };

  const resolvedPoRRealm =
    activeNetwork.porRealm ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por";

  const resolvedRegistryRealm =
    activeNetwork.registryRealm ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry_v2";

  const resolvedVrfRealm =
    activeNetwork.vrfRealm ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/vrf";

  const resolvedFunctionsRealm =
    activeNetwork.functionsRealm ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/functions";

  const openProductDetail = (productId: string) => {
    navigate("product-detail", { productId });
  };

  const handleBoltCancel = async (orderID: string) => {
    await handleCallRealm(
      resolvedBoltRealm,
      "CancelExpiredOrder",
      [orderID],
      `Cancel Bolt #${orderID}`
    );
  };

  const handlePushPoRProof = async (reserveID: string, packedAttestations: string) => {
    await handleCallRealm(
      resolvedPoRRealm,
      "UpdateReservePacked",
      [reserveID, packedAttestations],
      `Push PoR ${reserveID}`
    );
  };

  const handleApplyAsSigner = async (params: {
    pubKeyHex: string;
    moniker: string;
    organization: string;
    region: string;
    contact: string;
    infraSpec: string;
    endpointUrl?: string;
  }) => {
    const args = resolvedRegistryRealm.endsWith("/registry_v2")
      ? [
          params.pubKeyHex,
          params.moniker,
          params.organization,
          params.region,
          params.contact,
          params.infraSpec,
          params.endpointUrl ?? "",
        ]
      : [
          params.pubKeyHex,
          params.moniker,
          params.organization,
          params.region,
          params.contact,
          params.infraSpec,
        ];
    await handleCallRealm(
      resolvedRegistryRealm,
      "ApplyAsSigner",
      args,
      `Apply Signer ${params.moniker}`
    );
  };

  const handleWithdrawApplication = async (pubKeyHex: string) => {
    await handleCallRealm(
      resolvedRegistryRealm,
      "WithdrawApplication",
      [pubKeyHex],
      "Withdraw Signer Application"
    );
  };

  const handleVrfRequest = async (seed: string, numWords: number, memo: string) => {
    await handleCallRealm(
      resolvedVrfRealm,
      "RequestRandomWords",
      [seed, String(numWords), memo],
      `VRF Request (${numWords} words)`
    );
  };

  const handleVrfFulfill = async (requestId: string | number, packedProofs: string) => {
    await handleCallRealm(
      resolvedVrfRealm,
      "FulfillRandomWords",
      [String(requestId), packedProofs],
      `Fulfill VRF #${requestId}`
    );
  };

  const handleVrfCancel = async (requestId: number) => {
    await handleCallRealm(
      resolvedVrfRealm,
      "CancelExpiredRequest",
      [String(requestId)],
      `Cancel VRF #${requestId}`
    );
  };

  const handleFuncSend = async (
    url: string,
    jsonPath: string,
    valueType: "STRING" | "UINT64" | "INT64" | "BOOL",
    memo: string
  ) => {
    await handleCallRealm(
      resolvedFunctionsRealm,
      "SendRequest",
      [url, jsonPath, valueType, memo],
      "Send Astro Function"
    );
  };

  const handleFuncFulfill = async (
    requestId: string | number,
    httpStatus: number,
    resultValue: string,
    packedAttestations: string
  ) => {
    await handleCallRealm(
      resolvedFunctionsRealm,
      "FulfillRequest",
      [String(requestId), String(httpStatus), resultValue, packedAttestations],
      `Fulfill Function #${requestId}`
    );
  };

  const handleFuncCancel = async (requestId: number) => {
    await handleCallRealm(
      resolvedFunctionsRealm,
      "CancelExpiredRequest",
      [String(requestId)],
      `Cancel Function #${requestId}`
    );
  };

  const handleReviewApplication = async (
    pubKeyHex: string,
    status: "APPROVED" | "REJECTED",
    note: string
  ) => {
    await handleCallRealm(
      resolvedRegistryRealm,
      "ReviewApplication",
      [pubKeyHex, status, note],
      `Review ${status}`
    );
  };

  const handleAddOracleSigner = async (pubKeyHex: string, label: string) => {
    await handleCallRealm(
      activeNetwork.oracleRealm,
      "AddSigner",
      [pubKeyHex, label],
      `Add Signer ${label}`
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="workspace-layout">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={(tab) => navigate(tab)}
          activeNetwork={activeNetwork}
          onChainState={onChainState}
          boltHealth={boltHealth}
          locale={locale}
          mobileOpen={mobileNavOpen}
          onCloseMobile={() => setMobileNavOpen(false)}
        />

        <div className="workspace-main">
          <Header
            activeTab={activeTab}
            networks={networks}
            activeNetwork={activeNetwork}
            onSelectNetwork={(id) => void handleSelectNetwork(id)}
            chainStatus={chainStatus}
            onChainState={onChainState}
            aggHealth={aggHealth}
            boltHealth={boltHealth}
            account={account}
            adenaInstalled={adenaInstalled}
            onConnectWallet={() => void handleConnectWallet()}
            onOpenConfig={() => setConfigOpen(true)}
            onOpenStatus={() => navigate("status")}
            onRefresh={() => void refreshAll()}
            onToggleMobileNav={() => setMobileNavOpen((v) => !v)}
            theme={theme}
            onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            locale={locale}
            onToggleLocale={() => setLocale((l) => (l === "en" ? "vi" : "en"))}
            onNotify={notify}
            loading={loading}
          />

          <main className="container">
            <ViewErrorBoundary
              key={activeTab}
              viewName={UI_COPY[locale].tabs[activeTab].label}
              onResetHome={() => navigate("home")}
            >
              <Suspense
                fallback={
                  <div className="card" style={{ padding: 28 }}>
                    <div className="row-gap">
                      <span className="live-dot" />
                      <span className="muted small mono">
                        Loading {UI_COPY[locale].tabs[activeTab].label}...
                      </span>
                    </div>
                  </div>
                }
              >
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
                        locale={locale}
                        onNavigateTab={(tab) => navigate(tab)}
                        onOpenProductDetail={openProductDetail}
                        onSelectFeedAndOpen={(fid) => navigate("feeds", { feedId: fid })}
                        onNotify={notify}
                      />
                    )}

                    {activeTab === "products" && (
                      <ProductsPage
                        network={activeNetwork}
                        aggHealth={aggHealth}
                        onChainState={onChainState}
                        onNavigateTab={(tab) => navigate(tab)}
                        onOpenProductDetail={openProductDetail}
                        onNotify={notify}
                      />
                    )}

                    {activeTab === "product-detail" && (
                      <ProductDetailView
                        productId={selectedProductId}
                        network={activeNetwork}
                        onChainState={onChainState}
                        bundles={bundles}
                        boltState={boltState}
                        porState={porState}
                        onSelectProduct={(pid) => navigate("product-detail", { productId: pid })}
                        onNavigateTab={(tab) => navigate(tab)}
                        onNotify={notify}
                      />
                    )}

                    {activeTab === "roadmap" && <RoadmapPage onNavigateTab={(tab) => navigate(tab)} />}

                    {activeTab === "feeds" && (
                      <FeedsDashboard
                        network={activeNetwork}
                        chainStatus={chainStatus}
                        onChainState={onChainState}
                        onChainError={onChainError}
                        bundles={bundles}
                        metrics={metrics}
                        selectedFeedId={selectedFeedId}
                        onSelectFeed={(fid) => navigate("feeds", { feedId: fid, replace: true })}
                        onPullUpdate={handlePullUpdate}
                        onNavigateTab={(tab) => navigate(tab)}
                        onOpenConfig={() => setConfigOpen(true)}
                        onRefresh={() => void refreshAll()}
                        onNotify={notify}
                      />
                    )}

                    {activeTab === "bolt" && (
                      <BoltStreamsView
                        network={activeNetwork}
                        boltState={boltState}
                        boltHealth={boltHealth}
                        chainStatus={chainStatus}
                        onCommitOrder={handleBoltCommit}
                        onSettleOrder={handleBoltSettle}
                        onCancelOrder={handleBoltCancel}
                        onNotify={notify}
                      />
                    )}

                    {activeTab === "por" && (
                      <ProofOfReserveView
                        network={activeNetwork}
                        porState={porState}
                        porHealth={porHealth}
                        onPushPoRProof={handlePushPoRProof}
                        onNotify={notify}
                      />
                    )}

                    {activeTab === "vrf" && (
                      <VrfView
                        network={activeNetwork}
                        account={account}
                        vrfHealth={vrfHealth}
                        vrfState={vrfState}
                        chainHeight={chainStatus?.latestBlockHeight}
                        onRequestRandomWords={handleVrfRequest}
                        onFulfillRandomWords={handleVrfFulfill}
                        onCancelExpiredRequest={handleVrfCancel}
                        onRefresh={() => void refreshAll()}
                        onNotify={notify}
                      />
                    )}

                    {activeTab === "functions" && (
                      <FunctionsView
                        network={activeNetwork}
                        account={account}
                        functionsHealth={functionsHealth}
                        functionsState={functionsState}
                        onSendRequest={handleFuncSend}
                        onFulfillRequest={handleFuncFulfill}
                        onCancelExpiredRequest={handleFuncCancel}
                        onRefresh={() => void refreshAll()}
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
                        validatorsReport={validatorsReport}
                        onNavigateTab={(tab) => navigate(tab)}
                      />
                    )}

                    {activeTab === "status" && (
                      <StatusView
                        locale={locale}
                        network={activeNetwork}
                        onNavigateTab={(tab) => navigate(tab)}
                      />
                    )}

                    {activeTab === "become-signer" && (
                      <BecomeSignerPage
                        network={activeNetwork}
                        onChainState={onChainState}
                        registryState={registryState}
                        validatorsReport={validatorsReport}
                        account={account}
                        onApplyAsSigner={handleApplyAsSigner}
                        onReviewApplication={handleReviewApplication}
                        onWithdrawApplication={handleWithdrawApplication}
                        onAddOracleSigner={handleAddOracleSigner}
                        onNotify={notify}
                      />
                    )}

                    {activeTab === "governance" && (
                      <GovernancePanel
                        network={activeNetwork}
                        onChainState={onChainState}
                        validatorsReport={validatorsReport}
                        account={account}
                        onCallOracle={(func, args, label) =>
                          handleCallRealm(activeNetwork.oracleRealm, func, args, label)
                        }
                        onNotify={notify}
                      />
                    )}

                    {activeTab === "developers" && (
                      <DeveloperGuide
                        network={activeNetwork}
                        locale={locale}
                        onNotify={notify}
                        onNavigateTab={(tab) => navigate(tab)}
                      />
                    )}
                  </motion.div>
                </AnimatePresence>
              </Suspense>
            </ViewErrorBoundary>
          </main>

          <footer className="app-footer">
            AstroOracle · Apache-2.0 · {activeNetwork.label} (`{activeNetwork.chainId}`) ·{" "}
            <span className="mono">{activeNetwork.oracleRealm}</span>
          </footer>
        </div>

        {configOpen && (
          <Suspense fallback={null}>
            <ConfigModal
              network={activeNetwork}
              onSave={handleSaveNetworkConfig}
              onReset={handleResetNetworkConfig}
              onClose={() => setConfigOpen(false)}
            />
          </Suspense>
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

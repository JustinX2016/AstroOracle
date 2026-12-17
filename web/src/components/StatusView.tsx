import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Database,
  ExternalLink,
  HeartPulse,
  Lock,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { formatAge, formatFixed, formatUnixTime, truncateMiddle } from "../lib/format";
import {
  fetchChainStatus,
  fetchV3CommitteeState,
  fetchV3EscrowState,
  fetchV3OracleState,
  probePackageActive,
} from "../lib/gnoRpc";
import type { Locale } from "../lib/i18n";
import type {
  ActiveTab,
  AggregatorHealth,
  BoltHealth,
  ChainStatus,
  MainnetDeploymentsManifest,
  NetworkConfig,
  StatusFeedSummary,
  SystemStatusReport,
  V3CommitteeState,
  V3EscrowState,
  V3OracleFeedState,
  V3OracleState,
  ValidatorsReport,
} from "../types/oracle";
import { SlidingNumber, SpotlightCard } from "./animate-ui";

interface StatusViewProps {
  locale: Locale;
  network?: NetworkConfig;
  onNavigateTab: (tab: ActiveTab) => void;
}

interface MainnetRelayerHealth {
  status: string;
  chain_id: string;
  realm_path: string;
  committee_epoch: number;
  threshold: number;
  relayer_address: string;
  balance_ugnot: number;
  balance_known: boolean;
  min_balance_ugnot: number;
  low_balance_guard: boolean;
  heartbeat_sec: number;
  deviation_bps: number;
  gas_wanted: string;
  gas_fee: string;
  pushes_total: number;
  noop_total: number;
  errors_total: number;
  last_push_ts: number;
  last_tx_hash: string;
  last_gas_used: number;
  last_error: string;
}

const MAINNET_PROBE_NET: NetworkConfig = {
  id: "mainnet",
  label: "Gno.land Mainnet",
  chainId: "gnoland-1",
  rpcUrl: "https://rpc.gno.land:443",
  proxyRpcPath: "/api/mainnet-rpc",
  gnowebUrl: "https://gno.land",
  faucetUrl: "",
  explorerUrl: "https://gnoscan.io",
  oracleRealm: "gno.land/r/nym-astro000/astrooracle/oracle_v2",
  oracleV3Realm: "gno.land/r/nym-astro000/astrooracle/oracle_v3",
  committeeRealm: "gno.land/r/nym-astro000/astrooracle/committee",
  feeEscrowRealm: "gno.land/r/nym-astro000/astrooracle/fee_escrow",
  vaultRealm: "gno.land/r/nym-astro000/astrooracle/demo_vault_v2",
  boltRealm: "gno.land/r/nym-astro000/astrooracle/bolt_v2",
  porRealm: "gno.land/r/nym-astro000/astrooracle/por_v2",
  registryRealm: "gno.land/r/nym-astro000/astrooracle/registry_v2",
  vrfRealm: "gno.land/r/nym-astro000/astrooracle/vrf",
  functionsRealm: "gno.land/r/nym-astro000/astrooracle/functions",
  aggregatorUrl: "/api/mainnet/pull",
  boltUrl: "/api/mainnet/bolt",
};

function feedBadgeClass(state: StatusFeedSummary["state"]): string {
  if (state === "ACTIVE") return "badge-ok";
  if (state === "STALE") return "badge-warn";
  if (state === "PAUSED") return "badge-info";
  return "badge-err";
}

function v3FeedState(f: V3OracleFeedState, nowSec: number): StatusFeedSummary["state"] {
  if (f.paused) return "PAUSED";
  if (!f.has_price || f.timestamp <= 0) return "STALE";
  const maxAge = Math.max(f.heartbeat_sec || 1800, 1800) + 180;
  return nowSec - f.timestamp <= maxAge ? "ACTIVE" : "STALE";
}

function formatGnot(ugnot?: number): string {
  if (ugnot === undefined || !Number.isFinite(ugnot)) return "—";
  return `${(ugnot / 1_000_000).toFixed(4)} GNOT`;
}

async function fetchJsonSafe<T>(url: string): Promise<T> {
  const resp = await fetch(url, { cache: "no-store" });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  return (await resp.json()) as T;
}

export function StatusView({ locale, network, onNavigateTab }: StatusViewProps) {
  const [report, setReport] = useState<SystemStatusReport | null>(null);
  const [mainnetManifest, setMainnetManifest] = useState<MainnetDeploymentsManifest | null>(null);
  const [mainnetChain, setMainnetChain] = useState<ChainStatus | null>(null);
  const [mainnetV3Active, setMainnetV3Active] = useState<boolean>(false);
  const [mainnetV2Active, setMainnetV2Active] = useState<boolean>(false);
  const [v3Committee, setV3Committee] = useState<V3CommitteeState | null>(null);
  const [v3Escrow, setV3Escrow] = useState<V3EscrowState | null>(null);
  const [v3Oracle, setV3Oracle] = useState<V3OracleState | null>(null);
  const [mainnetPullHealth, setMainnetPullHealth] = useState<AggregatorHealth | null>(null);
  const [mainnetValidators, setMainnetValidators] = useState<ValidatorsReport | null>(null);
  const [mainnetBoltHealth, setMainnetBoltHealth] = useState<BoltHealth | null>(null);
  const [mainnetRelayer, setMainnetRelayer] = useState<MainnetRelayerHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedSec, setLastUpdatedSec] = useState<number>(() => Math.floor(Date.now() / 1000));

  const loadStatus = useCallback(
    async (fresh = false) => {
      if (fresh) setRefreshing(true);
      const v3TargetNet =
        network && network.id === "onyx" ? network : MAINNET_PROBE_NET;

      const [
        statusRes,
        manifestRes,
        chainRes,
        v3ActiveRes,
        v2ActiveRes,
        commRes,
        escRes,
        oraRes,
        pullHealthRes,
        valsRes,
        boltRes,
        relayerRes,
      ] = await Promise.allSettled([
        fetchJsonSafe<SystemStatusReport>(fresh ? "/api/status?fresh=1" : "/api/status"),
        fetchJsonSafe<MainnetDeploymentsManifest>("/mainnet-deployments.json"),
        fetchChainStatus(MAINNET_PROBE_NET),
        probePackageActive(MAINNET_PROBE_NET, MAINNET_PROBE_NET.oracleV3Realm || ""),
        probePackageActive(MAINNET_PROBE_NET, MAINNET_PROBE_NET.oracleRealm),
        fetchV3CommitteeState(v3TargetNet),
        fetchV3EscrowState(v3TargetNet),
        fetchV3OracleState(v3TargetNet),
        fetchJsonSafe<AggregatorHealth>("/api/mainnet/pull/health"),
        fetchJsonSafe<ValidatorsReport>("/api/mainnet/pull/v1/validators"),
        fetchJsonSafe<BoltHealth>("/api/mainnet/bolt/health"),
        fetchJsonSafe<MainnetRelayerHealth>("/api/mainnet/relayer/health"),
      ]);

      if (statusRes.status === "fulfilled") {
        setReport(statusRes.value);
      }
      if (manifestRes.status === "fulfilled") setMainnetManifest(manifestRes.value);
      if (chainRes.status === "fulfilled") {
        setMainnetChain(chainRes.value);
        setError(null);
      } else {
        setError(
          chainRes.reason instanceof Error ? chainRes.reason.message : String(chainRes.reason)
        );
      }
      if (v3ActiveRes.status === "fulfilled") setMainnetV3Active(v3ActiveRes.value);
      if (v2ActiveRes.status === "fulfilled") setMainnetV2Active(v2ActiveRes.value);
      if (commRes.status === "fulfilled") setV3Committee(commRes.value);
      if (escRes.status === "fulfilled") setV3Escrow(escRes.value);
      if (oraRes.status === "fulfilled") setV3Oracle(oraRes.value);
      if (pullHealthRes.status === "fulfilled") setMainnetPullHealth(pullHealthRes.value);
      if (valsRes.status === "fulfilled") setMainnetValidators(valsRes.value);
      if (boltRes.status === "fulfilled") setMainnetBoltHealth(boltRes.value);
      if (relayerRes.status === "fulfilled") setMainnetRelayer(relayerRes.value);

      setLastUpdatedSec(Math.floor(Date.now() / 1000));
      setLoading(false);
      setRefreshing(false);
    },
    [network]
  );

  useEffect(() => {
    void loadStatus(false);
    const timer = window.setInterval(() => {
      void loadStatus(false);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [loadStatus]);

  const isVi = locale === "vi";
  const nowSec = lastUpdatedSec || Math.floor(Date.now() / 1000);

  // Derive Mainnet SLA purely from Mainnet health (isolated from Onyx faucet state)
  const v3Feeds = v3Oracle?.feeds ?? [];
  const activeV3Count = v3Feeds.filter((f) => v3FeedState(f, nowSec) === "ACTIVE").length;
  const quorumOnline = mainnetPullHealth?.online_signers ?? mainnetValidators?.online_count ?? 0;
  const quorumThreshold = mainnetPullHealth?.threshold ?? v3Committee?.threshold ?? 2;
  const mainnetReasons: string[] = [];
  if (!loading && !mainnetChain?.latestBlockHeight) {
    mainnetReasons.push(isVi ? "Mất kết nối Mainnet RPC" : "Mainnet RPC unreachable");
  }
  if (mainnetRelayer?.low_balance_guard) {
    mainnetReasons.push(
      isVi
        ? "Ví Relayer Mainnet chạm ngưỡng bảo vệ min_balance (2 GNOT)"
        : "Mainnet Relayer hit min_balance safety guard (2 GNOT)"
    );
  }
  if (mainnetPullHealth && quorumOnline < quorumThreshold) {
    mainnetReasons.push(
      isVi
        ? `Quorum validator (${quorumOnline}/${quorumThreshold}) dưới ngưỡng`
        : `Validator quorum (${quorumOnline}/${quorumThreshold}) below threshold`
    );
  }
  if (v3Oracle && v3Feeds.length > 0 && activeV3Count < v3Feeds.length) {
    mainnetReasons.push(
      `${v3Feeds.length - activeV3Count}/${v3Feeds.length} oracle_v3 feeds stale`
    );
  }

  const mainnetStatus: "operational" | "degraded" | "outage" = !loading && !mainnetChain?.latestBlockHeight
    ? "outage"
    : mainnetReasons.length > 0
    ? "degraded"
    : "operational";

  const statusMeta =
    mainnetStatus === "operational"
      ? {
          label: isVi
            ? "Gno.land Mainnet (gnoland-1) Hoạt động Ổn định"
            : "Gno.land Mainnet (gnoland-1) Operational",
          badge: "badge-ok",
          border: "rgba(16, 185, 129, 0.35)",
          bg: "rgba(16, 185, 129, 0.08)",
          icon: <CheckCircle2 size={18} color="var(--emerald)" />,
        }
      : mainnetStatus === "outage"
      ? {
          label: isVi ? "Gián đoạn Gno.land Mainnet RPC" : "Gno.land Mainnet RPC Outage",
          badge: "badge-err",
          border: "rgba(239, 68, 68, 0.4)",
          bg: "rgba(239, 68, 68, 0.08)",
          icon: <XCircle size={18} color="#f87171" />,
        }
      : {
          label: isVi ? "Cảnh báo Một phần trên Mainnet" : "Partial Mainnet Degradation",
          badge: "badge-warn",
          border: "rgba(245, 158, 11, 0.38)",
          bg: "rgba(245, 158, 11, 0.08)",
          icon: <AlertTriangle size={18} color="var(--amber)" />,
        };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="hero-bar">
        <div>
          <div className="hero-eyebrow">
            <HeartPulse size={12} />{" "}
            {isVi ? "Giám sát SLA Trực tiếp" : "Public System SLA Monitor"} (gnoland-1 · Primary)
          </div>
          <h1 className="hero-title">
            {isVi ? "Trạng thái Hệ thống AstroOracle" : "AstroOracle System Status"}
          </h1>
          <div className="hero-sub">
            {isVi
              ? "Giám sát trực tiếp Gno.land Mainnet (gnoland-1), oracle_v3 Merkle Batch, 3/3 Validator đa máy chủ, Mainnet Relayer v3 và cụm Onyx Testnet dự phòng."
              : "Live telemetry for Gno.land Mainnet (gnoland-1), oracle_v3 Merkle Batch feeds, 3/3 multi-host Ed25519 validators, Mainnet Relayer v3, and secondary Onyx staging."}
          </div>
        </div>

        <div className="row-gap" style={{ gap: 8 }}>
          <a
            href="/api/mainnet/relayer/health"
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm"
            title="Inspect raw Mainnet relayer-v3 health JSON"
          >
            Relayer JSON <ExternalLink size={12} />
          </a>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => void loadStatus(true)}
            disabled={refreshing}
          >
            <RefreshCw size={13} className={refreshing ? "spin" : ""} />
            {isVi ? "Kiểm tra ngay" : "Refresh Now"}
          </button>
        </div>
      </div>

      {/* Primary Mainnet SLA Summary Banner */}
      <div
        className="alert-banner"
        style={{
          borderColor: statusMeta.border,
          background: statusMeta.bg,
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div className="row-gap" style={{ gap: 10 }}>
          {statusMeta.icon}
          <div>
            <div style={{ fontWeight: 600 }}>
              {loading && !mainnetChain
                ? isVi
                  ? "Đang kiểm tra trạng thái Mainnet..."
                  : "Probing live Mainnet services..."
                : error && !mainnetChain
                ? `Mainnet RPC Probe Error: ${error}`
                : statusMeta.label}
            </div>
            {mainnetReasons.length > 0 && (
              <div className="small muted" style={{ marginTop: 2 }}>
                {mainnetReasons.join(" · ")}
              </div>
            )}
          </div>
        </div>

        <div className="row-gap" style={{ gap: 8 }}>
          <span className={`badge ${statusMeta.badge}`}>{mainnetStatus.toUpperCase()}</span>
          <span className="mono small muted">
            {isVi ? "Cập nhật" : "Updated"}: {formatUnixTime(lastUpdatedSec)}
          </span>
        </div>
      </div>

      {/* Primary Mainnet KPI Strip */}
      <div className="kpi-grid">
        <SpotlightCard className="kpi-card" glowColor="rgba(8,71,247,0.16)">
          <div className="kpi-label">
            <span>Mainnet RPC (gnoland-1)</span>
            <Radio size={13} color="var(--brand-light)" />
          </div>
          <div className="kpi-value mono">
            {mainnetChain?.latestBlockHeight ? (
              <SlidingNumber number={mainnetChain.latestBlockHeight} prefix="#" />
            ) : loading ? (
              "Syncing..."
            ) : (
              "Offline"
            )}
          </div>
          <div className="kpi-sub">
            {mainnetChain?.latestBlockTime
              ? `Synced · ${truncateMiddle(MAINNET_PROBE_NET.rpcUrl, 24, 0)}`
              : "Querying rpc.gno.land"}
          </div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(16,185,129,0.16)">
          <div className="kpi-label">
            <span>Oracle v3 Merkle Feeds</span>
            <Database size={13} color="var(--emerald)" />
          </div>
          <div className="kpi-value mono">
            {v3Oracle
              ? `${activeV3Count}/${v3Feeds.length} ACTIVE`
              : mainnetV3Active
              ? "LIVE"
              : "Checking"}
          </div>
          <div className="kpi-sub">
            {v3Committee
              ? `Epoch #${v3Committee.current_epoch} · ${v3Committee.threshold}/${v3Committee.active_count} Quorum`
              : "oracle_v3 + committee"}
          </div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(34,211,238,0.16)">
          <div className="kpi-label">
            <span>Mainnet Validators</span>
            <ShieldCheck size={13} color="var(--cyan)" />
          </div>
          <div className="kpi-value mono" style={{ fontSize: 18 }}>
            {mainnetPullHealth
              ? `${mainnetPullHealth.online_signers ?? 0}/${mainnetPullHealth.allowed_signers} Online`
              : "Checking"}
          </div>
          <div className="kpi-sub">
            {mainnetBoltHealth
              ? `Quorum ${quorumThreshold} · Bolt ${mainnetBoltHealth.active_feeds ?? 5} feeds`
              : "Multi-Host Win + VPS Cluster"}
          </div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(245,158,11,0.16)">
          <div className="kpi-label">
            <span>Mainnet Relayer v3</span>
            <Server size={13} color="var(--amber)" />
          </div>
          <div className="kpi-value mono" style={{ fontSize: 18 }}>
            {mainnetRelayer?.balance_known ? formatGnot(mainnetRelayer.balance_ugnot) : "Checking"}
          </div>
          <div className="kpi-sub">
            {mainnetRelayer
              ? `Min ${(mainnetRelayer.min_balance_ugnot / 1_000_000).toFixed(1)} GNOT · ${mainnetRelayer.pushes_total} pushes · HB ${mainnetRelayer.heartbeat_sec}s`
              : "astro-relayer-v3"}
          </div>
        </SpotlightCard>
      </div>

      {/* On-Chain Oracle v3 Feed Freshness Table (Mainnet) */}
      <section className="card">
        <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 className="card-title row-gap" style={{ gap: 8 }}>
              <Activity size={16} color="var(--brand-light)" />
              {isVi
                ? "Độ tươi Giá On-Chain Mainnet (oracle_v3)"
                : "Mainnet On-Chain Feed Freshness (oracle_v3)"}
            </h2>
            <div className="small muted mono">
              {v3Oracle?.realm_path ?? MAINNET_PROBE_NET.oracleV3Realm}
              {mainnetRelayer?.last_tx_hash
                ? ` · Last Push TX: ${truncateMiddle(mainnetRelayer.last_tx_hash, 10, 8)} (${mainnetRelayer.last_gas_used.toLocaleString()} gas)`
                : ""}
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => onNavigateTab("feeds")}>
            {isVi ? "Mở Thị trường" : "Open Markets"}
          </button>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Feed</th>
                <th>Latest Price</th>
                <th>Round</th>
                <th>Age / Heartbeat</th>
                <th>Max Dev</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {v3Feeds.length === 0 ? (
                <tr>
                  <td colSpan={7} className="muted small" style={{ textAlign: "center", padding: 20 }}>
                    {loading
                      ? "Loading Mainnet oracle_v3 feeds..."
                      : "Waiting for Mainnet oracle_v3 state."}
                  </td>
                </tr>
              ) : (
                v3Feeds.map((feed) => {
                  const st = v3FeedState(feed, nowSec);
                  return (
                    <tr key={feed.feed_id}>
                      <td className="mono muted">#{feed.numeric_id}</td>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {feed.feed_id}
                      </td>
                      <td className="mono">
                        {feed.has_price && feed.price > 0
                          ? `$${formatFixed(feed.price, feed.decimals)}`
                          : "—"}
                      </td>
                      <td className="mono">#{feed.round_id}</td>
                      <td className="mono">
                        {feed.timestamp > 0 ? formatAge(feed.timestamp, nowSec) : "—"} /{" "}
                        {feed.heartbeat_sec}s
                      </td>
                      <td className="mono">{feed.effective_max_deviation_bps} bps</td>
                      <td>
                        <span className={`badge ${feedBadgeClass(st)}`}>{st}</span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* AstroOracle v3 Core + Gno.land Mainnet (gnoland-1) Deployment Manifest */}
      <section className="card">
        <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 className="card-title row-gap" style={{ gap: 8 }}>
              <ShieldCheck size={16} color="var(--brand-light)" />
              {isVi
                ? "AstroOracle v3 Core & Triển khai Gno.land Mainnet (gnoland-1)"
                : "AstroOracle v3 Core & Gno.land Mainnet (gnoland-1) Deployment"}
            </h2>
            <div className="small muted mono">
              Namespace: {mainnetManifest?.namespace ?? "nym-astro000"}{" "}
              · Mainnet Height:{" "}
              {mainnetChain?.latestBlockHeight
                ? `#${mainnetChain.latestBlockHeight.toLocaleString()}`
                : "Syncing..."}
            </div>
          </div>
          <div className="row-gap" style={{ gap: 8 }}>
            {(() => {
              const pkgs = mainnetManifest?.packages ?? [];
              const liveCount = pkgs.filter(
                (pkg) =>
                  pkg.status === "active" ||
                  (pkg.name === "oracle_v3" && mainnetV3Active) ||
                  (pkg.name === "oracle_v2" && mainnetV2Active) ||
                  (pkg.name === "committee" && Boolean(v3Committee)) ||
                  (pkg.name === "fee_escrow" && Boolean(v3Escrow))
              ).length;
              const allLive = pkgs.length > 0 && liveCount === pkgs.length;
              const badgeCls = liveCount > 0 ? "badge-ok" : "badge-warn";
              const label = allLive
                ? `${pkgs.length}/${pkgs.length} ACTIVE ON MAINNET`
                : liveCount > 0
                ? `${liveCount}/${pkgs.length} LIVE ON MAINNET`
                : mainnetManifest
                ? `${pkgs.length}/16 PARKED · AWAITING GPAO`
                : "CHECKING MAINNET";
              return <span className={`badge ${badgeCls}`}>{label}</span>;
            })()}
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 10,
            marginBottom: 14,
          }}
        >
          <div className="small" style={{ padding: 10, borderRadius: 8, background: "rgba(255,255,255,0.03)" }}>
            <div className="muted">v3 Committee (`committee`)</div>
            <div className="mono" style={{ fontWeight: 600, marginTop: 4 }}>
              {v3Committee
                ? v3Committee.active_count > 0
                  ? `Epoch #${v3Committee.current_epoch} · ${v3Committee.threshold}/${v3Committee.active_count} Signers`
                  : `Epoch #${v3Committee.current_epoch} · Active`
                : mainnetV3Active
                ? "Active on Mainnet"
                : "Checking..."}
            </div>
          </div>
          <div className="small" style={{ padding: 10, borderRadius: 8, background: "rgba(255,255,255,0.03)" }}>
            <div className="muted">v3 Fee Escrow (`fee_escrow`)</div>
            <div className="mono" style={{ fontWeight: 600, marginTop: 4 }}>
              {v3Escrow
                ? `${v3Escrow.fee_per_update_ugnot} ugnot/upd · ${Math.round(v3Escrow.validator_bps / 100)}%/${Math.round(v3Escrow.treasury_bps / 100)}%`
                : "Active on Mainnet"}
            </div>
          </div>
          <div className="small" style={{ padding: 10, borderRadius: 8, background: "rgba(255,255,255,0.03)" }}>
            <div className="muted">Mainnet Relayer (`oracle_v3`)</div>
            <div className="mono" style={{ fontWeight: 600, marginTop: 4 }}>
              {mainnetRelayer
                ? `${formatGnot(mainnetRelayer.balance_ugnot)} · ${mainnetRelayer.low_balance_guard ? "GUARDED" : "OK"}`
                : "Syncing..."}
            </div>
          </div>
          <div className="small" style={{ padding: 10, borderRadius: 8, background: "rgba(255,255,255,0.03)" }}>
            <div className="muted">GPAO Package Approver</div>
            <div className="mono" style={{ fontWeight: 600, marginTop: 4 }}>
              {truncateMiddle(
                mainnetManifest?.approvers?.[0] ?? "g1yaaa6rcp4ew5yjzdj4yms596wx2dtrj3a86704",
                10,
                8
              )}
            </div>
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Stack</th>
                <th>Package / Realm</th>
                <th>Submit Height</th>
                <th>TX Hash</th>
                <th>Gas Used</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {(mainnetManifest?.packages ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted small" style={{ textAlign: "center", padding: 16 }}>
                    {isVi
                      ? "Đang tải danh sách 16 gói đã gửi lên gnoland-1..."
                      : "Loading gnoland-1 16-package manifest..."}
                  </td>
                </tr>
              ) : (
                mainnetManifest?.packages.map((pkg) => {
                  const isLiveActive =
                    pkg.status === "active" ||
                    (pkg.name === "oracle_v3" && mainnetV3Active) ||
                    (pkg.name === "oracle_v2" && mainnetV2Active) ||
                    (pkg.name === "committee" && Boolean(v3Committee)) ||
                    (pkg.name === "fee_escrow" && Boolean(v3Escrow));
                  return (
                    <tr key={pkg.pkg_path}>
                      <td>
                        <span className="badge badge-info">{pkg.stack}</span>
                      </td>
                      <td className="mono small" title={pkg.pkg_path}>
                        {pkg.kind}/.../{pkg.name}
                      </td>
                      <td className="mono">
                        {pkg.height > 0 ? `#${pkg.height.toLocaleString()}` : "—"}
                      </td>
                      <td className="mono small" title={pkg.tx_hash_hex || pkg.tx_hash_b64}>
                        {pkg.tx_hash_hex ? truncateMiddle(pkg.tx_hash_hex, 10, 8) : "—"}
                      </td>
                      <td className="mono">
                        {pkg.gas_used > 0 ? pkg.gas_used.toLocaleString() : "—"}
                      </td>
                      <td>
                        <span className={`badge ${isLiveActive ? "badge-ok" : "badge-warn"}`}>
                          {isLiveActive ? "ACTIVE" : "PARKED (inert)"}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Secondary Onyx Testnet (onyx-1) Staging & Keeper Telemetry */}
      <section className="card">
        <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
          <div>
            <h2 className="card-title row-gap" style={{ gap: 8 }}>
              <Bot size={16} color="var(--cyan)" />
              {isVi
                ? "Onyx Testnet (onyx-1) — Mạng Thử nghiệm & Keeper Dự phòng"
                : "Onyx Testnet (onyx-1) — Secondary Staging & Keeper Telemetry"}
            </h2>
            <div className="small muted">
              {isVi
                ? "Tách biệt khỏi SLA Mainnet; phục vụ kiểm thử VRF, Functions, PoR và DeFi staging trên onyx-1."
                : "Isolated from Mainnet SLA; tracks onyx-1 RPC, astrooracle-keeper, VRF/Functions/PoR realms, and Onyx staging feeds."}
            </div>
          </div>
          {report && (
            <span
              className={`badge ${
                report.overall_status === "operational"
                  ? "badge-ok"
                  : report.overall_status === "outage"
                  ? "badge-err"
                  : "badge-warn"
              }`}
            >
              ONYX: {report.overall_status.toUpperCase()}
            </span>
          )}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: 12,
          }}
        >
          <div className="small" style={{ padding: 12, borderRadius: 8, background: "rgba(255,255,255,0.03)", display: "flex", flexDirection: "column", gap: 6 }}>
            <div className="row-between">
              <strong>Onyx RPC &amp; oracle_v2</strong>
              <span className="badge badge-info">onyx-1</span>
            </div>
            <div className="row-between">
              <span className="muted">Height</span>
              <span className="mono">
                {report?.rpc.reachable && report.rpc.latest_block_height
                  ? `#${report.rpc.latest_block_height.toLocaleString()} (${report.rpc.latency_ms}ms)`
                  : "Offline"}
              </span>
            </div>
            <div className="row-between">
              <span className="muted">Active Feeds</span>
              <span className="mono">
                {report?.oracle.reachable
                  ? `${report.oracle.active_feeds}/${report.oracle.total_feeds} (${report.oracle.stale_feeds} stale)`
                  : "Unreachable"}
              </span>
            </div>
          </div>

          <div className="small" style={{ padding: 12, borderRadius: 8, background: "rgba(255,255,255,0.03)", display: "flex", flexDirection: "column", gap: 6 }}>
            <div className="row-between">
              <strong>Astro Keeper 24/7</strong>
              <span className={`badge ${report?.keeper.reachable ? "badge-ok" : "badge-warn"}`}>
                {report?.keeper.reachable ? "RUNNING" : "OFFLINE"}
              </span>
            </div>
            <div className="row-between">
              <span className="muted">VRF / Functions</span>
              <span className="mono">
                VRF {report?.keeper.vrf_fulfilled_total ?? 0} · Func {report?.keeper.func_fulfilled_total ?? 0}
              </span>
            </div>
            <div className="row-between">
              <span className="muted">Keeper Balance</span>
              <span className="mono">{formatGnot(report?.keeper.balance_ugnot)}</span>
            </div>
          </div>

          <div className="small" style={{ padding: 12, borderRadius: 8, background: "rgba(255,255,255,0.03)", display: "flex", flexDirection: "column", gap: 6 }}>
            <div className="row-between">
              <strong>
                <Lock size={12} style={{ verticalAlign: "middle", marginRight: 4 }} />
                PoR &amp; Onyx Relayer
              </strong>
              <span className={`badge ${report?.modules.por.simulated ? "badge-warn" : "badge-ok"}`}>
                {report?.modules.por.simulated ? "DEMO MODE" : "LIVE"}
              </span>
            </div>
            <div className="row-between">
              <span className="muted">Onyx Relayer Address</span>
              <span className="mono">
                {report?.relayer.address ? truncateMiddle(report.relayer.address, 10, 6) : "—"}
              </span>
            </div>
            <div className="row-between">
              <span className="muted">Onyx Relayer Balance</span>
              <span className="mono">{formatGnot(report?.relayer.balance_ugnot)}</span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

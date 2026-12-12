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
  ChainStatus,
  MainnetDeploymentsManifest,
  NetworkConfig,
  StatusFeedSummary,
  SystemStatusReport,
  V3CommitteeState,
  V3EscrowState,
  V3OracleState,
} from "../types/oracle";
import { SlidingNumber, SpotlightCard } from "./animate-ui";

interface StatusViewProps {
  locale: Locale;
  network?: NetworkConfig;
  onNavigateTab: (tab: ActiveTab) => void;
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
  oracleRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2",
  oracleV3Realm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v3",
  committeeRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/committee",
  feeEscrowRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/fee_escrow",
  vaultRealm: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault_v2",
  aggregatorUrl: "/api/pull",
};

function feedBadgeClass(state: StatusFeedSummary["state"]): string {
  if (state === "ACTIVE") return "badge-ok";
  if (state === "STALE") return "badge-warn";
  if (state === "PAUSED") return "badge-info";
  return "badge-err";
}

function formatGnot(ugnot?: number): string {
  if (ugnot === undefined || !Number.isFinite(ugnot)) return "—";
  return `${(ugnot / 1_000_000).toFixed(4)} GNOT`;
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
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(
    async (fresh = false) => {
      if (fresh) setRefreshing(true);
      const v3TargetNet = network || MAINNET_PROBE_NET;
      const [statusRes, manifestRes, chainRes, v3ActiveRes, v2ActiveRes, commRes, escRes, oraRes] =
        await Promise.allSettled([
          fetch(fresh ? "/api/status?fresh=1" : "/api/status", { cache: "no-store" }).then(
            async (resp) => {
              if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
              return (await resp.json()) as SystemStatusReport;
            }
          ),
          fetch("/mainnet-deployments.json", { cache: "no-store" }).then(async (resp) => {
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            return (await resp.json()) as MainnetDeploymentsManifest;
          }),
          fetchChainStatus(MAINNET_PROBE_NET),
          probePackageActive(MAINNET_PROBE_NET, MAINNET_PROBE_NET.oracleV3Realm || ""),
          probePackageActive(MAINNET_PROBE_NET, MAINNET_PROBE_NET.oracleRealm),
          fetchV3CommitteeState(v3TargetNet),
          fetchV3EscrowState(v3TargetNet),
          fetchV3OracleState(v3TargetNet),
        ]);

      if (statusRes.status === "fulfilled") {
        setReport(statusRes.value);
        setError(null);
      } else {
        setError(
          statusRes.reason instanceof Error ? statusRes.reason.message : String(statusRes.reason)
        );
      }
      if (manifestRes.status === "fulfilled") setMainnetManifest(manifestRes.value);
      if (chainRes.status === "fulfilled") setMainnetChain(chainRes.value);
      if (v3ActiveRes.status === "fulfilled") setMainnetV3Active(v3ActiveRes.value);
      if (v2ActiveRes.status === "fulfilled") setMainnetV2Active(v2ActiveRes.value);
      if (commRes.status === "fulfilled") setV3Committee(commRes.value);
      if (escRes.status === "fulfilled") setV3Escrow(escRes.value);
      if (oraRes.status === "fulfilled") setV3Oracle(oraRes.value);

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
  const overall = report?.overall_status;

  const statusMeta =
    overall === "operational"
      ? {
          label: isVi ? "Tất cả Hệ thống Hoạt động Bình thường" : "All Systems Operational",
          badge: "badge-ok",
          border: "rgba(16, 185, 129, 0.35)",
          bg: "rgba(16, 185, 129, 0.08)",
          icon: <CheckCircle2 size={18} color="var(--emerald)" />,
        }
      : overall === "outage"
      ? {
          label: isVi ? "Gián đoạn Onyx RPC / Chuỗi" : "Onyx RPC / Chain Outage Detected",
          badge: "badge-err",
          border: "rgba(239, 68, 68, 0.4)",
          bg: "rgba(239, 68, 68, 0.08)",
          icon: <XCircle size={18} color="#f87171" />,
        }
      : {
          label: isVi ? "Suy giảm Một phần (Degraded)" : "Partial Degradation Detected",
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
            {isVi ? "Giám sát SLA Trực tiếp" : "Public System SLA Monitor"} (
            {report?.chain_id ?? "onyx-1"})
          </div>
          <h1 className="hero-title">
            {isVi ? "Trạng thái Hệ thống AstroOracle" : "AstroOracle System Status"}
          </h1>
          <div className="hero-sub">
            {isVi
              ? "Theo dõi trực tiếp Onyx RPC, độ tươi của 5 cặp giá oracle_v2, VPS Relayer 24/7, Astro Keeper và các module VRF / Functions / PoR."
              : "Live telemetry for Onyx RPC, oracle_v2 feed freshness, autonomous 24/7 VPS Relayer, Astro Keeper, and VRF / Functions / PoR realms."}
          </div>
        </div>

        <div className="row-gap" style={{ gap: 8 }}>
          <a
            href="/api/status"
            target="_blank"
            rel="noreferrer"
            className="btn btn-sm"
            title="Inspect raw /api/status JSON payload"
          >
            JSON <ExternalLink size={12} />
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

      {/* SLA Summary Banner */}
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
              {loading && !report
                ? isVi
                  ? "Đang kiểm tra trạng thái hệ thống..."
                  : "Probing live services..."
                : error
                ? `Status Probe Error: ${error}`
                : statusMeta.label}
            </div>
            {report && report.degraded_reasons.length > 0 && (
              <div className="small muted" style={{ marginTop: 2 }}>
                {report.degraded_reasons.join(" · ")}
              </div>
            )}
          </div>
        </div>

        {report && (
          <div className="row-gap" style={{ gap: 8 }}>
            <span className={`badge ${statusMeta.badge}`}>{overall?.toUpperCase()}</span>
            <span className="mono small muted">
              {isVi ? "Cập nhật" : "Updated"}: {formatUnixTime(report.generated_at)}
              {report.cache_hit ? " (cached)" : ""}
            </span>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="kpi-grid">
        <SpotlightCard className="kpi-card" glowColor="rgba(8,71,247,0.16)">
          <div className="kpi-label">
            <span>Onyx RPC Node</span>
            <Radio size={13} color="var(--brand-light)" />
          </div>
          <div className="kpi-value mono">
            {report?.rpc.reachable && report.rpc.latest_block_height ? (
              <>
                #<SlidingNumber number={report.rpc.latest_block_height} />
              </>
            ) : (
              "Offline"
            )}
          </div>
          <div className="kpi-sub">
            {report?.rpc.reachable
              ? `Latency ${report.rpc.latency_ms}ms · ${report.rpc.catching_up ? "Syncing" : "Synced"}`
              : report?.rpc.error || "Checking..."}
          </div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(16,185,129,0.16)">
          <div className="kpi-label">
            <span>Oracle v2 Feeds</span>
            <Database size={13} color="var(--emerald)" />
          </div>
          <div className="kpi-value mono">
            {report?.oracle.reachable
              ? `${report.oracle.active_feeds}/${report.oracle.total_feeds} ACTIVE`
              : "Unreachable"}
          </div>
          <div className="kpi-sub">
            {report?.oracle.reachable
              ? `${report.oracle.threshold ?? 3}/${report.oracle.signer_count ?? 4} Quorum · ${report.oracle.stale_feeds} Stale`
              : report?.oracle.error || "Checking..."}
          </div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(34,211,238,0.16)">
          <div className="kpi-label">
            <span>Astro Keeper 24/7</span>
            <Bot size={13} color="var(--cyan)" />
          </div>
          <div className="kpi-value mono" style={{ fontSize: 18 }}>
            {report?.keeper.reachable
              ? `${(report.keeper.vrf_fulfilled_total ?? 0) + (report.keeper.func_fulfilled_total ?? 0)} Fulfilled`
              : "Offline"}
          </div>
          <div className="kpi-sub">
            {report?.keeper.reachable
              ? `VRF ${report.keeper.vrf_fulfilled_total ?? 0} · Func ${report.keeper.func_fulfilled_total ?? 0} · ${formatGnot(report.keeper.balance_ugnot)}`
              : report?.keeper.error || "Checking..."}
          </div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" glowColor="rgba(245,158,11,0.16)">
          <div className="kpi-label">
            <span>VPS Relayer Timer</span>
            <Server size={13} color="var(--amber)" />
          </div>
          <div className="kpi-value mono" style={{ fontSize: 18 }}>
            {report?.relayer.configured
              ? formatGnot(report.relayer.balance_ugnot)
              : "Not Configured"}
          </div>
          <div className="kpi-sub">
            {report?.relayer.configured
              ? `HB ${report.relayer.heartbeat_sec ?? 2700}s · MinDev ${report.relayer.min_deviation_bps ?? 50}bps`
              : "Set ASTRO_RELAYER_ADDRESS"}
          </div>
        </SpotlightCard>
      </div>

      {/* Oracle v2 Feed Freshness Table */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title row-gap" style={{ gap: 8 }}>
              <Activity size={16} color="var(--brand-light)" />
              {isVi ? "Độ tươi Giá On-Chain (oracle_v2)" : "On-Chain Feed Freshness (oracle_v2)"}
            </h2>
            <div className="small muted mono">
              {report?.oracle.realm_path ??
                "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2"}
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
                <th>Feed</th>
                <th>Latest Price</th>
                <th>Round</th>
                <th>Age / Heartbeat</th>
                <th>Effective Max Dev</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {(report?.oracle.feeds ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="muted small" style={{ textAlign: "center", padding: 20 }}>
                    {report?.oracle.error
                      ? `Unable to fetch oracle_v2 feeds: ${report.oracle.error}`
                      : loading
                      ? "Loading oracle_v2 state..."
                      : "No feeds registered."}
                  </td>
                </tr>
              ) : (
                report?.oracle.feeds.map((feed) => (
                  <tr key={feed.feed_id}>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {feed.feed_id}
                    </td>
                    <td className="mono">
                      {feed.price > 0 ? `$${formatFixed(feed.price, feed.decimals)}` : "—"}
                    </td>
                    <td className="mono">#{feed.round_id}</td>
                    <td className="mono">
                      {feed.timestamp > 0 ? formatAge(feed.timestamp, report.generated_at) : "—"} /{" "}
                      {feed.heartbeat_sec}s
                    </td>
                    <td className="mono">{feed.effective_max_deviation_bps} bps</td>
                    <td>
                      <span className={`badge ${feedBadgeClass(feed.state)}`}>{feed.state}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Module & Daemon Breakdown */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: 14,
        }}
      >
        <div className="card">
          <div className="card-header">
            <span className="card-title row-gap" style={{ gap: 7 }}>
              <ShieldCheck size={15} color="var(--emerald)" /> Pull-API &amp; Registry v2
            </span>
            <span className="badge badge-ok">OK</span>
          </div>
          <div className="small" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div className="row-between">
              <span className="muted">Allowed Signers</span>
              <span className="mono">
                {report?.modules.pull.allowed_signers ?? 0} (quorum {report?.modules.pull.threshold ?? 3})
              </span>
            </div>
            <div className="row-between">
              <span className="muted">Push Ingest</span>
              <span className="mono">
                {report?.modules.pull.push_ingest_enabled ? "Enabled" : "Disabled"}
              </span>
            </div>
            <div className="row-between">
              <span className="muted">Registry Stage</span>
              <span className="mono">
                {report?.modules.registry.target_stage ?? "3-of-5"} (
                {report?.modules.registry.total_applications ?? 0} apps)
              </span>
            </div>
            <div className="row-between">
              <span className="muted">Committee</span>
              <span className="mono">
                {report?.modules.registry.oracle_threshold ?? 3} /{" "}
                {report?.modules.registry.active_oracle_signers ?? 4} active
              </span>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <span className="card-title row-gap" style={{ gap: 7 }}>
              <Activity size={15} color="var(--brand-light)" /> Astro VRF &amp; Functions
            </span>
            <span
              className={`badge ${
                report?.modules.vrf.reachable && report?.modules.functions.reachable
                  ? "badge-ok"
                  : "badge-warn"
              }`}
            >
              {report?.modules.vrf.reachable && report?.modules.functions.reachable
                ? "ON-CHAIN"
                : "CHECKING"}
            </span>
          </div>
          <div className="small" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div className="row-between">
              <span className="muted">VRF Requests</span>
              <span className="mono">
                {report?.modules.vrf.fulfilled_count ?? 0} fulfilled /{" "}
                {report?.modules.vrf.active_count ?? 0} pending
              </span>
            </div>
            <div className="row-between">
              <span className="muted">Functions Requests</span>
              <span className="mono">
                {report?.modules.functions.fulfilled_count ?? 0} fulfilled /{" "}
                {report?.modules.functions.active_count ?? 0} pending
              </span>
            </div>
            <div className="row-between">
              <span className="muted">Keeper Auto-Cancel</span>
              <span className="mono">{report?.keeper.auto_cancel ? "Enabled" : "Off"}</span>
            </div>
            <div className="row-between">
              <span className="muted">Last Keeper TX</span>
              <span className="mono">
                {report?.keeper.last_tx_hash
                  ? truncateMiddle(report.keeper.last_tx_hash, 10, 8)
                  : "—"}
              </span>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <span className="card-title row-gap" style={{ gap: 7 }}>
              <Lock size={15} color="var(--amber)" /> PoR &amp; Relayer Wallet
            </span>
            <span className={`badge ${report?.modules.por.simulated ? "badge-warn" : "badge-ok"}`}>
              {report?.modules.por.simulated ? "DEMO MODE" : "LIVE ADAPTERS"}
            </span>
          </div>
          <div className="small" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div className="row-between">
              <span className="muted">PoR Adapters</span>
              <span className="mono">{report?.modules.por.configured_adapters ?? 0} configured</span>
            </div>
            <div className="row-between">
              <span className="muted">Isolated PoR Keys</span>
              <span className="mono">
                {report?.modules.por.isolated_demo_keys ? "Yes" : "No"}
              </span>
            </div>
            <div className="row-between">
              <span className="muted">Relayer Address</span>
              <span className="mono">
                {report?.relayer.address ? truncateMiddle(report.relayer.address, 10, 8) : "—"}
              </span>
            </div>
            <div className="row-between">
              <span className="muted">Relayer Balance</span>
              <span className="mono">{formatGnot(report?.relayer.balance_ugnot)}</span>
            </div>
          </div>
        </div>
      </div>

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
              Namespace: {mainnetManifest?.namespace ?? "g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x"}{" "}
              · Mainnet Height:{" "}
              {mainnetChain?.latestBlockHeight
                ? `#${mainnetChain.latestBlockHeight.toLocaleString()}`
                : "Syncing..."}
            </div>
          </div>
          <div className="row-gap" style={{ gap: 8 }}>
            <span className={`badge ${mainnetV3Active && mainnetV2Active ? "badge-ok" : "badge-warn"}`}>
              {mainnetV3Active && mainnetV2Active
                ? "ACTIVE ON MAINNET"
                : mainnetManifest
                ? `${mainnetManifest.packages.length}/16 PARKED · AWAITING GPAO`
                : "CHECKING MAINNET"}
            </span>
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
                ? `Epoch #${v3Committee.current_epoch} · ${v3Committee.threshold}/${v3Committee.active_count} Signers`
                : mainnetV3Active
                ? "Deployed (Init pending)"
                : "Submitted (inert queue)"}
            </div>
          </div>
          <div className="small" style={{ padding: 10, borderRadius: 8, background: "rgba(255,255,255,0.03)" }}>
            <div className="muted">v3 Fee Escrow (`fee_escrow`)</div>
            <div className="mono" style={{ fontWeight: 600, marginTop: 4 }}>
              {v3Escrow
                ? `${v3Escrow.fee_per_update_ugnot} ugnot/upd · ${Math.round(v3Escrow.validator_bps / 100)}%/${Math.round(v3Escrow.treasury_bps / 100)}%`
                : mainnetV3Active
                ? "Deployed (Init pending)"
                : "Submitted (inert queue)"}
            </div>
          </div>
          <div className="small" style={{ padding: 10, borderRadius: 8, background: "rgba(255,255,255,0.03)" }}>
            <div className="muted">Merkle Batch (`oracle_v3`)</div>
            <div className="mono" style={{ fontWeight: 600, marginTop: 4 }}>
              {v3Oracle
                ? `${v3Oracle.feeds.length} feeds · Epoch #${v3Oracle.committee_epoch}`
                : mainnetV3Active
                ? "Deployed (Init pending)"
                : "Submitted (inert queue)"}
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
                    (pkg.name === "oracle_v3" && mainnetV3Active) ||
                    (pkg.name === "oracle_v2" && mainnetV2Active) ||
                    pkg.status === "active";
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
    </div>
  );
}

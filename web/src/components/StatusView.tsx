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
import type { Locale } from "../lib/i18n";
import type { ActiveTab, StatusFeedSummary, SystemStatusReport } from "../types/oracle";
import { SlidingNumber, SpotlightCard } from "./animate-ui";

interface StatusViewProps {
  locale: Locale;
  onNavigateTab: (tab: ActiveTab) => void;
}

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

export function StatusView({ locale, onNavigateTab }: StatusViewProps) {
  const [report, setReport] = useState<SystemStatusReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async (fresh = false) => {
    if (fresh) setRefreshing(true);
    try {
      const resp = await fetch(fresh ? "/api/status?fresh=1" : "/api/status", {
        cache: "no-store",
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = (await resp.json()) as SystemStatusReport;
      setReport(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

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
    </div>
  );
}

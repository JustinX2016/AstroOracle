import { useEffect, useState } from "react";
import {
  ChevronDown,
  Copy,
  ExternalLink,
  Layers,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingUp,
  Zap,
} from "lucide-react";
import { buildGnokeyCallCommand } from "../lib/adena";
import {
  computeDeviationBps,
  copyToClipboard,
  formatAge,
  formatFixed,
  formatUnixTime,
} from "../lib/format";
import { fetchFeedHistory } from "../lib/gnoRpc";
import { PriceChart } from "./PriceChart";
import { TokenAvatar } from "./TokenAvatar";
import { SlidingNumber, SpotlightCard } from "./animate-ui";
import type {
  ActiveTab,
  AggregatorBundle,
  ChainStatus,
  HistoryRound,
  NetworkConfig,
  OnChainFeed,
  OnChainState,
  ParsedMetrics,
} from "../types/oracle";

interface FeedsDashboardProps {
  network: NetworkConfig;
  chainStatus: ChainStatus | null;
  onChainState: OnChainState | null;
  onChainError: string | null;
  bundles: AggregatorBundle[];
  metrics: ParsedMetrics | null;
  selectedFeedId?: string;
  onSelectFeed?: (feedId: string) => void;
  onPullUpdate: (feedId: string, packedObs: string) => Promise<void>;
  onNavigateTab: (tab: ActiveTab) => void;
  onOpenConfig: () => void;
  onRefresh?: () => void;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

export function FeedsDashboard({
  network,
  chainStatus,
  onChainState,
  onChainError,
  bundles,
  metrics,
  selectedFeedId: propSelectedFeedId,
  onSelectFeed,
  onPullUpdate,
  onNavigateTab,
  onOpenConfig,
  onRefresh,
  onNotify,
}: FeedsDashboardProps) {
  const onChainFeeds: OnChainFeed[] = onChainState?.feeds ?? [];
  const usingPullFallback = onChainFeeds.length === 0 && bundles.length > 0;
  const feeds: OnChainFeed[] = usingPullFallback
    ? bundles.map((b) => ({
        feed_id: b.feed_id,
        decimals: b.decimals,
        heartbeat_sec: 900,
        max_deviation_bps: 100,
        max_publish_age_sec: 300,
        max_future_skew_sec: 60,
        max_spread_sec: 60,
        history_cap: 32,
        history_count: 0,
        paused: false,
        has_price: b.median_price > 0,
        price: b.median_price,
        formatted_price: formatFixed(b.median_price, b.decimals),
        timestamp: b.median_timestamp,
        block_height: 0,
        round_id: 0,
        signer_count: b.signer_count,
        has_twap: false,
        twap: 0,
      }))
    : onChainFeeds;
  const [localSelectedFeed, setLocalSelectedFeed] = useState<string>(propSelectedFeedId || "GNOT/USD");
  const [pairFilter, setPairFilter] = useState<string>("");
  const [historyRounds, setHistoryRounds] = useState<HistoryRound[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [pullBusyFeed, setPullBusyFeed] = useState<string | null>(null);
  const [showCli, setShowCli] = useState<boolean>(false);

  const selectedFeedId = propSelectedFeedId || localSelectedFeed;
  const setSelectedFeedId = (id: string) => {
    setLocalSelectedFeed(id);
    onSelectFeed?.(id);
  };

  const filteredFeeds = pairFilter.trim()
    ? feeds.filter((f) => f.feed_id.toLowerCase().includes(pairFilter.trim().toLowerCase()))
    : feeds;

  const bundleMap = new Map<string, AggregatorBundle>();
  for (const b of bundles) {
    bundleMap.set(b.feed_id, b);
  }

  const effectiveSelected =
    feeds.find((f) => f.feed_id === selectedFeedId)?.feed_id ??
    feeds[0]?.feed_id ??
    bundles[0]?.feed_id ??
    "GNOT/USD";

  const selectedFeed = feeds.find((f) => f.feed_id === effectiveSelected) ?? null;
  const selectedBundle = bundleMap.get(effectiveSelected) ?? null;

  useEffect(() => {
    let cancelled = false;
    const loadHistory = async () => {
      if (!onChainState || !effectiveSelected) {
        setHistoryRounds([]);
        return;
      }
      setHistoryLoading(true);
      try {
        const res = await fetchFeedHistory(network, effectiveSelected, 32);
        if (!cancelled) {
          setHistoryRounds(res.found ? res.rounds : []);
        }
      } catch {
        if (!cancelled) setHistoryRounds([]);
      } finally {
        if (!cancelled) setHistoryLoading(false);
      }
    };
    void loadHistory();
    return () => {
      cancelled = true;
    };
  }, [network, onChainState, effectiveSelected]);

  const activeFeedsCount = feeds.filter((f) => f.has_price && !f.paused).length;
  const latestBlock = chainStatus?.latestBlockHeight ?? onChainState?.block_height ?? 0;
  const nowSec = onChainState?.block_time || Math.floor(Date.now() / 1000);

  const selectedCliCmd = selectedBundle
    ? buildGnokeyCallCommand({
        remote: network.rpcUrl,
        chainId: network.chainId,
        pkgPath: network.oracleRealm,
        func: "UpdatePricePacked",
        args: [effectiveSelected, selectedBundle.packed_observations],
      })
    : "";

  return (
    <div>
      {/* Hero Strip */}
      <div className="hero-bar">
        <div>
          <div className="hero-eyebrow">
            <span className={onChainState ? "live-dot" : "live-dot-off"} />
            {network.label} · {network.chainId}
          </div>
          <h1 className="hero-title">Institutional Market Feeds</h1>
          <div className="hero-sub">
            M-of-N Ed25519 Pull + Push Hybrid Oracle with bounded ring-buffer storage and GnoVM TWAP.
          </div>
        </div>
        <div className="row-gap">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onNavigateTab("pull")}
          >
            <Zap size={13} color="var(--cyan)" />
            Test Pull Vault
          </button>
          {network.gnowebUrl && (
            <a
              href={`${network.gnowebUrl}/${network.oracleRealm.replace("gno.land/", "")}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-sm"
            >
              GnoWeb Realm <ExternalLink size={12} />
            </a>
          )}
        </div>
      </div>

      {/* Banners */}
      {onChainState?.global_paused && (
        <div className="alert-banner alert-banner-err">
          <div className="row-gap">
            <ShieldAlert size={16} />
            <strong>Protocol Emergency Pause Active:</strong> Price updates are halted by Admin/Guardian.
          </div>
          <button type="button" className="btn btn-sm" onClick={() => onNavigateTab("governance")}>
            Open Governance
          </button>
        </div>
      )}

      {onChainError && (
        <div className="alert-banner">
          <div>
            <strong>RPC State Notice:</strong>{" "}
            <span className="mono small">{onChainError}</span>
          </div>
          <div className="row-gap">
            {onRefresh && (
              <button type="button" className="btn btn-sm" onClick={onRefresh}>
                <RefreshCw size={12} /> Retry Sync
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={onOpenConfig}>
              Check Endpoints
            </button>
          </div>
        </div>
      )}

      {/* KPI Row */}
      <div className="kpi-grid">
        <SpotlightCard className="kpi-card" delay={0.02} glowColor="rgba(8,71,247,0.16)">
          <div className="kpi-label">
            <span>Active Feeds</span>
            <TrendingUp size={13} color="var(--indigo)" />
          </div>
          <div className="kpi-value tabular">
            {activeFeedsCount} <span className="small muted">/ {feeds.length || 5}</span>
          </div>
          <div className="kpi-sub">Multi-CEX trimmed median (1e8)</div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" delay={0.05} glowColor="rgba(34,211,238,0.15)">
          <div className="kpi-label">
            <span>Ed25519 Quorum</span>
            <Layers size={13} color="var(--cyan)" />
          </div>
          <div className="kpi-value tabular">
            {onChainState
              ? `${onChainState.threshold} / ${onChainState.signer_count}`
              : bundles.length > 0
              ? `${bundles[0].threshold} / ${bundles[0].signer_count}`
              : "3 / 4"}
          </div>
          <div className="kpi-sub">Domain ASTRO_ORACLE_V1</div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" delay={0.08} glowColor="rgba(16,185,129,0.15)">
          <div className="kpi-label">
            <span>Latest Block Height</span>
          </div>
          <div className="kpi-value mono tabular">
            {latestBlock > 0 ? <SlidingNumber number={latestBlock} prefix="#" /> : "—"}
          </div>
          <div className="kpi-sub">
            Chain time {nowSec > 0 ? formatUnixTime(nowSec) : "—"}
          </div>
        </SpotlightCard>

        <SpotlightCard className="kpi-card" delay={0.11} glowColor="rgba(245,158,11,0.14)">
          <div className="kpi-label">
            <span>Off-Chain Pull-API</span>
          </div>
          <div className="kpi-value tabular">
            {bundles.length > 0 ? `${bundles.length} Live` : "Standby"}
          </div>
          <div className="kpi-sub">
            {metrics ? `${metrics.submissionsTotal} signed submissions` : "Reading directly from Onyx RPC"}
          </div>
        </SpotlightCard>
      </div>

      {/* Main Split: Market Table + Price Inspector */}
      <div className="grid-main">
        {/* Market Table */}
        <div className="card" style={{ padding: "18px 0 8px" }}>
          <div className="card-header" style={{ padding: "0 20px" }}>
            <div className="card-title">On-Chain Price Feeds</div>
            <div className="row-gap">
              <div style={{ position: "relative" }}>
                <Search
                  size={13}
                  style={{
                    position: "absolute",
                    left: 9,
                    top: "50%",
                    transform: "translateY(-50%)",
                    color: "var(--text-muted)",
                    pointerEvents: "none",
                  }}
                />
                <input
                  className="input mono search-input"
                  placeholder="Filter pair..."
                  aria-label="Filter feeds"
                  value={pairFilter}
                  onChange={(e) => setPairFilter(e.target.value)}
                />
              </div>
              <span className="badge badge-info mono">
                {filteredFeeds.length} pairs
              </span>
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Asset Pair</th>
                  <th>On-Chain Price</th>
                  <th>TWAP</th>
                  <th>Round</th>
                  <th>Status</th>
                  {bundles.length > 0 && <th style={{ textAlign: "right" }}>Action</th>}
                </tr>
              </thead>
              <tbody>
                {filteredFeeds.length === 0 ? (
                  <tr>
                    <td colSpan={bundles.length > 0 ? 6 : 5} style={{ textAlign: "center", padding: 32 }} className="muted">
                      {feeds.length === 0
                        ? `Waiting for on-chain feed registry on ${network.chainId}...`
                        : `No feeds matching "${pairFilter}".`}
                    </td>
                  </tr>
                ) : (
                  filteredFeeds.map((feed) => {
                    const isSelected = feed.feed_id === effectiveSelected;
                    const liveBundle = bundleMap.get(feed.feed_id);
                    const deltaBps =
                      feed.has_price && liveBundle
                        ? computeDeviationBps(feed.price, liveBundle.median_price)
                        : 0;
                    const busy = pullBusyFeed === feed.feed_id;

                    return (
                      <tr
                        key={feed.feed_id}
                        className={`clickable ${isSelected ? "row-selected" : ""}`}
                        onClick={() => setSelectedFeedId(feed.feed_id)}
                      >
                        <td>
                          <div className="feed-cell">
                            <TokenAvatar feedId={feed.feed_id} />
                            <div>
                              <div className="feed-pair">{feed.feed_id}</div>
                              <div className="feed-meta mono">
                                {feed.signer_count} sigs · {feed.history_count}/{feed.history_cap} buf
                              </div>
                            </div>
                          </div>
                        </td>

                        <td>
                          <div className="mono" style={{ fontWeight: 600, fontSize: 14 }}>
                            {feed.has_price ? `$${formatFixed(feed.price, feed.decimals)}` : "—"}
                          </div>
                          {liveBundle && (
                            <div className="small muted mono">
                              Pull ${formatFixed(liveBundle.median_price, feed.decimals)}
                              {deltaBps > 0 ? ` (${deltaBps} bps)` : ""}
                            </div>
                          )}
                        </td>

                        <td className="mono muted">
                          {feed.has_twap ? `$${formatFixed(feed.twap, feed.decimals)}` : "—"}
                        </td>

                        <td>
                          <div className="mono">#{feed.round_id}</div>
                          <div className="small muted">
                            {feed.timestamp > 0 ? formatAge(feed.timestamp, nowSec) : "uninitialized"}
                          </div>
                        </td>

                        <td>
                          {feed.paused ? (
                            <span className="badge badge-err">Paused</span>
                          ) : usingPullFallback ? (
                            <span className="badge badge-info">Live Pull</span>
                          ) : feed.has_price ? (
                            <span className="badge badge-ok">Active</span>
                          ) : (
                            <span className="badge badge-warn">Pending</span>
                          )}
                        </td>

                        {bundles.length > 0 && (
                          <td style={{ textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary"
                              disabled={!liveBundle || busy}
                              onClick={async () => {
                                if (!liveBundle) return;
                                setPullBusyFeed(feed.feed_id);
                                try {
                                  await onPullUpdate(feed.feed_id, liveBundle.packed_observations);
                                } finally {
                                  setPullBusyFeed(null);
                                }
                              }}
                            >
                              <Zap size={12} />
                              {busy ? "Pulling..." : "Pull"}
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Selected Feed Inspector */}
        <div className="card">
          <div className="card-header">
            <div className="feed-cell">
              <TokenAvatar feedId={effectiveSelected} size="lg" />
              <div>
                <div className="card-title">{effectiveSelected}</div>
                <div className="small muted">
                  Ring Buffer Telemetry {historyLoading ? "· syncing..." : `· ${historyRounds.length} rounds`}
                </div>
              </div>
            </div>
            {selectedFeed?.has_twap && (
              <span className="badge badge-ok mono">
                TWAP ${formatFixed(selectedFeed.twap, selectedFeed.decimals)}
              </span>
            )}
          </div>

          <PriceChart
            rounds={historyRounds}
            decimals={selectedFeed?.decimals ?? 8}
            twapRaw={selectedFeed?.twap}
            hasTwap={selectedFeed?.has_twap}
          />

          <div className="grid-2" style={{ gap: 10, marginTop: 14 }}>
            <div className="kpi-card" style={{ padding: "12px 14px" }}>
              <div className="kpi-label">Heartbeat / Deviation</div>
              <div className="mono" style={{ fontSize: 13.5, marginTop: 4, fontWeight: 600 }}>
                {selectedFeed
                  ? `${selectedFeed.heartbeat_sec}s / ${selectedFeed.max_deviation_bps} bps`
                  : "300s / 1000 bps"}
              </div>
            </div>
            <div className="kpi-card" style={{ padding: "12px 14px" }}>
              <div className="kpi-label">Freshness & Skew</div>
              <div className="mono" style={{ fontSize: 13.5, marginTop: 4, fontWeight: 600 }}>
                {selectedFeed
                  ? `${selectedFeed.max_publish_age_sec}s age · ±${selectedFeed.max_future_skew_sec}s`
                  : "60s age · ±15s"}
              </div>
            </div>
          </div>

          {selectedBundle && (
            <div className="disclosure" style={{ marginTop: 14 }}>
              <button
                type="button"
                className="disclosure-trigger"
                onClick={() => setShowCli((s) => !s)}
              >
                <span>Pull Transaction CLI (`UpdatePricePacked`)</span>
                <ChevronDown
                  size={14}
                  style={{
                    transform: showCli ? "rotate(180deg)" : "none",
                    transition: "transform 0.15s ease",
                  }}
                />
              </button>
              {showCli && (
                <div style={{ padding: "0 14px 14px" }}>
                  <div className="codebox">{selectedCliCmd}</div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ marginTop: 8 }}
                    onClick={async () => {
                      const ok = await copyToClipboard(selectedCliCmd);
                      onNotify(ok ? "info" : "error", ok ? "Copied gnokey command" : "Copy failed");
                    }}
                  >
                    <Copy size={12} /> Copy Command
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

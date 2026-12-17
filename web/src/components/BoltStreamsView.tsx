import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Pause,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  Wifi,
  XCircle,
  Zap,
} from "lucide-react";
import { buildGnokeyCallCommand } from "../lib/adena";
import { copyToClipboard, formatFixed, truncateMiddle } from "../lib/format";
import { SlidingNumber, SpotlightCard } from "./animate-ui";
import { TokenAvatar } from "./TokenAvatar";
import type {
  BoltHealth,
  BoltOrder,
  BoltRealmState,
  BoltTickFrame,
  ChainStatus,
  NetworkConfig,
} from "../types/oracle";

interface BoltStreamsViewProps {
  network: NetworkConfig;
  boltState: BoltRealmState | null;
  boltHealth: BoltHealth | null;
  chainStatus: ChainStatus | null;
  onCommitOrder: (params: {
    feedID: string;
    side: "LONG" | "SHORT";
    sizeUSD: string;
    leverageBps: string;
    acceptablePrice: string;
  }) => Promise<void>;
  onSettleOrder: (params: {
    orderID: string;
    packedObservations: string;
  }) => Promise<void>;
  onCancelOrder: (orderID: string) => Promise<void>;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

const DEFAULT_FEEDS = ["BTC/USD", "ETH/USD", "GNOT/USD", "ATOM/USD", "USDC/USD"];

function parseUsdToScaledBigInt(raw: string): bigint | null {
  const clean = raw.trim();
  if (!clean) return null;
  const m = clean.match(/^(\d+)(?:\.(\d+))?$/);
  if (!m) return null;
  const intPart = BigInt(m[1]);
  const fracPart = BigInt((m[2] ?? "").padEnd(8, "0").slice(0, 8));
  const scaled = intPart * 100_000_000n + fracPart;
  return scaled > 0n ? scaled : null;
}

function isExternalBoltBase(boltBase: string): boolean {
  return /^https?:\/\//i.test(boltBase);
}

function deriveDefaultWsUrl(boltBase: string): string {
  if (/^https:\/\//i.test(boltBase)) {
    return `${boltBase.replace(/^https:\/\//i, "wss://")}/v1/bolt/ws`;
  }
  if (/^http:\/\//i.test(boltBase)) {
    return `${boltBase.replace(/^http:\/\//i, "ws://")}/v1/bolt/ws`;
  }
  if (boltBase.startsWith("/") && typeof window !== "undefined" && window.location?.host) {
    const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${wsProto}//${window.location.host}${boltBase}/v1/bolt/ws`;
  }
  return "ws://127.0.0.1:8090/v1/bolt/ws";
}
const LEVERAGE_PRESETS = [
  { label: "1x", bps: 10000 },
  { label: "5x", bps: 50000 },
  { label: "10x", bps: 100000 },
  { label: "20x", bps: 200000 },
  { label: "50x", bps: 500000 },
];

export function BoltStreamsView({
  network,
  boltState,
  boltHealth,
  chainStatus,
  onCommitOrder,
  onSettleOrder,
  onCancelOrder,
  onNotify,
}: BoltStreamsViewProps) {
  const boltBase = (network.boltUrl || "/api/bolt").replace(/\/+$/, "");
  const boltRealm =
    network.boltRealm ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2";

  const [transportMode, setTransportMode] = useState<"sse" | "ws">(() =>
    isExternalBoltBase(boltBase) ? "ws" : "sse"
  );
  const [wsEndpoint, setWsEndpoint] = useState<string>(() => deriveDefaultWsUrl(boltBase));
  const lastBoltBaseRef = useRef<string>(boltBase);

  useEffect(() => {
    if (lastBoltBaseRef.current !== boltBase) {
      lastBoltBaseRef.current = boltBase;
      setWsEndpoint(deriveDefaultWsUrl(boltBase));
      setTransportMode(isExternalBoltBase(boltBase) ? "ws" : "sse");
    }
  }, [boltBase]);
  const [paused, setPaused] = useState<boolean>(false);
  const [streamStatus, setStreamStatus] = useState<"connecting" | "streaming" | "reconnecting" | "paused">("connecting");
  const [ticksByFeed, setTicksByFeed] = useState<Record<string, BoltTickFrame>>({});
  const [flashByFeed, setFlashByFeed] = useState<Record<string, "up" | "down">>({});
  const [tickEventsCount, setTickEventsCount] = useState<number>(0);

  // Phase 1: CommitOrder (bolt_v2) state
  const [selectedFeed, setSelectedFeed] = useState<string>("BTC/USD");
  const [side, setSide] = useState<"LONG" | "SHORT">("LONG");
  const [sizeUsdDollars, setSizeUsdDollars] = useState<string>("1000");
  const [leverageBps, setLeverageBps] = useState<number>(100000); // 10x
  const [maxSlippageBps, setMaxSlippageBps] = useState<string>("150");
  const [customAcceptablePrice, setCustomAcceptablePrice] = useState<string>("");
  const [committing, setCommitting] = useState<boolean>(false);

  // Phase 2: SettleOrder (bolt_v2) state
  const [manualOrderId, setManualOrderId] = useState<string>("");
  const [settling, setSettling] = useState<boolean>(false);
  const [cancelling, setCancelling] = useState<boolean>(false);
  const [refreshingTick, setRefreshingTick] = useState<boolean>(false);
  const [nowSec, setNowSec] = useState<number>(() => Math.floor(Date.now() / 1000));

  const prevPriceRef = useRef<Record<string, number>>({});

  const applyIncomingTick = (tick: BoltTickFrame) => {
    if (!tick || !tick.feed_id) return;
    const prev = prevPriceRef.current[tick.feed_id];
    prevPriceRef.current[tick.feed_id] = tick.mark_price;
    if (prev && tick.mark_price !== prev) {
      const dir = tick.mark_price > prev ? "up" : "down";
      setFlashByFeed((f) => ({ ...f, [tick.feed_id]: dir }));
      window.setTimeout(() => {
        setFlashByFeed((f) => {
          const copy = { ...f };
          delete copy[tick.feed_id];
          return copy;
        });
      }, 650);
    }
    setTicksByFeed((prevMap) => ({ ...prevMap, [tick.feed_id]: tick }));
    setTickEventsCount((c) => c + 1);
  };

  // Immediate HTTP warm fetch so cards populate in <300ms
  const fetchAllTicksOnce = async (fresh = false) => {
    try {
      const resp = await fetch(`${boltBase}/v1/ticks${fresh ? "?fresh=1" : ""}`);
      if (!resp.ok) return;
      const data = (await resp.json()) as { ticks?: BoltTickFrame[] };
      if (Array.isArray(data.ticks)) {
        data.ticks.forEach((t) => applyIncomingTick(t));
      }
    } catch {
      // SSE or polling handles retries cleanly
    }
  };

  useEffect(() => {
    void fetchAllTicksOnce(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boltBase]);

  // Streaming transport effect (HTTP SSE or Custom Go RFC 6455 WS)
  useEffect(() => {
    if (paused) {
      setStreamStatus("paused");
      return;
    }

    let closed = false;
    let pollTimer: number | null = null;
    let wsReconnectTimer: number | null = null;
    let es: EventSource | null = null;
    let ws: WebSocket | null = null;

    if (transportMode === "sse") {
      setStreamStatus("connecting");

      const clearPollingFallback = () => {
        if (pollTimer !== null) {
          window.clearInterval(pollTimer);
          pollTimer = null;
        }
      };

      const startPollingFallback = () => {
        if (pollTimer !== null || closed) return;
        pollTimer = window.setInterval(() => {
          void fetchAllTicksOnce(true);
        }, 3000);
      };

      const connectSSE = () => {
        if (closed) return;
        es = new EventSource(`${boltBase}/v1/stream`);
        es.onopen = () => {
          if (closed) return;
          clearPollingFallback();
          setStreamStatus("streaming");
        };
        es.addEventListener("tick", (ev) => {
          if (closed) return;
          clearPollingFallback();
          setStreamStatus("streaming");
          try {
            const frame = JSON.parse((ev as MessageEvent).data) as BoltTickFrame;
            applyIncomingTick(frame);
          } catch {
            // ignore malformed frame
          }
        });
        es.onerror = () => {
          if (closed) return;
          setStreamStatus("reconnecting");
          startPollingFallback();
        };
      };

      connectSSE();
    } else {
      const connectWS = () => {
        if (closed) return;
        setStreamStatus("connecting");
        try {
          ws = new WebSocket(wsEndpoint);
          ws.onopen = () => {
            if (!closed) setStreamStatus("streaming");
          };
          ws.onmessage = (ev) => {
            if (closed) return;
            setStreamStatus("streaming");
            try {
              const payload = JSON.parse(String(ev.data)) as
                | BoltTickFrame
                | { ticks?: BoltTickFrame[]; feed_id?: string };
              if ("ticks" in payload && Array.isArray(payload.ticks)) {
                payload.ticks.forEach((t) => applyIncomingTick(t));
              } else if ("feed_id" in payload && payload.feed_id) {
                applyIncomingTick(payload as BoltTickFrame);
              }
            } catch {
              // ignore malformed ws frame
            }
          };
          ws.onerror = () => {
            if (!closed) setStreamStatus("reconnecting");
          };
          ws.onclose = () => {
            if (closed) return;
            setStreamStatus("reconnecting");
            if (wsReconnectTimer === null) {
              wsReconnectTimer = window.setTimeout(() => {
                wsReconnectTimer = null;
                connectWS();
              }, 3000);
            }
          };
        } catch {
          if (!closed) setStreamStatus("reconnecting");
        }
      };

      connectWS();
    }

    return () => {
      closed = true;
      if (es) es.close();
      if (ws) ws.close();
      if (pollTimer !== null) window.clearInterval(pollTimer);
      if (wsReconnectTimer !== null) window.clearTimeout(wsReconnectTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boltBase, transportMode, wsEndpoint, paused]);

  const orderedTicks = useMemo(() => {
    const seen = new Set(DEFAULT_FEEDS);
    const extras = Object.keys(ticksByFeed).filter((k) => !seen.has(k));
    return [...DEFAULT_FEEDS, ...extras].map((fid) => ({
      feedId: fid,
      tick: ticksByFeed[fid] ?? null,
    }));
  }, [ticksByFeed]);

  const activeTick = ticksByFeed[selectedFeed] ?? null;
  const sizeUsdScaled = useMemo(() => {
    const parsed = parseUsdToScaledBigInt(sizeUsdDollars);
    return parsed ? Number(parsed) : 0;
  }, [sizeUsdDollars]);

  const acceptablePriceScaled = useMemo(() => {
    if (customAcceptablePrice.trim()) {
      return parseUsdToScaledBigInt(customAcceptablePrice) ?? 0n;
    }
    if (!activeTick || activeTick.mark_price <= 0) {
      return 0n;
    }
    const mark = BigInt(Math.round(activeTick.mark_price));
    const slip = BigInt(Math.min(5000, Math.max(0, Math.round(Number(maxSlippageBps) || 0))));
    if (side === "LONG") {
      return (mark * (10000n + slip) + 9999n) / 10000n;
    }
    const floor = (mark * (10000n - slip)) / 10000n;
    return floor > 1n ? floor : 1n;
  }, [customAcceptablePrice, activeTick, maxSlippageBps, side]);

  const pendingOrders = useMemo(() => {
    if (Array.isArray(boltState?.active_orders)) {
      return boltState.active_orders;
    }
    return (boltState?.orders ?? []).filter((o) => o.status === "COMMITTED");
  }, [boltState]);

  const allOrders = useMemo(() => {
    if (boltState?.orders && boltState.orders.length > 0) {
      return boltState.orders;
    }
    return [...pendingOrders, ...(boltState?.recent_orders ?? [])];
  }, [boltState, pendingOrders]);

  const selectedSettleOrder: BoltOrder | null = useMemo(() => {
    if (manualOrderId.trim()) {
      const match = allOrders.find((o) => String(o.order_id) === manualOrderId.trim());
      if (match) return match;
    }
    return pendingOrders[0] ?? null;
  }, [allOrders, manualOrderId, pendingOrders]);

  useEffect(() => {
    if (!selectedSettleOrder) return;
    setNowSec(Math.floor(Date.now() / 1000));
    const timer = window.setInterval(() => {
      setNowSec(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [selectedSettleOrder]);

  const settleFeedId = selectedSettleOrder?.feed_id || selectedFeed;
  const settleTick = ticksByFeed[settleFeedId] ?? activeTick;

  const currentBlock = chainStatus?.latestBlockHeight ?? 0;
  const minDelayBlocks = boltState?.min_delay_blocks ?? 1;
  const settleWindowSec = boltState?.max_settle_window_sec ?? 180;
  const blockCausalityOk = selectedSettleOrder
    ? currentBlock === 0 || currentBlock >= selectedSettleOrder.commit_height + minDelayBlocks
    : false;
  const timeCausalityOk =
    selectedSettleOrder && settleTick
      ? settleTick.timestamp > selectedSettleOrder.commit_time
      : false;
  const cancelLockRemainingSec = selectedSettleOrder
    ? Math.max(0, selectedSettleOrder.commit_time + settleWindowSec + 1 - nowSec)
    : 0;

  const acceptablePriceStr =
    acceptablePriceScaled > 0n ? acceptablePriceScaled.toString() : "1";

  const commitCliCmd = buildGnokeyCallCommand({
    remote: network.rpcUrl,
    chainId: network.chainId,
    pkgPath: boltRealm,
    func: "CommitOrder",
    args: [
      selectedFeed,
      side,
      String(sizeUsdScaled),
      String(leverageBps),
      acceptablePriceStr,
    ],
    gasWanted: "20000000",
    maxDeposit: "5000000ugnot",
  });

  const settleOrderIdStr = selectedSettleOrder
    ? String(selectedSettleOrder.order_id)
    : manualOrderId.trim() || "1";

  const settleCliCmd = buildGnokeyCallCommand({
    remote: network.rpcUrl,
    chainId: network.chainId,
    pkgPath: boltRealm,
    func: "SettleOrder",
    args: [
      settleOrderIdStr,
      settleTick?.packed_observations ?? "<bolt-packed-observations>",
    ],
    gasWanted: "60000000",
    maxDeposit: "5000000ugnot",
  });

  const handleCopy = async (label: string, value: string) => {
    const ok = await copyToClipboard(value);
    if (ok) {
      onNotify("info", `Copied ${label}`);
    }
  };

  const handleFreshTickFetch = async () => {
    setRefreshingTick(true);
    try {
      const fetchJsonTick = async (url: string): Promise<BoltTickFrame | null> => {
        const resp = await fetch(url);
        if (!resp.ok) return null;
        return (await resp.json()) as BoltTickFrame;
      };

      const suffix = selectedSettleOrder
        ? `/v1/ticks/at?feed=${encodeURIComponent(settleFeedId)}&after_ts=${selectedSettleOrder.commit_time}`
        : `/v1/ticks/${encodeURIComponent(settleFeedId)}?fresh=1`;

      let tick = await fetchJsonTick(`${boltBase}${suffix}`);
      if (boltBase !== "/api/bolt" && (!tick || tick.signer_count < 3)) {
        const fallbackTick = await fetchJsonTick(`/api/bolt${suffix}`);
        if (fallbackTick && (!tick || fallbackTick.signer_count >= tick.signer_count)) {
          tick = fallbackTick;
        }
      }

      if (!tick) {
        onNotify("error", `Failed to fetch fresh ${settleFeedId} tick`);
        return;
      }
      applyIncomingTick(tick);
      onNotify(
        "success",
        `Fresh ${tick.feed_id} Tick Ready`,
        `Mark $${formatFixed(tick.mark_price, 8)} · ${tick.signer_count}/${tick.threshold} sigs`
      );
    } finally {
      setRefreshingTick(false);
    }
  };

  const submitCommit = async () => {
    if (!sizeUsdScaled || acceptablePriceScaled <= 0n) {
      onNotify("error", "Invalid Commit Parameters", "Wait for live Bolt mark tick or enter size.");
      return;
    }
    setCommitting(true);
    try {
      await onCommitOrder({
        feedID: selectedFeed,
        side,
        sizeUSD: String(sizeUsdScaled),
        leverageBps: String(leverageBps),
        acceptablePrice: acceptablePriceScaled.toString(),
      });
    } finally {
      setCommitting(false);
    }
  };

  const submitSettle = async () => {
    if (!settleTick?.packed_observations) {
      onNotify("error", "No Signed Bolt Tick", "Click Fresh Tick before settling.");
      return;
    }
    if (settleTick.signer_count < 3) {
      onNotify(
        "error",
        "Quorum Incomplete for SettleOrder",
        "Local stream tick only carries 1 signature. Click Fresh Tick to pull a 3-signer quorum bundle from /api/bolt."
      );
      return;
    }
    setSettling(true);
    try {
      await onSettleOrder({
        orderID: settleOrderIdStr,
        packedObservations: settleTick.packed_observations,
      });
    } finally {
      setSettling(false);
    }
  };

  const submitCancel = async (orderId: number) => {
    setCancelling(true);
    try {
      await onCancelOrder(String(orderId));
    } finally {
      setCancelling(false);
    }
  };

  const sdkSnippet = `import { AstroOracleClient } from "@astrooracle/sdk";

const astro = ${network.id === "mainnet" ? "AstroOracleClient.forMainnet()" : "AstroOracleClient.forOnyx()"};
// 1) Subscribe to live signed Bolt ticks (HTTP SSE or Go RFC 6455 WS)
const stop = astro.subscribeBoltStream("BTC/USD", async (tick) => {
  console.log(\`[Bolt] Mark $\${(tick.mark_price / 1e8).toFixed(2)}\`);
});

// 2) Phase 1 CommitOrder -> Phase 2 SettleOrder on ${network.chainId} (bolt_v2)
const commitMsg = astro.buildBoltV2CommitMessage({
  caller: traderAddress,
  feedID: "BTC/USD",
  side: "LONG",
  sizeUSD: 1000_00000000,         // $1,000 scaled 1e8
  leverageBps: 100000,            // 10.00x
  acceptablePrice: maxFillPrice,  // LONG <= limit, SHORT >= limit
});
const causalTick = await astro.fetchBoltTickAfter("BTC/USD", commitTime);
const settleMsg = astro.buildBoltV2SettleMessage({
  caller: traderAddress,
  orderID,
  packedObservations: causalTick.packed_observations,
});`;

  const latestLatency = activeTick?.fetch_latency_ms ?? null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Live Stream Control Banner */}
      <SpotlightCard className="bolt-stream-banner" glowColor="rgba(8, 71, 247, 0.2)">
        <div className="bolt-banner-top">
          <div>
            <div className="hero-eyebrow" style={{ marginBottom: 4 }}>
              <Radio size={12} /> Phase F · Live on {network.label} ({network.chainId})
            </div>
            <h1 className="hero-title" style={{ fontSize: 22 }}>
              Astro Bolt — High-Frequency Perp Streams
            </h1>
            <p className="muted small" style={{ margin: "4px 0 0" }}>
              Ed25519 M-of-N signed tick stream (<span className="mono">{boltBase}/v1/stream</span>) +
              2-phase Perp Commit-Reveal settlement on <span className="mono">{truncateMiddle(boltRealm, 18, 12)}</span>
            </p>
          </div>

          <div className="bolt-banner-controls">
            <div className="bolt-transport-toggle">
              <button
                type="button"
                className={`btn btn-sm ${transportMode === "sse" ? "btn-primary" : ""}`}
                onClick={() => setTransportMode("sse")}
              >
                <Zap size={13} /> HTTP SSE Live
              </button>
              <button
                type="button"
                className={`btn btn-sm ${transportMode === "ws" ? "btn-primary" : ""}`}
                onClick={() => setTransportMode("ws")}
              >
                <Wifi size={13} /> Go RFC6455 WS
              </button>
            </div>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setPaused((p) => !p)}
            >
              {paused ? <Play size={13} /> : <Pause size={13} />}
              {paused ? "Resume Stream" : "Pause"}
            </button>
          </div>
        </div>

        {transportMode === "ws" && (
          <div className="row-gap" style={{ marginTop: 12 }}>
            <input
              className="input mono"
              value={wsEndpoint}
              onChange={(e) => setWsEndpoint(e.target.value.trim())}
              placeholder="ws://127.0.0.1:8090/v1/ws"
              style={{ maxWidth: 340 }}
            />
            <span className="muted small">
              Connects directly to <span className="mono">cmd/astro-bolt</span> WebSocket multiplexer
            </span>
          </div>
        )}

        <div className="bolt-telemetry-strip">
          <div className="bolt-stat-chip">
            <span className={streamStatus === "streaming" ? "live-dot" : "live-dot-off"} />
            <span style={{ fontWeight: 600, textTransform: "uppercase", fontSize: 11 }}>
              {streamStatus}
            </span>
          </div>
          <div className="bolt-stat-chip mono">
            <Activity size={13} color="var(--brand-light)" />
            <span>{tickEventsCount} ticks received</span>
          </div>
          <div className="bolt-stat-chip mono">
            <Clock size={13} color="var(--cyan)" />
            <span>{latestLatency ? `${latestLatency} ms fetch` : `${boltHealth?.interval_ms ?? 2000} ms cadence`}</span>
          </div>
          <div className="bolt-stat-chip mono">
            <ShieldCheck
              size={13}
              color={
                activeTick && activeTick.signer_count < 3 ? "var(--amber)" : "var(--emerald)"
              }
            />
            <span>
              {activeTick
                ? activeTick.signer_count < 3
                  ? `${transportMode === "ws" ? "250ms Live Feed" : "Stream"} (${
                      activeTick.signer_count
                    }/${activeTick.threshold} Local)`
                  : `Quorum Ready (${activeTick.signer_count}/${activeTick.threshold})`
                : "3/3 Ed25519 Quorum"}
            </span>
          </div>
          {activeTick && activeTick.signer_count < 3 && (
            <div className="bolt-stat-chip mono" style={{ borderColor: "rgba(245, 158, 11, 0.38)" }}>
              <span style={{ color: "var(--amber)" }}>Settle needs 3/3 &rarr; Fresh Tick</span>
            </div>
          )}
          <div className="bolt-stat-chip mono">
            <span>
              Orders: {boltState?.settled_count ?? 0}/{boltState?.total_orders ?? 0} Settled &middot;{" "}
              {boltState?.active_count ?? 0} Active
              {(boltState?.cancelled_count ?? 0) > 0 ? ` · ${boltState?.cancelled_count} Cancelled` : ""}
            </span>
          </div>
        </div>
      </SpotlightCard>

      {/* Live Multi-Feed Tick Tape */}
      <div className="bolt-tape-grid">
        {orderedTicks.map(({ feedId, tick }) => {
          const isSelected = selectedFeed === feedId;
          const flash = flashByFeed[feedId];
          const priceUsd = tick ? tick.mark_price / 1e8 : 0;

          return (
            <button
              key={feedId}
              type="button"
              onClick={() => setSelectedFeed(feedId)}
              className={`bolt-tick-card ${isSelected ? "selected" : ""} ${
                flash === "up" ? "flash-up" : flash === "down" ? "flash-down" : ""
              }`}
            >
              <div className="bolt-tick-head">
                <span className="row-gap" style={{ gap: 8 }}>
                  <TokenAvatar feedId={feedId} size="sm" />
                  <span style={{ fontWeight: 600, fontSize: 13.5 }}>{feedId}</span>
                </span>
                <span
                  className={`badge ${tick?.quorum_met ? "badge-ok" : "badge-warn"}`}
                  style={{ fontSize: 10 }}
                >
                  {tick ? `${tick.signer_count}/${tick.threshold}` : "..."}
                </span>
              </div>

              <div className="bolt-tick-price mono">
                {tick ? (
                  <SlidingNumber
                    number={priceUsd}
                    decimalPlaces={priceUsd >= 100 ? 2 : 4}
                    prefix="$"
                  />
                ) : (
                  <span className="muted">Syncing...</span>
                )}
              </div>

              {tick ? (
                <div className="bolt-tick-meta mono">
                  <span style={{ color: "var(--emerald)" }}>
                    Bid ${formatFixed(tick.bid_price, tick.decimals)}
                  </span>
                  <span style={{ color: "var(--rose)" }}>
                    Ask ${formatFixed(tick.ask_price, tick.decimals)}
                  </span>
                </div>
              ) : (
                <div className="bolt-tick-meta mono muted">Waiting stream frame</div>
              )}

              <div className="bolt-tick-foot mono muted">
                <span>Seq #{tick ? String(tick.stream_seq).slice(-6) : "—"}</span>
                <span>{tick?.fetch_latency_ms ? `${tick.fetch_latency_ms}ms` : "±2 bps"}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* AstroDex 2-Phase Perp Commit -> Reveal Playground */}
      <div className="grid-2">
        {/* Phase 1: Commit */}
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <Zap size={16} color="var(--brand-light)" />
              Phase 1 &middot; CommitOrder (Block N)
            </div>
            <span className="badge badge-info">Front-Run Shield</span>
          </div>

          <p className="muted small" style={{ marginTop: 0, marginBottom: 14 }}>
            Trader locks direction, USD size, leverage, and directional limit price (favorable fills always
            pass in <span className="mono">bolt_v2</span>). Enforces at least {minDelayBlocks} block(s) before
            reveal settlement.
          </p>

          <div className="grid-2" style={{ gap: 10, marginBottom: 12 }}>
            <div className="field">
              <label>Perp Market</label>
              <select
                className="select"
                value={selectedFeed}
                onChange={(e) => setSelectedFeed(e.target.value)}
              >
                {DEFAULT_FEEDS.map((fid) => (
                  <option key={fid} value={fid}>
                    {fid}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label>Position Side</label>
              <div className="bolt-side-toggle">
                <button
                  type="button"
                  className={`bolt-side-btn ${side === "LONG" ? "side-long active" : ""}`}
                  onClick={() => setSide("LONG")}
                >
                  <ArrowUpRight size={14} /> LONG
                </button>
                <button
                  type="button"
                  className={`bolt-side-btn ${side === "SHORT" ? "side-short active" : ""}`}
                  onClick={() => setSide("SHORT")}
                >
                  <ArrowDownRight size={14} /> SHORT
                </button>
              </div>
            </div>
          </div>

          <div className="grid-2" style={{ gap: 10, marginBottom: 12 }}>
            <div className="field">
              <label>Order Size (USD)</label>
              <input
                className="input mono"
                type="number"
                min="1"
                value={sizeUsdDollars}
                onChange={(e) => setSizeUsdDollars(e.target.value)}
              />
            </div>

            <div className="field">
              <label>Max Slippage (bps · {((Number(maxSlippageBps) || 0) / 100).toFixed(2)}%)</label>
              <input
                className="input mono"
                type="number"
                min="10"
                max="2000"
                value={maxSlippageBps}
                onChange={(e) => setMaxSlippageBps(e.target.value)}
              />
            </div>
          </div>

          <div className="field" style={{ marginBottom: 12 }}>
            <label>Leverage ({(leverageBps / 10000).toFixed(0)}x · {leverageBps} bps)</label>
            <div className="row-gap" style={{ flexWrap: "wrap" }}>
              {LEVERAGE_PRESETS.map((p) => (
                <button
                  key={p.bps}
                  type="button"
                  className={`btn btn-sm ${leverageBps === p.bps ? "btn-primary" : ""}`}
                  onClick={() => setLeverageBps(p.bps)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field" style={{ marginBottom: 14 }}>
            <label>
              {side === "LONG"
                ? "Max Acceptable Fill Price (LONG: fill ≤ limit)"
                : "Min Acceptable Fill Price (SHORT: fill ≥ limit)"}
              {acceptablePriceScaled > 0n
                ? ` · Auto $${formatFixed(Number(acceptablePriceScaled), 8)}`
                : " · Waiting tick..."}
            </label>
            <input
              className="input mono"
              placeholder={
                acceptablePriceScaled > 0n
                  ? `${formatFixed(Number(acceptablePriceScaled), 8)} (auto @ ${maxSlippageBps || "150"} bps)`
                  : "46918.20"
              }
              value={customAcceptablePrice}
              onChange={(e) => setCustomAcceptablePrice(e.target.value)}
            />
          </div>

          <div className="row-gap" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={committing || !sizeUsdScaled || acceptablePriceScaled <= 0n}
              onClick={() => void submitCommit()}
            >
              <Zap size={14} />
              {committing ? "Broadcasting Commit..." : "1. Commit Order via Adena"}
            </button>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void handleCopy("CommitOrder CLI", commitCliCmd)}
            >
              <Copy size={13} /> Copy gnokey Commit
            </button>
          </div>
        </div>

        {/* Phase 2: Reveal & Settle */}
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <CheckCircle2 size={16} color="var(--emerald)" />
              Phase 2 &middot; SettleOrder (Block &ge; N+1)
            </div>
            <button
              type="button"
              className="btn btn-sm"
              disabled={refreshingTick}
              onClick={() => void handleFreshTickFetch()}
            >
              <RefreshCw size={12} className={refreshingTick ? "spin" : ""} />
              Fresh Tick
            </button>
          </div>

          <p className="muted small" style={{ marginTop: 0, marginBottom: 14 }}>
            Verifies strict causal M-of-N tick (<span className="mono">tick.ts &gt; commit_time</span>)
            via concurrent-safe <span className="mono">oracle_v2.VerifyAndUpdateIfNewer</span> and reclaims
            active order storage on settle.
          </p>

          <div className="grid-2" style={{ gap: 10, marginBottom: 12 }}>
            <div className="field">
              <label>Pending Order ID ({pendingOrders.length} open)</label>
              {pendingOrders.length > 0 ? (
                <select
                  className="select mono"
                  value={selectedSettleOrder ? String(selectedSettleOrder.order_id) : ""}
                  onChange={(e) => setManualOrderId(e.target.value)}
                >
                  {pendingOrders.map((o) => (
                    <option key={o.order_id} value={String(o.order_id)}>
                      #{o.order_id} · {o.feed_id} {o.side} (${formatFixed(o.size_usd, 8)})
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  className="input mono"
                  placeholder="Order ID (e.g. 1)"
                  value={manualOrderId}
                  onChange={(e) => setManualOrderId(e.target.value)}
                />
              )}
            </div>

            <div className="field">
              <label>Tick Timestamp (vs commit)</label>
              <input
                className="input mono"
                readOnly
                value={
                  settleTick
                    ? `${settleTick.timestamp} (${settleTick.signer_count}/${settleTick.threshold} sigs)`
                    : "Waiting stream..."
                }
              />
            </div>
          </div>

          <div className="bolt-causality-box">
            <div className="bolt-causality-row">
              <span className="muted small">Block Delay Guard (&ge; {minDelayBlocks} block)</span>
              {selectedSettleOrder ? (
                <span className={`badge ${blockCausalityOk ? "badge-ok" : "badge-warn"}`}>
                  {blockCausalityOk
                    ? `Ready (#${currentBlock || "?"} vs #${selectedSettleOrder.commit_height})`
                    : `Wait next block (#${selectedSettleOrder.commit_height + minDelayBlocks})`}
                </span>
              ) : (
                <span className="muted small mono">No pending order selected</span>
              )}
            </div>
            <div className="bolt-causality-row">
              <span className="muted small">Tick Causality (tick.ts &gt; commit_time)</span>
              {selectedSettleOrder && settleTick ? (
                <span className={`badge ${timeCausalityOk ? "badge-ok" : "badge-warn"}`}>
                  {timeCausalityOk
                    ? `Causal (+${settleTick.timestamp - selectedSettleOrder.commit_time}s)`
                    : "Click Fresh Tick"}
                </span>
              ) : (
                <span className="muted small mono">Auto-verified at settle</span>
              )}
            </div>
            <div className="bolt-causality-row">
              <span className="muted small">Settle Quorum (&ge; 3 sigs)</span>
              {settleTick ? (
                <span
                  className={`badge ${
                    settleTick.signer_count >= 3 ? "badge-ok" : "badge-warn"
                  }`}
                >
                  {settleTick.signer_count >= 3
                    ? `Quorum Ready (${settleTick.signer_count}/${settleTick.threshold})`
                    : `${settleTick.signer_count}/${settleTick.threshold} Local Stream — Click Fresh Tick`}
                </span>
              ) : (
                <span className="muted small mono">Waiting tick...</span>
              )}
            </div>
            <div className="bolt-causality-row">
              <span className="muted small">Signed Payload Size</span>
              <span className="mono small">
                {settleTick
                  ? `${settleTick.packed_observations.length} chars · ${settleTick.signer_count}/${settleTick.threshold} sigs`
                  : "Pending"}
              </span>
            </div>
          </div>

          <div className="row-gap" style={{ justifyContent: "space-between", flexWrap: "wrap", marginTop: 14 }}>
            <div className="row-gap">
              <button
                type="button"
                className="btn btn-primary"
                disabled={settling || !settleTick}
                onClick={() => void submitSettle()}
              >
                <CheckCircle2 size={14} />
                {settling ? "Settling On-Chain..." : "2. Settle Order via Adena"}
              </button>

              {selectedSettleOrder && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={cancelling || cancelLockRemainingSec > 0}
                  onClick={() => void submitCancel(selectedSettleOrder.order_id)}
                  title="bolt_v2 locks cancellation for everyone (including the trader) until the settlement window expires to eliminate free-option / last-look cancels"
                >
                  <XCircle size={13} />{" "}
                  {cancelLockRemainingSec > 0
                    ? `Locked (${cancelLockRemainingSec}s)`
                    : "Cancel Expired"}
                </button>
              )}
            </div>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void handleCopy("SettleOrder CLI", settleCliCmd)}
            >
              <Copy size={13} /> Copy gnokey Settle
            </button>
          </div>
        </div>
      </div>

      {/* Live On-Chain Bolt v2 Orders Table */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <Activity size={16} color="var(--brand-light)" />
            Live {network.label} Bolt v2 Settlement Ledger ({allOrders.length} shown &middot;{" "}
            {boltState?.active_count ?? pendingOrders.length} active / 32 recent ring)
          </div>
          <span className="mono small muted">
            Window: {settleWindowSec}s &middot; Min Delay: {minDelayBlocks} block
          </span>
        </div>

        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Feed</th>
                <th>Side</th>
                <th>Size / Lev</th>
                <th>Limit Price</th>
                <th>Fill Price</th>
                <th>Notional Base</th>
                <th>Commit &rarr; Fill</th>
                <th>Fill Delay</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {allOrders.length === 0 ? (
                <tr>
                  <td colSpan={10} className="muted" style={{ textAlign: "center", padding: 20 }}>
                    No Bolt v2 orders recorded yet from <span className="mono">{boltRealm}</span>.
                  </td>
                </tr>
              ) : (
                allOrders.map((o) => {
                  const limitRaw = o.acceptable_price ?? o.ref_price ?? 0;
                  return (
                    <tr key={o.order_id}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        #{o.order_id}
                      </td>
                      <td>
                        <span className="row-gap" style={{ gap: 7 }}>
                          <TokenAvatar feedId={o.feed_id} size="sm" />
                          <span style={{ fontWeight: 600 }}>{o.feed_id}</span>
                        </span>
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            o.side === "LONG" ? "badge-ok" : "badge-err"
                          }`}
                        >
                          {o.side}
                        </span>
                      </td>
                      <td className="mono">
                        ${formatFixed(o.size_usd, 8)} · {(o.leverage_bps / 10000).toFixed(0)}x
                      </td>
                      <td className="mono">
                        {limitRaw > 0
                          ? `${o.side === "LONG" ? "≤" : "≥"} $${formatFixed(limitRaw, 8)}`
                          : "—"}
                      </td>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {o.fill_price > 0 ? `$${formatFixed(o.fill_price, 8)}` : "—"}
                      </td>
                      <td className="mono">
                        {o.notional_base > 0 ? `${formatFixed(o.notional_base, 8)}` : "—"}
                      </td>
                      <td className="mono small">
                        #{o.commit_height} &rarr; {o.fill_height > 0 ? `#${o.fill_height}` : "pending"}
                      </td>
                      <td className="mono small">
                        {o.fill_timestamp > 0
                          ? `+${Math.max(0, o.fill_timestamp - o.commit_time)}s`
                          : "—"}
                      </td>
                      <td>
                        <span
                          className={`badge ${
                            o.status === "SETTLED"
                              ? "badge-ok"
                              : o.status === "COMMITTED"
                              ? "badge-info"
                              : "badge-warn"
                          }`}
                        >
                          {o.status}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* AstroDex SDK Integration Card */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <Code2 size={16} color="var(--brand-light)" />
            AstroDex SDK Integration (@astrooracle/sdk)
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void handleCopy("AstroDex Bolt SDK snippet", sdkSnippet)}
          >
            <Copy size={13} /> Copy Snippet
          </button>
        </div>
        <pre className="code-block">{sdkSnippet}</pre>
      </div>
    </div>
  );
}

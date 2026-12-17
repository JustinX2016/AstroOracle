import { useEffect, useState } from "react";
import {
  Activity,
  ArrowRight,
  Calculator,
  CheckCircle2,
  Copy,
  Cpu,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from "lucide-react";
import { buildGnokeyCallCommand } from "../lib/adena";
import { copyToClipboard, formatAge, formatFixed, truncateMiddle } from "../lib/format";
import { RippleButton, SpotlightCard } from "./animate-ui";
import { TokenAvatar } from "./TokenAvatar";
import type {
  ActiveTab,
  AggregatorBundle,
  BoltRealmState,
  BoltTickFrame,
  NetworkConfig,
  OnChainState,
  PoRProofBundle,
  PoRRealmState,
} from "../types/oracle";

interface ProductLivePlaygroundProps {
  productId: string;
  network: NetworkConfig;
  onChainState: OnChainState | null;
  bundles: AggregatorBundle[];
  boltState: BoltRealmState | null;
  porState: PoRRealmState | null;
  onNavigateTab: (tab: ActiveTab) => void;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

const FEED_LIST = ["BTC/USD", "ETH/USD", "GNOT/USD", "ATOM/USD", "USDC/USD"];

function pow10BigInt(decimals: number): bigint {
  let out = 1n;
  for (let i = 0; i < Math.max(0, Math.min(18, decimals)); i++) {
    out *= 10n;
  }
  return out;
}

function parseHumanToScaledBigInt(input: string, decimals: number): bigint {
  const clean = input.trim().replace(/,/g, "");
  if (!clean || !/^\d+(\.\d*)?$/.test(clean)) return 0n;
  const [wholePart, fracPart = ""] = clean.split(".");
  const safeDec = Math.max(0, Math.min(18, decimals));
  const paddedFrac = (fracPart + "0".repeat(safeDec)).slice(0, safeDec);
  return BigInt(wholePart || "0") * pow10BigInt(safeDec) + BigInt(paddedFrac || "0");
}

function formatScaledBigInt(raw: bigint, decimals: number, maxFrac = 2): string {
  const scale = pow10BigInt(decimals);
  const whole = raw / scale;
  const rem = raw % scale;
  if (maxFrac <= 0 || decimals === 0) return whole.toLocaleString("en-US");
  const fracStr = rem.toString().padStart(decimals, "0").slice(0, maxFrac);
  return `${whole.toLocaleString("en-US")}.${fracStr}`;
}

export function ProductLivePlayground({
  productId,
  network,
  onChainState,
  bundles,
  boltState,
  porState,
  onNavigateTab,
  onNotify,
}: ProductLivePlaygroundProps) {
  const aggBase = (network.aggregatorUrl || "/api/pull").replace(/\/+$/, "");
  const boltBase = (network.boltUrl || "/api/bolt").replace(/\/+$/, "");
  const porBase = (network.porUrl || "/api/por").replace(/\/+$/, "");
  const boltRealm =
    network.boltRealm ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2";
  const porRealm =
    network.porRealm ||
    "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por";

  const copyText = async (label: string, val: string) => {
    const ok = await copyToClipboard(val);
    onNotify(ok ? "info" : "error", ok ? `Copied ${label}` : "Copy failed");
  };

  // --- Shared / Per-product interactive state ---
  const [pullFeed, setPullFeed] = useState<string>("GNOT/USD");
  const [fetchedPull, setFetchedPull] = useState<AggregatorBundle | null>(null);
  const [pullBusy, setPullBusy] = useState(false);

  const [pushFeed, setPushFeed] = useState<string>("BTC/USD");
  const [pushMaxAge, setPushMaxAge] = useState<string>("300");

  const [twapFeed, setTwapFeed] = useState<string>("GNOT/USD");
  const [twapCexUsd, setTwapCexUsd] = useState<string>("0.0385");
  const [twapDexUsd, setTwapDexUsd] = useState<string>("0.0378");
  const [twapMaxDivBps, setTwapMaxDivBps] = useState<string>("500");

  const [boltFeed, setBoltFeed] = useState<string>("BTC/USD");
  const [boltTick, setBoltTick] = useState<BoltTickFrame | null>(null);
  const [boltBusy, setBoltBusy] = useState(false);
  const [boltSide, setBoltSide] = useState<"LONG" | "SHORT">("LONG");
  const [boltSizeUsd, setBoltSizeUsd] = useState<string>("1000");
  const [boltLev, setBoltLev] = useState<number>(10);

  const [porReserveId, setPorReserveId] = useState<string>("stGNOT/GNOT");
  const [porProofs, setPorProofs] = useState<PoRProofBundle[]>([]);
  const [porBusy, setPorBusy] = useState(false);
  const [porMintHuman, setPorMintHuman] = useState<string>("25000");

  const [sdkEndpoint, setSdkEndpoint] = useState<
    "pull-prices" | "bolt-health" | "por-reserves" | "metrics"
  >("pull-prices");
  const [sdkBusy, setSdkBusy] = useState(false);
  const [sdkResult, setSdkResult] = useState<{
    status: number;
    latencyMs: number;
    body: string;
  } | null>(null);

  const [atomCollateralUsd, setAtomCollateralUsd] = useState<string>("100000");
  const [atomBonusPct, setAtomBonusPct] = useState<string>("8");
  const [atomBidPct, setAtomBidPct] = useState<string>("75");
  const [atomRebatePct, setAtomRebatePct] = useState<string>("70");

  const [vrfReqId, setVrfReqId] = useState<string>("42");
  const [vrfUserSeed, setVrfUserSeed] = useState<string>("astro-knight-007");
  const [vrfMaxRange, setVrfMaxRange] = useState<string>("10000");
  const [vrfEntropy, setVrfEntropy] = useState<string>(
    "7f4e9c3b810d5a12c9b044f18e6a7c92e14b6088a13f59d70c2288a91fe40c1a"
  );
  const [vrfRoll, setVrfRoll] = useState<number>(8314);

  const [autoMode, setAutoMode] = useState<"limit" | "compound" | "ltv">("limit");
  const [autoTarget, setAutoTarget] = useState<string>("0.036");
  const [autoCurrent, setAutoCurrent] = useState<string>("0.035");
  const [autoGasGnot, setAutoGasGnot] = useState<string>("5");

  const [fnPreset, setFnPreset] = useState<"tbill" | "fx" | "github">("fx");
  const [fnUrl, setFnUrl] = useState<string>(
    "https://api.frankfurter.app/latest?from=EUR&to=USD"
  );
  const [fnJsonPath, setFnJsonPath] = useState<string>("$.rates.USD");
  const [fnQuorum, setFnQuorum] = useState<string>("3/3");

  // Sync TWAP initial values when live feed price changes
  useEffect(() => {
    if (productId !== "astro-twap") return;
    const live =
      bundles.find((b) => b.feed_id === twapFeed)?.median_price ??
      onChainState?.feeds.find((f) => f.feed_id === twapFeed)?.price;
    if (live && live > 0) {
      const val = live / 1e8;
      const digits = val >= 10 ? 2 : 4;
      setTwapCexUsd((val * 1.008).toFixed(digits));
      setTwapDexUsd(val.toFixed(digits));
    }
  }, [productId, twapFeed, bundles, onChainState]);

  // Preload Bolt tick or PoR proofs when visiting those detail pages
  useEffect(() => {
    let cancelled = false;
    if (productId === "astro-bolt" && !boltTick) {
      void fetch(`${boltBase}/v1/ticks?feeds=${encodeURIComponent(boltFeed)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { ticks?: BoltTickFrame[] } | null) => {
          if (!cancelled && data?.ticks?.[0]) {
            setBoltTick(data.ticks[0]);
          }
        })
        .catch(() => {});
    }
    if (productId === "astro-por" && porProofs.length === 0) {
      void fetch(`${porBase}/v1/reserves`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { reserves?: PoRProofBundle[] } | null) => {
          if (!cancelled && Array.isArray(data?.reserves)) {
            setPorProofs(data.reserves);
          }
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [productId, boltBase, boltFeed, boltTick, porBase, porProofs.length]);

  const headerBadge =
    productId === "astro-atom" ||
    productId === "astro-vrf" ||
    productId === "astro-automation" ||
    productId === "astro-functions"
      ? "Interactive Spec Simulator"
      : `Live ${network.label} Sandbox`;

  return (
    <SpotlightCard className="card" glowColor="rgba(8,71,247,0.18)">
      <div className="card-header" style={{ flexWrap: "wrap", gap: 10 }}>
        <div className="card-title">
          <Play size={16} color="var(--brand-light)" />
          Try It Live — Interactive Usage Example
        </div>
        <span
          className={`badge mono ${
            headerBadge !== "Interactive Spec Simulator" ? "status-pill-live" : "badge-info"
          }`}
        >
          {headerBadge}
        </span>
      </div>

      {/* 1. ASTRO PULL */}
      {productId === "astro-pull" &&
        (() => {
          const activeBundle =
            (fetchedPull?.feed_id === pullFeed ? fetchedPull : null) ??
            bundles.find((b) => b.feed_id === pullFeed) ??
            bundles[0] ??
            null;
          const packed = activeBundle?.packed_observations || "<fetch_bundle_first>";
          const cli = buildGnokeyCallCommand({
            remote: network.rpcUrl,
            chainId: network.chainId,
            pkgPath: network.oracleRealm,
            func: "UpdatePricePacked",
            args: [pullFeed, packed],
          });

          const fetchLivePull = async () => {
            setPullBusy(true);
            try {
              const resp = await fetch(`${aggBase}/v1/prices/${encodeURIComponent(pullFeed)}`);
              if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
              const data = (await resp.json()) as AggregatorBundle;
              setFetchedPull(data);
              onNotify(
                "success",
                `Fetched ${pullFeed} Pull Bundle`,
                `${data.signer_count}/${data.threshold} signatures verified`
              );
            } catch (err) {
              onNotify(
                "error",
                "Pull Fetch Failed",
                err instanceof Error ? err.message : String(err)
              );
            } finally {
              setPullBusy(false);
            }
          };

          return (
            <div className="playground-grid">
              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between" }}>
                  <div className="row-gap">
                    <TokenAvatar feedId={pullFeed} size="sm" />
                    <strong>1. Request Live Quorum Bundle</strong>
                  </div>
                  <RippleButton
                    variant="primary"
                    size="sm"
                    onClick={() => void fetchLivePull()}
                    disabled={pullBusy}
                  >
                    <RefreshCw size={12} className={pullBusy ? "spin" : ""} />
                    {pullBusy ? "Fetching..." : "Fetch Fresh Bundle"}
                  </RippleButton>
                </div>

                <div className="field" style={{ marginTop: 12 }}>
                  <label>Select Asset Pair</label>
                  <select
                    className="select mono"
                    value={pullFeed}
                    onChange={(e) => setPullFeed(e.target.value)}
                  >
                    {FEED_LIST.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="stat-grid-2" style={{ marginTop: 12 }}>
                  <div className="stat-pill">
                    <div className="stat-pill-label">Median Price</div>
                    <div className="stat-pill-val mono">
                      {activeBundle
                        ? `$${formatFixed(activeBundle.median_price, activeBundle.decimals)}`
                        : "Loading..."}
                    </div>
                  </div>
                  <div className="stat-pill">
                    <div className="stat-pill-label">Ed25519 Quorum</div>
                    <div className="stat-pill-val mono">
                      {activeBundle
                        ? `${activeBundle.signer_count}/${activeBundle.threshold} (${formatAge(activeBundle.median_timestamp)})`
                        : "3/3"}
                    </div>
                  </div>
                </div>

                <div className="row-gap" style={{ marginTop: 12, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void copyText("packed_observations", packed)}
                  >
                    <Copy size={12} /> Copy packed_observations
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onNavigateTab("pull")}
                  >
                    Open Full Pull Vault <ArrowRight size={12} />
                  </button>
                </div>
              </div>

              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                  <span className="small muted mono">
                    2. Execute Atomic On-Chain Update (gnokey)
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void copyText("Pull CLI command", cli)}
                  >
                    <Copy size={12} /> Copy CLI
                  </button>
                </div>
                <pre className="code-block" style={{ margin: 0, fontSize: 11.5 }}>
                  {cli}
                </pre>
                <div className="small muted mono" style={{ marginTop: 10 }}>
                  Payload preview: {truncateMiddle(packed, 26, 18)} ({packed.length} chars)
                </div>
              </div>
            </div>
          );
        })()}

      {/* 2. ASTRO PUSH */}
      {productId === "astro-push" &&
        (() => {
          const feeds = onChainState?.feeds ?? [];
          const active = feeds.find((f) => f.feed_id === pushFeed) ?? feeds[0] ?? null;
          const offchain = bundles.find((b) => b.feed_id === pushFeed) ?? null;
          const ageSec = active?.timestamp
            ? Math.max(0, Math.floor(Date.now() / 1000) - active.timestamp)
            : 0;
          const maxAgeNum = Math.max(10, Number(pushMaxAge) || 300);
          const isFresh = active ? active.has_price && !active.paused && ageSec <= maxAgeNum : false;
          const gnoRead = `pd, err := oracle.GetPriceStrict("${pushFeed}", ${maxAgeNum})\nif err != nil {\n    panic(err)\n}\n// Live price: $${active ? formatFixed(active.price, active.decimals) : "pending"} (round #${active?.round_id ?? 0})`;
          const abciCurl = `curl -s -X POST "${network.rpcUrl}" -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"abci_query","params":{"path":"vm/qeval","data":"'$(printf '%s' "${network.oracleRealm}.GetPriceJSON(\\"${pushFeed}\\")" | base64 -w0)'"}}'`;

          return (
            <div className="playground-grid">
              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between" }}>
                  <div className="row-gap">
                    <TokenAvatar feedId={pushFeed} size="sm" />
                    <strong>Canonical {network.chainId} RingBuffer Inspector</strong>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onNavigateTab("feeds")}
                  >
                    Open Live Markets <ArrowRight size={12} />
                  </button>
                </div>

                <div className="grid-2" style={{ gap: 10, marginTop: 12 }}>
                  <div className="field">
                    <label>On-Chain Feed</label>
                    <select
                      className="select mono"
                      value={pushFeed}
                      onChange={(e) => setPushFeed(e.target.value)}
                    >
                      {FEED_LIST.map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Consumer Max Age (sec)</label>
                    <input
                      className="input mono"
                      type="number"
                      min={10}
                      value={pushMaxAge}
                      onChange={(e) => setPushMaxAge(e.target.value)}
                    />
                  </div>
                </div>

                <div className="stat-grid-2" style={{ marginTop: 12 }}>
                  <div className="stat-pill">
                    <div className="stat-pill-label">On-Chain Round</div>
                    <div className="stat-pill-val mono">
                      {active?.has_price
                        ? `$${formatFixed(active.price, active.decimals)} (#${active.round_id})`
                        : "Syncing..."}
                    </div>
                  </div>
                  <div className="stat-pill">
                    <div className="stat-pill-label">RingBuffer Slots &amp; Age</div>
                    <div className="stat-pill-val mono">
                      {active
                        ? `${active.history_count}/${active.history_cap} · ${formatAge(active.timestamp)}`
                        : "N/A"}
                    </div>
                  </div>
                </div>

                <div
                  className={`playground-verdict ${isFresh ? "pass" : "fail"}`}
                  style={{ marginTop: 12 }}
                >
                  {isFresh ? <CheckCircle2 size={15} /> : <ShieldAlert size={15} />}
                  <span className="small">
                    {active
                      ? isFresh
                        ? `GetPriceStrict("${pushFeed}", ${maxAgeNum}) PASSES on-chain (${ageSec}s old <= ${maxAgeNum}s limit)`
                        : `GetPriceStrict("${pushFeed}", ${maxAgeNum}) would revert (age ${ageSec}s > ${maxAgeNum}s or paused)`
                      : `Waiting for ${network.chainId} RPC sync...`}
                  </span>
                </div>
                {offchain && (
                  <div className="small muted mono" style={{ marginTop: 8 }}>
                    Live Off-Chain Reference: ${formatFixed(offchain.median_price, offchain.decimals)}
                  </div>
                )}
              </div>

              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                  <span className="small muted mono">Read-Only Consumer Snippet</span>
                  <div className="row-gap">
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void copyText("GetPriceStrict snippet", gnoRead)}
                    >
                      <Copy size={12} /> Copy Gno
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void copyText("ABCI curl query", abciCurl)}
                    >
                      <Copy size={12} /> Copy ABCI curl
                    </button>
                  </div>
                </div>
                <pre className="code-block" style={{ margin: 0, fontSize: 11.5 }}>
                  {gnoRead}
                </pre>
              </div>
            </div>
          );
        })()}

      {/* 3. ASTRO TWAP GUARD */}
      {productId === "astro-twap" &&
        (() => {
          const cex = Math.max(0.000001, Number(twapCexUsd) || 0.0385);
          const dex = Math.max(0.000001, Number(twapDexUsd) || 0.0378);
          const maxBps = Math.max(10, Math.round(Number(twapMaxDivBps) || 500));
          const divBps = Math.round((Math.abs(cex - dex) / dex) * 10000);
          const passed = divBps <= maxBps;
          const meterPct = Math.min(100, Math.round((divBps / Math.max(maxBps * 1.5, 1)) * 100));
          const poolKey = `${twapFeed.split("/")[0]}_USDC_3000`;
          const cli = buildGnokeyCallCommand({
            remote: network.rpcUrl,
            chainId: network.chainId,
            pkgPath: network.oracleRealm,
            func: "ConfigureFeedTWAP",
            args: [twapFeed, "gno.land/r/gnoswap/pool", poolKey, "1800", String(maxBps)],
          });

          const applyPreset = (mult: number) => {
            const digits = dex >= 10 ? 2 : 4;
            setTwapCexUsd((dex * mult).toFixed(digits));
          };

          return (
            <div className="playground-grid">
              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                  <div className="row-gap">
                    <TokenAvatar feedId={twapFeed} size="sm" />
                    <strong>Dual-Source CEX vs CLMM Simulator</strong>
                  </div>
                  <div className="row-gap">
                    <button type="button" className="btn btn-sm" onClick={() => applyPreset(1.008)}>
                      Normal +0.8%
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => applyPreset(1.042)}>
                      Volatile +4.2%
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => applyPreset(1.125)}>
                      Spike +12.5%
                    </button>
                  </div>
                </div>

                <div className="grid-3" style={{ gap: 10, marginTop: 12 }}>
                  <div className="field">
                    <label>Pair</label>
                    <select
                      className="select mono"
                      value={twapFeed}
                      onChange={(e) => setTwapFeed(e.target.value)}
                    >
                      {["GNOT/USD", "BTC/USD", "ETH/USD"].map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>CEX Median ($)</label>
                    <input
                      className="input mono"
                      value={twapCexUsd}
                      onChange={(e) => setTwapCexUsd(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>GnoSwap TWAP ($)</label>
                    <input
                      className="input mono"
                      value={twapDexUsd}
                      onChange={(e) => setTwapDexUsd(e.target.value)}
                    />
                  </div>
                </div>

                <div className="field" style={{ marginTop: 10 }}>
                  <label>Max Allowed Divergence (bps, 500 = 5.00%)</label>
                  <input
                    className="input mono"
                    type="number"
                    min={10}
                    value={twapMaxDivBps}
                    onChange={(e) => setTwapMaxDivBps(e.target.value)}
                  />
                </div>

                <div className="playground-meter-track" style={{ marginTop: 12 }}>
                  <div
                    className={`playground-meter-fill ${passed ? "ok" : "err"}`}
                    style={{ width: `${meterPct}%` }}
                  />
                </div>

                <div
                  className={`playground-verdict ${passed ? "pass" : "fail"}`}
                  style={{ marginTop: 10 }}
                >
                  {passed ? <ShieldCheck size={15} /> : <ShieldAlert size={15} />}
                  <span className="small">
                    Divergence: <strong>{divBps} bps ({(divBps / 100).toFixed(2)}%)</strong> vs max{" "}
                    {maxBps} bps →{" "}
                    {passed
                      ? "PASS — UpdatePrice commits to RingBuffer"
                      : "BLOCKED — ErrTWAPDivergence halts update"}
                  </span>
                </div>
              </div>

              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                  <span className="small muted mono">
                    Bind CLMM Pool ({poolKey}) via gnokey
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void copyText("ConfigureFeedTWAP CLI", cli)}
                  >
                    <Copy size={12} /> Copy CLI
                  </button>
                </div>
                <pre className="code-block" style={{ margin: 0, fontSize: 11.5 }}>
                  {cli}
                </pre>
                <div className="row-gap" style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onNavigateTab("governance")}
                  >
                    Open Governance Parameters <ArrowRight size={12} />
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {/* 4. ASTRO BOLT */}
      {productId === "astro-bolt" &&
        (() => {
          const fallbackMark =
            bundles.find((b) => b.feed_id === boltFeed)?.median_price ?? 9642000000000;
          const activeTick = boltTick?.feed_id === boltFeed ? boltTick : null;
          const markPrice = activeTick?.mark_price ?? fallbackMark;
          const bidPrice = activeTick?.bid_price ?? Math.round(markPrice * 0.9998);
          const askPrice = activeTick?.ask_price ?? Math.round(markPrice * 1.0002);
          const seq = activeTick?.stream_seq ?? 1;
          const sizeDollars = Math.max(10, Number(boltSizeUsd) || 1000);
          const notionalUsd = sizeDollars * boltLev;
          const estBase = markPrice > 0 ? notionalUsd / (markPrice / 1e8) : 0;

          const markBig = BigInt(Math.max(1, Math.round(markPrice)));
          const acceptablePrice =
            boltSide === "LONG"
              ? (markBig * 10150n + 9999n) / 10000n
              : (() => {
                  const v = (markBig * 9850n) / 10000n;
                  return v > 1n ? v : 1n;
                })();

          const commitCli = buildGnokeyCallCommand({
            remote: network.rpcUrl,
            chainId: network.chainId,
            pkgPath: boltRealm,
            func: "CommitOrder",
            args: [
              boltFeed,
              boltSide,
              String(Math.round(sizeDollars * 1e8)),
              String(boltLev * 10000),
              String(acceptablePrice),
            ],
          });

          const refreshBoltTick = async () => {
            setBoltBusy(true);
            try {
              const resp = await fetch(`${boltBase}/v1/ticks?feeds=${encodeURIComponent(boltFeed)}`);
              if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
              const data = (await resp.json()) as { ticks?: BoltTickFrame[] };
              if (data.ticks?.[0]) {
                setBoltTick(data.ticks[0]);
                onNotify(
                  "success",
                  `Live ${boltFeed} Bolt Tick #${data.ticks[0].stream_seq}`,
                  `Mark $${formatFixed(data.ticks[0].mark_price, data.ticks[0].decimals)}`
                );
              }
            } catch (err) {
              onNotify(
                "error",
                "Bolt Tick Fetch Failed",
                err instanceof Error ? err.message : String(err)
              );
            } finally {
              setBoltBusy(false);
            }
          };

          return (
            <div className="playground-grid">
              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                  <div className="row-gap">
                    <TokenAvatar feedId={boltFeed} size="sm" />
                    <strong>Live Bolt Quote &amp; Perp Sizer</strong>
                  </div>
                  <RippleButton
                    variant="primary"
                    size="sm"
                    onClick={() => void refreshBoltTick()}
                    disabled={boltBusy}
                  >
                    <Zap size={12} />
                    {boltBusy ? "Streaming..." : "Fetch Live Tick"}
                  </RippleButton>
                </div>

                <div className="grid-3" style={{ gap: 10, marginTop: 12 }}>
                  <div className="field">
                    <label>Perp Pair</label>
                    <select
                      className="select mono"
                      value={boltFeed}
                      onChange={(e) => {
                        setBoltFeed(e.target.value);
                        setBoltTick(null);
                      }}
                    >
                      {FEED_LIST.map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Side</label>
                    <select
                      className="select mono"
                      value={boltSide}
                      onChange={(e) => setBoltSide(e.target.value as "LONG" | "SHORT")}
                    >
                      <option value="LONG">LONG</option>
                      <option value="SHORT">SHORT</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Collateral ($)</label>
                    <input
                      className="input mono"
                      type="number"
                      min={10}
                      value={boltSizeUsd}
                      onChange={(e) => setBoltSizeUsd(e.target.value)}
                    />
                  </div>
                </div>

                <div className="row-gap" style={{ marginTop: 10, flexWrap: "wrap" }}>
                  {[1, 5, 10, 20].map((lv) => (
                    <button
                      key={lv}
                      type="button"
                      className={`btn btn-sm ${boltLev === lv ? "btn-primary" : ""}`}
                      onClick={() => setBoltLev(lv)}
                    >
                      {lv}x
                    </button>
                  ))}
                  <span className="small muted mono" style={{ marginLeft: "auto" }}>
                    {boltState ? `${boltState.settled_count} settled on ${network.chainId}` : "2-Phase Commit-Reveal"}
                  </span>
                </div>

                <div className="stat-grid-2" style={{ marginTop: 12 }}>
                  <div className="stat-pill">
                    <div className="stat-pill-label">Mark / Bid / Ask (seq #{seq})</div>
                    <div className="stat-pill-val mono">
                      ${formatFixed(markPrice, 8)}
                    </div>
                    <div className="small muted mono">
                      Bid ${formatFixed(bidPrice, 8)} · Ask ${formatFixed(askPrice, 8)}
                    </div>
                  </div>
                  <div className="stat-pill">
                    <div className="stat-pill-label">Est. {boltLev}x Position Size</div>
                    <div className="stat-pill-val mono">
                      ${notionalUsd.toLocaleString("en-US")} notional
                    </div>
                    <div className="small muted mono">
                      ≈ {estBase.toFixed(4)} {boltFeed.split("/")[0]}
                    </div>
                  </div>
                </div>
              </div>

              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                  <span className="small muted mono">Phase 1: CommitOrder CLI (Block N)</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void copyText("Bolt Commit CLI", commitCli)}
                  >
                    <Copy size={12} /> Copy CLI
                  </button>
                </div>
                <pre className="code-block" style={{ margin: 0, fontSize: 11.5 }}>
                  {commitCli}
                </pre>
                <div className="row-gap" style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onNavigateTab("bolt")}
                  >
                    Open Full Bolt Trading Desk <ArrowRight size={12} />
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {/* 5. ASTRO PROOF OF RESERVE */}
      {productId === "astro-por" &&
        (() => {
          const chainReserves = porState?.reserves ?? [];
          const reserveIds = Array.from(
            new Set([
              "stGNOT/GNOT",
              "wBTC/BTC",
              "wUSDC/USDC",
              "USTB-RWA/USD",
              ...chainReserves.map((r) => r.reserve_id),
              ...porProofs.map((p) => p.reserve_id),
            ])
          );
          const onChain = chainReserves.find((r) => r.reserve_id === porReserveId) ?? null;
          const offProof = porProofs.find((p) => p.reserve_id === porReserveId) ?? null;
          const decimals = onChain?.decimals ?? offProof?.decimals ?? 6;
          const reservesBig = BigInt(
            Math.trunc(
              (onChain?.has_attestation ? onChain.reserves_scaled : 0) ||
                offProof?.reserves_scaled ||
                12500000 * Math.pow(10, decimals)
            )
          );
          const liabBig = BigInt(
            Math.trunc(
              (onChain?.has_attestation ? onChain.liabilities_scaled : 0) ||
                offProof?.liabilities_scaled ||
                12340000 * Math.pow(10, decimals)
            )
          );
          const minBackingBps = BigInt(onChain?.min_backing_bps ?? 10000);
          const mintCapBig = BigInt(Math.trunc(onChain?.mint_cap_scaled ?? 0));
          const mintBig = parseHumanToScaledBigInt(porMintHuman, decimals);
          const projectedLiab = liabBig + mintBig;

          const currentRatioBps = liabBig > 0n ? (reservesBig * 10000n) / liabBig : 10000n;
          const projectedRatioBps =
            projectedLiab > 0n ? (reservesBig * 10000n) / projectedLiab : 10000n;

          let allowed = true;
          let reason = "ok — backed >= 100.00% post-mint";
          if (onChain?.manual_paused) {
            allowed = false;
            reason = "manual_pause_active";
          } else if (onChain?.auto_paused) {
            allowed = false;
            reason = "undercollateralized_circuit_breaker";
          } else if (projectedRatioBps < minBackingBps) {
            allowed = false;
            reason = "mint_breaches_backing_ratio";
          } else if (mintCapBig > 0n && projectedLiab > mintCapBig) {
            allowed = false;
            reason = "exceeds_mint_cap";
          }

          const refreshPoR = async () => {
            setPorBusy(true);
            try {
              const resp = await fetch(`${porBase}/v1/reserves`);
              if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
              const data = (await resp.json()) as { reserves?: PoRProofBundle[] };
              if (Array.isArray(data.reserves)) {
                setPorProofs(data.reserves);
                onNotify("success", "Synced Live PoR Attestations", `${data.reserves.length} reserves`);
              }
            } catch (err) {
              onNotify(
                "error",
                "PoR Refresh Failed",
                err instanceof Error ? err.message : String(err)
              );
            } finally {
              setPorBusy(false);
            }
          };

          const porCli = buildGnokeyCallCommand({
            remote: network.rpcUrl,
            chainId: network.chainId,
            pkgPath: porRealm,
            func: "UpdateReservePacked",
            args: [porReserveId, offProof?.packed_attestations || "<packed_attestations>"],
          });

          const excessMintHuman =
            reservesBig > liabBig
              ? formatScaledBigInt(((reservesBig - liabBig) * 15n) / 10n + pow10BigInt(decimals), decimals, 0).replace(/,/g, "")
              : "500000";

          return (
            <div className="playground-grid">
              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                  <div className="row-gap">
                    <Lock size={15} color="var(--emerald)" />
                    <strong>Pre-Mint Solvency Circuit Breaker Test</strong>
                  </div>
                  <RippleButton
                    variant="secondary"
                    size="sm"
                    onClick={() => void refreshPoR()}
                    disabled={porBusy}
                  >
                    <RefreshCw size={12} className={porBusy ? "spin" : ""} />
                    Refresh Proofs
                  </RippleButton>
                </div>

                <div className="grid-2" style={{ gap: 10, marginTop: 12 }}>
                  <div className="field">
                    <label>Protected Reserve Pair</label>
                    <select
                      className="select mono"
                      value={porReserveId}
                      onChange={(e) => setPorReserveId(e.target.value)}
                    >
                      {reserveIds.map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Simulated Mint Amount</label>
                    <input
                      className="input mono"
                      value={porMintHuman}
                      onChange={(e) => setPorMintHuman(e.target.value)}
                    />
                  </div>
                </div>

                <div className="row-gap" style={{ marginTop: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setPorMintHuman("25000")}
                  >
                    Safe Mint (25,000)
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setPorMintHuman(excessMintHuman)}
                  >
                    Trigger Breach Test
                  </button>
                </div>

                <div className="stat-grid-2" style={{ marginTop: 12 }}>
                  <div className="stat-pill">
                    <div className="stat-pill-label">Current Backing (BigInt)</div>
                    <div className="stat-pill-val mono">
                      {(Number(currentRatioBps) / 100).toFixed(2)}%
                    </div>
                    <div className="small muted mono">
                      Res {formatScaledBigInt(reservesBig, decimals, 0)} / Liab{" "}
                      {formatScaledBigInt(liabBig, decimals, 0)}
                    </div>
                  </div>
                  <div className="stat-pill">
                    <div className="stat-pill-label">Post-Mint Projected Ratio</div>
                    <div className="stat-pill-val mono">
                      {(Number(projectedRatioBps) / 100).toFixed(2)}%
                    </div>
                    <div className="small muted mono">
                      Min Required: {(Number(minBackingBps) / 100).toFixed(2)}%
                    </div>
                  </div>
                </div>

                <div
                  className={`playground-verdict ${allowed ? "pass" : "fail"}`}
                  style={{ marginTop: 12 }}
                >
                  {allowed ? <ShieldCheck size={15} /> : <ShieldAlert size={15} />}
                  <span className="small mono">
                    AssertMintAllowed("{porReserveId}") →{" "}
                    <strong>{allowed ? "TRUE" : "FALSE"}</strong> ({reason})
                  </span>
                </div>
              </div>

              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                  <span className="small muted mono">Push Live Reserve Attestation CLI</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void copyText("PoR UpdateReservePacked CLI", porCli)}
                  >
                    <Copy size={12} /> Copy CLI
                  </button>
                </div>
                <pre className="code-block" style={{ margin: 0, fontSize: 11.5 }}>
                  {porCli}
                </pre>
                <div className="row-gap" style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onNavigateTab("por")}
                  >
                    Open Full PoR Monitor <ArrowRight size={12} />
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {/* 6. ASTRO SDK */}
      {productId === "astro-sdk" &&
        (() => {
          const endpointMap = {
            "pull-prices": { label: "GET /v1/prices (Pull Quorum)", url: `${aggBase}/v1/prices`, isJson: true },
            "bolt-health": { label: "GET /health (Bolt Gateway)", url: `${boltBase}/health`, isJson: true },
            "por-reserves": { label: "GET /v1/reserves (PoR Proofs)", url: `${porBase}/v1/reserves`, isJson: true },
            metrics: { label: "GET /metrics (Prometheus)", url: `${aggBase}/metrics`, isJson: false },
          };
          const chosen = endpointMap[sdkEndpoint];

          const runRequest = async () => {
            setSdkBusy(true);
            const t0 = performance.now();
            try {
              const resp = await fetch(chosen.url);
              const raw = await resp.text();
              const elapsed = Math.round(performance.now() - t0);
              let formatted = raw;
              if (chosen.isJson) {
                try {
                  formatted = JSON.stringify(JSON.parse(raw), null, 2);
                } catch {
                  formatted = raw;
                }
              }
              const lines = formatted.split("\n");
              const clipped =
                lines.length > 26
                  ? [...lines.slice(0, 26), `... (${lines.length - 26} more lines)`].join("\n")
                  : formatted;
              setSdkResult({ status: resp.status, latencyMs: elapsed, body: clipped });
            } catch (err) {
              const elapsed = Math.round(performance.now() - t0);
              setSdkResult({
                status: 0,
                latencyMs: elapsed,
                body: `Request failed: ${err instanceof Error ? err.message : String(err)}`,
              });
            } finally {
              setSdkBusy(false);
            }
          };

          return (
            <div className="playground-grid">
              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                  <div className="row-gap">
                    <Terminal size={15} color="var(--brand-light)" />
                    <strong>Live Edge API &amp; Telemetry Explorer</strong>
                  </div>
                  <RippleButton
                    variant="primary"
                    size="sm"
                    onClick={() => void runRequest()}
                    disabled={sdkBusy}
                  >
                    <Activity size={12} />
                    {sdkBusy ? "Calling..." : "Run Live Request"}
                  </RippleButton>
                </div>

                <div className="field" style={{ marginTop: 12 }}>
                  <label>Select AstroOracle Endpoint</label>
                  <select
                    className="select mono"
                    value={sdkEndpoint}
                    onChange={(e) => setSdkEndpoint(e.target.value as typeof sdkEndpoint)}
                  >
                    {Object.entries(endpointMap).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="stat-pill" style={{ marginTop: 12 }}>
                  <div className="stat-pill-label">Target URL</div>
                  <div className="stat-pill-val mono small" style={{ wordBreak: "break-all" }}>
                    {chosen.url}
                  </div>
                </div>

                <div className="row-gap" style={{ marginTop: 12, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void copyText("curl command", `curl -s "${chosen.url}"`)}
                  >
                    <Copy size={12} /> Copy curl
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onNavigateTab("developers")}
                  >
                    Open Full SDK &amp; Docs <ArrowRight size={12} />
                  </button>
                </div>
              </div>

              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                  <span className="small muted mono">Response Preview</span>
                  {sdkResult && (
                    <span
                      className={`badge mono ${
                        sdkResult.status >= 200 && sdkResult.status < 300 ? "badge-ok" : "badge-err"
                      }`}
                    >
                      HTTP {sdkResult.status || "ERR"} · {sdkResult.latencyMs}ms
                    </span>
                  )}
                </div>
                <pre className="code-block playground-json-pre" style={{ margin: 0 }}>
                  {sdkResult
                    ? sdkResult.body
                    : `// Click "Run Live Request" to query ${chosen.url} directly from your browser`}
                </pre>
              </div>
            </div>
          );
        })()}

      {/* 7. ASTRO ATOM (OEV) */}
      {productId === "astro-atom" &&
        (() => {
          const col = Math.max(100, Number(atomCollateralUsd) || 100000);
          const bonusPct = Math.max(0.5, Math.min(30, Number(atomBonusPct) || 8));
          const bidPct = Math.max(0, Math.min(100, Number(atomBidPct) || 75));
          const rebatePct = Math.max(0, Math.min(100, Number(atomRebatePct) || 70));

          const grossBonus = (col * bonusPct) / 100;
          const winningBid = (grossBonus * bidPct) / 100;
          const poolRebate = (winningBid * rebatePct) / 100;
          const oracleShare = winningBid - poolRebate;
          const searcherProfit = grossBonus - winningBid;

          const previewSnippet = `// Proposed Phase I OEV Execution Bundle\noevAuction.ExecuteWithOEVBid(\n  cross,\n  "gno.land/r/lending/vault",\n  "g1borrower...",\n  packedObs,\n  "${Math.round(winningBid * 1_000_000)}ugnot", // ${rebatePct}% ($${poolRebate.toFixed(0)}) -> Lender Pool\n)`;

          return (
            <div className="playground-grid">
              <div className="playground-panel">
                <div className="row-gap">
                  <Calculator size={15} color="var(--brand-light)" />
                  <strong>OEV Liquidation Rebate Simulator</strong>
                </div>
                <div className="grid-2" style={{ gap: 10, marginTop: 12 }}>
                  <div className="field">
                    <label>Liquidated Collateral ($)</label>
                    <input
                      className="input mono"
                      type="number"
                      value={atomCollateralUsd}
                      onChange={(e) => setAtomCollateralUsd(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Liquidation Bonus (%)</label>
                    <input
                      className="input mono"
                      type="number"
                      value={atomBonusPct}
                      onChange={(e) => setAtomBonusPct(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Searcher Bid (% of Bonus)</label>
                    <input
                      className="input mono"
                      type="number"
                      value={atomBidPct}
                      onChange={(e) => setAtomBidPct(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Protocol Rebate Split (%)</label>
                    <input
                      className="input mono"
                      type="number"
                      value={atomRebatePct}
                      onChange={(e) => setAtomRebatePct(e.target.value)}
                    />
                  </div>
                </div>
                <div className="stat-grid-2" style={{ marginTop: 12 }}>
                  <div className="stat-pill">
                    <div className="stat-pill-label">Lending Pool Rebate</div>
                    <div className="stat-pill-val mono" style={{ color: "var(--emerald)" }}>
                      +${poolRebate.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                    </div>
                    <div className="small muted mono">
                      Out of ${grossBonus.toLocaleString("en-US", { maximumFractionDigits: 0 })} gross OEV
                    </div>
                  </div>
                  <div className="stat-pill">
                    <div className="stat-pill-label">Searcher Net / Signer Fee</div>
                    <div className="stat-pill-val mono">
                      ${searcherProfit.toFixed(0)} / ${oracleShare.toFixed(0)}
                    </div>
                  </div>
                </div>
              </div>
              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                  <span className="small muted mono">Proposed ExecuteWithOEVBid Call</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void copyText("OEV snippet", previewSnippet)}
                  >
                    <Copy size={12} /> Copy
                  </button>
                </div>
                <pre className="code-block" style={{ margin: 0, fontSize: 11.5 }}>
                  {previewSnippet}
                </pre>
              </div>
            </div>
          );
        })()}

      {/* 8. ASTRO VRF */}
      {productId === "astro-vrf" &&
        (() => {
          const maxR = Math.max(2, Math.round(Number(vrfMaxRange) || 10000));
          const rarity =
            vrfRoll >= maxR * 0.95
              ? "LEGENDARY (Top 5%)"
              : vrfRoll >= maxR * 0.75
              ? "EPIC (Top 25%)"
              : vrfRoll >= maxR * 0.4
              ? "RARE"
              : "COMMON";

          const runVrfPreview = async () => {
            try {
              const payload = new TextEncoder().encode(
                `ASTRO_VRF_V1|${vrfReqId}|${vrfUserSeed}|block_hash_placeholder`
              );
              const digest = await crypto.subtle.digest("SHA-256", payload);
              const hex = Array.from(new Uint8Array(digest))
                .map((b) => b.toString(16).padStart(2, "0"))
                .join("");
              const roll = Number(BigInt("0x" + hex.slice(0, 12)) % BigInt(maxR));
              setVrfEntropy(hex);
              setVrfRoll(roll);
              onNotify("info", "Deterministic VRF Preview", `Roll ${roll} (${rarity})`);
            } catch (err) {
              onNotify("error", "WebCrypto Error", String(err));
            }
          };

          const gnoVrf = `reqID := vrf.RequestRandomness(cross, "${vrfUserSeed}", "FulfillLootRoll")\n// Previewed Roll: ${vrfRoll} / ${maxR - 1} (${rarity})`;

          return (
            <div className="playground-grid">
              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                  <div className="row-gap">
                    <Sparkles size={15} color="var(--brand-light)" />
                    <strong>Deterministic VRF Entropy Previewer</strong>
                  </div>
                  <RippleButton
                    variant="primary"
                    size="sm"
                    onClick={() => void runVrfPreview()}
                  >
                    Generate SHA-256 Roll
                  </RippleButton>
                </div>
                <div className="grid-3" style={{ gap: 10, marginTop: 12 }}>
                  <div className="field">
                    <label>requestID</label>
                    <input
                      className="input mono"
                      value={vrfReqId}
                      onChange={(e) => setVrfReqId(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>User Seed</label>
                    <input
                      className="input mono"
                      value={vrfUserSeed}
                      onChange={(e) => setVrfUserSeed(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Max Range</label>
                    <input
                      className="input mono"
                      type="number"
                      min={2}
                      value={vrfMaxRange}
                      onChange={(e) => setVrfMaxRange(e.target.value)}
                    />
                  </div>
                </div>
                <div className="stat-grid-2" style={{ marginTop: 12 }}>
                  <div className="stat-pill">
                    <div className="stat-pill-label">Unbiased Roll (0..{maxR - 1})</div>
                    <div className="stat-pill-val mono">
                      {vrfRoll} · {rarity}
                    </div>
                  </div>
                  <div className="stat-pill">
                    <div className="stat-pill-label">SHA-256 Digest</div>
                    <div className="stat-pill-val mono small">
                      {truncateMiddle(vrfEntropy, 12, 10)}
                    </div>
                  </div>
                </div>
              </div>
              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                  <span className="small muted mono">Proposed Consumer Call</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void copyText("VRF call", gnoVrf)}
                  >
                    <Copy size={12} /> Copy
                  </button>
                </div>
                <pre className="code-block" style={{ margin: 0, fontSize: 11.5 }}>
                  {gnoVrf}
                </pre>
              </div>
            </div>
          );
        })()}

      {/* 9. ASTRO AUTOMATION */}
      {productId === "astro-automation" &&
        (() => {
          const target = Number(autoTarget) || 0;
          const current = Number(autoCurrent) || 0;
          const triggered =
            autoMode === "limit"
              ? current <= target
              : autoMode === "compound"
              ? current >= target
              : current >= target;

          const condText =
            autoMode === "limit"
              ? `GNOT/USD ($${current}) <= Target ($${target})`
              : autoMode === "compound"
              ? `Pending Rewards ($${current}) >= Min Harvest ($${target})`
              : `Borrower LTV (${current}%) >= Auto-Repay (${target}%)`;

          const generatedCode = `func CheckUpkeep() (bool, string) {\n    // ${condText}\n    if ${autoMode === "limit" ? "priceScaled <= target" : "metric >= threshold"} {\n        return true, "${autoMode}_job_v1"\n    }\n    return false, ""\n}\n// Escrow Budget: ${autoGasGnot} GNOT · CheckUpkeep() == ${String(triggered)}`;

          return (
            <div className="playground-grid">
              <div className="playground-panel">
                <div className="row-gap">
                  <Cpu size={15} color="var(--brand-light)" />
                  <strong>Conditional Keeper Trigger Builder</strong>
                </div>
                <div className="grid-2" style={{ gap: 10, marginTop: 12 }}>
                  <div className="field">
                    <label>Keeper Automation Template</label>
                    <select
                      className="select"
                      value={autoMode}
                      onChange={(e) => {
                        const next = e.target.value as typeof autoMode;
                        setAutoMode(next);
                        if (next === "limit") {
                          setAutoTarget("0.036");
                          setAutoCurrent("0.035");
                        } else if (next === "compound") {
                          setAutoTarget("50");
                          setAutoCurrent("64");
                        } else {
                          setAutoTarget("68");
                          setAutoCurrent("71");
                        }
                      }}
                    >
                      <option value="limit">DEX Limit Buy Order</option>
                      <option value="compound">Vault Auto-Compound</option>
                      <option value="ltv">Lending Auto-Deleverage</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Pre-Paid Escrow (GNOT)</label>
                    <input
                      className="input mono"
                      value={autoGasGnot}
                      onChange={(e) => setAutoGasGnot(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Trigger Threshold</label>
                    <input
                      className="input mono"
                      value={autoTarget}
                      onChange={(e) => setAutoTarget(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Simulated Current Value</label>
                    <input
                      className="input mono"
                      value={autoCurrent}
                      onChange={(e) => setAutoCurrent(e.target.value)}
                    />
                  </div>
                </div>
                <div
                  className={`playground-verdict ${triggered ? "pass" : "fail"}`}
                  style={{ marginTop: 12 }}
                >
                  {triggered ? <CheckCircle2 size={15} /> : <ShieldAlert size={15} />}
                  <span className="small mono">
                    CheckUpkeep() →{" "}
                    <strong>{triggered ? "TRUE (Relayer dispatches PerformUpkeep)" : "FALSE (Zero gas spent)"}</strong>
                  </span>
                </div>
              </div>
              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                  <span className="small muted mono">Generated Keeper Predicate</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void copyText("Keeper code", generatedCode)}
                  >
                    <Copy size={12} /> Copy
                  </button>
                </div>
                <pre className="code-block" style={{ margin: 0, fontSize: 11.5 }}>
                  {generatedCode}
                </pre>
              </div>
            </div>
          );
        })()}

      {/* 10. ASTRO FUNCTIONS */}
      {productId === "astro-functions" &&
        (() => {
          const sampleOut =
            fnPreset === "fx"
              ? `{ "rates": { "USD": 1.0842 } } -> 108420000 (1e8)`
              : fnPreset === "tbill"
              ? `{ "data": { "nav_usd": 1.0425 } } -> 104250000 (1e8)`
              : `{ "contributor": { "merged_prs": 19 } } -> 19`;
          const reqSnippet = `reqID := functions.RequestHTTP(\n    cross,\n    "${fnUrl}",\n    "${fnJsonPath}",\n    "${fnQuorum}",\n    "FulfillWeb2Result",\n)\n// Consensus Output Preview: ${sampleOut}`;

          return (
            <div className="playground-grid">
              <div className="playground-panel">
                <div className="row-gap">
                  <Sparkles size={15} color="var(--brand-light)" />
                  <strong>Web2 HTTPS + JSONPath Attestation Builder</strong>
                </div>
                <div className="grid-2" style={{ gap: 10, marginTop: 12 }}>
                  <div className="field">
                    <label>Data Source Preset</label>
                    <select
                      className="select"
                      value={fnPreset}
                      onChange={(e) => {
                        const v = e.target.value as typeof fnPreset;
                        setFnPreset(v);
                        if (v === "fx") {
                          setFnUrl("https://api.frankfurter.app/latest?from=EUR&to=USD");
                          setFnJsonPath("$.rates.USD");
                        } else if (v === "tbill") {
                          setFnUrl("https://api.example.com/v1/treasury/tbill");
                          setFnJsonPath("$.data.nav_usd");
                        } else {
                          setFnUrl("https://api.github.com/repos/gnolang/gno/pulls?state=closed");
                          setFnJsonPath("$.contributor.merged_prs");
                        }
                      }}
                    >
                      <option value="fx">EUR/USD Macro FX Rate</option>
                      <option value="tbill">Tokenized T-Bill NAV API</option>
                      <option value="github">GitHub Grant Milestone</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Required Quorum Consensus</label>
                    <select
                      className="select mono"
                      value={fnQuorum}
                      onChange={(e) => setFnQuorum(e.target.value)}
                    >
                      <option value="3/3">3 / 3 Signers</option>
                      <option value="3/5">3 / 5 Signers</option>
                      <option value="5/7">5 / 7 Signers</option>
                    </select>
                  </div>
                </div>
                <div className="field" style={{ marginTop: 10 }}>
                  <label>HTTPS JSON Endpoint</label>
                  <input
                    className="input mono"
                    value={fnUrl}
                    onChange={(e) => setFnUrl(e.target.value)}
                  />
                </div>
                <div className="field" style={{ marginTop: 10 }}>
                  <label>JSONPath Extractor</label>
                  <input
                    className="input mono"
                    value={fnJsonPath}
                    onChange={(e) => setFnJsonPath(e.target.value)}
                  />
                </div>
              </div>

              <div className="playground-panel">
                <div className="row-gap" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                  <span className="small muted mono">Proposed RequestHTTP Snippet</span>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void copyText("Functions snippet", reqSnippet)}
                  >
                    <Copy size={12} /> Copy
                  </button>
                </div>
                <pre className="code-block" style={{ margin: 0, fontSize: 11.5 }}>
                  {reqSnippet}
                </pre>
              </div>
            </div>
          );
        })()}
    </SpotlightCard>
  );
}

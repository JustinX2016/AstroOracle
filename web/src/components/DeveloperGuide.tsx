import { useState } from "react";
import { Code2, Copy, ExternalLink, Layers, Package, Rocket, Terminal } from "lucide-react";
import { copyToClipboard } from "../lib/format";
import { qRender } from "../lib/gnoRpc";
import { AnimatedTabs } from "./animate-ui";
import type { NetworkConfig } from "../types/oracle";

interface DeveloperGuideProps {
  network: NetworkConfig;
  onNotify: (kind: "success" | "error" | "info", title: string, detail?: string) => void;
}

type CodeTab = "gnolang" | "sdk" | "deploy" | "push";

const LIVE_CONTRACTS = [
  {
    name: "oracle_v2 (Core Realm)",
    path: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2",
    height: "1,772,678",
    gas: "47,981,877",
  },
  {
    name: "bolt_v2 (Astro Bolt Perp Realm)",
    path: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2",
    height: "1,772,690",
    gas: "17,561,314",
  },
  {
    name: "por (Proof of Reserve Realm)",
    path: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por",
    height: "1,705,973",
    gas: "24,287,273",
  },
  {
    name: "registry (Signer Onboarding)",
    path: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry",
    height: "1,705,974",
    gas: "10,812,690",
  },
  {
    name: "demo_vault (Consumer Realm)",
    path: "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault",
    height: "1,687,291",
    gas: "7,488,686",
  },
  {
    name: "types (Codec & U128)",
    path: "gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/types",
    height: "1,687,276",
    gas: "11,318,598",
  },
  {
    name: "verifier (Ed25519 Quorum)",
    path: "gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/verifier",
    height: "1,687,288",
    gas: "11,586,317",
  },
  {
    name: "ringbuf (Bounded Storage + TWAP)",
    path: "gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/ringbuf",
    height: "1,687,289",
    gas: "7,050,567",
  },
];

export function DeveloperGuide({ network, onNotify }: DeveloperGuideProps) {
  const [codeTab, setCodeTab] = useState<CodeTab>("gnolang");
  const [namespace, setNamespace] = useState("g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x");
  const [keyName, setKeyName] = useState("astro_onyx");
  const [renderPath, setRenderPath] = useState("");
  const [renderOutput, setRenderOutput] = useState<string>("");
  const [renderErr, setRenderErr] = useState<string>("");
  const [loadingRender, setLoadingRender] = useState(false);

  const consumerSnippet = `package my_protocol

import (
    "gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/types"
    "${network.oracleRealm}"
)

func BorrowWithPull(cur realm, feedID, packedObs string) types.PriceData {
    // 1. Atomically verify M-of-N Ed25519 signatures if Pull payload provided
    if packedObs != "" {
        oracle.UpdatePricePacked(cross, feedID, packedObs)
    }
    // 2. Enforce active status & freshness bound (e.g. 60 seconds)
    pd, err := oracle.GetPriceStrict(feedID, 60)
    if err != nil {
        panic(err)
    }
    return pd
}`;

  const deploySnippet = `# Deploy all 5 packages/realms + bootstrap 3 signers & 5 USD feeds on Onyx
powershell -ExecutionPolicy Bypass -File .\\scripts\\deploy-onyx.ps1 \`
  -Namespace "${namespace}" \`
  -KeyName "${keyName}" \`
  -Bootstrap`;

  const pushSnippet = `# Fetch live CEX medians (Binance, Coinbase, Kraken, OKX, Bybit, KuCoin)
# and push 3 M-of-N signed batch rounds + demo_vault atomic pull test:
cd offchain
go run ./cmd/astro-push \`
  -chain-id ${network.chainId} \`
  -realm ${network.oracleRealm} \`
  -vault ${network.vaultRealm} \`
  -remote ${network.rpcUrl} \`
  -rounds 3 -eval-vault=true`;

  const sdkAggregatorUrl = network.aggregatorUrl.startsWith("/")
    ? `${typeof window !== "undefined" ? window.location.origin : "https://astro-oracle-six.vercel.app"}${network.aggregatorUrl}`
    : network.aggregatorUrl;

  const sdkSnippet = `import { AstroOracleClient } from "@astrooracle/sdk";

const oracle = AstroOracleClient.forOnyx({
  aggregatorUrl: "${sdkAggregatorUrl}",
});

// 1-line atomic Pull + DeFi call via Adena Wallet
const { txHash } = await oracle.executeWithPullViaAdena({
  caller: "g1youraddress...",
  pkgPath: "${network.vaultRealm}",
  func: "EvaluatePositionWithPull",
  args: ["GNOT/USD", "10000000000", "6", "18000000000", "300"],
  feedID: "GNOT/USD",
});`;

  const activeCode =
    codeTab === "gnolang"
      ? consumerSnippet
      : codeTab === "sdk"
      ? sdkSnippet
      : codeTab === "deploy"
      ? deploySnippet
      : pushSnippet;

  const fetchRender = async (argPath: string) => {
    setLoadingRender(true);
    setRenderErr("");
    try {
      const txt = await qRender(network, network.oracleRealm, argPath);
      setRenderOutput(txt);
    } catch (err) {
      setRenderOutput("");
      setRenderErr(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingRender(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="hero-bar" style={{ marginBottom: 0 }}>
        <div>
          <div className="hero-eyebrow">Live Contracts &amp; SDK Reference</div>
          <h1 className="hero-title">Developers &amp; Onyx Registry</h1>
          <div className="hero-sub">
            Import verified packages directly on `onyx-1` or inspect live `Render()` Markdown output over ABCI.
          </div>
        </div>
        <div className="row-gap">
          {network.faucetUrl && (
            <a href={network.faucetUrl} target="_blank" rel="noreferrer" className="btn btn-sm">
              Onyx Faucet <ExternalLink size={12} />
            </a>
          )}
          {network.gnowebUrl && (
            <a
              href={`${network.gnowebUrl}/${network.oracleRealm.replace("gno.land/", "")}`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-sm btn-primary"
            >
              Open in GnoWeb <ExternalLink size={12} />
            </a>
          )}
        </div>
      </div>

      {/* Deployed Contracts Table */}
      <div className="card" style={{ padding: "18px 0 8px" }}>
        <div className="card-header" style={{ padding: "0 20px" }}>
          <div className="card-title">
            <Layers size={16} color="var(--cyan)" />
            Verified Onyx Testnet (`onyx-1`) Deployments
          </div>
          <span className="badge badge-ok mono">5 / 5 Live</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Module</th>
                <th>Import / Realm Path</th>
                <th>Deploy Height</th>
                <th>Deploy Gas</th>
                <th style={{ textAlign: "right" }}>Copy</th>
              </tr>
            </thead>
            <tbody>
              {LIVE_CONTRACTS.map((c) => (
                <tr key={c.path}>
                  <td style={{ fontWeight: 600 }}>{c.name}</td>
                  <td className="mono small" style={{ color: "var(--brand-light)" }}>
                    {c.path}
                  </td>
                  <td className="mono">#{c.height}</td>
                  <td className="mono muted">{c.gas}</td>
                  <td style={{ textAlign: "right" }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={async () => {
                        const ok = await copyToClipboard(c.path);
                        onNotify(ok ? "info" : "error", ok ? "Copied package path" : "Copy failed");
                      }}
                    >
                      <Copy size={12} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Split: Code Reference + Live Render Inspector */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <Code2 size={16} color="var(--indigo)" />
              Integration Reference
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={async () => {
                const ok = await copyToClipboard(activeCode);
                onNotify(ok ? "info" : "error", ok ? "Copied snippet" : "Copy failed");
              }}
            >
              <Copy size={12} /> Copy
            </button>
          </div>

          <div style={{ marginBottom: 12 }}>
            <AnimatedTabs
              value={codeTab}
              onChange={setCodeTab}
              layoutId="dev-code-glider"
              variant="segmented"
              items={[
                { id: "gnolang" as CodeTab, label: "Gnolang", icon: <Code2 size={13} /> },
                { id: "sdk" as CodeTab, label: "TS Pull-SDK", icon: <Package size={13} /> },
                { id: "deploy" as CodeTab, label: "Deploy", icon: <Rocket size={13} /> },
                { id: "push" as CodeTab, label: "Live Pusher", icon: <Terminal size={13} /> },
              ]}
            />
          </div>

          {codeTab === "deploy" && (
            <div className="grid-2" style={{ gap: 10 }}>
              <div className="field">
                <label>Namespace (`g1...`)</label>
                <input
                  className="input mono"
                  value={namespace}
                  onChange={(e) => setNamespace(e.target.value)}
                />
              </div>
              <div className="field">
                <label>`gnokey` Name</label>
                <input
                  className="input mono"
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className="codebox">{activeCode}</div>
        </div>

        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <Terminal size={16} color="var(--emerald)" />
              Live `vm/qrender` Explorer
            </div>
            <div className="row-gap">
              {["", "signers", "feed/GNOT/USD", "feed/BTC/USD"].map((p) => (
                <button
                  key={p || "root"}
                  type="button"
                  className="btn btn-sm mono"
                  onClick={() => {
                    setRenderPath(p);
                    void fetchRender(p);
                  }}
                >
                  :{p || "root"}
                </button>
              ))}
            </div>
          </div>

          <div className="row-gap" style={{ marginBottom: 12 }}>
            <input
              className="input mono"
              style={{ flex: 1 }}
              placeholder="Render path e.g. feed/GNOT/USD"
              value={renderPath}
              onChange={(e) => setRenderPath(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={loadingRender}
              onClick={() => void fetchRender(renderPath)}
            >
              {loadingRender ? "Querying..." : "Query Render()"}
            </button>
          </div>

          {renderErr && (
            <div className="alert-banner alert-banner-err small mono">{renderErr}</div>
          )}

          <div className="codebox" style={{ minHeight: 195 }}>
            {renderOutput || "Click `:root`, `:signers`, or `:feed/GNOT/USD` to query live Markdown rendered directly by GnoVM."}
          </div>
        </div>
      </div>
    </div>
  );
}

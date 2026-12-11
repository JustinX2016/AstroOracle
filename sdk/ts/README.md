# `@astrooracle/sdk` (v0.2.0)

Zero-dependency TypeScript client SDK for **AstroOracle v2** on **Gno.land** (`onyx-1` and local devnet). Supports Pull-Oracle atomic execution, **Astro Bolt v2** commit-reveal & WebSocket/SSE streams, client-side Ed25519 signature verification, zero-gas `vm/qeval` queries, multi-message Adena Wallet batching, and exact `BigInt` fixed-point math.

---

## Installation & Workspace Usage

> **Note:** `@astrooracle/sdk` is currently distributed from this repository and is not yet published to the public npm registry.

Build locally inside `sdk/ts`:

```bash
cd sdk/ts
npm install
npm test
```

Link or install from a sibling project (e.g. **AstroDex Perps**):

```json
{
  "dependencies": {
    "@astrooracle/sdk": "file:../AstroOracle/sdk/ts"
  }
}
```

### Runtime Support (Node 18.17+ vs Browser)

- **HTTP JSON & ABCI `vm/qeval` / `vm/qrender`:** Uses native global `fetch` and `crypto.subtle` (`Ed25519` WebCrypto supported in Node >= 18.17 and modern Chromium/Firefox/Safari).
- **Bolt WebSocket (`subscribeBoltStream` with `ws://` / `wss://`):** Works out of the box in browsers and Node 22+ (`globalThis.WebSocket`), or Node 18/20 with `globalThis.WebSocket` polyfilled.
- **Bolt SSE (`subscribeBoltStream` with `http(s)://`):** Works natively in browsers via `EventSource` (or with an `EventSource` polyfill in Node).
- **Adena Wallet Helpers (`execute*ViaAdena`):** Designed for browser dApps with `window.adena` (or inject an `AdenaProvider` mock/adapter in tests).

---

## Onyx Testnet Preset (`onyx-1`)

`AstroOracleClient.forOnyx()` preconfigures the live **v2** deployment and `https://www.astroteam.site` API routes:

| Field | Default Value |
| :--- | :--- |
| `chainId` | `onyx-1` |
| `rpcUrl` | `https://rpc.onyx.testnets.gno.land:443` |
| `oracleRealm` | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2` |
| `boltRealm` | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2` |
| `vaultRealm` | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault` |
| `porRealm` | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por` |
| `registryRealm` | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry` |
| `aggregatorUrl` | `https://www.astroteam.site/api/pull` |
| `boltUrl` | `https://www.astroteam.site/api/bolt` |
| `porUrl` | `https://www.astroteam.site/api/por` |

*(Note: `demo_vault_v2` is authored and tested in `gno/r/astrooracle/demo_vault_v2`, awaiting Onyx RPC availability for live activation.)*

Configure RPC failover and HTTP retry policy at construction time:

```ts
import { AstroOracleClient } from "@astrooracle/sdk";

const oracle = AstroOracleClient.forOnyx({
  rpcUrl: "https://www.astroteam.site/api/pull/v1/rpc",
  rpcUrls: ["https://rpc.onyx.testnets.gno.land:443"],
  maxRetries: 2,      // retries network errors, 429, and 5xx on read queries
  retryDelayMs: 150,  // exponential backoff base
  requestTimeoutMs: 8000,
});
```

---

## Core API Reference

### Pull-Oracle & State Queries

| Method | Description |
| :--- | :--- |
| `fetchPullBundle(feedID, { fresh?, maxAgeSec?, minSigners? })` | Fetch & validate one M-of-N signed price bundle (`?fresh=1` bypasses edge cache, subject to 3s per-IP cooldown). |
| `fetchAllPullBundles({ fresh?, filterValid?, maxAgeSec? })` | Fetch all active feed bundles. |
| `AstroOracleClient.packBatchPayload(bundles)` | Serialize multiple bundles into newline-delimited `feedID\|packedObs` format for `UpdatePricesBatchPacked`. |
| `getOnChainState()` | Read full `oracle_v2` state (`ExportStateJSON()`), including `max_deviation_ceiling_bps`, `deviation_step_bps_per_hour`, and `effective_max_deviation_bps`. |
| `getFeedHistory(feedID, limit?)` | Read ring-buffer historical rounds (`ExportFeedHistoryJSON`). |
| `verifyPricePackedOnChain(feedID, packedObs)` | Zero-gas `vm/qeval` call to `oracle_v2.VerifyPricePacked`. Returns `{ ok, price, priceBigInt, signerCount, ... }`. |
| `getPriceNormalized(feedID, maxAgeSec, targetDecimals)` | Zero-gas `vm/qeval` call to `oracle_v2.GetPriceNormalized` (e.g., scale 8-decimal feeds to 6 decimals for `aUSDC`). |
| `getTWAPStrict(feedID, windowSec, maxAgeSec?, minSamples?)` | Zero-gas `vm/qeval` call to `oracle_v2.GetTWAPStrict`. |

### Astro Bolt v2 (Streams + 2-Phase Commit-Reveal)

| Method | Description |
| :--- | :--- |
| `getBoltState()` | Read `bolt_v2.ExportBoltJSON()` (auto-normalizes `v2` `active_orders` + `recent_orders` into `.orders`, with `v1` fallback). |
| `fetchBoltTick(feedID, { fresh? })` | Fetch latest high-frequency signed `BoltTickFrame`. |
| `fetchBoltTickAfter(feedID, afterTs, { maxTs? })` | Fetch earliest cached `BoltTickFrame` strictly with `timestamp > afterTs` (required by `bolt_v2.SettleOrder` causality check). |
| `fetchAllBoltTicks({ fresh? })` | Fetch latest ticks across all active feeds. |
| `subscribeBoltStream(feeds, onTick, opts?)` | Subscribe via WebSocket (`ws://`/`wss://`, auto-reconnect exponential backoff, `{ ticks: [...] }` batch unwrapping, optional `heartbeatTimeoutMs`, `onOpen`/`onClose`) or SSE (`http(s)://`). |
| `buildBoltV2CommitMessage(params)` | Build `bolt_v2.CommitOrder(feedID, side, sizeUSD, leverageBps, acceptablePrice)`. |
| `buildBoltV2SettleMessage(params)` | Build `bolt_v2.SettleOrder(orderID, packedObservations)` (parallel same-block safe). |
| `buildBoltCancelMessage(params)` | Build `bolt_v2.CancelExpiredOrder(orderID)` (callable only after `max_settle_window_sec`). |

*(Legacy v1 helpers `buildBoltCommitMessage` and `buildBoltSettleMessage` remain exported with `@deprecated` annotations.)*

### Governance, Proof of Reserve & Adena Execution

| Method | Description |
| :--- | :--- |
| `executeWithPullViaAdena(params)` | Fetch a fresh Pull bundle and submit an atomic consumer `/vm.m_call` via Adena. |
| `executeMessagesViaAdena({ messages, gasFee?, gasWanted?, memo?, strictNetwork? })` | Sign & broadcast multiple `/vm.m_call` messages in a single Adena Wallet popup (e.g., `Approve` + `CommitOrder`). |
| `executePullViaAdena(feedID, opts?)` | Submit standalone `oracle_v2.UpdatePricePacked` via Adena. |
| `buildCallMessage({ caller, pkgPath, func, args, send? })` | Construct any `/vm.m_call` message with validated Gno `send` coins (`"100000ugnot"`). |
| `buildRegisterFeedV2Message(params)` | Admin builder for `oracle_v2.RegisterFeed` (10 args, enforces ceiling <= 5000 bps and positive spread). |
| `buildUpdateFeedConfigV2Message(params)` | Admin builder for `oracle_v2.UpdateFeedConfig` (8 args). |
| `buildForceSyncMessage(params)` | Admin builder for `oracle_v2.ForceSyncPricePacked` downtime recovery. |
| `fetchAllReserveProofs()` / `fetchReserveProof(id)` / `getPoRState()` | Query PoR attestations and `por.ExportPoRJSON()`. |
| `buildPoRUpdateMessage(params)` / `buildSignerApplyMessage(params)` / `getRegistryState()` | Build PoR/Registry transactions and read validator applications. |
| `buildGnokeyCommand(params)` | Generate copy-ready `gnokey maketx call` CLI strings. |

---

## Examples

### 1. Atomic Pull-Oracle Consumer Call (Adena Wallet)

```ts
import { AstroOracleClient } from "@astrooracle/sdk";

const oracle = AstroOracleClient.forOnyx();

const { txHash, bundle } = await oracle.executeWithPullViaAdena({
  caller: "g1youraddress...",
  pkgPath: oracle.config.vaultRealm!,
  func: "EvaluatePositionWithPull",
  args: ["GNOT/USD", "10000000000", "6", "18000000000", "300"],
  feedID: "GNOT/USD",
  pullOptions: { fresh: true, maxAgeSec: 60 },
});
```

### 2. Astro Bolt v2 Perps: Directional Slippage + Atomic Multi-Message + Causal Settle

```ts
import {
  AstroOracleClient,
  computeAcceptablePriceBigInt,
  parseFixedBigInt,
} from "@astrooracle/sdk";

const astro = AstroOracleClient.forOnyx();

// 1. Get latest mark price tick & compute 50 bps directional limit
const tick = await astro.fetchBoltTick("BTC/USD", { fresh: true });
const acceptablePrice = computeAcceptablePriceBigInt(tick.mark_price, "LONG", 50);

// 2. Bundle GRC20 Approve + CommitOrder into 1 Adena signature popup
const approveMsg = astro.buildCallMessage({
  caller: "g1trader...",
  pkgPath: "gno.land/r/yourorg/ausdc",
  func: "Approve",
  args: ["g1perps_vault_addr...", "1000000000"],
});
const commitMsg = astro.buildBoltV2CommitMessage({
  caller: "g1trader...",
  feedID: "BTC/USD",
  side: "LONG",
  sizeUSD: parseFixedBigInt("1000", 8),
  leverageBps: 100_000, // 10x
  acceptablePrice,
  send: "100000ugnot", // optional execution/storage coin
});
await astro.executeMessagesViaAdena({
  messages: [approveMsg, commitMsg],
  memo: "Approve aUSDC + CommitOrder",
});

// 3. After block >= N+1, fetch earliest causal tick strictly after commitTime and settle
const causalTick = await astro.fetchBoltTickAfter("BTC/USD", commitTime);
const settleMsg = astro.buildBoltV2SettleMessage({
  caller: "g1keeper...",
  orderID,
  packedObservations: causalTick.packed_observations,
});
```

### 3. Client-Side Ed25519 Verification & 0-Gas On-Chain Verification

```ts
import { AstroOracleClient } from "@astrooracle/sdk";

const astro = AstroOracleClient.forOnyx();
const bundle = await astro.fetchPullBundle("BTC/USD");

// Local WebCrypto verification (verifies ASTRO_ORACLE_V1 domain payload, deduplicates signers)
const verified = await astro.verifyBundle(bundle, {
  expectedFeedId: "BTC/USD",
  minSigners: 3,
});

// Optional 0-gas GnoVM simulation against live oracle_v2 state
const qevalRes = await astro.verifyPricePackedOnChain("BTC/USD", bundle.packed_observations);
if (!qevalRes.ok) {
  throw new Error(qevalRes.error);
}
```

### 4. Fixed-Point `BigInt` Helpers

All financial math helpers avoid IEEE-754 precision loss above `Number.MAX_SAFE_INTEGER`:

- `formatFixedBigInt(value, decimals = 8)`
- `parseFixedBigInt(input, decimals = 8)`
- `scaleFixedBigInt(value, fromDecimals, toDecimals)`
- `mulDivBigInt(a, b, d)`
- `deviationBpsBigInt(oldPrice, newPrice)`
- `computeAcceptablePriceBigInt(markPrice, side, slippageBps)`

---

## Error Reference & `v1 -> v2` Migration

- **Client-side validation errors:** Throws `Error` on quorum failure, stale bundle, tampered/duplicate/unauthorized Ed25519 signer, invalid coin string (`validateSendCoins`), or `RangeError` on fixed-point overflow / out-of-range feed config bounds (`> 5000` bps ceiling).
- **On-chain `oracle_v2` / `bolt_v2` errors:** Surfacing from `vm/qeval` or tx broadcast includes `ErrReplayTimestamp` (note: `oracle_v2.VerifyAndUpdateIfNewer` safely bypasses replay for concurrent same-block consumers), `ErrCircuitBreaker`, `ErrStalePrice`, `ErrInsufficientSamples`, `ErrInvalidMaxSpread`, and `bolt_v2` free-option cancel locks (`cannot cancel before settlement window expires`).
- See [../../docs/MIGRATION_V1_TO_V2.md](../../docs/MIGRATION_V1_TO_V2.md) and [../../docs/API_REFERENCE.md](../../docs/API_REFERENCE.md) for complete migration and endpoint specifications.

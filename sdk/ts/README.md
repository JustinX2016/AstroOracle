# `@astrooracle/sdk` (v0.4.0)

Zero-dependency TypeScript client SDK for **AstroOracle `v3` & `v2`** on **Gno.land Mainnet (`gnoland-1`)** and **Onyx Testnet (`onyx-1`)**. Supports **v3 Single-Verification Merkle Batches** (`oracle_v3`, `committee`, `fee_escrow`), **Pull-Oracle** atomic execution (`oracle_v2`), **Astro Bolt v2** commit-reveal & WebSocket/SSE streams, **Proof of Reserve (`por_v2`)**, **Astro VRF**, **Astro Functions**, client-side Ed25519 verification, zero-gas `vm/qeval` queries, multi-message Adena Wallet batching, and exact `BigInt` fixed-point math.

---

## Installation & Workspace Usage

> **Note:** `@astrooracle/sdk` is distributed directly from this repository and is not yet published to the public npm registry.

Build and run tests locally inside `sdk/ts`:

```bash
cd sdk/ts
npm install
npm test
```

Link from a sibling Gno.land dApp project (e.g. **AstroDex Perps**):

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

## Network Presets (`gnoland-1` & `onyx-1`)

### Gno.land Mainnet Preset (`AstroOracleClient.forMainnet()`)

Preconfigures all live **Mainnet (`nym-astro000`)** packages/realms (`16/16` active on `gnoland-1`):

| Field | Default Value (`MAINNET_PRESET`) |
| :--- | :--- |
| `chainId` | `gnoland-1` |
| `rpcUrl` | `https://rpc.gno.land:443` |
| `oracleV3Realm` | `gno.land/r/nym-astro000/astrooracle/oracle_v3` |
| `oracleRealm` | `gno.land/r/nym-astro000/astrooracle/oracle_v2` |
| `committeeRealm` | `gno.land/r/nym-astro000/astrooracle/committee` |
| `feeEscrowRealm` | `gno.land/r/nym-astro000/astrooracle/fee_escrow` |
| `boltRealm` | `gno.land/r/nym-astro000/astrooracle/bolt_v2` |
| `vaultRealm` | `gno.land/r/nym-astro000/astrooracle/demo_vault_v2` |
| `porRealm` | `gno.land/r/nym-astro000/astrooracle/por_v2` |
| `registryRealm` | `gno.land/r/nym-astro000/astrooracle/registry_v2` |
| `vrfRealm` | `gno.land/r/nym-astro000/astrooracle/vrf` |
| `functionsRealm` | `gno.land/r/nym-astro000/astrooracle/functions` |
| `aggregatorUrl` / `boltUrl` | `https://www.astroteam.site/api/pull` / `https://www.astroteam.site/api/bolt` *(override to `/api/mainnet/pull` and `/api/mainnet/bolt` for live Go `gnoland-1` feeds)* |
| `porUrl` / `vrfUrl` / `functionsUrl` | `https://www.astroteam.site/api/{por,vrf,functions}` |

### Onyx Testnet Preset (`AstroOracleClient.forOnyx()`)

Preconfigures `onyx-1` (`gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/*`) against `https://rpc.onyx.testnets.gno.land:443`.

Configure Mainnet Go endpoints, RPC failover, and HTTP retry policy at construction time:

```ts
import { AstroOracleClient } from "@astrooracle/sdk";

const oracle = AstroOracleClient.forMainnet({
  aggregatorUrl: "https://www.astroteam.site/api/mainnet/pull",
  boltUrl: "https://www.astroteam.site/api/mainnet/bolt",
  rpcUrls: ["https://rpc.gno.land:443"],
  maxRetries: 2,      // retries network errors, 429, and 5xx on read queries
  retryDelayMs: 150,  // exponential backoff base
  requestTimeoutMs: 8000,
});
```

---

## Core API Reference

### Oracle v3 (Merkle Batch, Committee & Fee Escrow)

| Method | Description |
| :--- | :--- |
| `fetchV3Batch()` | Fetch the latest quorum-signed Merkle batch envelope (`GET /v3/batch`). |
| `fetchV3Pull(feedIdOrName)` | Fetch a compact single-feed Merkle inclusion proof (`GET /v3/pull/{feedIdOrName}`). |
| `getV3OracleState()` | Query `oracle_v3.ExportStateJSON()` (0-gas `vm/qeval`). |
| `getV3CommitteeState()` | Query `committee.ExportCommitteeJSON()` (epoch, slots, threshold). |
| `getV3EscrowState()` / `getV3Subscription(addr)` / `getV3ValidatorReward(addr)` | Query `fee_escrow` balances and validator rewards. |
| `buildUpdateBatchV3Message({ caller, batchBase64, send? })` | Build `/vm.m_call` for `oracle_v3.UpdateBatchBase64`. |
| `buildVerifyAndUpdatePullV3Message({ caller, pullBase64, minTimestamp?, maxAgeSec?, send? })` | Build `/vm.m_call` for `oracle_v3.VerifyAndUpdatePullBase64` (`O(log F)` verification). |
| `buildDepositSubscriptionMessage` / `buildWithdrawSubscriptionMessage` / `buildClaimValidatorRewardsMessage` | Manage sponsor `ugnot` escrow deposits and validator fee claims. |

### Pull-Oracle v2 & On-Chain State Queries

| Method | Description |
| :--- | :--- |
| `fetchPullBundle(feedID, { fresh?, maxAgeSec?, minSigners? })` | Fetch & validate an M-of-N signed price bundle (`?fresh=1` bypasses short cache). |
| `fetchAllPullBundles({ fresh?, filterValid?, maxAgeSec? })` | Fetch all active feed bundles. |
| `AstroOracleClient.packBatchPayload(bundles)` | Serialize multiple bundles into `feedID\|packedObs` lines for `UpdatePricesBatchPacked`. |
| `getOnChainState()` | Read full `oracle_v2` state (`ExportStateJSON()`), including `max_deviation_ceiling_bps`, `deviation_step_bps_per_hour`, and `effective_max_deviation_bps`. |
| `getFeedHistory(feedID, limit?)` | Read bounded ring-buffer rounds (`ExportFeedHistoryJSON`). |
| `verifyPricePackedOnChain(feedID, packedObs)` | Zero-gas `vm/qeval` call to `oracle_v2.VerifyPricePacked`. |
| `getPriceNormalized(feedID, maxAgeSec, targetDecimals)` | Zero-gas `vm/qeval` call to `oracle_v2.GetPriceNormalized` (e.g. 8 -> 6 decimals). |
| `getTWAPStrict(feedID, windowSec, maxAgeSec?, minSamples?)` | Zero-gas `vm/qeval` call to `oracle_v2.GetTWAPStrict`. |

### Astro Bolt v2 (Streams + 2-Phase Commit-Reveal)

| Method | Description |
| :--- | :--- |
| `getBoltState()` | Read `bolt_v2.ExportBoltJSON()` (normalizes `v2` `active_orders` + `recent_orders` into `.orders`). |
| `fetchBoltTick(feedID, { fresh? })` | Fetch latest high-frequency signed `BoltTickFrame`. |
| `fetchBoltTickAfter(feedID, afterTs, { maxTs? })` | Fetch earliest cached `BoltTickFrame` strictly matching `timestamp > afterTs`. |
| `fetchAllBoltTicks({ fresh? })` | Fetch latest ticks across all active feeds. |
| `subscribeBoltStream(feeds, onTick, opts?)` | Subscribe via WebSocket (`ws://`/`wss://`, exponential auto-reconnect, batch unwrapping, `heartbeatTimeoutMs`) or SSE (`http(s)://`). |
| `buildBoltV2CommitMessage(params)` | Build `bolt_v2.CommitOrder(feedID, side, sizeUSD, leverageBps, acceptablePrice)`. |
| `buildBoltV2SettleMessage(params)` | Build `bolt_v2.SettleOrder(orderID, packedObservations)` (parallel same-block safe). |
| `buildBoltCancelMessage(params)` | Build `bolt_v2.CancelExpiredOrder(orderID)` (callable only after `max_settle_window_sec`). |

*(Legacy v1 helpers `buildBoltCommitMessage` and `buildBoltSettleMessage` remain exported with `@deprecated` annotations.)*

### Governance, Proof of Reserve, VRF, Functions & Adena Execution

| Method | Description |
| :--- | :--- |
| `executeWithPullViaAdena(params)` | Fetch a fresh Pull bundle and submit an atomic consumer `/vm.m_call` via Adena. |
| `executeMessagesViaAdena({ messages, gasFee?, gasWanted?, memo?, strictNetwork? })` | Sign & broadcast multiple `/vm.m_call` messages in one Adena Wallet popup. |
| `executePullViaAdena(feedID, opts?)` | Submit standalone `oracle_v2.UpdatePricePacked` via Adena. |
| `buildCallMessage({ caller, pkgPath, func, args, send? })` | Construct any `/vm.m_call` message with validated Gno `send` coins (`"100000ugnot"`). |
| `buildRegisterFeedV2Message` / `buildUpdateFeedConfigV2Message` / `buildForceSyncMessage` | Admin governance builders for `oracle_v2`. |
| `fetchAllReserveProofs()` / `fetchReserveProof(id)` / `getPoRState()` / `buildPoRUpdateMessage(params)` | Query PoR reserves and build `por_v2` custody attestations. |
| `buildSignerApplyMessage(params)` / `buildSignerWithdrawMessage(params)` / `buildSignerReviewMessage(params)` / `getRegistryState()` | Validator applications on `registry_v2`. |
| `proveVrf(params)` / `verifyVrfProof(payload)` / `getVrfState()` / `getVrfRequest(id)` / `buildVrfRequestMessage` / `buildVrfFulfillMessage` | Verifiable Randomness proofs and `vrf` realm calls. |
| `fetchFunctionsPresets()` / `executeFunction(params)` / `getFunctionsState()` / `getFunctionResult(id)` / `buildFunctionSendMessage` / `buildFunctionFulfillMessage` | SSRF-guarded HTTPS compute requests and `functions` realm settlement. |
| `buildGnokeyCommand(params)` | Generate copy-ready `gnokey maketx call` CLI strings. |

---

## Examples

### 1. Atomic Mainnet Pull-Oracle Consumer Call (Adena Wallet)

```ts
import { AstroOracleClient } from "@astrooracle/sdk";

const oracle = AstroOracleClient.forMainnet({
  aggregatorUrl: "https://www.astroteam.site/api/mainnet/pull",
});

const { txHash, bundle } = await oracle.executeWithPullViaAdena({
  caller: "g1youraddress...",
  pkgPath: oracle.config.vaultRealm!,
  func: "EvaluatePositionWithPull",
  args: ["GNOT/USD", "10000000000", "6", "18000000000", "300"],
  feedID: "GNOT/USD",
  pullOptions: { fresh: true, maxAgeSec: 60 },
});
```

### 2. Mainnet `oracle_v3` Merkle Batch & Single-Feed Pull

```ts
const v3Pull = await oracle.fetchV3Pull("BTC/USD");
const pullMsg = oracle.buildVerifyAndUpdatePullV3Message({
  caller: "g1youraddress...",
  pullBase64: v3Pull.pull_base64,
  maxAgeSec: 60,
});
await oracle.executeMessagesViaAdena({ messages: [pullMsg] });
```

### 3. Astro Bolt v2 Perps: Directional Slippage + Atomic Multi-Message + Causal Settle

```ts
import {
  AstroOracleClient,
  computeAcceptablePriceBigInt,
  parseFixedBigInt,
} from "@astrooracle/sdk";

const astro = AstroOracleClient.forMainnet({
  aggregatorUrl: "https://www.astroteam.site/api/mainnet/pull",
  boltUrl: "https://www.astroteam.site/api/mainnet/bolt",
});

// 1. Fetch latest mark price tick & compute 50 bps directional limit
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
  send: "100000ugnot",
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

### 4. Fixed-Point `BigInt` Helpers

All financial math helpers avoid IEEE-754 precision loss above `Number.MAX_SAFE_INTEGER`:

- `formatFixedBigInt(value, decimals = 8)`
- `parseFixedBigInt(input, decimals = 8)`
- `scaleFixedBigInt(value, fromDecimals, toDecimals)`
- `mulDivBigInt(a, b, d)`
- `deviationBpsBigInt(oldPrice, newPrice)`
- `computeAcceptablePriceBigInt(markPrice, side, slippageBps)`

---

## Error Reference & Related Documentation

- **Client-side validation errors:** Throws `Error` on quorum failure, stale bundle, tampered/duplicate/unauthorized Ed25519 signer, invalid coin string (`validateSendCoins`), or `RangeError` on fixed-point overflow / out-of-range feed config bounds (`> 5000` bps ceiling).
- **On-chain `oracle_v3` / `oracle_v2` / `bolt_v2` errors:** Includes `ErrReplayTimestamp` (`oracle_v2.VerifyAndUpdateIfNewer` safely bypasses replay for concurrent same-block consumers), `ErrCircuitBreaker`, `ErrStalePrice`, `ErrInsufficientSamples`, `ErrInvalidMaxSpread`, and `bolt_v2` cancel locks (`cannot cancel before settlement window expires`).
- See [../../docs/MAINNET_DEPLOYMENT.md](../../docs/MAINNET_DEPLOYMENT.md), [../../docs/MIGRATION_V1_TO_V2.md](../../docs/MIGRATION_V1_TO_V2.md), and [../../docs/API_REFERENCE.md](../../docs/API_REFERENCE.md).

# AstroOracle Migration Guide: `v1` -> `v2`

This guide documents all breaking ABI, JSON telemetry, domain-separation signing, SDK, and operational changes between **AstroOracle `v1`** (`oracle`, `bolt`, `demo_vault`) and **AstroOracle `v2`** (`oracle_v2`, `bolt_v2`, `demo_vault_v2`).

---

## 1. Domain-Separation Signing Cutover (`ASTRO_ORACLE_V1`)

Because canonical digests commit to `realmPath`:

```text
SHA256("ASTRO_ORACLE_V1" || len+chainID || len+realmPath || len+feedID || price || decimals || timestamp)
```

a signature created for `.../astrooracle/oracle` is **cryptographically invalid** on `.../astrooracle/oracle_v2`!

**Atomic Cutover Checklist:**
1. Deploy & enable `types_v2`, `ringbuf_v2`, `verifier_v2`, `oracle_v2`, `bolt_v2` sequentially on `onyx-1`.
2. Update `oracleRealm` / `ASTRO_REALM_PATH` and `boltRealm` / `ASTRO_BOLT_REALM_PATH` **simultaneously** across:
   - Off-chain `astro-signer` (`node.env` / `-realm`)
   - `astro-aggregator` & `astro-bolt`
   - `astro-relayer`
   - Hosted Pull/Bolt API environment variables (`systemd` services / `node-server.mjs`) & `web/public/network-config.json`
3. Restart `astro-signer` and `astro-bolt` so cached observations are re-signed with the `oracle_v2` `realmPath` domain tag.

---

## 2. Smart Contract ABI Changes

### `oracle` -> `oracle_v2`

| Function | `v1` Signature | `v2` Signature / Behavior |
| :--- | :--- | :--- |
| `RegisterFeed` | **8 args** (`feedID, decimals, heartbeatSec, maxDevBps, maxAgeSec, maxSkewSec, maxSpreadSec, historyCap`) | **10 args** (`feedID, decimals, heartbeatSec, maxDeviationBps, maxDeviationCeilingBps, deviationStepBpsPerHr, maxPublishAgeSec, maxFutureSkewSec, maxSpreadSec, historyCap`). Enforces `maxSpreadSec > 0` (`ErrInvalidMaxSpread`) and ceiling <= `5000` bps (`MaxDeviationHardCapBps`). |
| `UpdateFeedConfig` | **6 args** (`feedID, heartbeatSec, maxDevBps, maxAgeSec, maxSkewSec, maxSpreadSec`) | **8 args** (`feedID, heartbeatSec, maxDeviationBps, maxDeviationCeilingBps, deviationStepBpsPerHr, maxPublishAgeSec, maxFutureSkewSec, maxSpreadSec`). |
| `VerifyAndUpdateIfNewer` | _N/A_ | New concurrency-safe Pull entrypoint `(cur, feedID, packedObs, minTimestamp, maxAgeSec) (PriceData, error)` that avoids `ErrReplayTimestamp` panics on parallel same-block transactions. |
| `ForceSyncPricePacked` | _N/A_ | New Admin recovery entrypoint `(cur, feedID, packedObs) uint64` bypassing deviation/TWAP guards after prolonged pauses while enforcing M-of-N Ed25519 + per-signer anti-replay. |
| `UpdatePricesBatchPackedBestEffort` | _N/A_ | Processes feeds independently and skips invalid/halted feeds (`FeedUpdateSkipped`) without reverting healthy feeds. |
| `GetPriceNormalized` | _N/A_ | Enforces `GetPriceStrict` and scales `Price` safely to `targetDecimals` (`uint8`, e.g., `6` for `aUSDC`). |
| `GetTWAPStrict` | _N/A_ | Enforces active state, latest sample freshness, and `minSamples` inside the TWAP window (`ErrInsufficientSamples`). |
| `EffectiveMaxDeviationBps` | _N/A_ | Read helper computing active time-scaled deviation cap `(feedID, now)`. |

### `bolt` -> `bolt_v2`

| Feature / Function | `v1` (`bolt`) | `v2` (`bolt_v2`) |
| :--- | :--- | :--- |
| Phase 1 Commit | `CommitPerpOrder(feedID, side, sizeUSD, leverageBps, refPrice, maxSlippageBps)` (6 args, symmetric slippage) | **`CommitOrder(feedID, side, sizeUSD, leverageBps, acceptablePrice)`** (5 args, directional ceiling/floor limit). |
| Phase 2 Settle | `SettlePerpOrderWithBolt(orderID, streamSeq, packedObs)` (3 args, global `lastStreamSeq` lock) | **`SettleOrder(orderID, packedObs)`** (2 args, parallel same-block safe via `VerifyAndUpdateIfNewer`, strict `tick.Timestamp >= CommitTime + 1`). |
| Cancel Order | Allowed anytime before expiry (free-option risk) | **`CancelExpiredOrder(orderID)`** panics while `now <= CommitTime + MaxSettleWindowSec`. |
| Active Storage | Retained all orders in map indefinitely | `delete(activeOrders, key)` on settle/cancel to reclaim GnoVM storage deposit + archives last `32` orders in ring buffer. |

### `demo_vault` -> `demo_vault_v2`

| Feature | `demo_vault` (v1) | `demo_vault_v2` |
| :--- | :--- | :--- |
| Pull Integration | Calls `oracle.UpdatePricePacked` (can revert on 2nd tx in same block/second) | Calls **`oracle_v2.VerifyAndUpdateIfNewer(cross(cur), feedID, packedObs, 0, maxAgeSec)`** so concurrent vault calls in the same block succeed cleanly. |

---

## 3. JSON Schema Changes (`ExportStateJSON` & `ExportBoltJSON`)

### `oracle_v2.ExportStateJSON()` feed fields added:
```json
{
  "max_deviation_bps": 1000,
  "max_deviation_ceiling_bps": 3000,
  "deviation_step_bps_per_hour": 300,
  "effective_max_deviation_bps": 1000
}
```
> Note exact field spelling: **`deviation_step_bps_per_hour`** (with `_hour`, matching Gno `ExportStateJSON()`).

### `bolt_v2.ExportBoltJSON()` schema change:
`v1` returned a single `"orders": [...]` array. `v2` returns separated arrays:
```json
{
  "total_orders": 10,
  "active_count": 1,
  "settled_count": 8,
  "cancelled_count": 1,
  "active_orders": [ { "order_id": 10, "acceptable_price": 5050000000000, ... } ],
  "recent_orders": [ { "order_id": 9, "status": "SETTLED", ... } ]
}
```
Both `@astrooracle/sdk` (`client.getBoltState()`) and `web/src/lib/gnoRpc.ts` (`fetchBoltState()`) automatically normalize both `v2` and legacy `v1` responses into `{ active_orders, recent_orders, orders }`.

---

## 4. Client SDK Migration (`@astrooracle/sdk` `0.1.0` -> `0.2.0`)

1. Replace `buildBoltCommitMessage` + `buildBoltSettleMessage` (`@deprecated`) with:
   - `computeAcceptablePriceBigInt(markPrice, side, slippageBps)`
   - `buildBoltV2CommitMessage(...)`
   - `fetchBoltTickAfter(feedID, commitTime)`
   - `buildBoltV2SettleMessage(...)`
   - `buildBoltCancelMessage(...)`
2. Replace 8-arg / 6-arg governance builders with `buildRegisterFeedV2Message` (10 args), `buildUpdateFeedConfigV2Message` (8 args), and `buildForceSyncMessage`.
- See [MAINNET_DEPLOYMENT.md](./MAINNET_DEPLOYMENT.md) and [ARCHITECTURE.md](./ARCHITECTURE.md) for adopting **AstroOracle `v3` (`oracle_v3` Single-Verification Merkle Batch)** alongside `oracle_v2` on `gnoland-1` (`nym-astro000`).
- Optionally enable transport resilience in `AstroOracleClient.forMainnet({ rpcUrls: [...], maxRetries: 2 })` (or `AstroOracleClient.forOnyx(...)`) and WS `autoReconnect: true` in `subscribeBoltStream()`.

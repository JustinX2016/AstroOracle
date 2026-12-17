# Perpetual Futures Integration Guide (AstroDex + AstroOracle v2/v3)

This guide explains how **AstroDex Perpetual Futures** integrates cleanly with **AstroOracle** (`oracle_v3`, `oracle_v2`, `bolt_v2`, `types_v2`, `@astrooracle/sdk` `v0.4.0`, and `offchain/pkg/client`) on **Gno.land (`gnoland-1` & `onyx-1`)**.

---

## 1. End-to-End 2-Phase Commit-Reveal Trade Flow

Asynchronous 2-phase execution eliminates oracle front-running while allowing off-chain Keeper bots to settle market, limit, TP/SL, and liquidation orders safely across blocks:

1. **Pre-Trade UI & Multi-Message Wallet Approval (Block `N`):**
   - Frontend subscribes to `astro.subscribeBoltStream(["BTC/USD"], ...)` or fetches `astro.fetchBoltTick("BTC/USD", { fresh: true })`.
   - Compute directional slippage limit with `BigInt` precision (`computeAcceptablePriceBigInt(markPrice, side, slippageBps)`):
     - `LONG` open / `SHORT` close: fill must satisfy `fillPrice <= acceptablePrice`.
     - `SHORT` open / `LONG` close: fill must satisfy `fillPrice >= acceptablePrice`.
   - Combine collateral approval + order commitment in a **single Adena popup** using `astro.executeMessagesViaAdena({ messages: [approveMsg, commitMsg] })` (attach `send: "<fee>ugnot"` to fund execution fee / storage deposit).
2. **Causal Tick Reveal & Settlement (Block `>= N + 1`):**
   - Trader UI or Keeper bot waits for Block `>= CommitHeight + 1` and fetches the earliest tick strictly after `commit_time`:
     - TypeScript: `await astro.fetchBoltTickAfter("BTC/USD", order.commit_time)`
     - Go Keeper: `client.FetchBoltTickAfter(ctx, boltBaseURL, "BTC/USD", order.CommitTime, 0)`
   - Submit settlement with `SettleOrder(orderID, packedObservations)` (`buildBoltV2SettleMessage`).
3. **Anti-Free-Option Cancel Protection:**
   - Traders cannot cancel uncommitted/pending market orders immediately after seeing an adverse next-block tick; `CancelExpiredOrder(orderID)` is unlocked only once `now > CommitTime + MaxSettleWindowSec` (`180s` in `bolt_v2`).

---

## 2. Gnolang On-Chain Patterns for Perps Realms

### A. Parallel Same-Block Settlement & Liquidations (`VerifyAndUpdateIfNewer`)

Calling `oracle_v2.UpdatePricePacked` directly panics with `ErrReplayTimestamp` if two traders or liquidators settle within the same block/second. Always call **`oracle_v2.VerifyAndUpdateIfNewer`**:

```go
package perps_adapter

import (
    "gno.land/p/nym-astro000/astrooracle/types_v2"
    "gno.land/r/nym-astro000/astrooracle/oracle_v2"
    "gno.land/r/nym-astro000/astrooracle/oracle_v3"
)

func ReadSettlementMark(
    cur realm,
    feedID string,
    packedObs string,
    minTimestamp int64,
    maxAgeSec int64,
) types_v2.PriceData {
    // Verifies M-of-N Ed25519 quorum, enforces minTimestamp & maxAgeSec,
    // writes to ringbuf if newer, and never reverts on same-tick concurrency.
    pd, err := oracle_v2.VerifyAndUpdateIfNewer(cross(cur), feedID, packedObs, minTimestamp, maxAgeSec)
    if err != nil {
        panic(err)
    }
    return pd
}

// Gas-optimized v3 Merkle Pull alternative (single committee verification + O(log F) proof):
func ReadSettlementMarkV3(cur realm, pullBase64 string, minTimestamp int64, maxAgeSec int64) {
    oracle_v3.VerifyAndUpdatePullBase64(cross(cur), pullBase64, minTimestamp, maxAgeSec)
}
```

> Note: `bolt_v2` passes `order.CommitTime + 1` as `minTimestamp` so settlement ticks are strictly causal after commitment.

### B. Collateral Decimal Normalization (`6`-Decimal `aUSDC`)

Onyx USD feeds use `8` decimals (`1e8`), whereas GRC20 collateral tokens such as mock `aUSDC` use `6` decimals (`1e6`). Use **`oracle_v2.GetPriceNormalized`** (or `types_v2.ScalePrice`) to avoid manual power-of-10 mistakes:

```go
// Returns strict fresh price scaled to 6 decimals alongside Decimals == 6
collateralPrice6, err := oracle_v2.GetPriceNormalized("USDC/USD", 60, 6)
```

### C. Signed 128-Bit Accounting Without Floating Point (`types_v2.I128`)

GnoVM prohibits nondeterministic floating-point reliance in financial ledgers. Use `types_v2.I128` (implemented with pure `math/bits` in `gno/p/astrooracle/types_v2/i128.gno`) for cumulative funding index deltas, unrealized PnL, and net Open Interest skew:

```go
pnl := types_v2.I128FromInt64(priceDelta).
    MulUint64(notionalBase) // overflows safely checked via bool return
```

### D. Reclaiming GnoVM Storage Deposits

Gno.land charges `GNOT` storage deposits proportional to persistent byte growth:
- `delete()` closed positions and settled/cancelled orders from active maps immediately (mirroring `bolt_v2.go`).
- Store only a fixed ring buffer (e.g. `32–64` items) on-chain for `Render()`, and emit full trade/liquidation history via `chain.Emit(...)` for off-chain indexers.

---

## 3. Go Keeper Bot Integration (`offchain/pkg/client`)

Because GnoVM has no native cron / `BeginBlocker` for user realms, run a stateless Go Keeper using `offchain/pkg/client`:

```go
c, err := client.New("https://www.astroteam.site/api/mainnet/pull")
if err != nil {
    log.Fatal(err)
}

// 1. Wait for commit_time + 1s, then fetch causal Bolt tick
tick, err := c.FetchBoltTickAfter(ctx, "https://www.astroteam.site/api/mainnet/bolt", "BTC/USD", commitTime, commitTime+180)
if err != nil {
    return err
}

// 2. Trim M-of-N observations to exact threshold (3-of-4) to save GnoVM verification gas
bundle, err := client.TrimToQuorum(aggregator.PriceBundle{
    FeedID:       tick.FeedID,
    Decimals:     tick.Decimals,
    Threshold:    tick.Threshold,
    Observations: tick.Observations,
}, tick.Threshold)
if err != nil {
    return err
}

// 3. Submit SettleOrder(orderID, bundle.PackedObservations) via gnoclient / relayer
```

For Push/Liquidation checks when using Pull bundles (`FetchBundleWithOptions`), set `VerifySignatures: true` with `ChainID`, `RealmPath`, and `AllowedSigners` to reject corrupted payloads off-chain before spending gas on-chain.

---

## 4. Circuit Breaker & Recovery Considerations for Perps

- Each USD volatile feed (`BTC/USD`, `ETH/USD`, `ATOM/USD`, `GNOT/USD`) scales deviation tolerance up by `300` bps/hr toward a `3000` bps ceiling (`200` bps/hr -> `2500` bps on `USDC/USD`) so temporary relayer outages do not freeze liquidations.
- Always pair high-leverage liquidation sanity checks with **`oracle_v2.GetTWAPStrict(feedID, windowSec, maxAgeSec, minSamples)`** to guard against transient wick manipulation.

# AstroOracle v2 Technical Architecture

## 1. Design Philosophy: Individual Signed Observations + On-Chain Median

A lean validator-operated oracle network on Gno.land needs high Byzantine fault tolerance without fragile off-chain P2P consensus rounds (threshold BLS or PBFT gossip). AstroOracle adopts the **Individual Signed Observations + On-Chain Median** pattern:

1. Each authorized signer runs independently, fetches prices from 8 public exchange feeds (`Coinbase`, `Kraken`, `Binance.US`, `Bitstamp`, `KuCoin`, `OKX`, `Binance`, `Bybit`), computes a trimmed median, and signs its own observation `(feedID, price, decimals, timestamp)` using **Ed25519**.
2. The stateless **Aggregator** and **Astro Bolt** servers collect signed observations over HTTP and bundle `>= Threshold` signatures into a deterministic packed payload (`packed_observations`).
3. On-chain, `gno.land/p/.../astrooracle/verifier_v2` verifies every signature against `crypto/ed25519` (a calibrated native stdlib in GnoVM), enforces uniqueness of signers, checks freshness & timestamp spread, and computes the **deterministic median price and median timestamp**.

**Benefits:**
- Zero off-chain signer-to-signer coordination required; community Gno.land validators can join independently (`POST /v1/bolt/observations`, `registry.ApplyAsSigner`).
- Up to `floor((Threshold - 1) / 2)` compromised signers cannot skew the median when `Threshold = 2f + 1`, and `M-1` colluding keys cannot pass without quorum.
- Works seamlessly for **Pull-Oracle** transactions (DeFi consumers embed fresh bundles inside `MsgCall`), **Astro Bolt v2** low-latency commit-reveal, and **Push-Heartbeat** relayer transactions.

---

## 2. Canonical Signing Payload (`ASTRO_ORACLE_V1`)

Both off-chain Go (`offchain/pkg/protocol`) and on-chain Gno (`gno/p/astrooracle/types_v2`) implement identical byte-level domain-separated encoding:

```text
Payload =
  "ASTRO_ORACLE_V1"               (15 ASCII bytes domain tag)
  || uint16_be(len(chainID))      || []byte(chainID)
  || uint16_be(len(realmPath))    || []byte(realmPath)
  || uint16_be(len(feedID))       || []byte(feedID)
  || uint64_be(price)
  || uint8(decimals)
  || uint64_be(uint64(timestamp))

Digest = SHA256(Payload)          (32 bytes)
Signature = Ed25519.Sign(privKey, Digest[:])  (64 bytes)
```

Binding `(chainID, realmPath, feedID)` inside the signed digest guarantees cryptographic isolation: signatures produced for `oracle` (v1) **cannot** be replayed against `oracle_v2` or across chains.

### Packed Wire Format for `MsgCall`
- **Single feed (`UpdatePricePacked`, `VerifyAndUpdateIfNewer`, `SettleOrder`):**
  `price,timestamp,pubKeyHex,sigHex;price2,timestamp2,pubKeyHex2,sigHex2`
- **Multi-feed batch (`UpdatePricesBatchPacked`, `UpdatePricesBatchPackedBestEffort`):**
  Newline-separated (`\n`) records of `feedID|packedObservations`.

---

## 3. On-Chain Security Upgrades & Threat Model (`v2`)

| Threat | Mitigation in AstroOracle v2 |
| :--- | :--- |
| **Signer Key Reuse / Out-of-Order Replay** | `oracle_v2` tracks per-signer `lastSignerTs[pubKeyHex]` in addition to requiring `verified.MedianTimestamp > latest.Timestamp`. |
| **Same-Block Pull / Liquidation Contention** | `oracle_v2.VerifyAndUpdateIfNewer(cur, feedID, packedObs, minTimestamp, maxAgeSec)` suppresses `ErrReplayTimestamp` after full signature/quorum/freshness verification so parallel traders/liquidators in the same block never fail. |
| **Stale Feed / Circuit Breaker Lockout** | Time-scaled deviation guard widens allowed movement linearly (`DeviationStepBpsPerHr` per elapsed hour since `latest.Timestamp`, up to `MaxDeviationCeilingBps` and hard-capped at `5000` bps = 50%), queryable via `EffectiveMaxDeviationBps(feedID, now)`. |
| **Severe Crash / Multi-Day Recovery** | Admin `ForceSyncPricePacked` bypasses deviation & TWAP bounds for feed recovery while still strictly verifying M-of-N Ed25519 signatures and per-signer anti-replay. |
| **One Bad Feed Reverting Batch Push** | `UpdatePricesBatchPackedBestEffort` processes feeds independently, emitting `FeedUpdateSkipped` rather than rolling back healthy feeds. |
| **Decimal Precision & Signed Funding Drift** | `oracle_v2.GetPriceNormalized(feedID, maxAgeSec, targetDecimals)` scales cleanly using `types_v2.ScalePrice`; `types_v2/i128.gno` adds pure `math/bits` 128-bit signed arithmetic for perp funding & PnL. |
| **TWAP Single-Sample Manipulation** | `oracle_v2.GetTWAPStrict(feedID, windowSec, maxAgeSec, minSamples)` requires minimum contributing observations inside the active window (`ErrInsufficientSamples`). |
| **Free-Option / Last-Look Exploit (`bolt_v2`)** | `bolt_v2.CancelExpiredOrder` panics while `now <= order.CommitTime + MaxSettleWindowSec`, and `SettleOrder` uses directional `AcceptablePrice` (`LONG: fill <= acceptable`, `SHORT: fill >= acceptable`) + strict causality (`pd.Timestamp >= CommitTime + 1`). |
| **GnoVM Storage Deposit Drain (`bolt_v2`)** | `bolt_v2` removes settled/cancelled orders from `activeOrders` via `delete()` (reclaiming storage deposit), retains only the last `32` settlements in a fixed ring buffer for `Render()`, and emits full history via `chain.Emit(...)`. |
| **Invalid Spread Config Bypass** | `validateFeedBounds` rejects `MaxSpreadSec <= 0` (`ErrInvalidMaxSpread`) and enforces `ceiling >= base` when both are non-zero. |
| **Admin Key Rotation & Compromise** | Two-step `ProposeAdmin` -> `AcceptAdmin` / `CancelPendingAdmin` handover alongside `Guardian` emergency-pause separation (`EmergencyPause` / `EmergencyPauseFeed`). |

---

## 4. Storage Deposit & Gas Engineering on GnoVM

1. **Ed25519 Native Verification:** Uses GnoVM stdlib `crypto/ed25519.Verify`, avoiding expensive pure-Gno elliptic curve loops.
2. **Ring Buffer Preallocation (`ringbuf_v2` & `bolt_v2`):** Both `oracle_v2` history rounds and `bolt_v2` recent order history overwrite fixed preallocated slots (`HistoryCap` <= 256, `MaxRecentHistory` = 32), bounding storage growth to O(1) after registration.
3. **128-bit Pure Integer Math (`U128` + `I128`):** Uses `math/bits` across `types_v2` (`MulDiv64`, `DeviationBps`, signed `I128` add/sub/mul/div), guaranteeing determinism with zero external package imports.

---

## 5. Off-Chain Operational & Federated Topology

1. **Signer Keys (`Ed25519`):** Held exclusively by signer processes (`astro-signer`). Zero `GNOT` balance required; signers can push directly to the federated collector (`POST /v1/bolt/observations` on `astro-bolt` with `Bearer` token auth) behind Cloudflare Zero Trust / Caddy TLS.
2. **Relayer Key (`gnokey` / Vercel `@vercel/schedules`):** Holds gas `GNOT` only (`g17rpjnyn63jf4zmy5cjf3y2dvmkkxue0jr4rxsu`), with zero Admin or Signer permissions. Compromising a relayer cannot forge prices.
3. **Federated vs Local Stream Mode:** `astro-bolt` aggregates remote community signers and local keys simultaneously, enforcing quorum `M-of-N`, per-IP WebSocket subscriber caps (`256` total / `16` per IP -> `429`), and RFC 6455 control pings (`25s`).
4. **Observability:** Prometheus `/metrics` (`astro_oracle_feed_price`, `astro_oracle_feed_age_seconds`, `astro_oracle_feed_signers`, `astro_oracle_submissions_total`, `astro_oracle_rejected_total`) alongside `@vercel/functions` `metric()` spans.

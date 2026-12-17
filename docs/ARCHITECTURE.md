# AstroOracle Technical Architecture (`v3` + `v2`)

## 1. Design Philosophy: Individual Signed Observations, Merkle Batching & On-Chain Verification

A validator-operated oracle network on Gno.land needs Byzantine fault tolerance without fragile off-chain P2P consensus rounds (threshold BLS or PBFT gossip). AstroOracle combines two complementary cryptographic verification planes sharing one decentralized validator network:

1. **Multi-Source Ingestion & Independent Signing:** Authorized validators independently fetch prices across 8 public CEX venues (`Coinbase`, `Kraken`, `Binance.US`, `Bitstamp`, `KuCoin`, `OKX`, `Binance`, `Bybit`), compute a trimmed median, and produce **Ed25519** signatures using native GnoVM `crypto/ed25519` + `crypto/sha256`.
2. **Pull + Push Delivery (`v2` Per-Feed & `v3` Single-Verification Merkle Batch):**
   - **v2 (`oracle_v2`, `verifier_v2`):** Each observation `(feedID, price, decimals, timestamp)` is signed individually (`ASTRO_ORACLE_V1`), verified on-chain per signer, and aggregated into a deterministic median.
   - **v3 (`oracle_v3`, `codec_v3`, `verifier_v3`, `committee`):** Validators co-sign a single canonical **32-byte Merkle Root** (`ASTRO_ORACLE_V3`) over an entire multi-feed round via 2-phase `/v3/cosign`. On-chain, `verifier_v3` checks `M-of-N` signatures **once per batch** against the active `committee` epoch, then verifies lightweight Merkle inclusion proofs (`O(log F)` SHA-256 steps) for each feed updated in `UpdateBatchBase64` or atomic Pull calls (`VerifyAndUpdatePullBase64`).
3. **Full-Stack Ecosystem Realms:** Alongside `oracle_v3` and `oracle_v2`, the Mainnet suite provides **Astro Bolt v2** (`bolt_v2`), **Proof of Reserve** (`por_v2`), **Validator Registry** (`registry_v2`), **Verifiable Randomness** (`vrf`), **Decentralized HTTPS Compute** (`functions`), and **Fee Escrow** (`fee_escrow`).

**Benefits:**
- Zero validator-to-validator P2P networking required; community operators join independently (`POST /v1/bolt/observations`, `/v3/cosign`, `registry_v2.ApplyAsSigner`).
- Up to `floor((Threshold - 1) / 2)` compromised signers cannot skew the median when `Threshold = 2f + 1`, and `M - 1` colluding keys cannot pass without quorum.
- Live Mainnet (`gnoland-1`) `oracle_v3` batch updates reduce gas by **`-84.3%`** at `2-of-3` (`18,426,168` vs `117,681,255` gas on `oracle_v2`) and up to **`-97.1%` (`34.4×`)** at `5-of-9`.

---

## 2. Canonical Signing Formats (`ASTRO_ORACLE_V1` & `ASTRO_ORACLE_V3`)

### `v2` Per-Observation Payload (`ASTRO_ORACLE_V1`)
Both `offchain/pkg/protocol` and `gno/p/astrooracle/types_v2` encode:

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

Binding `(chainID, realmPath, feedID)` guarantees strict cryptographic isolation across chains and realm versions (`oracle` vs `oracle_v2` vs `oracle_v3`).

### `v2` Packed Wire Format for `MsgCall`
- **Single feed (`UpdatePricePacked`, `VerifyAndUpdateIfNewer`, `SettleOrder`):**
  `price,timestamp,pubKeyHex,sigHex;price2,timestamp2,pubKeyHex2,sigHex2`
- **Multi-feed batch (`UpdatePricesBatchPacked`, `UpdatePricesBatchPackedBestEffort`):**
  Newline-separated (`\n`) records of `feedID|packedObservations`.

### `v3` Single-Verification Merkle Batch (`ASTRO_ORACLE_V3`)
Implemented identically across `gno/p/astrooracle/codec_v3`, `offchain/pkg/protocol`, `offchain/pkg/aggregator/v3_consensus.go`, and `sdk/ts/src/codecV3.ts`:

```text
RootPayload =
  "ASTRO_ORACLE_V3"               (15 ASCII bytes domain tag)
  || uint16_be(len(chainID))      || []byte(chainID)
  || uint64_be(epoch)
  || uint32_be(roundSeq)
  || uint64_be(uint64(batchTimestamp))
  || uint16_be(feedCount)
  || merkleRoot[32]

LeafHash = SHA256(0x00 || uint32_be(numericFeedID) || uint64_be(price) || uint8(decimals) || uint64_be(uint64(timestamp)))
NodeHash = SHA256(0x01 || left[32] || right[32])
```

- **Batch Transport (`UpdateBatchBase64`):** Compact binary batch envelope base64-encoded (`oracle_v3`).
- **Single-Feed Pull (`VerifyAndUpdatePullBase64`):** Extracts one feed leaf + compact Merkle proof branch alongside the committee root signatures so consumers pay constant `O(log F)` verification cost.

---

## 3. On-Chain Security Upgrades & Threat Model

| Threat | Mitigation in AstroOracle (`v3` & `v2`) |
| :--- | :--- |
| **Multi-Feed Gas Explosion** | `oracle_v3` verifies Ed25519 committee quorum **once** on a shared Merkle root (`18.43M` Mainnet gas for 5 feeds vs `117.68M` in `oracle_v2`) + `O(log F)` Merkle proofs. |
| **Signer Key Reuse / Out-of-Order Replay** | `oracle_v2` tracks per-signer `lastSignerTs[pubKeyHex]` and requires `verified.MedianTimestamp > latest.Timestamp`; `oracle_v3` enforces monotonically increasing `roundSeq` and committee `epoch`. |
| **Same-Block Pull / Liquidation Contention** | `oracle_v2.VerifyAndUpdateIfNewer` and `oracle_v3.VerifyAndUpdatePullBase64` allow parallel same-block DeFi transactions without `ErrReplayTimestamp` panics once quorum and freshness pass. |
| **Stale Feed / Circuit Breaker Lockout** | Time-scaled deviation guard widens allowed movement linearly (`DeviationStepBpsPerHr` up to `MaxDeviationCeilingBps` and hard-capped at `5000` bps = 50%), queryable via `EffectiveMaxDeviationBps`. |
| **Severe Crash / Multi-Day Recovery** | Admin `ForceSyncPricePacked` bypasses deviation & TWAP bounds for recovery while enforcing M-of-N Ed25519 signatures and anti-replay. |
| **One Bad Feed Reverting Batch Push** | `UpdatePricesBatchPackedBestEffort` processes feeds independently, emitting `FeedUpdateSkipped` rather than rolling back healthy feeds. |
| **Decimal Precision & Signed Funding Drift** | `GetPriceNormalized` scales safely using `types_v2.ScalePrice`; `types_v2/i128.gno` provides pure `math/bits` 128-bit signed arithmetic for perp funding & PnL. |
| **TWAP Single-Sample Manipulation** | `GetTWAPStrict(feedID, windowSec, maxAgeSec, minSamples)` enforces minimum contributing samples inside the window (`ErrInsufficientSamples`), complemented by `gnoswap_twap`. |
| **Free-Option / Last-Look Exploit (`bolt_v2`)** | `bolt_v2.CancelExpiredOrder` locks cancellation while `now <= CommitTime + MaxSettleWindowSec`, and `SettleOrder` enforces directional `AcceptablePrice` + `pd.Timestamp >= CommitTime + 1`. |
| **GnoVM Storage Deposit Drain (`bolt_v2`)** | `bolt_v2` deletes settled/cancelled orders from `activeOrders` (`delete()`) to reclaim GNOT storage deposit, retaining only the last `32` settlements in a fixed ring buffer and emitting full logs via `chain.Emit(...)`. |
| **Admin Key Rotation & Compromise** | Two-step `ProposeAdmin` -> `AcceptAdmin` / `CancelPendingAdmin` handover alongside `Guardian` emergency-pause separation (`EmergencyPause` / `EmergencyPauseFeed`). |

---

## 4. Storage Deposit & Gas Engineering on GnoVM

1. **Native Ed25519 Verification:** Uses GnoVM stdlib `crypto/ed25519.Verify` rather than pure-Gno elliptic curve loops.
2. **Preallocated Ring Buffers (`ringbuf_v2` & `bolt_v2`):** Both `oracle_v2`/`oracle_v3` round histories (`HistoryCap <= 256`) and `bolt_v2` recent order history (`MaxRecentHistory = 32`) overwrite fixed preallocated slots, bounding steady-state storage deposit growth to `O(1)` (`158 B` per 5-feed batch in v2).
3. **128-Bit Pure Integer Math (`U128` + `I128`):** Built purely on `math/bits` across `types_v2`, guaranteeing deterministic execution with zero external imports.

---

## 5. Multi-Host Off-Chain & Operational Topology

1. **Independent Validator Nodes (`astro-signer`):** Hold isolated Ed25519 keys with **zero `GNOT`** needed. Signers push v1 observations to `/v1/submit` + `/v1/bolt/observations` and participate in `v3` Merkle co-signing (`/v3/cosign`) over HTTPS/Bearer auth (`ap-southeast` Windows node + `us-east`/`eu-central` Linux `systemd` nodes).
2. **Stateless Aggregation & Streaming (`astro-aggregator` & `astro-bolt`):** Aggregate regional signer submissions, expose Prometheus `/metrics` (`astro_oracle_feed_price`, `astro_oracle_feed_age_seconds`, `astro_oracle_feed_signers`, `astro_oracle_submissions_total`, `astro_oracle_rejected_total`), and enforce RFC 6455 WS caps (`256` total / `16` per IP -> `429`) with `25s` heartbeat pings.
3. **Isolated Relayer (`astro-relayer-v3`):** Runs on a dedicated fee-paying wallet (`g1mnhu9pzpj56w7vvcrtzry49cgnapf5h2x4u4er` on `gnoland-1`) with **zero Admin or Signer privileges** and a strict `2.0 GNOT` `min_balance` circuit guard. Compromising a relayer cannot forge oracle prices or alter governance.
4. **Reverse Proxy & Web Edge (Nginx + `node-server.mjs` + Cloudflare Tunnel):** Nginx serves the compiled Vite SPA (`web/dist`), proxies `/api/mainnet/*` to Go Mainnet daemons (`127.0.0.1:18080`, `127.0.0.1:18090`, `127.0.0.1:19091`), and proxies `/api/*` (`pull`, `bolt`, `por`, `vrf`, `functions`, `status`) to `web/server/node-server.mjs`.

# AstroOracle Technical Architecture

## 1. Design Philosophy: Why Individual Signed Observations + On-Chain Median

A solo builder or lean validator-operated oracle network on Gno.land needs high Byzantine fault tolerance without fragile off-chain P2P consensus rounds (threshold BLS or PBFT gossip). AstroOracle adopts the **Individual Signed Observations + On-Chain Median** pattern:

1. Each authorized signer runs independently, fetches prices from multiple public exchange feeds, computes a trimmed median, and signs its own observation `(feedID, price, decimals, timestamp)` using **Ed25519**.
2. The stateless **Aggregator** collects observations over HTTP and bundles `>= Threshold` signatures into a single packed payload.
3. On-chain, `gno.land/p/astrooracle/verifier` verifies every signature against `crypto/ed25519` (a calibrated native stdlib in GnoVM), enforces uniqueness of signers, checks freshness & timestamp spread, and computes the **deterministic median price and median timestamp**.

**Benefits:**
- Zero off-chain signer-to-signer coordination required; signers can be operated independently by Gno.land validators.
- Up to `floor((Threshold - 1) / 2)` compromised signers cannot skew the median when `Threshold = 2f + 1`, or even `M-1` bad prices cannot pass without quorum.
- Works seamlessly for **Pull-Oracle** transactions (users/dApps attach fresh signed bundles to their own `MsgCall` transactions) and **Push-Heartbeat** transactions (relayer submits only when deviation or heartbeat triggers).

---

## 2. Canonical Signing Payload (`ASTRO_ORACLE_V1`)

Both off-chain Go (`offchain/pkg/protocol`) and on-chain Gno (`gno/p/astrooracle/types`) implement identical byte-level encoding:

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

Domain separation over `(chainID, realmPath, feedID)` guarantees that signatures generated for testnet or another realm cannot be replayed against mainnet or a different oracle contract.

### Packed Wire Format for `MsgCall`
Because external Gno transactions pass primitive strings to realm entrypoints, observations are packed deterministically:
- Single feed (`UpdatePricePacked`):
  `price,timestamp,pubKeyHex,sigHex;price2,timestamp2,pubKeyHex2,sigHex2`
- Multi-feed batch (`UpdatePricesBatchPacked`):
  Newline-separated (`\n`) records of `feedID|packedObservations`.

---

## 3. On-Chain Threat Model & Mitigations

| Threat | Mitigation in AstroOracle |
| :--- | :--- |
| **Replay / Rollback Attack** | `UpdatePrice` enforces `verified.MinTimestamp > latest.Timestamp`, rejecting old or out-of-order observations. |
| **Future-Dated Observation** | Every observation timestamp must satisfy `obs.Timestamp <= blockTime + MaxFutureSkewSec`. |
| **Stale / Split Quorum** | Every observation must satisfy `blockTime - obs.Timestamp <= MaxPublishAgeSec`, and `maxTs - minTs <= MaxTimestampSpreadSec`. |
| **Duplicate Signer Spoofing** | `VerifyAndAggregate` maintains a per-batch `seen[pubKeyHex]` map; duplicate keys are rejected immediately. |
| **Flash Crash / Compromised Quorum Spike** | Feed-level `MaxDeviationBps` circuit breaker rejects updates deviating more than configured bps from the previous round (using overflow-safe `types.U128` / `math/bits` 128-bit math). |
| **Off-Chain vs. On-Chain Divergence** | Optional `TWAPSource` binding cross-checks the off-chain median against GnoSwap CLMM TWAP (or compatible on-chain TWAP realm). |
| **Unbounded Storage Deposit** | `ringbuf.RingBuffer` preallocates a fixed slice (`HistoryCap` slots) per feed and overwrites oldest entries in place, capping storage deposit to a one-time feed registration cost. |
| **Admin Key Compromise / Slow GovDAO** | Two-tier governance: `Guardian` can only call `EmergencyPause` / `EmergencyPauseFeed`; `Admin` handles signer rotation, feed config, and unpausing. |
| **Inter-Realm Spoofing** | Every state-mutating entrypoint uses Inter-Realm v2 (`cur realm`) and authenticates `cur.Previous().Address()`. |

---

## 4. Storage Deposit & Gas Considerations on GnoVM

1. **Ed25519 Native Verification:** GnoVM exposes `crypto/ed25519.Verify` as a gas-calibrated native function (`gnovm/stdlibs/native_gas.go`), avoiding expensive pure-Gno elliptic curve arithmetic or uncalibrated `secp256k1` precompiles.
2. **Ring Buffer Preallocation:** Because Gno.land charges a `GNOT` storage deposit when persistent state grows, storing unbounded historical rounds in an expanding tree would continuously drain relayer `GNOT`. Preallocating `HistoryCap` slots (e.g., 32 or 64 rounds) in a ring buffer keeps storage usage constant after initialization.
3. **128-bit Safe Arithmetic & Zero External Dependencies:** Percentage deviation (`DeviationBps`), TWAP accumulators, and collateral valuation (`MulDiv64`) use `types.U128` built solely on GnoVM stdlib `math/bits`, keeping the entire on-chain codebase self-contained with zero external package dependencies.

---

## 5. Off-Chain Operational & Key-Separation Topology

1. **Signer Keys (`Ed25519`):** Used strictly for signing off-chain price digests. Signer nodes hold **zero `GNOT`**, require no inbound internet ports when pushing to the aggregator, and can be independently operated by Gno.land validators.
2. **Relayer Key (`gnokey` / `gnoclient`):** Holds only enough `GNOT` for gas fees and possesses **zero admin/signer authority** on the oracle realm. Compromising a relayer cannot forge prices.
3. **RPC Failover:** `FailoverBroadcaster` cycles across multiple Gno RPC endpoints (`gnoland-1` nodes) when broadcasting heartbeat/deviation batches.
4. **Observability:** The aggregator exposes Prometheus metrics at `/metrics` (`astro_oracle_feed_price`, `astro_oracle_feed_age_seconds`, `astro_oracle_feed_signers`, `astro_oracle_submissions_total`, `astro_oracle_rejected_total`) alongside `/health` and `/v1/prices`.

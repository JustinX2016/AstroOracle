# Security & Governance Architecture

This document defines the threat model, cryptographic guarantees, governance isolation rules, and fuzzing/audit verification controls implemented in **AstroOracle**.

---

## 1. Threat Model & Cryptographic Mitigations

| Attack Vector | On-Chain & Off-Chain Mitigation |
| :--- | :--- |
| **Cross-Chain / Cross-Realm Replay** | Every observation is domain-separated via `SHA256("ASTRO_ORACLE_V1" \|\| chainID \|\| realmPath \|\| feedID \|\| price \|\| decimals \|\| timestamp)` using `runtime.ChainID()` and `cur.PkgPath()`. In `v3`, Merkle batch roots bind `ASTRO_ORACLE_V3`, `chainID`, `epoch`, and `roundSeq` against `committee`. |
| **Signer Collusion / Single Compromised Key** | Enforces `M-of-N` quorum (`Signers.Threshold()`), duplicate-signer rejection, and timestamp-spread limits (`MaxTimestampSpreadSec`). |
| **Flash-Loan / CEX Thin-Book Spike** | On-chain median drops outliers when `>= 3` signers attest; `MaxDeviationBps` enforces per-round circuit breaking using overflow-safe 128-bit `types.U128`; optional **GnoSwap CLMM TWAP** cross-check (`gnoswap_twap.Adapter`) blocks CEX divergence vs DEX TWAP. |
| **Unbounded Storage Deposit Griefing** | Every feed uses a pre-sized fixed-capacity `ringbuf.RingBuffer` overwriting oldest entries in-place (~`158 B` delta per 5-feed steady-state batch on Onyx). |
| **Malformed Hex / Wire Payload Injection** | `types.ParsePackedObservations` and `offchain/pkg/protocol.ParsePackedObservations` enforce strict positive price/timestamp bounds, exact hex lengths, and `isLowerHex` validation — verified by Go fuzzing. |
| **Accidental Admin Loss / Privileged Key Theft** | Two-step Admin handover (`ProposeAdmin` -> `AcceptAdmin` / `CancelPendingAdmin`) plus strict isolation between `Admin` and `Guardian`. |

---

## 2. Two-Step Admin Handover & Guardian Separation Runbook

### Recommended Production Role Split
- **Admin:** GnoDAO governance realm or cold multi-sig hardware account. Exclusive control over: `AddSigner`, `RemoveSigner`, `SetThreshold`, `RegisterFeed`, `UpdateFeedConfig`, `SetTWAPSource`, `SetPaused(false)`, `SetFeedPaused(id, false)`, `SetGuardian`, `ProposeAdmin`.
- **Guardian:** Dedicated operational hot/hardware key (separate from Relayer and Admin). Can **only** halt activity (`EmergencyPause`, `EmergencyPauseFeed`) during an incident; cannot unpause, alter quorum thresholds, or rotate signers.
- **Relayer:** Low-privilege fee-paying key (`g1mnhu9pzpj56w7vvcrtzry49cgnapf5h2x4u4er` on `gnoland-1`, guarded by `ASTRO_V3_MIN_BALANCE_UGNOT=2000000`, monitored via Prometheus & webhook alerts). Has **zero** governance privileges.

### Safe Admin Rotation (`gnoland-1` & `onyx-1`)
1. Current Admin proposes multisig/DAO address:
   `gnokey maketx call -pkgpath "<oracle_v3|oracle_v2>" -func ProposeAdmin -args "<new_admin_addr>" ...`
2. Target Admin confirms control by signing:
   `gnokey maketx call -pkgpath "<oracle_v3|oracle_v2>" -func AcceptAdmin ...`
   *(If mistyped, current Admin calls `CancelPendingAdmin` before acceptance.)*

### Separating Guardian on Mainnet (`gnoland-1`) or Onyx (`onyx-1`)
```powershell
gnokey maketx call `
  -pkgpath "gno.land/r/nym-astro000/astrooracle/oracle_v2" `
  -func SetGuardian `
  -args "<dedicated_guardian_g1_address>" `
  -chainid gnoland-1 -remote https://rpc.gno.land:443 <admin_key>
```

---

## 3. Continuous Fuzzing Targets

Implemented in [payload_fuzz_test.go](../offchain/pkg/protocol/payload_fuzz_test.go) and [median_fuzz_test.go](../offchain/pkg/fetcher/median_fuzz_test.go) and executed in [ci.yml](../.github/workflows/ci.yml):
- `FuzzParsePackedObservations` — wire parser invariants & lossless round-tripping.
- `FuzzParsePackedBatch` — multi-feed batch wire parsing.
- `FuzzEncodeSigningPayloadAndDigest` — canonical binary encoding determinism.
- `FuzzDeviationBpsU128` — differential verification of 128-bit `math/bits` `DeviationBps` against arbitrary-precision `math/big.Int` up to `MaxUint64`.
- `FuzzTrimmedMedian` — multi-source median safety against adversarial floats/NaN/Inf.

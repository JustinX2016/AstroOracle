# AstroOracle Security & Vulnerability Audit Report

- **Project:** AstroOracle (M-of-N Ed25519 Pull + Push Hybrid Oracle on Gno.land)
- **Audit Date:** 2026-12-08
- **Target Network:** Gno.land Onyx Testnet (`onyx-1`) & `gnoland-1` architecture
- **Scope:**
  - On-chain GnoVM packages & realms: `gno/p/astrooracle/{types,verifier,ringbuf,gnoswap_twap}`, `gno/r/astrooracle/{oracle,demo_vault}`
  - Off-chain Go stack: `offchain/pkg/{protocol,fetcher,signer,aggregator,relayer,client}` & `offchain/cmd/{astro-signer,astro-aggregator,astro-relayer,astro-push}`
  - Client SDK & Web UI: `sdk/ts` (`@astrooracle/sdk`) & `web/`
  - CI/CD & Docker deployment: `.github/workflows/ci.yml`, `offchain/deploy/`

---

## 1. Automated Security & Static Analysis Summary

| Check | Target | Scope / Result |
| :--- | :--- | :--- |
| **GnoVM Contract Tests** | `gno/` (6 packages) | **PASS** — Ed25519 verification, replay/skew/spread guards, 2-step governance isolation, GnoSwap TWAP cross-check, bounded RingBuffer, `demo_vault` decimal bounds. |
| **Go Static Analysis** | `offchain/` (`go vet ./...`) | **PASS** — Zero CGO (`CGO_ENABLED=0`), zero external third-party Go modules in `offchain/go.mod`. |
| **Go Unit & Integration Tests** | `offchain/` (all 6 packages) | **PASS** — Includes RFC 6455 WS client framing, retry backoff, RPC method allowlist, and webhook alert dedup tests. |
| **Continuous Go Fuzzing** | `pkg/protocol`, `pkg/fetcher` | **PASS** — >4.14M total executions across `FuzzParsePackedObservations`, `FuzzParsePackedBatch`, `FuzzDeviationBpsU128` (vs `math/big.Int` up to `MaxUint64`), and `FuzzTrimmedMedian` with 0 panics. |
| **Dependency Audit (`npm audit`)** | `web/` (120 deps) & `sdk/ts/` (3 devDeps, 0 prod deps) | **0 vulnerabilities** (0 critical / 0 high / 0 moderate / 0 low). |
| **Secrets & Key Hygiene Scan** | Full workspace (`AstroOracle/`) | **0 leaked mnemonics/keys**; `.env.onyx`, `gnohome/`, and binaries excluded in `.gitignore`. |

---

## 2. Findings & Remediation Register

| ID | Severity | Component | Finding & Impact | Status & Fix Applied |
| :--- | :--- | :--- | :--- | :--- |
| **ASTRO-01** | **Medium** | `gno/r/astrooracle/demo_vault/vault.gno` | `pow10(collateralDecimals)` lacked an upper bound (`uint64` overflows past `10^19`), risking `scale == 0` or mis-scaled valuation if a consumer passed `collateralDecimals > 18`. Also `lastEval.FeedID` was unescaped in `ExportVaultJSON`. | **FIXED** — Enforced `collateralDecimals <= 18` at entry and in `pow10`, added `escapeJSON` in `ExportVaultJSON`, and verified panic in `vault_test.gno`. |
| **ASTRO-02** | **Medium** | `gno/p/astrooracle/gnoswap_twap/adapter.gno` | `uint32(windowSec)` silently truncated if a caller configured `windowSec >= 2^32`, querying an unintended lookback duration on `OracleConsult`. | **FIXED** — Rejected `windowSec > int64(^uint32(0))` before casting (`GetTWAP` returns `(0, false)`), verified in `adapter_test.gno`. |
| **ASTRO-03** | **Low** | `types/codec.gno`, `oracle/oracle.gno`, `protocol/payload.go` | Unbounded observation counts, batch sizes, feed ID lengths, or `historyCap` values could spike gas consumption or allocate excessive memory per call. | **FIXED** — Added explicit bounds: `MaxObservationsPerFeed = 64`, `MaxFeedsPerBatch = 32`, `MaxFeedIDLen = 64`, `MaxHistoryCap = 256`. |
| **ASTRO-04** | **Low** | `offchain/pkg/aggregator/server.go` | `Server.Submit` accepted `Price == 0` or oversized `FeedID`, which would later fail when `Bundle()` packs wire payloads. | **FIXED** — Enforced `req.Observation.Price > 0` and `len(req.FeedID) <= 64` at `/v1/submit`, verified in `server_test.go`. |
| **ASTRO-05** | **Low** | `sdk/ts/src/client.ts` | `getFeedHistory` stripped `"` without escaping `\` when constructing `vm/qeval` call expressions (unlike `web/src/lib/gnoRpc.ts`). | **FIXED** — Normalized escaping to `replace(/\\/g, "\\\\").replace(/"/g, '\\"')`. |
| **ASTRO-06** | **Low** | `.github/workflows/ci.yml` | `actions/setup-go@v5` referenced `offchain/go.sum` which does not exist in a zero-dependency Go module, which would fail GitHub CI runs. | **FIXED** — Set `cache: false` and added `npm audit --audit-level=high` checks to CI jobs. |
| **ASTRO-07** | **Informational** | `scripts/`, `offchain/deploy/` (Onyx Testnet Ops) | Current 3 Onyx Testnet signers use deterministic test seeds (`astrooracle-test-signer-00000001..3`) and share Admin/Guardian on one testnet key for PoC speed. | **OPERATIONAL NOTE** — Rotate signers via `astro-signer -keygen`, separate `Guardian` via `SetGuardian`, and hand `Admin` to DAO/multisig via `ProposeAdmin` -> `AcceptAdmin` before mainnet (`gnoland-1`). |

---

## 3. Architecture Security Properties Verified

1. **Replay & Domain Separation:** Every Ed25519 signature binds `chainID`, `realmPath`, `feedID`, `price`, `decimals`, and `timestamp` (`ASTRO_ORACLE_V1`), preventing cross-chain or cross-realm replay.
2. **Overflow-Safe Fixed-Point Math:** Both `types.MulDiv64`/`DeviationBps`, `ringbuf.ComputeTWAP` (`U128`), and `gnoswap_twap.TickToPrice` (`math/bits` normalized FP) operate with pure integer arithmetic (`math/bits`), avoiding `float64` non-determinism.
3. **Read-Only RPC Proxy Allowlist:** `aggregator/server.go` `/v1/rpc` strictly permits `status`, `health`, `abci_query`, and `block` methods, blocking arbitrary JSON-RPC forwarding.
4. **Two-Step Privilege Transition:** `oracle` enforces `ProposeAdmin` -> `AcceptAdmin` plus strict `Guardian` pause-only isolation (`SetPaused(false)` panics for Guardian).

---

## 4. Post-Audit Mainnet (`gnoland-1`) & `v2`/`v3` Addendum

Following the initial `v1` audit above, AstroOracle expanded to `16` active packages and realms under `gno.land/{p,r}/nym-astro000/astrooracle/*` on **Gno.land Mainnet (`gnoland-1`)** with `ASTRO-07` resolved for production:
- **Unique Hardware/Host-Isolated Ed25519 Keys (`2-of-3` Quorum):** Replaced deterministic Onyx test seeds with three independently generated Ed25519 keys across `AstroTeam-Win-1` (`ap-southeast`), `AstroTeam-VPS-1` (`us-east`), and `AstroTeam-VPS-2` (`eu-central`), active in `committee` Epoch `#5`, `oracle_v3`, and `oracle_v2`.
- **Isolated Relayer Budget Key:** Mainnet `astro-relayer-v3` operates from a dedicated fee-paying wallet (`g1mnhu9pzpj56w7vvcrtzry49cgnapf5h2x4u4er`) with zero Admin privileges and an enforced `2,000,000 ugnot` (`2.0 GNOT`) `min_balance` circuit guard ([MAINNET_DEPLOYMENT.md](./MAINNET_DEPLOYMENT.md)).

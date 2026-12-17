# AstroOracle: M-of-N Pull + Push Hybrid Oracle for Gno.land

- **Project Name:** AstroOracle
- **License:** Apache-2.0
- **Repository:** https://github.com/JustinX2016/AstroOracle
- **Live Web Dashboard:** https://www.astroteam.site
- **Live Mainnet Namespace (`gnoland-1` · 16/16 Active):** [`https://gno.land/u/nym-astro000`](https://gno.land/u/nym-astro000) ([MAINNET_DEPLOYMENT.md](./MAINNET_DEPLOYMENT.md))
- **Live Onyx Deployment (`onyx-1`):** https://onyx.testnets.gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2
- **Category:** Infrastructure / DeFi Primitives / Oracles
- **Target Network:** Gno.land (`gnoland-1` & Onyx Testnet `onyx-1`)

---

## 1. Problem Statement

Following the launch of `gnoland-1`, foundational spot liquidity (GnoSwap), wallets (Adena), and explorers (GnoScan) are live, yet Gno.land lacks a standardized, gas-efficient, production-ready price oracle primitive. Without reliable off-chain and cross-checked price feeds:

1. **Advanced DeFi is blocked:** Lending markets, CDP stablecoins, perpetual DEXs, and prediction markets cannot safely price collateral or trigger liquidations.
2. **Push-only oracles are uneconomical on GnoVM:** Frequent on-chain pushes burn `GNOT` gas and risk unbounded **storage deposit** growth if historical rounds are appended naively.
3. **Curve compatibility matters on GnoVM:** EVM-style `secp256k1` `ecrecover` is not a cheap native precompile in GnoVM, whereas `crypto/ed25519.Verify` is built directly into GnoVM's calibrated standard library.

---

## 2. Proposed Solution

**AstroOracle** delivers a complete open-source **Pull + Push Hybrid M-of-N Ed25519 Oracle** designed specifically for GnoVM's execution, storage-deposit, and Inter-Realm v2 semantics:

1. **Pull + Push Hybrid Model:**
   - **Pull-Oracle (Primary):** Users/dApps attach fresh M-of-N signed price observations directly into their DeFi transactions (`UpdatePricePacked` + `GetPriceStrict`), paying gas only when needed.
   - **Push-Heartbeat (Fallback):** An off-chain relayer pushes batched updates only when price deviation exceeds a configured threshold (e.g., 50 bps) or the heartbeat window expires.
2. **GnoVM-Native Security & Bounded Storage:**
   - Canonical domain-separated `SHA256("ASTRO_ORACLE_V1" || chainID || realmPath || ...)` signed with **Ed25519**.
   - On-chain duplicate-signer protection, replay guard, future-skew bound, timestamp-spread bound, and deviation circuit breaker using 128-bit `types.U128` (`math/bits`) arithmetic with zero external package dependencies.
   - Fixed-capacity **Ring Buffer** per feed to eliminate unbounded storage-deposit growth while supporting on-chain TWAP calculation.
   - Optional **TWAP Adapter** interface allowing cross-checks against GnoSwap CLMM TWAP pools.
   - Native `Render()` dashboard for direct inspection on Gno.land web portals and two-tier `Admin` / `Guardian` governance.
3. **Validator-Ready Off-Chain Stack (Pure Go, Zero CGO):**
   - Multi-CEX trimmed-median price fetcher (Binance, Coinbase, Kraken, OKX, Bybit).
   - Lightweight stateless `astro-signer` binary/container ready for Gno.land validators.
   - `astro-aggregator` HTTP Pull-API + Prometheus `/metrics`.
   - `astro-relayer` with heartbeat/deviation batching and multi-RPC failover.

---

## 3. Milestones & Deliverables

### Milestone 1 — Core On-Chain Packages, Realms & Specification (Weeks 1–4)
- **Deliverables:**
  - `gno.land/p/astrooracle/types`: Canonical payload encoding (`ASTRO_ORACLE_V1`), `PriceData`, `FeedConfig`, `DeviationBps` (`U128`), packed wire-format parser.
  - `gno.land/p/astrooracle/verifier`: M-of-N `crypto/ed25519` quorum verifier with duplicate-signer prevention, timestamp spread bounds, and deterministic on-chain median.
  - `gno.land/p/astrooracle/ringbuf`: Fixed-capacity ring buffer with bounded storage deposit and `ComputeTWAP`.
  - `gno.land/r/astrooracle/oracle`: Core oracle realm with Inter-Realm v2 auth (`cur realm`), Admin/Guardian two-tier governance, TWAP cross-check adapter, and `Render()` dashboard.
  - `gno.land/r/astrooracle/demo_vault`: Sample DeFi lending vault demonstrating atomic Pull-Oracle price verification inside a user transaction.
  - Technical architecture specification (`docs/ARCHITECTURE.md`).
- **Acceptance Criteria:**
  - `gno test -v ./...` passes 100% of unit and inter-realm integration tests using real Go-generated Ed25519 signatures.
  - Gas and storage-deposit simulation report generated via `gnokey maketx ... -simulate`.
- **Requested Funding:** **$6,000** (Engineering + Test Suite + Spec)

### Milestone 2 — Off-Chain Go Infrastructure & Local Orchestration (Weeks 5–8)
- **Deliverables:**
  - `offchain/pkg/protocol`: Byte-for-byte compatible Go signing & packing codec.
  - `offchain/pkg/fetcher`: Multi-exchange REST adapters + trimmed-median outlier rejection.
  - `offchain/pkg/signer` & `cmd/astro-signer`: Standalone keygen & Ed25519 signer service.
  - `offchain/pkg/aggregator` & `cmd/astro-aggregator`: Pull-API HTTP server (`/v1/prices`, `/health`, `/metrics` in Prometheus format).
  - `offchain/pkg/relayer` & `cmd/astro-relayer`: Batching relayer with deviation/heartbeat rules and multi-RPC failover.
  - `offchain/deploy/`: Dockerfiles and `docker-compose.yml` running a 3-signer + aggregator + relayer + Prometheus stack.
- **Acceptance Criteria:**
  - `go test -v ./...` (and `CGO_ENABLED=1 go test -race ./...` on CGO-enabled hosts) passes across all off-chain packages with zero race conditions.
  - `go build ./...` compiles all 3 binaries cleanly with zero CGO dependencies.
  - Reviewers can spin up a local 3-signer cluster via `docker compose up --build` and query `/v1/prices` + `/metrics`.
- **Requested Funding:** **$6,000** (Off-chain Services + Failover Relayer + Docker/Monitoring)

### Milestone 3 — Public Testnet Deployment, Gas Benchmarks & Ecosystem Integration (Weeks 9–12)
- **Completed Live Proofs on Gno.land Mainnet (`gnoland-1`) & Onyx Testnet (`onyx-1`):**
  - **Mainnet (`gnoland-1`, `nym-astro000`):** 16/16 packages & realms (`oracle_v3`, `committee`, `fee_escrow`, `codec_v3`, `verifier_v3`, `oracle_v2`, `bolt_v2`, `por_v2`, `registry_v2`, `vrf`, `functions`, `demo_vault_v2`, `types_v2`, `ringbuf_v2`, `verifier_v2`, `gnoswap_twap`) active on-chain with a `2-of-3` multi-host validator cluster (`AstroTeam-Win-1`, `AstroTeam-VPS-1`, `AstroTeam-VPS-2`) and `oracle_v3.UpdateBatchBase64` verified at **`18,426,168` gas** (`-84.3%` vs `oracle_v2` `117,681,255` gas).
  - **Onyx Testnet Contracts (`onyx-1`):** Core packages (`types`, `verifier`, `ringbuf`, plus `v2` suite) and realms (`gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle` and `demo_vault`) deployed at blocks `1687276`–`1687291`, bootstrapped with 3-of-3 Ed25519 signers and 5 live CEX feeds (`GNOT/USD`, `BTC/USD`, `ETH/USD`, `USDC/USD`, `ATOM/USD`).
  - **Verified Live Transactions:** 3 multi-round `astro-push` batches (`144.9M`–`145.8M` gas, `158 B` steady-state storage delta), live `astro-relayer -gas-fee auto` batch (`TX /Q+doEWHw4n3cges2/DKQUxrCQMhhcITnQuIbnWqXi8=` at block `1701188`, auto-scaled `0.365 GNOT` fee vs `1.0 GNOT`), and atomic `demo_vault.EvaluatePositionWithPull` (`30,995,289` gas, `76 B` delta, `TX SpHad8zLv1HgPGVF6Fo1F6xOSnTWgFj7r1vHQ997lNg=`).
  - **Ecosystem & Security Tooling Completed:** Zero-dependency TypeScript Pull-SDK (`@astrooracle/sdk`) + Go Pull-SDK, native GnoSwap CLMM `OracleConsult` TWAP adapter (`p/astrooracle/gnoswap_twap`), `<1s` RFC 6455 WebSocket CEX streamer, Two-Step Admin Handover (`ProposeAdmin` -> `AcceptAdmin`), >4.14M Go fuzz executions, `0` npm vulnerabilities (`docs/AUDIT_REPORT.md`), and `3-of-5` Validator Onboarding Kit (`docs/VALIDATOR_ONBOARDING.md`).
- **Deliverables:**
  - Live deployment of `r/astrooracle/oracle` and `r/astrooracle/demo_vault` on public Gno.land testnet (`GNOT/USD`, `BTC/USD`, `ETH/USD`, `USDC/USD`, `ATOM/USD`).
  - 3–5 independent signer nodes (inviting community validators) running continuously with public Grafana/Prometheus status endpoints.
  - GnoSwap CLMM TWAP adapter integration tests & client Pull-SDK documentation for Gno dApp teams.
  - Comprehensive security checklist & audit-readiness report.
- **Acceptance Criteria:**
  - 14+ days of continuous testnet uptime with verifiable on-chain round history via `Render()` and live Prometheus alerts.
  - Successful end-to-end Pull-Oracle execution from an external dApp (`demo_vault`) on testnet.
- **Requested Funding:** **$6,000** (Testnet Ops + Validator Onboarding + Integration Guide)

**Total Grant Ask:** **$18,000** (3 milestones × $6,000 across 12 weeks).

---

## 4. Open Source Commitment

All smart contracts (Gno packages and realms), off-chain Go services, deployment manifests, and documentation are released under the **Apache-2.0** license in a public repository with reproducible build and test instructions.

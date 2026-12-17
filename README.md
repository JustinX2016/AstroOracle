# AstroOracle

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-indigo.svg)](LICENSE)
[![Live Dashboard](https://img.shields.io/badge/Live%20Dashboard-astroteam.site-0847f7)](https://www.astroteam.site)
[![Gno.land Mainnet](https://img.shields.io/badge/Gno.land%20Mainnet-16%2F16%20Active%20(nym--astro000)-10b981.svg)](https://gno.land/u/nym-astro000)
[![Onyx Testnet](https://img.shields.io/badge/Onyx%20Testnet-Staging%20Live-38bdf8.svg)](https://onyx.testnets.gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2)
[![Security Audit](https://img.shields.io/badge/Security-Audit%20%26%20Fuzz%20Verified-22d3ee.svg)](docs/AUDIT_REPORT.md)

**AstroOracle** is an open-source, M-of-N Ed25519 Pull + Push Hybrid Oracle, Single-Verification Merkle Batch (`v3`), and Full-Stack Data Layer built natively for **Gno.land Mainnet (`gnoland-1`)** and **Onyx Testnet (`onyx-1`)**.

It combines gas-efficient **v3 Merkle Batch** (`oracle_v3` + `codec_v3` + `verifier_v3`) and **v2 Pull-Oracle** verification in GnoVM (`crypto/ed25519` + `crypto/sha256`), bounded storage deposits via preallocated **Ring Buffers**, **Astro Bolt v2** sub-second commit-reveal streams, **Proof of Reserve (`por_v2`)**, **Verifiable Randomness (`vrf`)**, **Decentralized HTTPS Compute (`functions`)**, **GnoSwap CLMM TWAP** sanity checks, and a zero-CGO Go off-chain stack.

---

## Architecture Overview (`v3` + `v2`)

```text
[1. Data Sources]        Coinbase · Kraken · Binance.US · Bitstamp · KuCoin · OKX · Binance · Bybit
                                               │
[2. Validator Cluster]   Multi-Host Ed25519 Signers (2-of-3 Live on gnoland-1: Win-1 · VPS-1 · VPS-2)
                                               │
[3. Aggregator & Bolt]   Go Pull/v3 Aggregator (/api/mainnet/pull) · Bolt WS/SSE (/api/mainnet/bolt)
                         astro-relayer-v3 (0.025 GNOT/push cap · 2.0 GNOT min-balance guard)
                                               │
[4. Gno.land Mainnet]    v3 Core: p/astrooracle/{codec_v3, verifier_v3}
                         ├── r/astrooracle/{committee, fee_escrow, oracle_v3} (Merkle Batch: -84.3% to -97.1% gas)
                         └── v2 Modular Suite:
                             ├── r/astrooracle/oracle_v2   (VerifyAndUpdateIfNewer, Time-Scaled Breaker, TWAPStrict)
                             ├── r/astrooracle/bolt_v2     (Causal Commit-Reveal, Directional AcceptablePrice)
                             ├── r/astrooracle/{por_v2, registry_v2, vrf, functions, demo_vault_v2}
                             └── p/astrooracle/{types_v2, verifier_v2, ringbuf_v2, gnoswap_twap}
                                               │
[5. DeFi Consumers]      Lending Vaults · Perpetual Futures · Stablecoins · On-Chain Games
```

---

## Key Security & GnoVM Design Highlights

1. **Single-Verification Merkle Batch (`oracle_v3`):** Validators co-sign a single canonical 32-byte Merkle Root covering a multi-feed batch (`ASTRO_ORACLE_V3`), verifiable in one M-of-N Ed25519 quorum check plus O(log F) Merkle proofs. Measured live on `gnoland-1`: **`18,426,168` gas** (`-84.3%` vs `oracle_v2` `117,681,255` gas at 2-of-3, scaling to **`-97.1%` / `34.4×` lower** at 9 validators).
2. **Pull + Push Hybrid (`oracle_v2` & `oracle_v3`):** Protocols can atomically inject fresh M-of-N bundles via `UpdatePricePacked`, parallel-safe `VerifyAndUpdateIfNewer`, or `VerifyAndUpdatePullBase64`, while `astro-relayer-v3` pushes heartbeat/deviation batches cleanly.
3. **Committee Epochs & Fee Escrow (`committee`, `fee_escrow`):** Separates rotating validator committee governance from price storage and enables prepaid sponsor subscriptions with claimable validator `ugnot` rewards.
4. **Per-Signer Anti-Replay & Time-Scaled Circuit Breaker:** Tracks `lastSignerTs` per key and linearly widens allowed deviation (`DeviationStepBpsPerHr` up to `MaxDeviationCeilingBps <= 5000` bps) after prolonged pauses, with Admin `ForceSyncPricePacked` recovery.
5. **Astro Bolt v2 (Anti-Free-Option Commit-Reveal):** Enforces strict commit-reveal causality (`tick.Timestamp > commitTime`), directional `AcceptablePrice` limits, cancel locking during `MaxSettleWindowSec`, and `delete(activeOrders, id)` to reclaim GnoVM storage deposits while archiving into a 32-entry ring buffer.
6. **128-Bit Pure Integer Math (`U128` + `I128`) & Governance Isolation:** Zero external package dependencies and zero `float64` nondeterminism; two-tier `Guardian` emergency pause and two-step `ProposeAdmin` -> `AcceptAdmin` handover.

---

## Repository Structure

```text
AstroOracle/
├── README.md
├── LICENSE                          # Apache-2.0
├── docs/
│   ├── MAINNET_DEPLOYMENT.md        # Gno.land Mainnet (gnoland-1) 16/16 registry & relayer runbook
│   ├── ONYX_DEPLOYMENT.md           # Onyx Testnet (onyx-1) v2 + v1 registry & deployment guide
│   ├── API_REFERENCE.md             # Mainnet & Staging Pull, v3 Merkle, Bolt HTTP/SSE/WS, PoR, VRF, Functions APIs
│   ├── ARCHITECTURE.md              # v3 Merkle Batch + v2 Protocol spec, threat model & gas analysis
│   ├── AUDIT_REPORT.md              # Security & vulnerability audit report (>4.14M fuzz runs)
│   ├── GNOSWAP_TWAP.md              # GnoSwap CLMM OracleConsult TWAP cross-check guide
│   ├── GRANT_PROPOSAL.md            # Technical grant specification
│   ├── GRANT_SUBMISSION_PR.md       # Grant PR summary template
│   ├── MIGRATION_V1_TO_V2.md        # Breaking ABI/JSON changes & v1 -> v2 cutover checklist
│   ├── PERPS_INTEGRATION.md         # End-to-end Perpetual Futures (Commit-Reveal + aUSDC) guide
│   ├── PRODUCTION_DEPLOY.md         # Nginx + systemd VPS + Cloudflare Tunnel / Pages production guide
│   └── SECURITY_GOVERNANCE.md       # Threat model, 2-step Admin handover & fuzz audit checklist
│   └── VALIDATOR_ONBOARDING.md      # Community validator onboarding kit (3-of-5 -> 5-of-9 mesh)
├── scripts/
│   ├── deploy-mainnet-full.ps1      # Mainnet (gnoland-1) full p/ + r/ deployment & manifest generator
│   ├── deploy-v3.ps1                # Modular v3 core deployer (codec_v3, verifier_v3, committee, fee_escrow, oracle_v3)
│   ├── deploy-onyx.ps1              # Namespace rewriter, Onyx addpkg deployer & bootstrapper
│   ├── deploy-phase-hj.ps1          # Registry v2, VRF & Functions deployer
│   ├── rotate-module-keys.ps1       # Operational module key rotation helper
│   ├── onboard-validator.{sh,ps1}   # Validator setup scripts (Docker Compose / Windows)
│   └── run-local.ps1                # One-command launcher for local devnet or Onyx off-chain stack
├── sdk/ts/                          # @astrooracle/sdk v0.4.0 (forMainnet + forOnyx + v3 Merkle + Bolt + VRF + Functions)
├── web/                             # React + TypeScript + Vite Dashboard, Node API server (server/node-server.mjs) & Adena UI
├── gno/
│   ├── gnowork.toml
│   ├── p/astrooracle/
│   │   ├── codec_v3/                # Binary v3 Merkle batch codec & domain tag (ASTRO_ORACLE_V3)
│   │   ├── verifier_v3/             # Single-verification Ed25519 committee & Merkle inclusion verifier
│   │   ├── types_v2/                # Canonical V1 domain codec, U128 & signed I128, ScalePrice
│   │   ├── verifier_v2/             # M-of-N Ed25519 quorum & median verifier
│   │   ├── ringbuf_v2/              # Bounded ring buffer & strict window TWAP
│   │   ├── gnoswap_twap/            # Native GnoSwap CLMM OracleConsult TWAP sanity adapter
│   │   └── {types,verifier,ringbuf}/# Legacy v1 packages (preserved on onyx-1)
│   └── r/astrooracle/
│       ├── committee/               # Epoch-based validator committee registry & threshold governance
│       ├── fee_escrow/              # Sponsor subscription escrow & claimable validator ugnot rewards
│       ├── oracle_v3/               # Single-verification Merkle Batch Oracle realm
│       ├── oracle_v2/               # Core v2 Oracle realm (VerifyAndUpdateIfNewer, ForceSync, TWAPStrict)
│       ├── bolt_v2/                 # Hardened 2-phase Commit-Reveal realm (directional slippage)
│       ├── por_v2/                  # Proof of Reserve custodial attestation & mint-guard realm
│       ├── registry_v2/             # Decentralized validator application & metadata registry
│       ├── vrf/                     # Verifiable Random Function request/fulfillment realm
│       ├── functions/               # Decentralized HTTPS compute job request/response realm
│       ├── demo_vault_v2/           # Parallel-safe VerifyAndUpdateIfNewer lending vault
│       └── {oracle,bolt,demo_vault,por,registry}/ # Legacy v1 realms (preserved on onyx-1)
└── offchain/
    ├── go.mod                       # Zero-CGO, pure Go stdlib
    ├── scripts/                     # Windows 24/7 Validator + Cloudflare Tunnel automation & guide
    ├── pkg/
    │   ├── client/                  # Go Pull-SDK + Bolt causal client + TrimToQuorum
    │   ├── protocol/                # Byte-for-byte v1 & v3 Merkle signing/packing codec + Go fuzz tests
    │   ├── fetcher/                 # 8-CEX REST + sub-second RFC6455 WebSocket streamers
    │   ├── signer/                  # Independent Ed25519 signer service (v1 + /v3/cosign)
    │   ├── aggregator/              # Pull-API & v3 Merkle Batch HTTP server + Prometheus /metrics
    │   ├── bolt/                    # High-frequency Bolt HTTP/SSE/WS server + federated ingest
    │   ├── por/                     # Custodial Proof of Reserve verification & attestations
    │   ├── keeper/                  # Autonomous Bolt commit-reveal keeper engine
    │   └── relayer/                 # Auto-gas/fee Gno.land relayer, balance RPC & webhook alerts
    ├── cmd/
    │   ├── astro-signer/            # Standalone Ed25519 validator daemon
    │   ├── astro-aggregator/        # Main Pull & v3 Merkle Batch HTTP server
    │   ├── astro-bolt/              # High-frequency Bolt WS/SSE gateway
    │   ├── astro-relayer-v3/        # Lightweight Mainnet oracle_v3 Merkle relayer (min_balance guard)
    │   ├── astro-relayer/           # v2 batch heartbeat/deviation relayer
    │   ├── astro-keeper/            # 2-phase commit-reveal keeper binary
    │   └── astro-push/              # Multi-round RPC CEX fetcher + M-of-N pusher
    └── deploy/                      # Dockerfiles, Caddy HTTPS, Prometheus alerts & compose manifests
```

---

## Live on Gno.land Mainnet (`gnoland-1`) & Onyx Staging

- **Live Web Dashboard:** https://www.astroteam.site
- **Mainnet Namespace (`16/16` Active):** [`https://gno.land/u/nym-astro000`](https://gno.land/u/nym-astro000) (verified manifest: [`mainnet-deployments.json`](https://www.astroteam.site/mainnet-deployments.json))
- **Core `oracle_v3` Realm (Merkle Batch):** [`gno.land/r/nym-astro000/astrooracle/oracle_v3`](https://gno.land/r/nym-astro000/astrooracle/oracle_v3)
- **Core `oracle_v2` Realm (Compatibility / TWAP):** [`gno.land/r/nym-astro000/astrooracle/oracle_v2`](https://gno.land/r/nym-astro000/astrooracle/oracle_v2)
- **Full-Stack Mainnet Modules:** `committee`, `fee_escrow`, `bolt_v2`, `por_v2`, `registry_v2`, `vrf`, `functions`, `demo_vault_v2`
- **Active Mainnet Quorum:** **`2-of-3` Multi-Host Cluster** (`committee` Epoch `#5`: `AstroTeam-Win-1` `ap-southeast`, `AstroTeam-VPS-1` `us-east`, `AstroTeam-VPS-2` `eu-central`).
- **Live Mainnet Gas Benchmark (`5` Feeds × `2-of-3`):** `oracle_v3.UpdateBatchBase64` uses **`18,426,168` gas** (`-84.3%` vs `oracle_v2` `117,681,255` gas), fed by isolated `astro-relayer-v3` (`g1mnhu9pzpj56w7vvcrtzry49cgnapf5h2x4u4er`).
- **Live Mainnet APIs:** `/api/mainnet/pull`, `/api/mainnet/bolt`, `/api/mainnet/relayer/health`, plus [docs/MAINNET_DEPLOYMENT.md](docs/MAINNET_DEPLOYMENT.md) and [docs/ONYX_DEPLOYMENT.md](docs/ONYX_DEPLOYMENT.md).

---

## Quickstart

### 1. Run On-chain GnoVM Tests
```powershell
cd gno
gno test -v ./...
```

### 2. Run Off-chain Go Tests & Build Binaries
```powershell
cd offchain
go test -v -count=1 ./...
go build ./...
```
*(Optional on CGO-enabled hosts: `CGO_ENABLED=1 go test -v -race ./...`.)*

### 3. Run `@astrooracle/sdk` TypeScript Tests
```powershell
cd sdk/ts
npm install
npm test
```

### 4. Run Web UI & Deploy to Mainnet or Onyx
```powershell
cd web
npm install
npm run dev
```
See [docs/MAINNET_DEPLOYMENT.md](./docs/MAINNET_DEPLOYMENT.md), [docs/ONYX_DEPLOYMENT.md](./docs/ONYX_DEPLOYMENT.md), and [offchain/scripts/WINDOWS_VALIDATOR_GUIDE.md](./offchain/scripts/WINDOWS_VALIDATOR_GUIDE.md) for deployment and 24/7 validator operation:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy-onyx.ps1 -Namespace "<your-g1-addr-or-username>" -KeyName "<your-key>" -Bootstrap
powershell -ExecutionPolicy Bypass -File .\scripts\run-local.ps1 -Mode onyx -RealmPath "gno.land/r/<your-namespace>/astrooracle/oracle_v2"
```

---

## License

Licensed under the [Apache License, Version 2.0](./LICENSE).

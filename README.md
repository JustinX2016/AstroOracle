# AstroOracle

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-indigo.svg)](LICENSE)
[![Live Dashboard](https://img.shields.io/badge/Live%20Dashboard-astroteam.site-0847f7)](https://www.astroteam.site)
[![Gno.land Onyx Testnet](https://img.shields.io/badge/Onyx%20Testnet-oracle__v2%20Live-10b981.svg)](https://onyx.testnets.gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2)
[![Security Audit](https://img.shields.io/badge/Security-Audit%20%26%20Fuzz%20Verified-22d3ee.svg)](docs/AUDIT_REPORT.md)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FJustinX2016%2FAstroOracle&root-directory=web&project-name=astro-oracle-web)

**AstroOracle** is an open-source, M-of-N Ed25519 Pull + Push Hybrid Oracle & High-Frequency Execution Layer built natively for **Gno.land** (`onyx-1` / `gnoland-1`).

It combines gas-efficient **Pull-Oracle** cryptographic verification in GnoVM (`crypto/ed25519` + `crypto/sha256`), bounded storage deposits via fixed-capacity **Ring Buffers**, **Astro Bolt v2** sub-second commit-reveal streams, **Proof of Reserve** custody attestations, **GnoSwap TWAP** sanity checking, and a zero-CGO Go off-chain stack.

---

## Architecture Overview (v2)

```text
[1. Data Sources]       Coinbase · Kraken · Binance.US · Bitstamp · KuCoin · OKX · Binance · Bybit
                                              │
[2. Signer Network]     M-of-N Independent Go Signers (4/3 Live on Onyx, incl. AstroTeam Validator)
                                              │
[3. Aggregator & Bolt]  Pull-API (/api/pull) · Bolt WS/SSE (/api/bolt) · Auto-Restart Relayer
                                              │
[4. Gno.land On-chain]  p/astrooracle/{types_v2, verifier_v2, ringbuf_v2} + r/astrooracle/oracle_v2
                        ├── Per-Signer Anti-Replay (lastSignerTs) & Time-Scaled Circuit Breaker
                        ├── VerifyAndUpdateIfNewer (Parallel Same-Block DeFi Safe)
                        ├── GetPriceNormalized (6/8/18 dec) & GetTWAPStrict + I128 Safe Math
                        ├── r/astrooracle/bolt_v2 (Directional AcceptablePrice, Active Delete)
                        └── r/astrooracle/{por, registry} + Two-Tier Admin/Guardian Governance
                                              │
[5. DeFi Consumers]     DeFi Lending Vaults (demo_vault / demo_vault_v2) & Perpetual Futures
```

---

## Key Security & GnoVM Design Highlights

1. **Pull + Push Hybrid (`oracle_v2`):** Protocols can atomically inject fresh M-of-N bundles via `UpdatePricePacked` or parallel-safe `VerifyAndUpdateIfNewer`, while the cron relayer pushes heartbeats/deviations only when needed.
2. **Per-Signer Anti-Replay & Time-Scaled Circuit Breaker:** `oracle_v2` tracks `lastSignerTs` per public key and linearly widens allowed deviation (`DeviationStepBpsPerHr` up to `MaxDeviationCeilingBps <= 5000` bps) after prolonged pauses, with Admin `ForceSyncPricePacked` recovery.
3. **Astro Bolt v2 (Anti-Free-Option Commit-Reveal):** Enforces 1-block commit-reveal causality (`tick.Timestamp > commitTime`), directional `AcceptablePrice` slippage bounds, cancel locking during `MaxSettleWindowSec`, and `delete(activeOrders, id)` to reclaim GnoVM storage deposits while archiving to a 32-entry ring buffer.
4. **Native `Ed25519` + Canonical Domain Separation:** Verifies `SHA256("ASTRO_ORACLE_V1" || chainID || realmPath || feedID || price || decimals || timestamp)` directly in GnoVM stdlib, preventing cross-chain and cross-realm replay (`v1` vs `v2` signatures are strictly isolated by `realmPath`).
5. **128-bit Pure Integer Math (`U128` + `I128`):** Built exclusively on GnoVM stdlib `math/bits` — supporting perpetual funding indices, unrealized PnL, and fixed-point scaling with zero external dependencies or nondeterministic floats.
6. **Two-Tier Governance & Two-Step Admin Handover:** `Guardian` can emergency-pause globally or per feed; `Admin` supports `ProposeAdmin` -> `AcceptAdmin` handover to a multisig/DAO.

---

## Repository Structure

```text
AstroOracle/
├── README.md
├── LICENSE                          # Apache-2.0
├── docs/
│   ├── API_REFERENCE.md             # Pull, Bolt HTTP/SSE/WS, PoR & Relayer endpoint specs
│   ├── ARCHITECTURE.md              # v2 Protocol spec, threat model, gas & storage deposit notes
│   ├── AUDIT_REPORT.md              # Security & vulnerability audit report (>4.14M fuzz runs)
│   ├── GNOSWAP_TWAP.md              # GnoSwap CLMM OracleConsult TWAP cross-check guide
│   ├── GRANT_PROPOSAL.md              # Technical grant specification for gnolang/grants
│   ├── GRANT_SUBMISSION_PR.md       # Copy-paste PR template for gnolang/grants application
│   ├── MIGRATION_V1_TO_V2.md        # Breaking ABI/JSON changes & v1 -> v2 cutover checklist
│   ├── ONYX_DEPLOYMENT.md           # Onyx Testnet (onyx-1) v2 + v1 registry & deployment guide
│   ├── PERPS_INTEGRATION.md         # End-to-end Perpetual Futures (Commit-Reveal + aUSDC) guide
│   ├── PRODUCTION_DEPLOY.md         # Vercel + 24/7 VPS / Cloudflare Tunnel deployment guide
│   ├── SECURITY_GOVERNANCE.md       # Threat model, 2-step Admin handover & fuzz audit checklist
│   └── VALIDATOR_ONBOARDING.md      # Community validator onboarding kit & registry.ApplyAsSigner
├── scripts/
│   ├── deploy-onyx.ps1              # Namespace rewriter, Onyx addpkg deployer & bootstrapper
│   └── run-local.ps1                # One-command launcher for local devnet or Onyx off-chain stack
├── sdk/ts/                          # @astrooracle/sdk v0.2.0 TypeScript Pull + Bolt v2 SDK + tests
├── web/                             # React + TypeScript + Vite Dashboard, APIs (/api/*) & Adena UI
├── gno/
│   ├── gnowork.toml
│   ├── p/astrooracle/
│   │   ├── types_v2/                # Canonical V1 domain codec, U128 & signed I128, ScalePrice
│   │   ├── verifier_v2/             # M-of-N Ed25519 quorum & median verifier
│   │   ├── ringbuf_v2/              # Bounded ring buffer & strict window TWAP
│   │   ├── gnoswap_twap/            # Native GnoSwap CLMM OracleConsult TWAP sanity adapter
│   │   └── {types,verifier,ringbuf}/# Legacy v1 packages (preserved on onyx-1)
│   └── r/astrooracle/
│       ├── oracle_v2/               # Core v2 Oracle realm (time-scaled breaker, ForceSync, TWAPStrict)
│       ├── bolt_v2/                 # Hardened 2-phase Commit-Reveal realm (directional slippage)
│       ├── demo_vault_v2/           # Parallel-safe VerifyAndUpdateIfNewer vault (live on onyx-1)
│       ├── por/                     # Proof of Reserve custodial attestation & mint-guard realm
│       ├── registry/                # Validator / Signer onboarding registry realm
│       └── {oracle,bolt,demo_vault}/# Legacy v1 realms (preserved on onyx-1)
└── offchain/
    ├── go.mod                       # Zero-CGO, pure Go stdlib
    ├── scripts/                     # Windows 24/7 Validator + Cloudflare Tunnel automation
    ├── pkg/
    │   ├── client/                  # Go Pull-SDK + Bolt causal client + TrimToQuorum
    │   ├── protocol/                # Byte-for-byte signing/packing codec + Go fuzz tests
    │   ├── fetcher/                 # 8-CEX REST + sub-second RFC6455 WebSocket streamers
    │   ├── signer/                  # Independent Ed25519 signer service
    │   ├── aggregator/              # Pull-API HTTP server & Prometheus /metrics
    │   ├── bolt/                    # High-frequency Bolt HTTP/SSE/WS server + federated ingest
    │   └── relayer/                 # Auto-gas/fee Onyx relayer, balance RPC & webhook alerts
    ├── cmd/
    │   ├── astro-signer/
    │   ├── astro-aggregator/
    │   ├── astro-bolt/
    │   ├── astro-relayer/
    │   └── astro-push/              # Multi-round Onyx/RPC CEX fetcher + M-of-N pusher
    └── deploy/                      # Dockerfiles, Caddy HTTPS, Prometheus alerts & Onyx compose
```

---

## Live on Gno.land Onyx Testnet (`onyx-1`)

- **Live Web Dashboard:** https://www.astroteam.site
- **Core `oracle_v2` Realm:** `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2` ([GnoWeb](https://onyx.testnets.gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2))
- **Astro Bolt v2 Realm:** `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2`
- **Proof of Reserve (`por`) & Registry (`registry`):** Deployed at heights `1705973` / `1705974`
- **Consumer Vault (`demo_vault_v2`):** `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault_v2` (height `1775746`, enabled `1775755`, TX `/IyCHnkeiRQ3is/gJnF79JUGG5HQ/cq5iFCPBccj1Kk=`, gas `7,926,890`).
- **Active Quorum:** **4 authorized signers / Threshold 3** (`signer-1`, `signer-2`, `signer-3`, and `AstroTeam` live Windows 24/7 validator via Cloudflare Tunnel).
- **Round 1 v2 Benchmark:** 5 feeds (`ATOM/USD`, `BTC/USD`, `ETH/USD`, `GNOT/USD`, `USDC/USD`) pushed via `UpdatePricesBatchPacked` at height `1772891`, Gas Used `170,215,719`, TX `AMPkpVf3OCpR7p4oIYJJ/ennoTJ9D/Rnbw4c0KJEMoc=`. See [docs/ONYX_DEPLOYMENT.md](docs/ONYX_DEPLOYMENT.md) for every package/realm height and TX hash.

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

### 4. Run Web UI & Deploy to Onyx Testnet (`onyx-1`)
```powershell
cd web
npm install
npm run dev
```
Deploy your own namespace to **Gno.land Onyx Testnet (`onyx-1`)** (see [docs/ONYX_DEPLOYMENT.md](./docs/ONYX_DEPLOYMENT.md) and [offchain/scripts/WINDOWS_VALIDATOR_GUIDE.md](./offchain/scripts/WINDOWS_VALIDATOR_GUIDE.md)):
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy-onyx.ps1 -Namespace "<your-g1-addr-or-username>" -KeyName "<your-key>" -Bootstrap
powershell -ExecutionPolicy Bypass -File .\scripts\run-local.ps1 -Mode onyx -RealmPath "gno.land/r/<your-namespace>/astrooracle/oracle_v2"
```

---

## License

Licensed under the [Apache License, Version 2.0](./LICENSE).

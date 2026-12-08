# AstroOracle

[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-indigo.svg)](LICENSE)
[![Live Dashboard](https://img.shields.io/badge/Live%20Dashboard-Vercel-000000?logo=vercel)](https://astro-oracle-six.vercel.app)
[![Gno.land Onyx Testnet](https://img.shields.io/badge/Onyx%20Testnet-Live-10b981.svg)](https://onyx.testnets.gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle)
[![Security Audit](https://img.shields.io/badge/Security-Audit%20%26%20Fuzz%20Verified-22d3ee.svg)](docs/AUDIT_REPORT.md)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FJustinX2016%2FAstroOracle&root-directory=web&project-name=astro-oracle-web)

**AstroOracle** is an open-source, M-of-N Ed25519 Pull + Push Hybrid Oracle built natively for **Gno.land** (`gnoland-1`).

It combines gas-efficient **Pull-Oracle** cryptographic verification in GnoVM (`crypto/ed25519` + `crypto/sha256`), bounded storage deposits via fixed-capacity **Ring Buffers**, **GnoSwap TWAP** sanity checking, and a zero-CGO Go off-chain stack (multi-CEX trimmed-median fetcher, stateless Ed25519 signers, HTTP Pull-API aggregator with Prometheus `/metrics`, and Push-Heartbeat + Deviation relayer with RPC failover).

---

## Architecture Overview

```text
[1. Data Sources]       Binance · Coinbase · Kraken · OKX · Bybit · KuCoin (Public REST)
                                              │
[2. Signer Network]     M-of-N Independent Go Signers (Trimmed Median + Ed25519)
                                              │
[3. Aggregator & Relay] Pull-API HTTP Server (/v1/prices, /metrics) ──► Relayer (Heartbeat/Deviation)
                                              │
[4. Gno.land On-chain]  p/astrooracle/{types, verifier, ringbuf} + r/astrooracle/oracle
                        ├── M-of-N Ed25519 Verification & On-chain Median
                        ├── Replay / Future-Skew / Duplicate-Signer / Circuit-Breaker Guards
                        ├── Bounded Ring Buffer Storage & On-chain TWAP
                        ├── Optional GnoSwap-compatible TWAP Cross-Check
                        └── Native Render() Dashboard + Two-Tier Admin/Guardian Governance
                                              │
[5. DeFi Consumers]     r/astrooracle/demo_vault (Atomic Pull-and-Evaluate Lending Demo)
```

---

## Key Security & GnoVM Design Highlights

1. **Pull + Push Hybrid:** DeFi protocols can embed fresh signed observations atomically inside user transactions (`UpdatePricePacked` + `GetPriceStrict`), while the relayer pushes heartbeats/deviations only when needed.
2. **Native `Ed25519` + Canonical Domain Separation:** Uses GnoVM's gas-calibrated `crypto/ed25519` over `SHA256("ASTRO_ORACLE_V1" || chainID || realmPath || feedID || price || decimals || timestamp)` to prevent cross-chain and cross-realm replay attacks.
3. **Individual Signed Observations + On-Chain Median:** Each signer signs independently without requiring off-chain P2P consensus; the on-chain verifier deduplicates signers, checks quorum `M-of-N`, bounds timestamp spread, and takes the deterministic median.
4. **Bounded Storage Deposit (`ringbuf`):** Each feed preallocates a fixed-size ring buffer so historical updates overwrite oldest slots rather than growing AVL state infinitely.
5. **Two-Tier Governance:** `Admin` manages feeds, signers, thresholds, and unpausing; `Guardian` can only trigger `EmergencyPause` / `EmergencyPauseFeed` and cannot alter signers or unpause.
6. **Zero-Dependency GnoVM Stdlib Core:** All on-chain packages (`types`, `verifier`, `ringbuf`) use only GnoVM standard libraries (`crypto/ed25519`, `crypto/sha256`, `math/bits`, `sort`, `chain`), making `gno test` 100% self-contained and offline-reproducible.

---

## Repository Structure

```text
AstroOracle/
├── README.md
├── LICENSE                          # Apache-2.0
├── docs/
│   ├── ARCHITECTURE.md              # Protocol spec, threat model, gas & storage deposit notes
│   ├── AUDIT_REPORT.md              # Security & vulnerability audit report (>4.14M fuzz runs)
│   ├── GNOSWAP_TWAP.md              # GnoSwap CLMM OracleConsult TWAP cross-check guide
│   ├── GRANT_PROPOSAL.md            # Technical grant specification for gnolang/grants
│   ├── GRANT_SUBMISSION_PR.md       # Copy-paste PR template for gnolang/grants application
│   ├── ONYX_DEPLOYMENT.md           # Onyx Testnet (onyx-1) deployment & operations guide
│   ├── PRODUCTION_DEPLOY.md         # Cloudflare Pages/Vercel + 24/7 VPS Caddy/Prometheus guide
│   ├── SECURITY_GOVERNANCE.md       # Threat model, 2-step Admin handover & fuzz audit checklist
│   └── VALIDATOR_ONBOARDING.md      # Community validator 3-of-5 decentralization onboarding kit
├── scripts/
│   ├── deploy-onyx.ps1              # Namespace rewriter, Onyx addpkg deployer & bootstrapper
│   └── run-local.ps1                # One-command launcher for local devnet or Onyx off-chain stack
├── sdk/ts/                          # @astrooracle/sdk zero-dep TypeScript Pull-SDK + tests
├── web/                             # React + TypeScript + Vite Web Dashboard & Adena Wallet UI
├── gno/
│   ├── gnowork.toml
│   ├── p/astrooracle/
│   │   ├── types/                   # Canonical payload codec, PriceData, U128 math/bits DeviationBps
│   │   ├── verifier/                # M-of-N Ed25519 quorum & median verifier
│   │   ├── ringbuf/                 # Fixed-capacity ring buffer & on-chain TWAP
│   │   └── gnoswap_twap/            # Native GnoSwap CLMM OracleConsult TWAP sanity adapter
│   └── r/astrooracle/
│       ├── oracle/                  # Core Oracle realm, 2-step governance, TWAP guard, Render()
│       └── demo_vault/              # Atomic Pull-Oracle DeFi consumer demo realm
└── offchain/
    ├── go.mod                       # Zero-CGO, pure Go stdlib
    ├── pkg/
    │   ├── client/                  # Go Pull-SDK client for off-chain bots/services
    │   ├── protocol/                # Byte-for-byte signing/packing codec + Go fuzz tests
    │   ├── fetcher/                 # Multi-CEX REST + <1s RFC6455 WebSocket price streamers
    │   ├── signer/                  # Independent Ed25519 signer service
    │   ├── aggregator/              # Pull-API HTTP server & Prometheus /metrics
    │   └── relayer/                 # Auto-gas/fee Onyx relayer, balance RPC & webhook alerts
    ├── cmd/
    │   ├── astro-signer/
    │   ├── astro-aggregator/
    │   ├── astro-relayer/
    │   └── astro-push/              # Multi-round Onyx/RPC CEX fetcher + M-of-N pusher
    └── deploy/                      # Dockerfiles, Caddy HTTPS, Prometheus alerts & Onyx compose
```

---

## Live on Gno.land Onyx Testnet (`onyx-1`)

- **Live Web Dashboard (Vercel):** https://astro-oracle-six.vercel.app
- **Oracle Realm:** `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle`
- **Demo Vault Realm:** `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault`
- **GnoWeb Live View:** https://onyx.testnets.gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle
- **Benchmark Proof:** 3-of-3 Ed25519 quorum verified live across 5 feeds (`158 bytes` steady-state storage delta per 5-feed batch) and atomic `demo_vault.EvaluatePositionWithPull` (`30,995,289` gas, TX `SpHad8zLv1HgPGVF6Fo1F6xOSnTWgFj7r1vHQ997lNg=`). See [docs/ONYX_DEPLOYMENT.md](docs/ONYX_DEPLOYMENT.md) for all block heights and TX hashes, and [docs/PRODUCTION_DEPLOY.md](docs/PRODUCTION_DEPLOY.md) for 24/7 VPS + Cloudflare Pages/Vercel hosting.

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

### 3. Run Web UI & Deploy to Onyx Testnet (`onyx-1`)
Install and build/run the Web Dashboard:
```powershell
cd web
npm install
npm run dev
```
Deploy to **Gno.land Onyx Testnet (`onyx-1`)** (see [docs/ONYX_DEPLOYMENT.md](./docs/ONYX_DEPLOYMENT.md) for full details):
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy-onyx.ps1 -Namespace "<your-g1-addr-or-username>" -KeyName "<your-key>" -Bootstrap
powershell -ExecutionPolicy Bypass -File .\scripts\run-local.ps1 -Mode onyx -RealmPath "gno.land/r/<your-namespace>/astrooracle/oracle"
```

### 4. Run Local Off-chain Stack (CLI or Docker Compose)
Generate signer keys:
```powershell
cd offchain
go run ./cmd/astro-signer -keygen
```

Start a local 3-signer + aggregator + dry-run relayer + Prometheus stack:
```bash
cd offchain/deploy
docker compose up --build
```

---

## License

Licensed under the [Apache License, Version 2.0](./LICENSE).

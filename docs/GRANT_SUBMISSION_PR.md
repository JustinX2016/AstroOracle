# Grant Application: AstroOracle — M-of-N Ed25519 Pull + Push Hybrid Oracle for Gno.land

## Summary

- **Project:** AstroOracle
- **Applicant / Maintainer:** [`@JustinX2016`](https://github.com/JustinX2016)
- **Repository (Apache-2.0):** https://github.com/JustinX2016/AstroOracle
- **Live Web Dashboard:** https://www.astroteam.site
- **Live Mainnet Namespace (`gnoland-1` · 16/16 Active):** [`https://gno.land/u/nym-astro000`](https://gno.land/u/nym-astro000) (`oracle_v3` + `oracle_v2` + full suite)
- **Live Onyx Oracle Realm (`onyx-1`):** https://onyx.testnets.gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2
- **Grant Ask:** **$18,000 USD** across 3 milestones (12 weeks)

**AstroOracle** is an open-source, gas-calibrated **Pull + Push Hybrid M-of-N Ed25519 Oracle** engineered specifically for **GnoVM** (`gnoland-1` and `onyx-1`):
- **Pull-Oracle First:** DeFi consumers attach signed price observations directly inside user transactions (`oracle.UpdatePricePacked` + `oracle.GetPriceStrict`), paying gas on demand.
- **Native Ed25519 + Domain Separation:** Uses GnoVM stdlib `crypto/ed25519.Verify` over `SHA256("ASTRO_ORACLE_V1" || chainID || realmPath || feedID || price || decimals || timestamp)`.
- **Bounded Storage Deposit (`ringbuf`):** Fixed-capacity per-feed ring buffer overwrites oldest slots in-place (`158 B` steady-state storage delta for 5 feeds on Onyx).
- **GnoSwap CLMM TWAP Cross-Check (`gnoswap_twap`):** Deterministic `math/bits` tick math integrated directly with `gno.land/r/gnoswap/pool.OracleConsult`.
- **Zero-CGO Pure Go Stack:** `<1s` RFC 6455 WebSocket CEX streamer (Binance/Coinbase/OKX/Bybit + Kraken/KuCoin REST fallback), stateless `astro-signer`, Prometheus `/metrics` Pull-API, and auto-gas `astro-relayer`.

---

## Verifiable Live Proofs (Open-Sourced & Deployed on `gnoland-1` + `onyx-1`)

| Proof | Reference / Value |
| :--- | :--- |
| **Live Web Dashboard** | https://www.astroteam.site (reads live Mainnet & Onyx RPC + Adena Wallet) |
| **Gno.land Mainnet (`gnoland-1`, `nym-astro000`)** | **16/16 packages & realms active** ([`MAINNET_DEPLOYMENT.md`](./MAINNET_DEPLOYMENT.md)); `oracle_v3.UpdateBatchBase64` verified at **`18,426,168` gas** (`-84.3%` vs `oracle_v2` `117,681,255` gas; TX `CcxT1/hGdLW9ZJEGtiV+WiHf2yIs/SNbSEkI+RfhQUI=`) |
| **Mainnet Validator Committee (`2-of-3`)** | Multi-host cluster (`AstroTeam-Win-1`, `AstroTeam-VPS-1`, `AstroTeam-VPS-2`), `committee` Epoch `#5`, isolated `astro-relayer-v3` |
| **Oracle Realm (`onyx-1`)** | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle` (Height `1687290`, `33.55M` gas) |
| **Demo Lending Vault (`onyx-1`)** | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault` (Height `1687291`, `7.49M` gas) |
| **Core Packages (`onyx-1`)** | `p/.../astrooracle/{types, verifier, ringbuf}` (Heights `1687276`–`1687289`) |
| **Auto-Gas Relayer Batch Push (5 feeds × 3 sigs)** | Height `1701188` · Gas `145,860,376` (`0.365 GNOT` auto fee) · TX `/Q+doEWHw4n3cges2/DKQUxrCQMhhcITnQuIbnWqXi8=` |
| **Atomic DeFi Pull (`demo_vault`)** | `EvaluatePositionWithPull` (`48.00%` LTV, `healthy=true`) · Height `1687494` · `30,995,289` gas (`76 B` delta) · TX `SpHad8zLv1HgPGVF6Fo1F6xOSnTWgFj7r1vHQ997lNg=` |
| **Client Pull-SDKs** | Zero-dep `@astrooracle/sdk` (`sdk/ts/`) + Go Pull-SDK (`offchain/pkg/client/`) |
| **Security & Fuzz Audit** | `docs/AUDIT_REPORT.md` — `>4.14M` Go fuzz executions, `0` crashes, `0` npm vulnerabilities |
| **Validator Decentralization Kit** | `docs/VALIDATOR_ONBOARDING.md` + `scripts/onboard-validator.{sh,ps1}` for `3-of-5` onboarding |

---

## Architecture Overview

```text
[6 CEX Streams (<1s WS + REST)] ─► [M-of-N astro-signer Nodes (Ed25519)]
                                            │
                                            ▼
[DeFi User / @astrooracle/sdk] ◄── [astro-aggregator Pull-API + /metrics] ──► [astro-relayer (auto-gas + alerts)]
         │                                                                                │
         └──────────────────────────► [r/astrooracle/oracle (GnoVM)] ◄────────────────────┘
                                       ├── Ed25519 Quorum + Replay/Skew/Spread Guards
                                       ├── 128-bit Circuit Breaker + GnoSwap TWAP Check
                                       └── Bounded RingBuffer Storage + Two-Step Admin/Guardian
```

---

## Milestones & Funding Breakdown (**$18,000**)

1. **Milestone 1 ($6,000) — Core On-Chain Packages, Realms & Specification *(Code Complete & Deployed on Onyx)*:**
   `types`, `verifier`, `ringbuf`, `gnoswap_twap`, `oracle` (2-step governance + TWAP cross-check + `Render()`), `demo_vault`, `ARCHITECTURE.md`, and `gno test` verification.
2. **Milestone 2 ($6,000) — Off-Chain Go Infrastructure, WebSocket Streaming & Pull-SDKs *(Code Complete & Audited)*:**
   `protocol`, `fetcher` (RFC 6455 WS + 6 CEX REST), `signer`, `aggregator` (`/v1/prices`, `/metrics`, RPC proxy), `relayer` (`gnokey v1.8.1`, auto-gas, balance RPC, webhooks), Docker/Caddy/Prometheus stack, `@astrooracle/sdk`, Go fuzz suite, and `AUDIT_REPORT.md`.
3. **Milestone 3 ($6,000) — 24/7 Testnet Ops, `3-of-5` Community Validator Decentralization & DeFi Integrations *(In Progress)*:**
   14+ days continuous multi-validator `3-of-5` uptime on Onyx (`VALIDATOR_ONBOARDING.md`), live GnoSwap TWAP pool binding, DeFi consumer integrations (CDP stablecoins, lending, perps), and pre-mainnet audit preparation.

---

## 2-Minute Reviewer Verification

```bash
git clone https://github.com/JustinX2016/AstroOracle.git
cd AstroOracle

# 1. Verify all 6 on-chain GnoVM packages & realms (zero external dependencies)
(cd gno && gno test -v ./...)

# 2. Verify zero-CGO Go services & fuzz targets
(cd offchain && go vet ./... && go test -v -count=1 ./...)

# 3. Verify TypeScript Pull-SDK & Web UI
(cd sdk/ts && npm install && npm test)
(cd web && npm install && npm run build)

# 4. Query live Mainnet & Onyx state directly
curl -s https://gno.land/r/nym-astro000/astrooracle/oracle_v3
curl -s https://www.astroteam.site/api/mainnet/pull/v3/batch
curl -s https://onyx.testnets.gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2
```

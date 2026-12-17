# AstroOracle on Gno.land Mainnet (`gnoland-1`)

This document serves as the canonical Mainnet deployment registry, validator committee reference, and relayer operations guide for **AstroOracle** on **Gno.land Mainnet (`gnoland-1`)**.

---

## 1. Mainnet Network & Public API Reference

| Parameter | Value |
| :--- | :--- |
| **Network Name** | Gno.land Mainnet |
| **Chain ID** | `gnoland-1` |
| **RPC Endpoint** | `https://rpc.gno.land:443` |
| **Registered Namespace** | `nym-astro000` ([GnoWeb User Profile](https://gno.land/u/nym-astro000)) |
| **Deployer / Admin Address** | `g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x` |
| **Live Web Dashboard** | `https://www.astroteam.site` |
| **Mainnet Manifest JSON** | `https://www.astroteam.site/mainnet-deployments.json` |
| **Mainnet Pull / v3 Aggregator API** | `https://www.astroteam.site/api/mainnet/pull` |
| **Mainnet Bolt Streams API (HTTP / SSE / WS)** | `https://www.astroteam.site/api/mainnet/bolt` |
| **Dedicated Edge Tunnels** | `https://pull.astroteam.site` · `https://bolt.astroteam.site` (`wss://bolt.astroteam.site/v1/bolt/ws`) |
| **Mainnet Relayer Telemetry** | `https://www.astroteam.site/api/mainnet/relayer/health` |
| **Isolated Mainnet Relayer Wallet** | `g1mnhu9pzpj56w7vvcrtzry49cgnapf5h2x4u4er` *(fee-paying only; zero admin permissions)* |

---

## 2. Live Mainnet Deployment Registry (`16/16` Active)

All 16 AstroOracle `p/` packages and `r/` realms under `nym-astro000` are deployed, enabled (`inert` submission policy approved), and actively serving on `gnoland-1`:

| Component | Stack | Package / Realm Path | Height | TX Hash (Base64) | Gas Used | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `types_v2` | Shared | [`gno.land/p/nym-astro000/astrooracle/types_v2`](https://gno.land/p/nym-astro000/astrooracle/types_v2) | `2222281` | `xgSe66gBpnbouKgZWJzXVXM+GXktSI4veIQBNRZgtlA=` | `24,678,111` | Active |
| `ringbuf_v2` | Shared | [`gno.land/p/nym-astro000/astrooracle/ringbuf_v2`](https://gno.land/p/nym-astro000/astrooracle/ringbuf_v2) | `2222284` | `c++jqvJYaCXsy5IHre5dSsGl72y6Ldau/G8qK/SOrkQ=` | `11,059,454` | Active |
| `codec_v3` | v3 Core | [`gno.land/p/nym-astro000/astrooracle/codec_v3`](https://gno.land/p/nym-astro000/astrooracle/codec_v3) | `2222287` | `TNFwR0SpT3xwAfoKETmHf5jU/PU5AGV8H+SShdZxYiY=` | `25,885,262` | Active |
| `verifier_v3` | v3 Core | [`gno.land/p/nym-astro000/astrooracle/verifier_v3`](https://gno.land/p/nym-astro000/astrooracle/verifier_v3) | `2222290` | `fkM0H1qm7y6oHxeJqMd2wE8VHlUWF7bjCVvURVadv14=` | `24,022,362` | Active |
| `verifier_v2` | v2 Ecosystem | [`gno.land/p/nym-astro000/astrooracle/verifier_v2`](https://gno.land/p/nym-astro000/astrooracle/verifier_v2) | `2222293` | `Jg0MPzVaN+JV2xFVmpVqiKknuKE3kirDBmzL6BTT5S0=` | `15,970,877` | Active |
| `gnoswap_twap` | v2 Ecosystem | [`gno.land/p/nym-astro000/astrooracle/gnoswap_twap`](https://gno.land/p/nym-astro000/astrooracle/gnoswap_twap) | `2222296` | `sa20w1MnYGyp9r4PPglSFgWNhKdvKW/mqWOKxxpJv6s=` | `14,997,093` | Active |
| `committee` | v3 Core | [`gno.land/r/nym-astro000/astrooracle/committee`](https://gno.land/r/nym-astro000/astrooracle/committee) | `2222299` | `VVuYaM4u8Z9hG6Pk9uoJMfjWpDBjw46JwIei0FGl1LY=` | `18,988,347` | Active |
| `fee_escrow` | v3 Core | [`gno.land/r/nym-astro000/astrooracle/fee_escrow`](https://gno.land/r/nym-astro000/astrooracle/fee_escrow) | `2222302` | `IOrRCfUcWrhTieNJ9xw0QA+RQq5UpvBvOL1MVDuTFug=` | `20,986,933` | Active |
| `oracle_v3` | v3 Core | [`gno.land/r/nym-astro000/astrooracle/oracle_v3`](https://gno.land/r/nym-astro000/astrooracle/oracle_v3) | `2324062` | `98s8jBC+LX0L8fyRueh9swX5C42HJygIKvrq90huguc=` | `40,546,787` | Active |
| `oracle_v2` | v2 Ecosystem | [`gno.land/r/nym-astro000/astrooracle/oracle_v2`](https://gno.land/r/nym-astro000/astrooracle/oracle_v2) | `2222309` | `Sk2bViO00g/TOIy0cqfmpOXQgeDt5GZRYHjZabpt0Js=` | `50,677,421` | Active |
| `bolt_v2` | v2 Ecosystem | [`gno.land/r/nym-astro000/astrooracle/bolt_v2`](https://gno.land/r/nym-astro000/astrooracle/bolt_v2) | `2222312` | `8B6vrMT4IdxiKqZ80UGvZTzKCQcgAyQJFCgIJRXsJcI=` | `20,861,463` | Active |
| `registry_v2` | v2 Ecosystem | [`gno.land/r/nym-astro000/astrooracle/registry_v2`](https://gno.land/r/nym-astro000/astrooracle/registry_v2) | `2222315` | `K3iTCJArGSM7YVBYbTTmsINXMM/1XvCVhHs2Gdp9kM0=` | `23,834,643` | Active |
| `por_v2` | v2 Ecosystem | [`gno.land/r/nym-astro000/astrooracle/por_v2`](https://gno.land/r/nym-astro000/astrooracle/por_v2) | `2222318` | `PJAbvcB5+Ye+1zTCjICXaOPhKCS/d3jeS6GmHFuNrmU=` | `28,025,436` | Active |
| `vrf` | v2 Ecosystem | [`gno.land/r/nym-astro000/astrooracle/vrf`](https://gno.land/r/nym-astro000/astrooracle/vrf) | `2222321` | `XQek+UfshB4qNXfghZTZcX0c+Ygu5KX3e353IhkpCbM=` | `30,884,477` | Active |
| `functions` | v2 Ecosystem | [`gno.land/r/nym-astro000/astrooracle/functions`](https://gno.land/r/nym-astro000/astrooracle/functions) | `2222324` | `cZYi8oVJtc/MBfJNxCNd9XkXyDZ2bUzkGYRvi65DLvU=` | `33,841,218` | Active |
| `demo_vault_v2` | v2 Ecosystem | [`gno.land/r/nym-astro000/astrooracle/demo_vault_v2`](https://gno.land/r/nym-astro000/astrooracle/demo_vault_v2) | `2222327` | `pXY+6zfutOMDqTnm6QuKHnOuoTNEB1eprT6t0HUjvZY=` | `11,465,648` | Active |

Full machine-readable metadata (including hex TX hashes, gas fees, and approver set) is published at [web/public/mainnet-deployments.json](../web/public/mainnet-deployments.json) (`https://www.astroteam.site/mainnet-deployments.json`).

---

## 3. Active Multi-Host Validator Committee (`2-of-3` Quorum)

AstroOracle Mainnet runs a live multi-host validator cluster spanning Windows and Linux VPS nodes across three geographic regions, synchronized across `committee` (**Epoch `#5`**), `oracle_v3`, and `oracle_v2`:

| Committee Slot | Moniker | Region | Ed25519 Public Key Hex |
| :--- | :--- | :--- | :--- |
| `0` | `AstroTeam-Win-1` | `ap-southeast` | `b71595b6ea5db1b742bf87acfb38dc71cb85e9e49f875067c2e714673d2c3a2a` |
| `1` | `AstroTeam-VPS-1` | `us-east` | `02c1c1da02aaa964379dd46a013149a9324d3ba1b572909ee2978736f01d2439` |
| `2` | `AstroTeam-VPS-2` | `eu-central` | `de9d726975dbb3cfe68fdb6f98cb741f734abf4f187ddef497ba29f35736c7a5` |

### Registered Mainnet Feeds (`oracle_v3` & `oracle_v2`)

| Numeric Feed ID (`oracle_v3`) | Symbol (`oracle_v2` / API) | Decimals |
| :--- | :--- | :--- |
| `1` | `ATOM/USD` | `8` |
| `2` | `BTC/USD` | `8` |
| `3` | `ETH/USD` | `8` |
| `4` | `GNOT/USD` | `8` |
| `5` | `USDC/USD` | `8` |

---

## 4. Verified Mainnet Gas Benchmarks & Relayer Economics

| Operation (`5` Feeds, `2-of-3` Quorum) | Realm | Gas Used | Savings vs `v2` | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Merkle Batch Push (`UpdateBatchBase64`)** | `oracle_v3` | **`18,426,168`** | **`-84.3%` (`6.39×` lower)** | TX `CcxT1/hGdLW9ZJEGtiV+WiHf2yIs/SNbSEkI+RfhQUI=`; `gas_wanted=25,000,000`, fee cap `0.025 GNOT` |
| **Individual Batch Push (`UpdatePricesBatchPacked`)** | `oracle_v2` | `117,681,255` | Baseline | Block height `2,338,657` |

At larger validator committees (`5-of-9`), Merkle root verification in `oracle_v3` reduces per-batch verification cost by up to **`-97.1%` (`34.4×` lower)** compared to verifying every `(feed × signer)` observation individually on-chain.

### Lightweight Mainnet Relayer (`astro-relayer-v3`)
- **Service:** `astrooracle-mainnet-relayer-v3.service` (`127.0.0.1:19091`, proxied via `/api/mainnet/relayer/health`).
- **Trigger Policy:** `heartbeat = 1800s`, `deviation = 50 bps`, `gas_wanted = 25,000,000`, `gas_fee = 25000ugnot`.
- **Budget & Key Isolation Guard:** Runs on an isolated fee-paying wallet (`g1mnhu9pzpj56w7vvcrtzry49cgnapf5h2x4u4er`) with zero Admin privileges and a hard on-chain `min_balance = 2,000,000 ugnot` (`2.0 GNOT`) reserve guard so gas keys never drop below safe operating thresholds.

---

## 5. Verification & Operational Commands

### Query Live Mainnet State & APIs
```bash
# Inspect oracle_v3 on-chain portal directly
curl -s https://gno.land/r/nym-astro000/astrooracle/oracle_v3

# Fetch live Mainnet Merkle batch (codec_v3) from Go Aggregator
curl -s https://www.astroteam.site/api/mainnet/pull/v3/batch

# Inspect live Mainnet relayer health, balance, and last TX
curl -s https://www.astroteam.site/api/mainnet/relayer/health

# Fetch live Mainnet sub-second Bolt tick snapshot
curl -s https://www.astroteam.site/api/mainnet/bolt/v1/bolt/ticks
```

### Deployment Scripts Reference
- Full Mainnet namespace deployment (`p/` + `r/`): [scripts/deploy-mainnet-full.ps1](../scripts/deploy-mainnet-full.ps1)
- `v3` stack deployment (`codec_v3`, `verifier_v3`, `committee`, `fee_escrow`, `oracle_v3`): [scripts/deploy-v3.ps1](../scripts/deploy-v3.ps1)
- Secondary staging deployment (`onyx-1`): see [ONYX_DEPLOYMENT.md](./ONYX_DEPLOYMENT.md)

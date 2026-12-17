# AstroOracle on Gno.land Onyx Testnet (`onyx-1`)

> **Mainnet Deployment:** AstroOracle's primary production deployment is live on **Gno.land Mainnet (`gnoland-1`)** under `nym-astro000` (`16/16` packages & realms active). See [MAINNET_DEPLOYMENT.md](./MAINNET_DEPLOYMENT.md) for Mainnet links, validator pubkeys, and `oracle_v3` relayer telemetry.

This guide documents the secondary staging deployment of **AstroOracle `v2`** (and legacy `v1` history) on the official **Gno.land Onyx Testnet** (`onyx-1`).

---

## 1. Onyx Testnet Network & API Reference

| Parameter | Value |
| :--- | :--- |
| **Network Name** | Gno.land Onyx Testnet |
| **Chain ID** | `onyx-1` |
| **RPC Endpoint** | `https://rpc.onyx.testnets.gno.land:443` |
| **Live Web Dashboard** | `https://www.astroteam.site` |
| **Gnoweb Portal** | `https://onyx.testnets.gno.land` |
| **Faucet** | `https://onyx.testnets.gno.land/faucet` |
| **Explorer** | `https://gnoscan.io` |
| **Cron Relayer Address** | `g17rpjnyn63jf4zmy5cjf3y2dvmkkxue0jr4rxsu` |

---

## 1b. Live v2 Deployment Registry (`onyx-1`)

All core **v2** packages and realms are deployed, enabled, and active under namespace `g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x` (`Admin` & `Guardian`):

| Component | Package / Realm Path | Addpkg Height | Enabled Height | TX Hash | Gas Used |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `types_v2` | `gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/types_v2` | `1772495` | `1772501` | `bpmMCtIIkpMOtunGcNmduqVqcRgUMiDYF52PVRCxCzY=` | `21,067,810` |
| `ringbuf_v2` | `gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/ringbuf_v2` | `1772497` | `1772508` | `pF+dgr7PIWl6kuo3PlNSsgb6d/hEk+iBWF6yHq6OT4A=` | `7,484,909` |
| `verifier_v2` | `gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/verifier_v2` | `1772499` | `1772509` | `rQgyA6xDZDfGMCxK5XtIeXZFtHnyQmzjEg3LBjl/7hk=` | `12,396,332` |
| `oracle_v2` | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2` | `1772678` | `1772688` | `UVWdn1GJbcjvte/ea0tPFrdX03UGAkjrynmlQ8b2jiQ=` | `47,981,877` |
| `bolt_v2` | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt_v2` | `1772690` | `1772698` | `CgFJ4YDs76mW38dCzlaSIgWs1bcGOKNOz1rBuVIVNgk=` | `17,561,314` |
| `por` | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/por` | `1705973` | — | — | `24,287,273` |
| `registry` | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/registry` | `1705974` | — | — | `10,812,690` |
| `demo_vault_v2` | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault_v2` | `1775746` | `1775755` | `/IyCHnkeiRQ3is/gJnF79JUGG5HQ/cq5iFCPBccj1Kk=` | `7,926,890` |

> **Consumer Vault v2 Active:** `demo_vault_v2` is live on `onyx-1` (`max_ltv_bps = 7500`), integrating parallel-safe `oracle_v2.VerifyAndUpdateIfNewer` so concurrent DeFi Pull-Oracle transactions never collide with `ErrReplayTimestamp`.

### Active `oracle_v2` Quorum (`4` Signers / Threshold `3`)

| Label | Ed25519 Public Key Hex | Bootstrap Height | TX Hash |
| :--- | :--- | :--- | :--- |
| `signer-1` | `201a09d1f72eb45ed308248a071f782d7786a4e8b299cabb679c822f2f74445b` | `1772709` | `o+YbiD0FZgHJHXCTFzNu/Xt1EI2KugEhwhIGBAbSefI=` |
| `signer-2` | `d9c6d49ecee2c8a5edcff5b59337c3ae04a64d85a0f70867b0689a5978d685d8` | `1772710` | `6gDp2/FX6i5yhaNjvlKFrT5k0QrnnwQuQtcMgNvnfOk=` |
| `signer-3` | `2ee0507e21ac34639f208eb866a6509fc41960f4aae0cbcbb27419b31bf53368` | `1772711` | `G6HwVrE9+GgpgSIb3/zb2IE1+lUfgBBUUVnA4j2+1TE=` |
| `AstroTeam` (24/7 Node) | `b71595b6ea5db1b742bf87acfb38dc71cb85e9e49f875067c2e714673d2c3a2a` | `1772712` | `peRcySlLfn6xm2lftR9zU/1mpypbmSyBL/wkvWtwdJo=` |

Threshold set to `3` at height `1772713` (`4e82Jz3I2r4evSlKc6Xy3diEtsyfY138pIQXReErXcE=`).

### Active Registered Feeds (`oracle_v2`)

| Feed | Register Height | TX Hash | Base Max Dev (bps) | Ceiling / Step (bps/hr) | Heartbeat / Age / Skew / Spread | History Cap |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `ATOM/USD` | `1772714` | `Qg0uVzxlnbdJxTFVbdsWSfSkx1QsVjrpkIgrbIbpN/s=` | `1000` | `3000` / `300` | `300s / 60s / 15s / 30s` | `32` |
| `BTC/USD` | `1772715` | `JtfDfo1w0gEO/2zMUt+I4YvKujwa5wbMNwMlraPKYAA=` | `1000` | `3000` / `300` | `300s / 60s / 15s / 30s` | `32` |
| `ETH/USD` | `1772716` | `m2joKsp3Ov+9qruP7Q3ihtV5blZod7EkNlXEEulFkEs=` | `1000` | `3000` / `300` | `300s / 60s / 15s / 30s` | `32` |
| `GNOT/USD` | `1772717` | `RwIkcZqnat//0EzRqfBCSlLVYYrF1RG+2aX98W9Qq7g=` | `1000` | `3000` / `300` | `300s / 60s / 15s / 30s` | `32` |
| `USDC/USD` | `1772718` | `/zUaIGkj+y86c6RYSmPJyg/5d8ZlWisT3Fg6WN65s+I=` | `1000` | `2500` / `200` | `300s / 60s / 15s / 30s` | `32` |

### Verified v2 Execution Benchmark (`onyx-1`)

- **Live v2 Batch Push Round 1 (5 feeds × 4 signers / threshold 3, incl. `AstroTeam`):** Height `1772891`, Gas Used `170,215,719`, Storage Delta `2,863 B`, TX `AMPkpVf3OCpR7p4oIYJJ/ennoTJ9D/Rnbw4c0KJEMoc=`
- **Live GnoWeb v2 Dashboard:** https://onyx.testnets.gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2

> **Onyx Sequential `inert` Deployment Note:** `onyx-1` enables newly deployed `p/` and `r/` packages asynchronously in `inert` blocks (`m_enable_pkg`). When deploying dependent realms (`oracle_v2`, `bolt_v2`, `demo_vault_v2`), wait and poll `abci_query` `vm/qfile` for `<pkgPath>/gnomod.toml` until it returns `module = ...` before broadcasting downstream packages that import it.

---

## 1c. Legacy v1 Deployment History (`onyx-1`)

The original `v1` contracts remain untouched on `onyx-1` for auditability and backwards comparison:

| Component | Package / Realm Path | Block Height | TX Hash | Gas Used |
| :--- | :--- | :--- | :--- | :--- |
| `types` (v1) | `gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/types` | `1687276` | `7GFVgRvDYWeKHVvj7Q7kisAejePirMEvQG9j/Gdzrws=` | `11,318,598` |
| `verifier` (v1) | `gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/verifier` | `1687288` | `HJhk+cegKnltgCgWS4EK5bmdqTZDpz8vxx3SRYVm+vg=` | `11,586,317` |
| `ringbuf` (v1) | `gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/ringbuf` | `1687289` | `BONpWtT8s2unhu69LNBt+pkDda3UC+FOe8JRct3mCOs=` | `7,050,567` |
| `oracle` (v1) | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle` | `1687290` | `K5HeBKLNVSnw7ymC3O7iICfOaYU4U+nMSXaE/KH4kNQ=` | `33,553,690` |
| `demo_vault` (v1) | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault` | `1687291` | `dV5rALCCcm3q5+XEc7xuA3bXA5Y163XLhyL3FnoGu9M=` | `7,488,686` |
| `bolt` (v1) | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/bolt` | `1703492` | — | `13,823,581` |

- **v1 Live Benchmarks:** Round 1 (`1687483`, `I1hL2rTJEljYEPTEqtWKOSmAeMC+zRJIedbkdVzgoxc=`), Round 2 (`1687487`, `pY4pjRJ5YFn/ekfUT38ZqtS1OCmIo27g0JCZd6acQjE=`), Round 3 (`1687491`, `7j5tp5RvQXVrSrSdcAambZP5DLDC6Zmy4wDtKYP6lgU=`), atomic `demo_vault.EvaluatePositionWithPull` (`1687494`, `30,995,289` gas, `SpHad8zLv1HgPGVF6Fo1F6xOSnTWgFj7r1vHQ997lNg=`), and `oracle` v1 `GNOT/USD` `max_deviation_bps` restoration (`1772708`, `O2wjaUgQQ4lP5RDLIx8vnRS25Gws3PM04UrnkhiOhGU=`).

---

## 2. Prerequisites

1. **Create or select a `gnokey` account** and fund it with testnet `GNOT` via `https://onyx.testnets.gno.land/faucet`.
   ```powershell
   gnokey list
   ```
2. **Determine your deployment namespace:** On Onyx (`r/sys/names`), package paths require either your registered Gno username or your Bech32 account address (`g1...`):
   - `gno.land/p/<namespace>/astrooracle/{types_v2,ringbuf_v2,verifier_v2}`
   - `gno.land/r/<namespace>/astrooracle/{oracle_v2,bolt_v2,demo_vault_v2}`

---

## 3. Staging, Simulating, and Deploying to Onyx

The helper script [deploy-onyx.ps1](../scripts/deploy-onyx.ps1) automates source tests, namespace rewriting (excluding `*_test.gno` and `*_filetest.gno` to minimize on-chain storage deposit), dependency-ordered `gnokey maketx addpkg`, signer/feed bootstrapping, and Web UI config generation.

### Step A — Dry-run Staging & Import Verification (No key/GNOT required)
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy-onyx.ps1 `
  -Namespace "<your-g1-addr-or-username>" `
  -StageOnly
```

### Step B — Gas & Storage Deposit Simulation against Onyx RPC
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy-onyx.ps1 `
  -Namespace "<your-g1-addr-or-username>" `
  -KeyName "<your-gnokey-name>" `
  -SimulateOnly
```

### Step C — Live Onyx Deployment + Bootstrap Default Signers & Feeds
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\deploy-onyx.ps1 `
  -Namespace "<your-g1-addr-or-username>" `
  -KeyName "<your-gnokey-name>" `
  -Bootstrap
```

---

## 4. Running Off-Chain Services & Web UI against Onyx

See [../offchain/scripts/WINDOWS_VALIDATOR_GUIDE.md](../offchain/scripts/WINDOWS_VALIDATOR_GUIDE.md) for 24/7 validator + `astro-bolt` + Cloudflare Tunnel automation, or launch locally:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\run-local.ps1 `
  -Mode onyx `
  -RealmPath "gno.land/r/<your-namespace>/astrooracle/oracle_v2" `
  -KeyName "<your-relayer-key>" `
  -DryRun:$false `
  -LivePrices
```

Then open **`https://www.astroteam.site`** (or `http://127.0.0.1:5173`):
1. Select **Gno.land Onyx Testnet (`onyx-1`)** in the header.
2. Connect **Adena Wallet** (`window.adena`).
3. Use **Live Feeds** for `oracle_v2` prices & 0-gas `VerifyPricePacked`, **Bolt Streams** for `bolt_v2` 2-phase commit-reveal, **Pull & Demo Vault** for atomic collateral LTV evaluation, **Proof of Reserve** for custodial backing proofs, **Signers & Metrics** for M-of-N health, and **Governance** for Admin/Guardian controls.

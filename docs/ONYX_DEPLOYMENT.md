# AstroOracle on Gno.land Onyx Testnet (`onyx-1`)

This guide covers deploying **AstroOracle** to the official **Gno.land Onyx Testnet** (`onyx-1`), running the off-chain signer/aggregator/relayer stack, and using the Web Dashboard with **Adena Wallet**.

---

## 1. Onyx Testnet Network Reference

| Parameter | Value |
| :--- | :--- |
| **Network Name** | Gno.land Onyx Testnet |
| **Chain ID** | `onyx-1` |
| **RPC Endpoint** | `https://rpc.onyx.testnets.gno.land:443` |
| **Gnoweb Portal** | `https://onyx.testnets.gno.land` |
| **Faucet** | `https://onyx.testnets.gno.land/faucet` |
| **Explorer** | `https://gnoscan.io` |

---

## 1b. Live Deployment Registry (`onyx-1`)

All core packages, realms, signers (`3/3` quorum), and 5 feeds (`GNOT/USD`, `BTC/USD`, `ETH/USD`, `USDC/USD`, `ATOM/USD`) are deployed and verified live under namespace `g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x`:

| Component | Package / Realm Path | Block Height | TX Hash | Gas Used |
| :--- | :--- | :--- | :--- | :--- |
| `types` | `gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/types` | `1687276` | `7GFVgRvDYWeKHVvj7Q7kisAejePirMEvQG9j/Gdzrws=` | `11,318,598` |
| `verifier` | `gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/verifier` | `1687288` | `HJhk+cegKnltgCgWS4EK5bmdqTZDpz8vxx3SRYVm+vg=` | `11,586,317` |
| `ringbuf` | `gno.land/p/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/ringbuf` | `1687289` | `BONpWtT8s2unhu69LNBt+pkDda3UC+FOe8JRct3mCOs=` | `7,050,567` |
| `oracle` | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle` | `1687290` | `K5HeBKLNVSnw7ymC3O7iICfOaYU4U+nMSXaE/KH4kNQ=` | `33,553,690` |
| `demo_vault` | `gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/demo_vault` | `1687291` | `dV5rALCCcm3q5+XEc7xuA3bXA5Y163XLhyL3FnoGu9M=` | `7,488,686` |

### Verified Live Execution Benchmarks (`onyx-1`)

- **Live Batch Push Round 1 (5 feeds × 3 Ed25519 signers):** Height `1687483`, Gas Used `144,924,259`, Storage Delta `308 B`, TX `I1hL2rTJEljYEPTEqtWKOSmAeMC+zRJIedbkdVzgoxc=`
- **Live Batch Push Round 2 (5 feeds × 3 Ed25519 signers):** Height `1687487`, Gas Used `145,840,327`, Storage Delta `158 B`, TX `pY4pjRJ5YFn/ekfUT38ZqtS1OCmIo27g0JCZd6acQjE=`
- **Live Batch Push Round 3 (5 feeds × 3 Ed25519 signers):** Height `1687491`, Gas Used `145,747,977`, Storage Delta `158 B`, TX `7j5tp5RvQXVrSrSdcAambZP5DLDC6Zmy4wDtKYP6lgU=`
- **Atomic DeFi Pull (`demo_vault.EvaluatePositionWithPull`, `10,000 GNOT` @ `$0.037825` = `$378.25` vs `$181.56` debt -> `48.00% LTV`, `healthy=true`):** Height `1687494`, Gas Used `30,995,289`, Storage Delta `76 B`, TX `SpHad8zLv1HgPGVF6Fo1F6xOSnTWgFj7r1vHQ997lNg=`
- **Live GnoWeb Dashboard:** https://onyx.testnets.gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle

---

## 2. Prerequisites

1. **Create or select a `gnokey` account** and fund it with testnet `GNOT` via `https://onyx.testnets.gno.land/faucet`.
   ```powershell
   gnokey list
   ```
2. **Determine your deployment namespace:** On Onyx (`r/sys/names`), package paths require either your registered Gno username or your Bech32 account address (`g1...`). For example:
   - `gno.land/p/<namespace>/astrooracle/{types,verifier,ringbuf}`
   - `gno.land/r/<namespace>/astrooracle/{oracle,demo_vault}`

---

## 3. Staging, Simulating, and Deploying to Onyx

The helper script [deploy-onyx.ps1](../scripts/deploy-onyx.ps1) automates source tests, namespace rewriting (excluding `*_test.gno` to minimize on-chain storage deposit), dependency-ordered `gnokey maketx addpkg`, optional signer/feed bootstrapping, and Web UI config generation.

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

After Step C completes:
- `.env.onyx` is written at the repository root.
- `web/public/network-config.json` is updated with your deployed Onyx `oracleRealm` and `vaultRealm` paths.

---

## 4. Running Off-Chain Services & Web UI against Onyx

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\run-local.ps1 `
  -Mode onyx `
  -RealmPath "gno.land/r/<your-namespace>/astrooracle/oracle" `
  -KeyName "<your-relayer-key>" `
  -DryRun:$false `
  -LivePrices
```
*(Omit `-LivePrices` if you want deterministic offline mock prices for testing; keep `-DryRun:$true` if you only want the Pull-API + Web UI without automated heartbeat transactions.)*

Then open **`http://127.0.0.1:5173`** in your browser:
1. Select **Gno.land Onyx Testnet (`onyx-1`)** in the header.
2. Connect **Adena Wallet** (`window.adena`).
3. Use **Live Feeds** to inspect prices and trigger 1-click **Pull Updates**, **Pull & Demo Vault** to test atomic collateral LTV checks, **Signers & Metrics** for M-of-N quorum + Prometheus stats, and **Governance** for Admin/Guardian controls.

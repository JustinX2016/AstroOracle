# Decentralized Validator Onboarding Runbook (`3-of-5` Quorum)

This guide enables independent **Gno.land** builders and validators to run an autonomous **AstroOracle Signer** node and expand the Onyx Testnet quorum from `3-of-3` to a fault-tolerant **`3-of-5`** signer set.

---

## 1. Resource Requirements & Security Model

- **Hardware:** `0.5 vCPU`, `256 MB RAM`, outbound HTTPS/WSS (`443`) access to Binance, Coinbase, Kraken, OKX, Bybit, and KuCoin.
- **No On-Chain Gas Required:** Signers do **not** pay `GNOT` gas or hold a Gno wallet key. Each signer only holds a lightweight Ed25519 seed (`ASTRO_SIGNER_SEED`) and posts domain-separated signed price observations to the Aggregator Pull-API (`/v1/submit`).
- **Fail-Safe Quorum:** At `3-of-5`, up to **2 validators** can go offline for maintenance or lose CEX connectivity without halting Pull updates or heartbeat pushes.

---

## 2. Quickstart (3 Commands on Linux / macOS)

```bash
git clone https://github.com/JustinX2016/AstroOracle.git
cd AstroOracle
bash ./scripts/onboard-validator.sh "https://oracle-api.yourdomain.com" "your-validator-name"
```
*(On Windows PowerShell: `powershell -ExecutionPolicy Bypass -File .\scripts\onboard-validator.ps1 -AggregatorUrl "https://oracle-api.yourdomain.com" -Label "your-validator-name"`.)*

This script:
1. Generates a fresh cryptographically random 32-byte Ed25519 keypair (`astro-signer -keygen`).
2. Writes your isolated, gitignored secret seed to `offchain/deploy/.env.validator` (`chmod 600`).
3. Prints **only** your 64-character `PUBKEY_HEX` and the exact `AddSigner` command to share with governance.

---

## 3. Governance Registration & Activation

1. Send **only your `PUBKEY_HEX` and label** (never `SEED_HEX`) to the AstroOracle Admin.
2. Admin whitelists the validator on both:
   - **On-chain Oracle Realm (`onyx-1`):**
     ```powershell
     gnokey maketx call `
       -pkgpath "gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle" `
       -func "AddSigner" `
       -args "<VALIDATOR_PUBKEY_HEX>" `
       -args "<validator-label>" `
       -gas-fee 150000ugnot -gas-wanted 10000000 -max-deposit 5000000ugnot `
       -chainid onyx-1 -remote https://rpc.onyx.testnets.gno.land:443 <admin_key>
     ```
   - **Aggregator Pull-API:** Append `<VALIDATOR_PUBKEY_HEX>` to `ASTRO_ALLOWED_SIGNERS` and keep `ASTRO_THRESHOLD=3`.
3. Launch your validator node:
   ```bash
   cd offchain/deploy
   docker compose -f docker-compose.validator.yml up -d --build
   ```

---

## 4. Health Verification & Key Rotation

- **Check local signer health:**
  ```bash
  curl -s http://127.0.0.1:8081/health
  curl -s http://127.0.0.1:8081/latest
  ```
- **Verify inclusion in live Pull-API bundles:**
  Query `<aggregator_url>/v1/prices/GNOT/USD` and verify your `pub_key_hex` appears inside `observations[]` and `signer_count` increased (`4/3` or `5/3`).
- **Key rotation:** Generate a new keypair via `onboard-validator.sh`, register the new `PUBKEY_HEX` via `AddSigner` first, verify live signing, and then revoke the old key via `RemoveSigner`.

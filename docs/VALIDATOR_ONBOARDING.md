# Decentralized Validator Onboarding Runbook (`3-of-5` → `5-of-9` Phase H Mesh)

This guide enables independent **Gno.land** builders and community operators to run an autonomous **AstroOracle Signer** node targeting **Gno.land Mainnet (`gnoland-1` · `nym-astro000`)** (`committee`, `oracle_v3`, `oracle_v2`) or **Onyx Testnet (`onyx-1`)**, expanding the committee across **Phase H stages** (`2-of-3 Multi-Host Mainnet` → `3-of-5 Regional Quorum` → `5-of-9 Global Mesh`).

> **Windows 11 / Server Operators:** See [../offchain/scripts/WINDOWS_VALIDATOR_GUIDE.md](../offchain/scripts/WINDOWS_VALIDATOR_GUIDE.md) for automated PowerShell key generation, 24/7 Windows Task Scheduler supervision, and Cloudflare Tunnel setup.

---

## 1. Security Model & Hardware Requirements

- **Hardware:** `0.5–2 vCPU`, `256 MB – 1 GB RAM`, outbound HTTPS/WSS (`443`) access to CEX price venues.
- **Zero On-Chain Gas Needed on Signing Keys:** Validators hold **zero `GNOT`** on their Ed25519 signing seed (`signer.seed`). Signers push domain-separated `ASTRO_ORACLE_V1` signatures into multiple regional aggregators (`POST /v1/submit`) and Bolt gateways (`POST /v1/bolt/observations`).
- **Slashing-Free Reputation:** Validators are scored on rolling 60m uptime, median accuracy (bps deviation), and clock skew — never slashed.
- **Fail-Safe Quorum & Fault Tolerance (`f = N_online - M`):**
  - At `3-of-5`, up to **2 validators** (`f = 2`) can go offline without halting price delivery.
  - At `5-of-9`, up to **4 validators** (`f = 4`) across multiple continents (`ap-southeast`, `ap-northeast`, `eu-central`, `eu-west`, `us-east`, `us-west`) can fail simultaneously.

---

## 2. Option A — Hardened Docker Compose Setup

```bash
git clone https://github.com/JustinX2016/AstroOracle.git
cd AstroOracle
bash ./scripts/onboard-validator.sh \
  --chain-id gnoland-1 \
  --oracle gno.land/r/nym-astro000/astrooracle/oracle_v2 \
  --moniker "eu-central-validator-01" \
  --region "eu-central" \
  --aggregators "https://www.astroteam.site/api/mainnet/pull,https://pull.astroteam.site" \
  --bolt-urls "https://www.astroteam.site/api/mainnet/bolt,https://bolt.astroteam.site"
```

*(For Onyx Testnet staging, pass `--chain-id onyx-1 --oracle gno.land/r/g1fh3ywykhh6lsfe8w35wd2jewux7v9sf2jec68x/astrooracle/oracle_v2`. On Windows PowerShell: `powershell -ExecutionPolicy Bypass -File .\scripts\onboard-validator.ps1 -Moniker "my-val-01" -Region "ap-southeast"`.)*

What this does safely:
1. Generates an isolated 32-byte Ed25519 seed (`astro-signer -keygen`) into gitignored `offchain/deploy/secrets/signer.seed` (`chmod 600`), mounted read-only at `/run/secrets/signer.seed` inside a non-root (`UID 10001`), read-only container (`cap_drop: ALL`, `no-new-privileges: true`).
2. Writes configuration without raw seed material to `offchain/deploy/.env.validator`.
3. Prints **only** your 64-char `PUBKEY_HEX`, the applicant `ApplyAsSigner` command, and Admin `oracle_v2.AddSigner` command.

Start the container:
```bash
cd offchain/deploy
docker compose -f docker-compose.validator.yml up -d --build
```

---

## 3. Option B — Linux `systemd` (`LoadCredential` + Optional TPM2)

Run on an Ubuntu/Debian VPS as `root` (or with `sudo`):

```bash
sudo bash ./offchain/deploy/systemd-install-validator.sh \
  --moniker "eu-central-validator-01" \
  --region "eu-central" \
  --aggregators "https://www.astroteam.site/api/mainnet/pull,https://pull.astroteam.site" \
  --bolt-urls "https://www.astroteam.site/api/mainnet/bolt,https://bolt.astroteam.site"
# Add --encrypt-tpm on hosts with TPM2 hardware to seal /etc/astrooracle/signer.seed.cred
```

The installer builds a static `CGO_ENABLED=0` `/usr/local/bin/astro-signer` binary, isolates `/etc/astrooracle/signer.seed` (`0400 root:root`), passes it via `LoadCredential=signer.seed` (never exposing it inside environment variables or `DynamicUser=yes` home directories), and enables `astro-signer.service`.

---

## 4. Push vs. Pull Delivery & Governance Activation

1. **Apply On-Chain:** Submit your **only** `PUBKEY_HEX`, moniker, region, and `https://` endpoint (leave blank for **Push-Only mode** behind NAT/firewall) through the [Become a Signer](https://www.astroteam.site/become-signer) portal or `gnokey`.
2. **Governance Whitelist:** Admin reviews the application and adds the validator across `committee` (`ScheduleRotation`), `oracle_v3`, and `oracle_v2.AddSigner(pubKeyHex, moniker)` on `gnoland-1` (or `onyx-1` for staging). Live Aggregator & Bolt nodes using `-sync-rpc-interval 60s` adopt newly active keys cleanly without downtime.
3. **Verify Health & Inclusion:**
   - Local node health, per-target push counters & Prometheus metrics:
     ```bash
     curl -s http://127.0.0.1:8081/health
     curl -s http://127.0.0.1:8081/latest
     curl -s http://127.0.0.1:8081/metrics
     ```
   - Global committee telemetry, uptime, and reputation score:
     ```bash
     curl -s https://www.astroteam.site/api/mainnet/pull/v1/validators
     curl -s https://www.astroteam.site/api/mainnet/pull/v1/prices/BTC%2FUSD?trim=1
     ```

---

## 5. Threshold Promotion & Zero-Downtime Key Rotation Checklist

- **Safe Promotion Order (Never brick live quorum):**
  1. Ensure **all** new validators are reporting `online: true` in `GET /v1/validators` first (`online_count >= target_M`).
  2. Only after `online_count >= target_M` and `signer_count >= target_N`, execute `oracle_v2.SetThreshold(target_M)` (`3` for `3-of-5`, then `5` for `5-of-9`).
- **Zero-Downtime Key Rotation:**
  1. Generate a replacement keypair (`astro-signer -keygen`) and whitelist `AddSigner(newPubKeyHex, label)` **first**.
  2. Switch your `signer.seed` and confirm `newPubKeyHex` appears `online: true` in `/v1/validators`.
  3. Revoke `RemoveSigner(oldPubKeyHex)` last (never allowing `active_count < threshold`).

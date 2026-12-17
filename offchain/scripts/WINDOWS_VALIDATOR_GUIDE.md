# AstroOracle — 24/7 Windows 11 Signer & Bolt WebSocket Validator Guide

The PowerShell automation scripts in `offchain/scripts/` configure a Windows 11 workstation or server to run **AstroOracle Signer + Bolt WebSocket (`< 200ms`)** continuously 24/7, auto-restart on faults or reboots, isolate Ed25519 keys outside Git, push signed observations to regional aggregators, and optionally expose public HTTPS/WSS endpoints over **Cloudflare Tunnel** without opening router ports or requiring a static IP.

---

## Local Key Architecture & Security Model

- **Never commit keys to Git or pass seeds as CLI flags:** All Ed25519 seeds and credentials are stored outside the repository under `%LOCALAPPDATA%\AstroOracle\secrets\` (`C:\Users\<YourUser>\AppData\Local\AstroOracle\secrets\`).
- NTFS permissions (`icacls`) lock `secrets\` and `signer.seed`, `bolt.seeds`, `submit.token`, and `cloudflare.token` so **only** your Windows user account and `SYSTEM` have read access.
- `astro-signer.exe` reads its private seed via `ASTRO_SIGNER_SEED_FILE`, `astro-bolt.exe` loads signer keys via `ASTRO_SIGNER_SEEDS_FILE` (or runs in federated collector mode), and bearer push tokens are read via `ASTRO_SUBMIT_TOKEN_FILE`.

---

## Step 1 — Build Go Binaries & Initialize Local Signer Keys

Open PowerShell in the repository root (`C:\Users\<YourUser>\AstroOracle`) and run:

```powershell
.\offchain\scripts\build-offchain.ps1
.\offchain\scripts\init-keys.ps1
```

By default, `init-keys.ps1` targets **Gno.land Mainnet (`gnoland-1`)** with `nym-astro000` realms (`oracle_v2`, `oracle_v3`, `bolt_v2`). Pass `-ChainId onyx-1` and corresponding realm paths if you are provisioning a staging node on Onyx Testnet.

- `init-keys.ps1` generates a fresh 32-byte Ed25519 seed, writes it strictly to `%LOCALAPPDATA%\AstroOracle\secrets\signer.seed` (never echoed to stdout), creates `%LOCALAPPDATA%\AstroOracle\node.env`, and outputs your 64-character **`PUBKEY_HEX`**.
- View your public key at any time from `%LOCALAPPDATA%\AstroOracle\secrets\signer.pub`.

> **Multi-Host Quorum Note:** On Mainnet (`2-of-3` committee), your local `astro-signer` forwards observations to the central multi-host aggregator and Bolt gateway. Keeping only your single validator seed in `%LOCALAPPDATA%\AstroOracle\secrets\signer.seed` ensures private key isolation across independent operators.

---

## Step 2 — Register Your Validator On-Chain (Become a Signer)

1. Open **`https://www.astroteam.site`** and navigate to **Become a Signer**.
2. Paste your `PUBKEY_HEX` from Step 1, enter your Moniker, Organization, Region (e.g., `ap-southeast`), and Infrastructure Spec, then submit the `registry_v2.ApplyAsSigner` transaction with **Adena Wallet**.
3. Once governance adds your public key to `committee`, `oracle_v3`, and `oracle_v2` (plus configures federation auth if pushing to regional endpoints), your node participates directly in live M-of-N quorums.

---

## Step 3 — Enable 24/7 Execution & Auto-Restart on Windows

Register the background supervisor task (one-time setup):

```powershell
.\offchain\scripts\install-autostart.ps1 -DisableSleep
```

What this configures automatically:
- Disables Windows AC Sleep and Hibernate timeouts (`powercfg`) when `-DisableSleep` is supplied.
- Registers Windows Scheduled Task **`AstroOracle-Validator-24x7`** to start automatically at user logon.
- Polls `astro-signer` (`127.0.0.1:8081/health`) and `astro-bolt` (`127.0.0.1:8090/health`) every 5 seconds and restarts failed daemons with exponential backoff (`2s -> 5s -> 15s -> 30s`).

### Daily Management Commands

```powershell
# Inspect process state, RAM usage, /health ports, latest block & stream_seq
.\offchain\scripts\status.ps1

# Stop background supervisor and managed daemons temporarily
.\offchain\scripts\stop.ps1

# Also run local astro-aggregator (port 8080) alongside signer and Bolt
.\offchain\scripts\install-autostart.ps1 -Mode all -DisableSleep

# Remove the Scheduled Task completely
.\offchain\scripts\install-autostart.ps1 -Uninstall
```

> **Tip — Prevent Unattended Windows Update Reboots:** Open *Settings → Windows Update → Advanced options → Active hours*, configure your active schedule, and turn *Restart me as soon as possible* to **Off**.

---

## Step 4 — Optional Cloudflare Tunnel Setup (Free HTTPS + WSS)

If you want your Windows node to serve public Pull-API or Bolt WebSocket endpoints externally without router port forwarding:

### Install `cloudflared` (one-time)
```powershell
winget install --id Cloudflare.cloudflared -e
```
*(Restart PowerShell after installation so `cloudflared` is available on `PATH`.)*

### Option A — 30-Second Quick Tunnel (Ephemeral Test URL)
```powershell
.\offchain\scripts\start-tunnel.ps1 -Quick
```
Paste the generated `wss://xxxx-yyyy.trycloudflare.com/v1/bolt/ws` URL into the **Custom WS Endpoint** input on **Bolt Streams** (**Go WS** mode) to verify `< 200ms` streaming immediately.

### Option B — Persistent 24/7 Named Tunnel (Production Custom Domain)
1. Open **Cloudflare Zero Trust → Networks → Tunnels → Create a tunnel**.
2. Choose **Cloudflared**, name the tunnel (e.g., `astrooracle-win-node`), and copy the **Tunnel Token**.
3. Save the token securely inside an NTFS-locked file (hidden terminal prompt):
   ```powershell
   .\offchain\scripts\start-tunnel.ps1 -SaveToken
   ```
4. Under **Public Hostnames** in Cloudflare Zero Trust, map:
   - `bolt.<yourdomain>` → Type `HTTP` → `127.0.0.1:8090`
   - *(Optional)* `pull.<yourdomain>` → Type `HTTP` → `127.0.0.1:8080`
5. Enable the supervisor with tunnel management active:
   ```powershell
   .\offchain\scripts\install-autostart.ps1 -WithTunnel -DisableSleep
   ```

---

## Step 5 — Connect Multi-Host Federation & Self-Hosted Web Dashboard

### Push Observations to the Multi-Host Mainnet Cluster
Edit `%LOCALAPPDATA%\AstroOracle\node.env` so `astro-signer` pushes real-time signed observations and `v3` Merkle co-signatures to both your local ports and upstream cluster endpoints:

```dotenv
ASTRO_AGGREGATOR_URLS=http://127.0.0.1:8080,https://www.astroteam.site/api/mainnet/pull
ASTRO_BOLT_URLS=http://127.0.0.1:8090,https://www.astroteam.site/api/mainnet/bolt
ASTRO_SUBMIT_TOKEN_FILE=C:\Users\<YourUser>\AppData\Local\AstroOracle\secrets\submit.token
```

Apply changes cleanly by restarting the supervisor:

```powershell
.\offchain\scripts\install-autostart.ps1 -WithTunnel -DisableSleep
.\offchain\scripts\status.ps1
```

### Pointing a Self-Hosted Web Build to Your Tunnel
If you build and host the Vite dashboard (`web/`) behind Nginx or Cloudflare Pages, set the following build-time environment variables before `npm run build`:

- `VITE_BOLT_URL=https://bolt.<yourdomain>` *(no trailing slash)*
- *(Optional if running `-Mode all`)* `VITE_AGGREGATOR_URL=https://pull.<yourdomain>`

When `VITE_BOLT_URL` is active, **Bolt Streams** defaults to **Go WS** (`wss://bolt.<yourdomain>/v1/bolt/ws`) with sub-second streaming and automatically falls back to `/api/mainnet/bolt` or `/api/bolt` SSE if the local workstation tunnel goes offline.

# Production Hosting & 24/7 Mainnet / Onyx Operations Guide

This runbook covers production operation of **AstroOracle** across **Gno.land Mainnet (`gnoland-1`)** and **Onyx Testnet (`onyx-1`)**:
1. **Live Web Dashboard & Node API (`web/dist` + `web/server/node-server.mjs`)** behind Nginx TLS on Linux VPS (or static SPA hosting on Cloudflare Pages).
2. **24/7 Multi-Host Validator & Relayer Stack** (`systemd` services on Ubuntu/Debian VPS + Windows 11 validator + Cloudflare Tunnel + `astro-relayer-v3` + Prometheus/webhook alerting).

---

## 1. Mainnet & Onyx Gas & Fee Economics

### Gno.land Mainnet (`gnoland-1`) — `oracle_v3` vs `oracle_v2`
Measured directly from live Mainnet transactions (`2-of-3` multi-host quorum, `5` feeds):

| Mode | Call | Gas Used | Fee Ceiling (`ugnot`) | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **`oracle_v3` Merkle Batch** | `UpdateBatchBase64` | **`18,426,168`** | `25,000 ugnot` (`0.025 GNOT`) | `-84.3%` gas vs `v2` (up to `-97.1%` / `34.4×` at 9 validators) |
| **`oracle_v2` Individual Batch** | `UpdatePricesBatchPacked` | `117,681,255` | ~`120,000–150,000 ugnot` | Legacy per-feed Ed25519 verification loop |

- **`astro-relayer-v3` Budget Model:** With `heartbeat = 1800s` (48 baseline pushes/day + volatile `50 bps` deviation triggers) at `<= 0.025 GNOT/push`, `15.0 GNOT` sustains weeks of continuous Mainnet operation.
- **On-Chain Safety Cutoff:** `astro-relayer-v3` enforces `min_balance = 2,000,000 ugnot` (`2.0 GNOT`), halting broadcasts before emptying the isolated relayer wallet (`g1mnhu9pzpj56w7vvcrtzry49cgnapf5h2x4u4er`).

### Onyx Testnet (`onyx-1`)
- Onyx minimum gas price: **`1 ugnot / 1,000 gas`**.
- `astro-relayer -gas-wanted=auto -gas-fee=auto` automatically calibrates fees from simulation (`~145M–170M` gas for 5-feed `v2` batches -> `~0.365 GNOT`, `~31M–40M` gas for 1-feed updates -> `~0.089 GNOT`).

---

## 2. Hosting the Web Dashboard & Node API (`astroteam.site`)

The frontend (`web/`) reads live Gno.land Mainnet (`https://rpc.gno.land:443`) and Onyx (`https://rpc.onyx.testnets.gno.land:443`) RPCs directly while routing API requests cleanly to local Go/Node services.

### Option A — Ubuntu/Debian VPS with Nginx + `systemd` (Production Stack)
1. **Build Frontend & Node API Bundle:**
   ```bash
   cd web
   npm ci
   npm run build
   npm run build:server
   ```
2. **Deploy Static Assets & Node API (`web/server/node-server.mjs` on `127.0.0.1:8791`):**
   - Serve `web/dist` directly from Nginx (`/var/www/astroteam.site`, SPA `try_files $uri $uri/ /index.html;`).
   - Run `node web/server/node-server.mjs` under `systemd` for `/api/{pull,bolt,por,vrf,functions,status}`.
   - Proxy `/api/mainnet/pull/` -> `http://127.0.0.1:18080/`, `/api/mainnet/bolt/` -> `http://127.0.0.1:18090/` (with HTTP `Upgrade` / `Connection: upgrade` headers for WebSockets), and `/api/mainnet/relayer/` -> `http://127.0.0.1:19091/`.
   - Terminate TLS via Let's Encrypt / Cloudflare SSL (`Full (strict)`).

### Option B — Static Frontend Only on Cloudflare Pages
- **Root directory:** `web`
- **Build command:** `npm ci && npm run build`
- **Build output directory:** `dist`
- **Routing:** Included in [web/public/_redirects](../web/public/_redirects)
- **Optional Env Vars:** `VITE_AGGREGATOR_URL=https://pull.astroteam.site`, `VITE_BOLT_URL=https://bolt.astroteam.site`

*(Even without custom `VITE_*` API variables, the static UI loads live on-chain state, RingBuffer charts, Signer registry, PoR, VRF, Functions, and `demo_vault_v2` directly from Gno RPC.)*

---

## 3. Deploying 24/7 Off-Chain Mainnet & Onyx Services

### Option A — Linux `systemd` Multi-Host Mainnet Stack (Production Ubuntu/Debian VPS)
1. Build static zero-CGO Linux binaries:
   ```bash
   cd offchain
   CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o bin-linux/ ./cmd/...
   ```
2. Provision isolated service directories (`/opt/astrooracle-mainnet/bin/` and `/etc/astrooracle-mainnet/` with `0600` credentials):
   - Two regional signers (`astro-signer`, e.g. `:18081` & `:18082`) with unique Ed25519 seeds + one Windows validator ([WINDOWS_VALIDATOR_GUIDE.md](../offchain/scripts/WINDOWS_VALIDATOR_GUIDE.md)).
   - `astro-aggregator` (`:18080`) serving `/v1/prices`, `/v1/validators`, `/v3/batch`, `/v3/pull/:feed`, `/v3/cosign`, `/metrics`.
   - `astro-bolt` (`:18090`) in federated ingest mode (`-federated-only`, zero private keys).
   - `astro-relayer-v3` (`:19091`) holding **only** the isolated fee-paying `gnokey` home with `ASTRO_V3_MIN_BALANCE_UGNOT=2000000`.
3. Add a system watchdog (`cron` every 5m) checking `systemctl is-active` and HTTP `/health` on each Mainnet daemon so transient crashes self-heal automatically.

### Option B — Docker Compose Stack (Single-Host Staging / Onyx)
```bash
cd offchain/deploy
cp .env.onyx.example .env.onyx
# Configure ASTRO_API_DOMAIN, signer seeds, GNO_HOME_DIR, ASTRO_RELAYER_ADDRESS, ASTRO_ALERT_WEBHOOK_URL

docker compose -f docker-compose.onyx.yml --env-file .env.onyx up -d --build
```

### Health Checks & Prometheus Alerts
- **Mainnet Batch API:** `https://www.astroteam.site/api/mainnet/pull/v3/batch`
- **Mainnet Relayer JSON:** `https://www.astroteam.site/api/mainnet/relayer/health`
- **Prometheus Alerts:** [offchain/deploy/alerts.yml](../offchain/deploy/alerts.yml) monitors feed staleness, dropped quorum (`< Threshold`), low relayer balance, and consecutive relayer errors, pushing deduplicated alerts (5-minute cooldown) to `ASTRO_ALERT_WEBHOOK_URL`.

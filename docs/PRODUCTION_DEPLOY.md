# Production Hosting & 24/7 Onyx Operations Guide

This runbook covers **Phase B** deployment of **AstroOracle**:
1. **Static Web Dashboard** on **Cloudflare Pages** or **Vercel** (zero backend needed for read-only on-chain queries + Adena signing, optional HTTPS Pull-API connection for 1-click Pull updates).
2. **24/7 Off-Chain Stack on a VPS** (`caddy` HTTPS + `aggregator` + 3× `signer` + `relayer` with `gnokey v1.8.1` + `prometheus` alerts + Discord/Slack webhooks).

---

## 1. Onyx Gas & Fee Economics

Calibrated directly on `onyx-1`:
- Onyx minimum gas price: **`1 ugnot / 1,000 gas`**.
- **5-feed × 3-Ed25519 batch (`UpdatePricesBatchPacked`):** consumes ~`145M` gas -> `astro-relayer -gas-wanted=auto -gas-fee=auto` sets `182,500,000` gas-wanted and **`365,000 ugnot` (`0.365 GNOT`)** fee (saving **63.5%** vs fixed `1 GNOT`).
- **1-feed × 3-Ed25519 pull/push (`UpdatePricePacked`):** consumes ~`31M–40M` gas -> auto-scales to `44,500,000` gas-wanted and **`89,000 ugnot` (`0.089 GNOT`)**.

With `100 GNOT` in the relayer account and `HEARTBEAT=300s`, pushing all 5 feeds continuously costs roughly `~270–350` heartbeats per `100 GNOT` (and much longer when only changed/deviating feeds trigger single-feed pushes).

---

## 2. Deploy Web Dashboard to Cloudflare Pages or Vercel

The Vite frontend in [web/](../web) automatically prefers direct HTTPS calls to `https://rpc.onyx.testnets.gno.land:443` in production builds (Onyx RPC sends `Access-Control-Allow-Origin: *`), and also ships rewrite proxies:
- Cloudflare Pages: [web/public/_redirects](../web/public/_redirects)
- Vercel: [web/vercel.json](../web/vercel.json)

### Option A — Cloudflare Pages
- **Root directory:** `web`
- **Build command:** `npm ci && npm run build`
- **Build output directory:** `dist`
- **Optional Environment Variable:** `VITE_AGGREGATOR_URL=https://oracle-api.yourdomain.com`

### Option B — Vercel
- **Root directory:** `web`
- **Framework preset:** `Vite`
- **Build command:** `npm run build` (`dist`)
- **Optional Environment Variable:** `VITE_AGGREGATOR_URL=https://oracle-api.yourdomain.com`

*(If `VITE_AGGREGATOR_URL` is omitted on public hosting, the dashboard skips localhost probes cleanly and renders live on-chain prices, RingBuffer charts, Signer registry, and `demo_vault` state directly from Onyx RPC.)*

---

## 3. Deploy 24/7 Signers, Pull-API & Relayer on Linux VPS

### Prerequisites
- Ubuntu/Debian VPS (2 vCPU / 2 GB RAM) with Docker Engine + Docker Compose v2.
- Domain `oracle-api.yourdomain.com` pointing `A` record to your VPS IP (ports `80` and `443` open).
- An isolated `gnohome` directory on the VPS containing your relayer key (`gnokey add -recover ...`).

### Launch Steps
```bash
cd offchain/deploy
cp .env.onyx.example .env.onyx
# Edit .env.onyx: set ASTRO_API_DOMAIN, signer seeds, GNO_HOME_DIR, ASTRO_RELAYER_ADDRESS, ASTRO_ALERT_WEBHOOK_URL

docker compose -f docker-compose.onyx.yml --env-file .env.onyx up -d --build
```

### Verify Health & Prometheus Alerts
- **Public HTTPS Pull-API:** `https://oracle-api.yourdomain.com/v1/prices`
- **Relayer Health JSON (via Caddy):** `https://oracle-api.yourdomain.com/relayer/health`
- **Local Prometheus Metrics & Alerts:** `http://127.0.0.1:9090/alerts` ([alerts.yml](../offchain/deploy/alerts.yml) monitors feed staleness, `<3` quorum, `<10 GNOT` balance, and `>=3` consecutive relayer errors).
- **Webhook Notifications:** Configure `ASTRO_ALERT_WEBHOOK_URL` with a Discord/Slack webhook URL for instant push alerts with 5-minute per-issue cooldown deduplication.

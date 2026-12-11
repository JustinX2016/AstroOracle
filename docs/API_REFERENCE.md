# AstroOracle v2 HTTP, SSE & WebSocket API Reference

Base Production URL: **`https://www.astroteam.site`**  
Dedicated Bolt Validator Tunnel: **`https://bolt.astroteam.site`** / **`wss://bolt.astroteam.site`**

All API routes return CORS headers (`Access-Control-Allow-Origin: *`) supporting browser dApps, `@astrooracle/sdk`, and Go Keepers.

---

## 1. Pull-Oracle API (`/api/pull`)

| Endpoint | Method | Description | Cache / Notes |
| :--- | :--- | :--- | :--- |
| `/api/pull/health` | `GET` | Service status, `chain_id`, `realm_path` (`oracle_v2`), `threshold`, `allowed_signers`, `external_signer_urls`. | `s-maxage=15, stale-while-revalidate=30` |
| `/api/pull/v1/config` | `GET` | Public config + ordered `allowed_signers` Ed25519 pubkey hex list and `gno_rpc_url`. | `s-maxage=15, stale-while-revalidate=30` |
| `/api/pull/v1/prices` | `GET` | Signed M-of-N `PriceBundle` list across all 5 active feeds (`ATOM/USD`, `BTC/USD`, `ETH/USD`, `GNOT/USD`, `USDC/USD`). | `s-maxage=4, stale-while-revalidate=6`; `?fresh=1` bypasses short cache |
| `/api/pull/v1/prices/:feed` | `GET` | Single feed `PriceBundle` (e.g. `/v1/prices/BTC%2FUSD`). Returns `404` if missing/stale. | `s-maxage=4`; `?fresh=1` subject to cooldown |
| `/api/pull/metrics` | `GET` | Prometheus text metrics (`astro_oracle_feed_price`, `astro_oracle_feed_age_seconds`, `astro_oracle_feed_signers`). | `text/plain; version=0.0.4` |
| `/api/pull/v1/rpc` | `POST` | Hardened JSON-RPC proxy to `onyx-1` node with 5s fresh / 6h stale-if-error caching. | Only whitelisted methods allowed |

### `?fresh=1` Rate-Limiting & Headers
- Appending `?fresh=1` forces an upstream multi-CEX + validator fetch bypassing edge cache, capped by a **`3000ms` per-IP cooldown** (`X-Forwarded-For` / `X-Real-IP`).
- Repeated `?fresh=1` requests within `3000ms` return the cached bundle with response header **`X-Astro-Fresh: throttled`**.

### `POST /api/pull/v1/rpc` Security Guards
- **Whitelisted JSON-RPC methods:** `status`, `health`, `abci_query`, `block`. Any other method (`broadcast_tx_*`, etc.) returns **`403 Forbidden`**.
- **Single-object only:** Array JSON-RPC batch payloads return **`400 Bad Request`**. Body limit: `1 MiB` (`1 << 20` bytes).
- **Resilience:** `status` and `abci_query` are cached cleanly (`X-Astro-Rpc-Cache: hit` / `stale`) to shield clients when upstream Onyx RPC experiences transient 5xx outages.

---

## 2. Astro Bolt Streams API (`/api/bolt` & Go `astro-bolt`)

The serverless API runs at `https://www.astroteam.site/api/bolt`, while the dedicated 24/7 Windows/Go `astro-bolt` instance serves SSE & RFC 6455 WebSocket streams at `https://bolt.astroteam.site`.

| Vercel Path (`/api/bolt`) | Go `astro-bolt` Paths | Method | Description |
| :--- | :--- | :--- | :--- |
| `/health` | `/health` | `GET` | Reports `bolt_realm` (`bolt_v2`), `interval_ms`, `threshold`, `allowed_signers`, federated mode stats. |
| `/v1/ticks` | `/v1/ticks`, `/v1/bolt/ticks` | `GET` | Latest `BoltTickFrame` snapshot (`mark_price`, `bid_price`, `ask_price`, `stream_seq`, `packed_observations`). Supports `?feeds=BTC/USD,ETH/USD` and `?fresh=1`. |
| `/v1/ticks/:feed` | `/v1/ticks/:feed`, `/v1/bolt/ticks/:feed` | `GET` | Latest `BoltTickFrame` for one feed. Supports `?fresh=1`. |
| `/v1/ticks/at` | `/v1/ticks/at`, `/v1/bolt/ticks/at` | `GET` | **Causal tick lookup:** returns earliest cached tick with `timestamp > after_ts` (and optional `timestamp <= max_ts`). Returns `400` on invalid params or `404` if none recorded yet. |
| `/v1/stream` | `/v1/stream`, `/v1/bolt/stream` | `GET` | Server-Sent Events (`event: tick`). Vercel cycles every `2000ms` up to `12` cycles (`retry: 1500`); Go `astro-bolt` streams continuously. |
| — *(use Go tunnel)* | `/v1/ws`, `/v1/bolt/ws` | `GET (WS)` | Native RFC 6455 WebSocket stream supporting `?feeds=BTC/USD,ETH/USD`. |
| — *(use Go tunnel)* | `/v1/observations`, `/v1/bolt/observations` | `POST` | Federated signer ingestion endpoint (`FeedID`, `Decimals`, `SignedObservation`). Returns `202 Accepted`. |

### WebSocket & Federated Ingest Operational Limits (`offchain/pkg/bolt/server.go`)
- **Global & Per-IP Caps:** Max **`256` concurrent WS subscribers** (`MaxSubscribers`) and **`16` per IP** (`MaxSubscribersPerIP`). Exceeding either returns **`429 Too Many Requests`**.
- **RFC 6455 Heartbeat & Frame Shape:** Server sends WS `ping` control frames every `25s` and replies `pong` to client pings. Frames may arrive as either a single `BoltTickFrame` object or `{ "ticks": [ ... ] }`; `@astrooracle/sdk`'s `subscribeBoltStream()` unwraps both automatically.
- **Federated Signer Auth:** When `SubmitToken` (`-submit-token` / `ASTRO_BOLT_SUBMIT_TOKEN`) is configured on `astro-bolt`, `POST /v1/bolt/observations` requires `Authorization: Bearer <token>` (checked via `subtle.ConstantTimeCompare`), enforcing a `64 KiB` max body size (`401 Unauthorized` / `400 Bad Request`).

### Example: Causal Lookup for `bolt_v2.SettleOrder`

```bash
curl "https://www.astroteam.site/api/bolt/v1/ticks/at?feed=BTC%2FUSD&after_ts=1796962000"
```

---

## 3. Proof of Reserve API (`/api/por`)

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/por/health` | `GET` | Status, `por_realm`, `registry_realm`, `simulated`, `data_source`, `isolated_demo_keys`. |
| `/api/por/v1/reserves` | `GET` | Returns signed custody reserve bundles (`stGNOT/GNOT`, `wBTC/BTC`, etc.) with `reserves_scaled`, `liabilities_scaled`, `nav_scaled`, `backing_ratio_bps`, and `packed_attestations`. |
| `/api/por/v1/reserves/:id` | `GET` | Fetches one reserve attestation bundle (e.g. `stGNOT%2FGNOT`). |

> **Demo Isolation Notice:** The hosted PoR endpoint currently runs in transparent synthetic demo mode (`"simulated": true`, `"data_source": "synthetic-demo-preset"`). Deployments should configure **`ASTRO_POR_SIGNER_SEEDS_HEX`** with dedicated isolated Ed25519 keys rather than sharing price-feed oracle signer seeds (`isolated_demo_keys: true` in `/health`).

---

## 4. Automated Heartbeat Relayer (`/api/relayer`)

| Endpoint | Method | Auth / Runtime | Description |
| :--- | :--- | :--- | :--- |
| `/api/relayer` | `POST` | `@vercel/schedules` (`handleSchedule`, `maxDuration = 60s`) | Vercel scheduled cron entrypoint invoking `runOnyxHeartbeatPush()` from `_lib/relayer.bundle.mjs`. Evaluates `oracle_v2` heartbeat/deviation thresholds (honoring time-scaled `effective_max_deviation_bps`) and broadcasts `UpdatePricesBatchPacked` from `g17rpjnyn63jf4zmy5cjf3y2dvmkkxue0jr4rxsu`. |

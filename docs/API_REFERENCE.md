# AstroOracle HTTP, SSE & WebSocket API Reference (`v3` + `v2`)

Base Production URL: **`https://www.astroteam.site`**  
Dedicated Edge Tunnels: **`https://pull.astroteam.site`** · **`https://bolt.astroteam.site`** / **`wss://bolt.astroteam.site`**

All public endpoints include CORS headers (`Access-Control-Allow-Origin: *`) supporting browser dApps, `@astrooracle/sdk` (`v0.4.0`), and Go Keepers.

---

## 1. Mainnet Go Pull & v3 Merkle Batch API (`/api/mainnet/pull`)

Served by `astro-aggregator` behind Nginx at `https://www.astroteam.site/api/mainnet/pull` (and directly at `https://pull.astroteam.site`):

| Endpoint | Method | Description | Notes |
| :--- | :--- | :--- | :--- |
| `/api/mainnet/pull/health` | `GET` | Aggregator health, `chain_id` (`gnoland-1`), `realm_path`, `threshold`, active `signers`, and `v3_epoch`. | JSON |
| `/api/mainnet/pull/v1/config` | `GET` | Public config + ordered `allowed_signers` Ed25519 pubkey hex list and `gno_rpc_url`. | JSON |
| `/api/mainnet/pull/v1/prices` | `GET` | Signed M-of-N `PriceBundle` list across all 5 active Mainnet feeds (`ATOM/USD`, `BTC/USD`, `ETH/USD`, `GNOT/USD`, `USDC/USD`). | `?fresh=1` bypasses short cache |
| `/api/mainnet/pull/v1/prices/:feed` | `GET` | Single feed `PriceBundle` (e.g. `/v1/prices/BTC%2FUSD`). Returns `404` if missing/stale. | URL-encoded feed |
| `/api/mainnet/pull/v1/validators` | `GET` | Live multi-host validator committee telemetry, online status, region, and reputation scores. | Multi-host cluster |
| `/api/mainnet/pull/v1/submit` | `POST` | Validator observation submission endpoint (`FeedID`, `Decimals`, `SignedObservation`). | Bearer token auth |
| `/api/mainnet/pull/v3/batch` | `GET` | Latest **v3 Merkle Batch** (`batch_base64`, `merkle_root`, `epoch`, `round_seq`, `signer_count`) ready for `oracle_v3.UpdateBatchBase64`. | `codec_v3` envelope |
| `/api/mainnet/pull/v3/pull/:feed` | `GET` | Compact single-feed **v3 Merkle Pull proof** (`pull_base64`) for `oracle_v3.VerifyAndUpdatePullBase64` (`feedID` symbol or numeric ID `1..5`). | Constant `O(log F)` proof |
| `/api/mainnet/pull/v3/cosign` | `GET` / `POST` | 2-phase Merkle Root coordination (`GET` current candidate root, `POST` validator Ed25519 co-signature). | Bearer token auth |
| `/api/mainnet/pull/metrics` | `GET` | Prometheus text metrics (`astro_oracle_feed_price`, `astro_oracle_feed_age_seconds`, `astro_oracle_feed_signers`). | `text/plain; version=0.0.4` |
| `/api/mainnet/pull/v1/rpc` | `POST` | Hardened read-only JSON-RPC proxy (`gnoland-1`) with caching. | Method allowlist enforced |

### `POST .../v1/rpc` Security Guards
- **Whitelisted JSON-RPC methods:** `status`, `health`, `abci_query`, `block`. Any other method (`broadcast_tx_*`, etc.) returns **`403 Forbidden`**.
- **Single-object only:** Array JSON-RPC batch payloads return **`400 Bad Request`**. Body limit: `1 MiB` (`1 << 20` bytes).

---

## 2. Mainnet Astro Bolt Streams API (`/api/mainnet/bolt` & `bolt.astroteam.site`)

Served by `astro-bolt` (`< 200ms` sub-second cadence) at `https://www.astroteam.site/api/mainnet/bolt` and `https://bolt.astroteam.site`:

| Path (under `/api/mainnet/bolt` or `bolt.astroteam.site`) | Method | Description |
| :--- | :--- | :--- |
| `/health` | `GET` | Reports `bolt_realm` (`bolt_v2`), `interval_ms`, `threshold`, `allowed_signers`, and federated ingest stats. |
| `/v1/bolt/ticks` (alias `/v1/ticks`) | `GET` | Latest `BoltTickFrame` snapshot (`mark_price`, `bid_price`, `ask_price`, `stream_seq`, `packed_observations`). Supports `?feeds=BTC/USD,ETH/USD` and `?fresh=1`. |
| `/v1/bolt/ticks/:feed` | `GET` | Latest `BoltTickFrame` for one feed (`?fresh=1` supported). |
| `/v1/bolt/ticks/at` | `GET` | **Causal tick lookup:** earliest cached tick strictly matching `timestamp > after_ts` (and optional `timestamp <= max_ts`). Returns `400` on invalid params or `404` if none recorded. |
| `/v1/bolt/stream` | `GET` | Continuous Server-Sent Events (`event: tick`). |
| `/v1/bolt/ws` | `GET (WS)` | Native RFC 6455 WebSocket stream supporting `?feeds=BTC/USD,ETH/USD` (`wss://bolt.astroteam.site/v1/bolt/ws`). |
| `/v1/bolt/observations` | `POST` | Federated validator ingestion endpoint (`FeedID`, `Decimals`, `SignedObservation`). Returns `202 Accepted`. |

### WebSocket & Federated Ingest Limits (`offchain/pkg/bolt/server.go`)
- **Global & Per-IP Caps:** Max **`256` concurrent WS subscribers** (`MaxSubscribers`) and **`16` per IP** (`MaxSubscribersPerIP`), returning **`429 Too Many Requests`** above cap.
- **RFC 6455 Heartbeat & Frame Shape:** Sends `ping` frames every `25s` and replies `pong` to client pings. Frames may arrive as either a single `BoltTickFrame` object or `{ "ticks": [ ... ] }`; `@astrooracle/sdk`'s `subscribeBoltStream()` unwraps both automatically.
- **Federated Signer Auth:** When `ASTRO_BOLT_SUBMIT_TOKEN` (or token file) is configured, `POST /v1/bolt/observations` requires `Authorization: Bearer <token>` (`subtle.ConstantTimeCompare`, `64 KiB` body limit -> `401` / `400`).

### Example: Causal Lookup for `bolt_v2.SettleOrder`
```bash
curl "https://www.astroteam.site/api/mainnet/bolt/v1/bolt/ticks/at?feed=BTC%2FUSD&after_ts=1797330000"
```

---

## 3. Mainnet Relayer Telemetry (`/api/mainnet/relayer/health`)

Proxied directly from `astro-relayer-v3` (`127.0.0.1:19091`) on the Mainnet host:

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/mainnet/relayer/health` | `GET` | Reports `chain_id` (`gnoland-1`), `oracle_v3_realm`, relayer `address` (`g1mnhu9pzpj56w7vvcrtzry49cgnapf5h2x4u4er`), `balance_ugnot`, `min_balance_ugnot` (`2000000`), `pushes_total`, `errors_total`, and `last_tx_hash`. |

---

## 4. Node API & Shared Ecosystem Modules (`web/server/node-server.mjs`)

Hosted on the VPS behind Nginx (serving Onyx staging routes, PoR, VRF, Functions, and composite status alongside static `/mainnet-deployments.json`):

| Prefix | Endpoints | Description |
| :--- | :--- | :--- |
| `/api/pull/*` | `/health`, `/v1/config`, `/v1/prices`, `/v1/prices/:feed`, `/metrics`, `/v1/rpc` | Onyx staging Pull-API with `3000ms` `?fresh=1` per-IP cooldown (`X-Astro-Fresh: throttled`) and whitelisted RPC cache. |
| `/api/bolt/*` | `/health`, `/v1/ticks`, `/v1/ticks/:feed`, `/v1/ticks/at`, `/v1/stream` | Onyx staging Bolt HTTP + chunked SSE stream. |
| `/api/por/*` | `/health`, `/v1/reserves`, `/v1/reserves/:id` | Proof of Reserve custody bundles (`stGNOT/GNOT`, `wBTC/BTC`) with `reserves_scaled`, `liabilities_scaled`, `nav_scaled`, `backing_ratio_bps`, and `packed_attestations`. |
| `/api/vrf/*` | `/health`, `/v1/prove`, `/v1/verify` | Verifiable Randomness proof preview (`vrf` realm companion API). |
| `/api/functions/*` | `/health`, `/v1/execute`, `/v1/jobs` | Decentralized HTTPS compute job simulation & signed response attestations (`functions` realm companion API). |
| `/api/status` | `GET` | Combined SLA & multi-network status report for the Dashboard **Status** view. |

> **PoR Isolation Notice:** Public demo PoR feeds expose `"simulated": true` / `"data_source": "synthetic-demo-preset"` (`isolated_demo_keys: true`) unless operators configure dedicated `ASTRO_POR_SIGNER_SEEDS_HEX` keys isolated from price-feed oracle signers.

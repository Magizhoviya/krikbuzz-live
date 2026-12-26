# Performance Report — Krikbuzz Live

## Test Environment
- **Runtime:** Node.js `v24.13.0` on Windows (local workstation)
- **Database:** `MongoMemoryReplSet` (single-node WiredTiger replica set)
- **Transport:** Native `ws` over loopback (`127.0.0.1`)
- **Script:** `server/src/scripts/loadTestWs.js` (`10` balls committed & broadcast per run)

## WebSocket Scale & Latency Measurements (Real Runs)

| Clients | Expected Deliveries | Received | Missing | Duplicates | Delivery min / p50 / p95 / p99 / max (ms) | Tx Commit min / p50 / p95 / max (ms) |
| ---: | ---: | ---: | ---: | ---: | --- | --- |
| 1 | 10 | 10 | 0 | 0 | 0 / 0 / 1 / 1 / 1 | 20 / 24 / 31 / 31 |
| 10 | 100 | 100 | 0 | 0 | 0 / 1 / 2 / 2 / 2 | 23 / 25 / 32 / 32 |
| 50 | 500 | 500 | 0 | 0 | 2 / 4 / 5 / 6 / 6 | 20 / 23 / 36 / 36 |
| 100 | 1,000 | 1,000 | 0 | 0 | 3 / 6 / 10 / 12 / 12 | 26 / 28 / 46 / 46 |

## Client Bundle Size (`vite build`)
- `dist/index.html`: `0.78 kB` (`0.45 kB` gzipped)
- `dist/assets/index-*.css`: `22.15 kB` (`5.19 kB` gzipped)
- `dist/assets/index-*.js`: `979.50 kB` (`288.05 kB` gzipped) — single-chunk warning due to Recharts and Framer Motion bundled together.

## Not Measured in This Environment
- `k6` / `Artillery` sustained REST API throughput test (**Not run** — not installed).
- Live MongoDB Atlas network round-trip latency and CPU/RAM under sustained 24-hour soak (**Not run** — no Atlas `.env` supplied).
- Live Gemini commentary & moderation API latency (**Not run** — no `GEMINI_API_KEY` supplied).

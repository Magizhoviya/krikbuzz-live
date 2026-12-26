# Scaling Krikbuzz Live to 100,000 Concurrent Fans

This document is honest about what is **implemented and measured today** versus what **additional infrastructure** is required to sustain **100,000 concurrent fans**. A single local laptop plus MongoDB Atlas M0 free tier cannot hold 100,000 simultaneous WebSockets; reaching 100,000 requires horizontal scaling.

## 1. Optimizations Implemented in This Repo Today
1. **Pre-serialized room broadcasts (`server/src/modules/websocket/wsGateway.js`):**
   - Each `ball`, `commentary_update`, `chat_message`, `chat_message_hidden`, and `predictions_status` event is serialized with `JSON.stringify()` **once per broadcast**, instead of once per connected socket (eliminating ~99,999 redundant JSON serializations per delivery at 100k scale).
2. **Configurable per-node WebSocket cap (`WS_MAX_CLIENTS`, default `5000`):**
   - Raised from hardcoded `1000` and made tunable per pod behind a load balancer.
3. **Bounded TTL read micro-cache (`server/src/utils/microCache.js`):**
   - `listMatches`, `getMatchDetail`, `getMatchScorecard` (`READ_CACHE_TTL_MS=1500ms`) and `getLeaderboard` (`3000ms` min) absorb cold-load and reconnect read bursts into ~1 MongoDB query per window per instance.
   - Invalidated immediately on `ball`, `match_cycle`, `prediction_results`, and `predictions_status` events so fans never see stale state after an event.
4. **Thundering-herd reconnect protection (`client/src/services/wsService.js`):**
   - Exponential backoff capped at `30s` with full jitter (`0.3–1.0x`) prevents 100k simultaneous reconnect spikes after a server restart.
5. **Redis Pub/Sub adapter already built (`server/src/config/eventBus.js`):**
   - Switching `EVENT_BUS_ADAPTER=redis` and setting `REDIS_URL` allows multiple stateless Node.js API/WS instances to subscribe to the single simulator worker's output.
6. **ESR MongoDB compound indexes:**
   - `ChatMessage`: `{ matchId: 1, moderationStatus: 1, hidden: 1, createdAt: -1 }` with equality `hidden: false` → verified `LIMIT -> FETCH -> IXSCAN` (`0 ms`, zero in-memory `SORT`).
   - `Ball`: unique `{ matchId: 1, seq: 1 }`; `Prediction`: unique `{ userId: 1, matchId: 1, cycle: 1, innings: 1, over: 1 }`.
7. **Separate admin DB (`krikbuzz_admin`):**
   - Admin auth and lookups are isolated from fan `users` traffic.

## 2. Measured Single-Node Benchmarks (Actual Runs)
From `server/src/scripts/loadTestWs.js` (single local Node.js process + local WiredTiger replica set):

| Concurrent WS Clients | Deliveries Received | Missing / Dup | Delivery Latency (p50 / p95 / max) | Tx Commit (p50 / max) |
| --- | --- | --- | --- | --- |
| 1 | 10 / 10 | 0 / 0 | `0 / 1 / 1 ms` | `24 / 31 ms` |
| 10 | 100 / 100 | 0 / 0 | `1 / 2 / 2 ms` | `25 / 32 ms` |
| 50 | 500 / 500 | 0 / 0 | `4 / 5 / 6 ms` | `23 / 36 ms` |
| 100 | 1000 / 1000 | 0 / 0 | `6 / 10 / 12 ms` | `28 / 46 ms` |

Live Atlas + Gemini measurements:
- Warm `GET /api/matches/demo/chat`: `56.0–64.5 ms` (`limit=30`, ESR index)
- Live `POST /api/matches/demo/chat` WS fan-out: `1,178.7 ms` (dominated by mandatory Gemini moderation `~920–1020 ms`)
- Local abuse rejection (`422`): `153.1 ms`
- WS reconnect open: `3.5 ms`

**Not run:** A 100,000-client live stress test has **not** been executed in this local environment.

## 3. Production Architecture for 100,000 Concurrent Fans

```text
                    [ CDN / Edge Cache (Cloudflare / CloudFront) ]
                     - static React dist + 1s cache for GET /matches, /scorecard
                                        │
                        [ Layer-4/7 Load Balancer (ALB / Nginx) ]
                         - sticky WS upgrades, TLS termination
                                        │
            ┌───────────────────────────┼───────────────────────────┐
            ▼                           ▼                           ▼
   [ Node WS Pod #1 ]         [ Node WS Pod #2 ]   ...   [ Node WS Pod #20 ]
   (WS_MAX_CLIENTS=5000)      (WS_MAX_CLIENTS=5000)      (WS_MAX_CLIENTS=5000)
   - pre-serialized fan-out   - 1.5s read micro-cache
            └───────────────────────────┼───────────────────────────┘
                                        │
                            [ Redis Cloud / Cluster ]
                            - Pub/Sub event bus (EVENT_BUS_ADAPTER=redis)
                            - Distributed rate-limit counters (chat/ask/login)
                            - Shared leaderboard/scorecard cache
                                        │
                      [ Single Fenced Simulator Worker ]
                      (SimulatorLease + fencingToken in Atlas)
                                        │
               [ MongoDB Atlas M30+ Replica Set (primary + read secondaries) ]
               - `krikbuzz` DB (matches, balls, predictions, chat, scorecards)
               - `krikbuzz_admin` DB (isolated admins collection)
               - Read preference `secondaryPreferred` for /balls & /scorecard
```

## 4. What Breaks First at 100,000 Fans & How to Fix It
1. **OS file descriptors & socket memory:** Each Node.js process hits ~5k–10k comfortable WS connections on default limits. Run **20 stateless pods × 5,000 WS** with `ulimit -n 65536`.
2. **In-memory rate limiting:** The current `createSlidingWindowLimiter` is per-process. At 20 pods, move chat/ask/login counters into **Redis** (`INCR` + `PEXPIRE` or Lua script) so limits remain strict globally.
3. **MongoDB Atlas M0 tier:** Free M0 caps connections (~500) and IOPS. Upgrade to **M30+**, keep the `READ_CACHE_TTL_MS` micro-cache + CDN edge cache, and route analytical/replay reads to read replicas.
4. **Chat room write fan-out & AI moderation quota:** 100k fans do not all send chat messages simultaneously, but viral wicket spikes can saturate Gemini free-tier RPM. Put chat moderation on a paid higher-RPM tier or multi-tier queue with strict local filtering + per-room slow mode.
5. **Admin leaderboard aggregation:** At 100k predictions per cycle, cache the computed leaderboard in **Redis** (updated once per over settlement in `settleOverPredictions`) instead of running `$lookup` per cache miss.
6. **Cycle retention:** At `676 bytes/ball` (`~22.28 MB/day` uncompressed), archive or TTL-expire old completed demo cycles before running unattended long-term.

# Test Execution Report — Krikbuzz Live

## Automated Test Suites Run (Verified Locally)

- **Server (`npm --prefix server test`, `MongoMemoryReplSet` WiredTiger):** **32 / 32 passed** across 8 suites:
  1. `ai.test.js` (5 tests) — non-blocking commentary queue, RPM/queue caps, grounded Ask DB verification, `fall_of_wickets` priority, `400`/`404`/`429`, prompt-injection refusal, forgiving player lookup, unavailable stats, ambiguous name refusal
  2. `auth.test.js` (5 tests) — signup always `fan`, duplicate `409`, login/bad password, malformed/expired JWT `401`, fan calling admin route `403`
  3. `chat.test.js` (5 tests) — auth required, approved delivery/broadcast, `5/10s` rate limit `429`, local + Gemini `422` without storing, fail-closed `503`
  4. `moderation.test.js` (3 tests) — admin RBAC, self/admin guard, reason validation, warn/mute/ban/unban DB enforcement across fresh login, check-time mute expiry, append-only audit log, soft-hide + WS event, fan reports + resolution
  5. `predictions.test.js` (3 tests) — uniqueness, lock on illegal delivery, concurrent race safety, exact/adjacent/opposite/voided scoring, idempotency, leaderboard ties, cycle isolation
  6. `scorecard.test.js` (3 tests) — hand-worked 2-over fixture (wide, no-ball+4, bye, leg-bye, caught, run-out, maiden over, extras, FoW, powerplay, partnerships, `/api/health`, `/api/health/db`), legacy missing `nonStrikerId` fallback, real match provider caching/stale/unconfigured behavior
  7. `simulator.test.js` (4 tests) — wides/no-balls/free hits/byes/leg-byes, no consecutive overs / 4-over cap, all out + chase + cycle restart + monotonic `seq`, lease conflict & fencing token abort
  8. `websocket.test.js` (4 tests) — ordered replay, overlapping replay+live deduplication, `4404` unknown match, two-client disconnect/reconnect recovery
- **Client (`npm --prefix client test`, `node --test`):** **7 / 7 passed** (`formatTextForSpeech`, secure-origin check, unsupported browser detection, error mapping).
- **Load tests (`server/src/scripts/loadTestWs.js`):** Passed at `1`, `10`, `50`, and `100` concurrent WebSocket clients (`0` missing, `0` duplicates).

## Not Run / Not Verified
- Real MongoDB Atlas cluster (`MONGODB_URI` not supplied).
- Real Gemini API live calls (`GEMINI_API_KEY` not supplied).
- Real Redis Pub/Sub instance (`REDIS_URL` not supplied).
- Real CricketData.org API key (`CRICKET_API_KEY` not supplied).
- Playwright / visual screenshots at `390x844`, `768x1024`, `1440x900` (Chrome `DevToolsActivePort` unavailable).
- Real microphone, speaker, and mobile device browser tests (`MANUAL_TEST_PLAN.md` rows marked `Not run`).
- `k6` / `Artillery` API load test (not installed).

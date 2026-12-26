# Database Implementation Report — Krikbuzz Live

No passwords, tokens, or connection strings are included in this report.

## 1. MongoDB Atlas Connection Status
- **Cluster host:** `cluster0.n5vetuh.mongodb.net`
- **Database name:** `krikbuzz` (enforced via explicit `dbName: 'krikbuzz'` in `server/src/config/db.js`)
- **Database username:** `magizhoviya_db_user`
- **Replica set / transactions:** `replicaSet: true` (multi-document ACID transactions enabled)
- **Live connection status:** **CONNECTED & VERIFIED (`PASS`)**
- **Backend process:** `krikbuzz-live/server/src/server.js` is running on port `5000` (proxied from Vite on `http://localhost:5173`) directly against MongoDB Atlas `krikbuzz`, replacing the temporary in-memory `demoServer.mjs`.

## 2. Complete Database Structure (12 Mongoose Models)

Live counts captured from `npm --prefix server run verify:db` against Atlas `krikbuzz`:

| # | Model | Collection | Exists | Count | Key Indexes | Role |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `User` | `users` | Yes | 0 | `{ email: 1 }` unique; `{ moderationStatus: 1, mutedUntil: 1 }` | Accounts, roles (`fan`/`admin`), account-wide moderation status, mute expiry |
| 2 | `Match` | `matches` | Yes | 1 | `{ matchId: 1 }` unique | Live match state, squads, toss, target, cycle, monotonic `lastSeq`, `predictionRevision` |
| 3 | `Innings` | `innings` | Yes | 1 | `{ matchId: 1, cycle: 1, number: 1 }` unique | Per-innings totals, extras, fall of wickets, over summaries |
| 4 | `Ball` | `balls` | Yes | 56 | `{ matchId: 1, seq: 1 }` unique; cycle/innings/over/seq; cycle/seq | Ball-by-ball history (`nonStriker`, `bowlerChargedRuns`, `isPowerplay`, commentary) |
| 5 | `BattingScorecard` | `battingscorecards` | Yes | 7 | `{ matchId: 1, cycle: 1, innings: 1, playerId: 1 }` unique; order index | Normalized per-batter stats synced inside every ball transaction |
| 6 | `BowlingScorecard` | `bowlingscorecards` | Yes | 6 | `{ matchId: 1, cycle: 1, innings: 1, playerId: 1 }` unique; wickets index | Normalized per-bowler stats synced inside every ball transaction |
| 7 | `Prediction` | `predictions` | Yes | 0 | `{ userId: 1, matchId: 1, cycle: 1, innings: 1, over: 1 }` unique; settlement & leaderboard | Over predictions, points, status (`pending`/`scored`/`void`) |
| 8 | `ChatMessage` | `chatmessages` | Yes | 0 | `{ matchId: 1, hidden: 1, createdAt: -1 }`; `{ userId: 1, createdAt: -1 }` | Match chat messages, AI moderation status, soft-hide audit fields |
| 9 | `ModerationAction` | `moderationactions` | Yes | 0 | `{ userId: 1, createdAt: -1 }`; `{ createdAt: -1 }`; `{ action: 1, createdAt: -1 }` | Append-only admin moderation log (`warn`/`mute`/`ban`/`unban`/`hide_message`/reports) |
| 10 | `ChatReport` | `chatreports` | Yes | 0 | `{ messageId: 1, reporterId: 1 }` unique; status; owner | Fan reports (once per message per user) and resolution tracking |
| 11 | `Notification` | `notifications` | Yes | 0 | `{ userId: 1, read: 1, createdAt: -1 }` | Persistent user notifications for warnings, mutes, bans, unbans |
| 12 | `SimulatorLease` | `simulatorleases` | Yes | 1 | `{ matchId: 1 }` unique; `{ expiresAt: 1 }` | Single-writer worker lease with `fencingToken` |

## 3. Storage Growth Estimate (Measured on Atlas)
- `currentBallCount`: `56`
- `avgBallBytes`: `676 bytes`
- `currentSizeMB`: `0.04 MB` (`storageSizeCompressedMB`: `0.04 MB`)
- `projectedUncompressedMBPerDay` (at 1 ball / 2.5s = 34,560 balls/day): `22.28 MB/day`
- **Retention note:** On an Atlas M0 (512 MB) cluster, uncompressed ball documents fill 512 MB in ~23 days of continuous 24/7 running (longer with WiredTiger compression). Approve a retention rule for completed old demo cycles before leaving the simulator running unattended long-term.

## 4. Database Scripts Implemented & Run
- `server/src/config/db.js` — Connects with explicit `dbName: 'krikbuzz'`, disconnect/reconnect/error listeners, `getDbHealth()`, bounded `withTransaction` retry loop.
- `server/src/scripts/verifyDb.js` (`npm --prefix server run verify:db`) — **Run (`PASS`)**: read-only inspection of all 12 collections, indexes, replica set status, and storage estimate.
- `server/src/scripts/initializeDb.js` (`npm --prefix server run init:db`) — **Run (`PASS`)**: created missing collections (`chatmessages`, `simulatorleases`, `notifications`), synced all 12 models' indexes, and initialized `demo` match (`cycle: 1`, `lastSeq: 0`, `status: "live"`).
- `server/src/scripts/seedDemoData.js` (`npm --prefix server run seed:demo`) — Ready; **not yet run** because `ADMIN_PASSWORD` in `.env` is still the placeholder (`replace-with-strong-password`). Set a real strong `ADMIN_PASSWORD` (8+ chars) in `.env` before running `seed:demo` to create your admin login.
- `server/src/scripts/verifyIntegrations.js` (`npm --prefix server run verify:integrations`) — Updated to verify all 12 model indexes.

## 5. APIs Connected to MongoDB
- Auth: `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`
- Matches & scorecards: `GET /api/matches`, `GET /api/matches/:id`, `GET /api/matches/:id/scorecard`, `GET /api/matches/:id/balls`
- Predictions & leaderboard: `POST /api/matches/:id/predictions`, `GET /api/matches/:id/predictions/me`, `GET /api/matches/:id/leaderboard`
- Chat & moderation: `GET/POST /api/matches/:id/chat`, `POST /api/messages/:messageId/report`, all `/api/admin/users*`, `/api/admin/moderation`, `/api/admin/reports*`, `/api/admin/messages/:messageId/hide`
- Notifications: `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `POST /api/notifications/read-all`
- Ask the Match: `POST /api/matches/:id/ask` (MongoDB-computed facts)
- Admin & health: `GET /api/admin/overview`, `POST /api/admin/simulator/{start,stop}`, `POST /api/matches/:id/simulate`, `GET /api/health` (`{ "status": "ok" }`), `GET /api/health/db`

## 6. Actual Atlas Tests Executed & Results

| Check | Result | Evidence |
| --- | --- | --- |
| Atlas connection & replica set | **PASS** | `Connected to MongoDB { database: "krikbuzz" }`, `replicaSet: true` |
| 12 collections & indexes created | **PASS** | `init:db` + `verify:db` show all 12 collections with unique & compound indexes |
| Simulator writes & transactions | **PASS** | Forked worker acquired lease (`fencingToken: 1`), committed `seq 1..16` with AI + system commentary, synced `BattingScorecard` & `BowlingScorecard` |
| Duplicate ball prevention (`{ matchId, seq }`) | **PASS** | Re-inserting `seq: 1` against Atlas returned `code: 11000` (`E11000` duplicate key error) |
| Backend restart persistence | **PASS** | Stopped server at `cycle: 1, lastSeq: 31, score: 30, wickets: 1, legalBalls: 28`; restarted fresh server (`fencingToken: 2`); resumed cleanly to `lastSeq: 44, score: 52, wickets: 3, legalBalls: 41` with `minSeq: 1, maxSeq: 44, hasGaps: false` |
| Live scorecard API | **PASS** | `GET /api/matches/demo/scorecard` returned `200` with `partnerships: 2` and `powerplay` (`oversRange: "1-6"`) |
| Live Ask the Match (Atlas + Gemini) | **PASS** | `POST /api/matches/demo/ask` returned `200`: `"R. Verma (HK) is the top scorer with 24 runs off 20 balls (2 fours, 1 six)."` |
| Vite proxy health check | **PASS** | `GET http://localhost:5173/api/health/db` returned `200 { status: "ok", db: { connected: true, state: "connected", database: "krikbuzz" } }` |
| Local automated suite (WiredTiger replica set) | **PASS** | Previously verified `32/32` server tests and `7/7` client tests |
| Live `verify:integrations` | **PASS** (Atlas & Gemini) | Both `mongoAtlas` and `geminiApi` passed; Redis and CricketData.org remain optional/off |

## 7. Errors Found & Fixed
1. **Initial Atlas `bad auth : authentication failed` (`code 8000`):** Resolved after the user updated the Atlas database password and `MONGODB_URI` in gitignored `krikbuzz-live/.env` with `/krikbuzz?retryWrites=true&w=majority`.
2. **`verifyIntegrations.js` model list drift:** Updated from 9 models to all 12 models (`BattingScorecard`, `BowlingScorecard`, `Notification` added) to match `verifyDb.js` and `initializeDb.js`.

## 8. Remaining Items
- **`ADMIN_PASSWORD` / `seed:demo`:** Set a real strong `ADMIN_PASSWORD` in `krikbuzz-live/.env` (replacing `replace-with-strong-password`) and run `npm --prefix krikbuzz-live/server run seed:demo` to create your admin login account.
- **Security hygiene:** If you have not already rotated the Atlas password that appeared in the earlier screenshot, rotate it in Atlas **Database Access** and update `.env`.
- **Optional services (deferred per your request):** Redis Pub/Sub (`REDIS_URL`) and CricketData.org (`CRICKET_API_KEY`) remain unconfigured; single-server IPC event bus and demo mode are active.
- **Retention policy:** Decide how many completed demo cycles to keep on Atlas M0 before running unattended long-term.

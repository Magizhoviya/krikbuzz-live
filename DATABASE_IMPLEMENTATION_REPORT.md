# Database Implementation Report — Krikbuzz Live

No passwords, tokens, or connection strings are included in this report.

## 1. MongoDB Atlas Connection Status
- **Cluster host:** `cluster0.n5vetuh.mongodb.net`
- **Configured database name:** `krikbuzz` (enforced via explicit `dbName: 'krikbuzz'` in `server/src/config/db.js`)
- **Database username:** `magizhoviya_db_user`
- **Actual Atlas test result (`npm --prefix server run verify:db`):**
  - Network/DNS/TLS handshake: **REACHED** `cluster0.n5vetuh.mongodb.net`
  - Authentication: **FAILED (`bad auth : authentication failed`)**
  - Password format check (redacted): 16 alphanumeric characters, no spaces, no angle brackets, no unencoded special characters — indicates the password saved in `krikbuzz-live/.env` does not match the active password for `magizhoviya_db_user` in Atlas **Database Access** (or the user does not yet have credentials updated/propagated).
- **Live Atlas database creation & persistence test:** **BLOCKED** until authentication succeeds.

## 2. Complete Database Structure (12 Mongoose Models)

| # | Model | Collection | Key Indexes | Role |
| --- | --- | --- | --- | --- |
| 1 | `User` | `users` | `{ email: 1 }` unique; `{ moderationStatus: 1, mutedUntil: 1 }` | Accounts, roles (`fan`/`admin`), account-wide moderation status, mute expiry |
| 2 | `Match` | `matches` | `{ matchId: 1 }` unique | Live match state, squads, toss, target, cycle, monotonic `lastSeq`, `predictionRevision` |
| 3 | `Innings` | `innings` | `{ matchId: 1, cycle: 1, number: 1 }` unique | Per-innings totals, extras, fall of wickets, over summaries |
| 4 | `Ball` | `balls` | `{ matchId: 1, seq: 1 }` unique; cycle/innings/over/seq; cycle/seq | Ball-by-ball history (`nonStriker`, `bowlerChargedRuns`, `isPowerplay`, commentary) |
| 5 | `BattingScorecard` | `battingscorecards` | `{ matchId: 1, cycle: 1, innings: 1, playerId: 1 }` unique; order index | Normalized per-batter stats synced inside every ball transaction |
| 6 | `BowlingScorecard` | `bowlingscorecards` | `{ matchId: 1, cycle: 1, innings: 1, playerId: 1 }` unique; wickets index | Normalized per-bowler stats synced inside every ball transaction |
| 7 | `Prediction` | `predictions` | `{ userId: 1, matchId: 1, cycle: 1, innings: 1, over: 1 }` unique; settlement & leaderboard | Over predictions, points, status (`pending`/`scored`/`void`) |
| 8 | `ChatMessage` | `chatmessages` | `{ matchId: 1, hidden: 1, createdAt: -1 }`; `{ userId: 1, createdAt: -1 }` | Match chat messages, AI moderation status, soft-hide audit fields |
| 9 | `ModerationAction` | `moderationactions` | `{ userId: 1, createdAt: -1 }`; `{ createdAt: -1 }`; `{ action: 1, createdAt: -1 }` | Append-only admin moderation log (`warn`/`mute`/`ban`/`unban`/`hide_message`/reports) |
| 10 | `ChatReport` | `chatreports` | `{ messageId: 1, reporterId: 1 }` unique; status; owner | Fan reports (once per message per user) and resolution tracking |
| 11 | `Notification` | `notifications` | `{ userId: 1, read: 1, createdAt: -1 }` | Persistent user notifications for warnings, mutes, bans, unbans |
| 12 | `SimulatorLease` | `simulatorleases` | `{ matchId: 1 }` unique; `{ expiresAt: 1 }` | Single-writer worker lease with `fencingToken` |

## 3. Database Scripts Implemented
- `server/src/config/db.js` — Connects with explicit `dbName: 'krikbuzz'`, disconnect/reconnect/error listeners, `getDbHealth()`, bounded `withTransaction` retry loop.
- `server/src/scripts/verifyDb.js` (`npm --prefix server run verify:db`) — Read-only Atlas check for all 12 models, indexes, replica-set status, and `34,560 balls/day` storage projection.
- `server/src/scripts/initializeDb.js` (`npm --prefix server run init:db`) — Idempotent collection & index creation + `demo` match initialization without overwriting or deleting existing records.
- `server/src/scripts/seedDemoData.js` (`npm --prefix server run seed:demo`) — Intentional idempotent seed script creating the initial admin (from `.env`) and sample deliveries only when empty.
- `server/src/scripts/verifyIntegrations.js` (`npm --prefix server run verify:integrations`) — Live check for Atlas, Gemini (`PASS` on `gemini-3.5-flash-lite`), Redis, and CricketData.org.

## 4. APIs Connected to MongoDB
- Auth: `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`
- Matches & scorecards: `GET /api/matches`, `GET /api/matches/:id`, `GET /api/matches/:id/scorecard`, `GET /api/matches/:id/balls`
- Predictions & leaderboard: `POST /api/matches/:id/predictions`, `GET /api/matches/:id/predictions/me`, `GET /api/matches/:id/leaderboard`
- Chat & moderation: `GET/POST /api/matches/:id/chat`, `POST /api/messages/:messageId/report`, all `/api/admin/users*`, `/api/admin/moderation`, `/api/admin/reports*`, `/api/admin/messages/:messageId/hide`
- Notifications: `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `POST /api/notifications/read-all`
- Ask the Match: `POST /api/matches/:id/ask` (MongoDB-computed facts, never hallucinated)
- Admin & health: `GET /api/admin/overview`, `POST /api/admin/simulator/{start,stop}`, `POST /api/matches/:id/simulate`, `GET /api/health`, `GET /api/health/db`

## 5. Tests Executed & Results
- **Live MongoDB Atlas (`verify:db`):** Failed with `bad auth : authentication failed` (network reached Atlas; password rejected).
- **Local WiredTiger replica set (`npm --prefix server test`):** Re-run after adding `BattingScorecard`, `BowlingScorecard`, and `Notification` (results reported in commit/turn output).
- **Live Gemini API (`verify:integrations`):** `PASS` on `gemini-3.5-flash-lite` (commentary `4343 ms`, moderation `1108 ms`, Ask intent `3679 ms`).

## 6. Action Needed to Complete Live Atlas Connection
1. Open MongoDB Atlas → **Database Access** → edit `magizhoviya_db_user` → click **Edit Password** and reset/set a password you know (avoid special characters or URL-encode them).
2. Confirm Atlas **Network Access** includes your current IP (already appears reachable).
3. Update `MONGODB_URI` in `krikbuzz-live/.env` with the new password and `/krikbuzz?retryWrites=true&w=majority`, then save.
4. Reply **"retry atlas"** and I will immediately run:
   - `npm --prefix server run verify:db`
   - `npm --prefix server run init:db`
   - `npm --prefix server run seed:demo`
   - Live CRUD + backend restart persistence test on your real `krikbuzz` Atlas database
   - Start `server/src/server.js` directly against Atlas (replacing `demoServer.mjs`).

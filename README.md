# Krikbuzz Live

Krikbuzz Live is a real-time T20 cricket match centre built on the MERN stack (MongoDB, Express, React, Node.js) with native WebSockets (`ws`) and optional Redis Pub/Sub. It simulates a live match between two fictional squads (Harbour Kings vs Redwood Strikers) in a separate worker process, delivers deliveries reliably across disconnects and restarts, and adds over predictions, a leaderboard, moderated fan chat, non-blocking commentary upgrades, and grounded match Q&A.

## Problem

Live sports feeds fail in predictable ways: sequence gaps after brief disconnects, duplicate deliveries during reconnects, race conditions between user predictions and the ball ticker, slow AI calls blocking score updates, and invented statistics from free-form language models. Krikbuzz Live addresses each of these directly with MongoDB transactions, monotonic sequence numbers, a replay-and-buffer WebSocket handshake, a fenced single-writer simulator worker, and server-side query grounding.

## Implemented features

- **Live T20 simulator worker:** Separate child process (`server/src/modules/simulator/worker.js`) ticking every 2.5 seconds. Handles dots, 1–3, 4, 6, wickets, wides, no-balls, free hits, byes, leg-byes, strike rotation, no consecutive overs, a 4-over bowler limit, all out, chase wins, and automatic demo cycle restarts.
- **Transactional state & global sequence:** Ball creation, `Match` update, `Innings` update, and `lastSeq` increment happen inside one MongoDB transaction. Events publish only after commit. `seq` never resets across innings, cycles, or restarts.
- **Fenced worker lease:** `SimulatorLease` stores `ownerId`, `fencingToken`, and `expiresAt`. Every ball transaction validates the active lease inside the session so a stale worker cannot commit.
- **Resilient WebSocket delivery:** `WS /ws?matchId=<id>&since=<seq>` buffers live events, reads high-water mark `H`, replays `since < seq <= H`, flushes buffered balls with `seq > H` without duplicates, and forwards non-ball events (including `commentary_update`). Includes ping/pong heartbeats and a 1 MB backpressure guard.
- **Client recovery:** Tracks `lastReceivedSeq` in memory and `localStorage`, ignores duplicate balls, backfills gaps via REST, applies `commentary_update` by `ballId`, reconnects with exponential backoff and jitter, and refetches the last 20 balls + match snapshot on reconnect.
- **Over predictions & leaderboard:** Buckets `0-5`, `6-10`, and `11+`. Locks on the first delivery of an over (legal or illegal) inside a transaction that writes to `Match.predictionRevision` to prevent races against the simulator. Exact match earns 10 points, adjacent bucket earns 3, miss earns 0, incomplete over is voided. Settlement is idempotent. Leaderboard filters by the current cycle with tie-breaking by points, correct count, accuracy, then equal rank.
- **Moderated fan chat:** Authenticated match room with server-side sliding-window rate limit (5 messages per 10 seconds -> `429`), local checks followed by Gemini structured classification (`422` rejected, never stored or broadcast), and fail-closed `503` when moderation is unavailable.
- **Non-blocking commentary queue:** Broadcasts the ball first, then queues optional Gemini commentary generation in a bounded FIFO queue with RPM rate limiting. Timeout, cap, or failure keeps varied deterministic system commentary.
- **Ask the Match (text + voice):** Maps questions to a fixed allowlist of 15 supported intents (including forgiving player-name stats with ambiguity refusal) plus `unsupported`. Every number comes from MongoDB queries in code. Rate-limited at `15 requests / 60 seconds` per caller (`429`). Includes optional browser-native `SpeechRecognition` voice input (editable review, never auto-submits) and `SpeechSynthesis` spoken answers (cricket speech formatting, stop/replay, off-by-default persisted auto-read).
- **Privacy note for Voice Ask the Match:** Krikbuzz Live never records, uploads, or stores audio. Voice input uses the browser's built-in `SpeechRecognition` / `webkitSpeechRecognition` API (requires HTTPS or `localhost`); some browsers send speech to their vendor's servers to transcribe it. Typing always works when speech APIs are unavailable.
- **Auth & admin controls:** bcrypt hashing, expiring JWTs, public signup always forced to `fan`, initial admin created via seed script, and admin console with simulator start/stop/manual-tick controls, lease state, WS client count, moderation counters, and recent activity.
- **Responsive UI (10 screens):** Home, Match Centre (Commentary, Scorecard, Predictions, Leaderboard, Chat, Ask tabs), Predictions, Leaderboard, Fan Chat, Ask the Match, Login, Signup, Profile, and Admin.

## Stack

- **Client:** React 19, Vite 6, JavaScript, Tailwind CSS 3, React Router 7, Axios, Framer Motion, Lucide React, Recharts.
- **Server:** Node.js (tested on `v24.13.0`), Express 5, Mongoose 8, MongoDB replica set (Atlas M0+ or `MongoMemoryReplSet` in tests), `ws`, JWT, bcrypt, Zod, Helmet, optional `redis` Pub/Sub.
- **AI:** Gemini REST API (`GEMINI_API_KEY`, `GEMINI_MODEL`), called server-side only.

## Architecture

```text
React + Vite Client
  |-- REST (Axios + JWT) --> Express API (routes -> controllers -> services -> models)
  |-- WS (/ws?matchId&since) --> WebSocket Gateway (subscribe -> buffer -> replay H -> flush -> live)
                                       |
                                  Event Bus (IPC default | Redis Pub/Sub optional)
                                       |
                               Simulator Worker Process (2.5s tick + fenced SimulatorLease)
                                       |
                               MongoDB Replica Set (transactions, unique indexes)
```

API side modules under `server/src/modules/`: `auth`, `users`, `matches`, `innings`, `balls`, `scoreboard`, `predictions`, `leaderboard`, `chat`, `commentary`, `ask`, `moderation`, `admin`, `websocket`, `simulator`.

## Database design

- `User`: `name`, `email` (unique), `passwordHash`, `role` (`fan` | `admin`), `createdAt`.
- `Match`: `matchId` (unique), `teams`, `status`, `toss`, `battingTeam`, `bowlingTeam`, `target`, `result`, `cycle`, `currentInnings`, `score`, `wickets`, `legalBalls`, `runRate`, `currentOver`, `lastStartedOver`, `currentOverBalls`, `striker`, `nonStriker`, `bowler`, `freeHit`, `lastSeq`, `predictionRevision`, `nextCycleAt`.
- `Innings`: unique `{ matchId, cycle, number }`. Holds `battingStats`, `bowlingStats`, `extras`, `fallOfWickets`, `overSummaries`.
- `Ball`: unique `{ matchId, seq }`. Indexes on `{ matchId, cycle, innings, over, seq }` and `{ matchId, cycle, seq: -1 }`.
- `Prediction`: unique `{ userId, matchId, cycle, innings, over }`. Indexes for settlement and leaderboard aggregation.
- `ChatMessage`: approved messages only (`matchId`, `createdAt: -1` index).
- `SimulatorLease`: unique `{ matchId }`, `ownerId`, `fencingToken`, `expiresAt`.

## REST API reference

Uniform error shape:

```json
{
  "error": {
    "code": "PREDICTION_CLOSED",
    "message": "Predictions closed for over 12",
    "details": null
  }
}
```

| Method and path | Auth | Notes |
| --- | --- | --- |
| `GET /api/health` | public | Returns `{ "status": "ok" }` |
| `POST /api/auth/signup` | public | `{ email, password, name }` -> `201 { token, user }` (always `fan`) |
| `POST /api/auth/login` | public | `{ email, password }` -> `200 { token, user }` |
| `GET /api/auth/me` | JWT | Current user profile |
| `GET /api/matches` | public | Includes current scoreboard and `lastSeq` |
| `GET /api/matches/:id` | public | Single match scoreboard and cycle innings |
| `GET /api/matches/:id/scorecard` | public | Batting, bowling, extras, fall of wickets, over summaries |
| `GET /api/matches/:id/balls?since=<seq>` | public | Returns `{ "balls": [] }` with `seq > since`, ascending |
| `GET /api/matches/:id/leaderboard` | optional | Current-cycle standings, highlights authenticated user |
| `POST /api/matches/:id/predictions` | JWT | `{ innings, over, bucket }` where bucket is `0-5`, `6-10`, or `11+` |
| `GET /api/matches/:id/predictions/me` | JWT | Current user predictions and summary for current cycle |
| `GET /api/matches/:id/chat?limit=50` | public | Recent approved messages ascending |
| `POST /api/matches/:id/chat` | JWT | `{ text }`; `429` rate limit, `422` rejected, `503` moderation down |
| `GET /api/matches/:id/ask/suggestions` | public | Suggested match questions |
| `POST /api/matches/:id/ask` | public (rate-limited) | `{ question }` -> `{ answer, intent, groundedFacts, supported }`; `15 req / 60s` per caller (`429`), `404` if match missing |
| `POST /api/matches/:id/simulate` | admin | Sends single-delivery command over event bus |
| `GET /api/admin/overview` | admin | Simulator, lease, event bus, WS clients, counts, moderation, commentary |
| `POST /api/admin/simulator/start` | admin | Sends `start` command over event bus |
| `POST /api/admin/simulator/stop` | admin | Sends `stop` command over event bus |

## WebSocket contract and recovery

Endpoint: `WS /ws?matchId=<id>&since=<seq>`

Server sequence on connect:
1. Validate `matchId` (closes with `4404` if missing) and parse `since`.
2. Subscribe socket to the match event bus channel and buffer live events (bounded at 500 messages).
3. Read high-water mark `H = match.lastSeq` from MongoDB.
4. Send `connected` summary and replay stored balls with `since < seq <= H` ascending.
5. Flush buffered `ball` events with `seq > H` sorted ascending and deduplicated, and flush buffered non-ball events in arrival order, then switch to live mode.

Events:
- `{ "type": "ball", "seq": 43, "matchId": "demo", "ball": {}, "scoreboard": {} }`
- `{ "type": "commentary_update", "ballId": "...", "seq": 43, "commentary": "...", "commentarySource": "ai" }`
- `{ "type": "chat_message", "matchId": "demo", "message": {} }`
- `{ "type": "prediction_results", "matchId": "demo", "cycle": 1, "innings": 1, "over": 11, "actualRuns": 8, "actualBucket": "6-10", "voided": false }`
- `{ "type": "match_cycle", "matchId": "demo", "cycle": 2, "scoreboard": {} }`

## AI and hallucination controls

- **Commentary:** Enqueued strictly after live ball broadcast. Bounded FIFO queue (`COMMENTARY_QUEUE_MAX`, default 15) and RPM limiter (`COMMENTARY_MAX_RPM`, default 12). Output sanitized to one sentence and grounded only in the ball's fact JSON. Rate-limited, dropped, slow, or failed jobs retain varied deterministic system commentary.
- **Ask the Match:** Fixed intent allowlist. Local regex rules handle direct phrasings; optional Gemini JSON classification handles natural phrasings while wrapping user input inside `<question>` tags as untrusted data. All statistics are queried and computed from MongoDB in code.
- **Moderation:** Local rules (length, spam repetition, URLs, blocked terms) run first, then Gemini structured JSON `{ allowed, reason }`. Server rules always win. If Gemini is unavailable, chat fails closed with `503`.

## Scoring rules

- Wides and no-balls add runs/extras and are not legal balls.
- Overs come strictly from legal balls (`Math.floor(legalBalls / 6)` + `.` + `legalBalls % 6`).
- Run rate is `(runs * 6) / legalBalls` (0 when `legalBalls === 0`).
- Byes and leg-byes are legal deliveries and are not charged to the bowler.
- On a no-ball or free hit, only `run_out` can dismiss a batter; free hit persists across subsequent wides/no-balls and clears after a legal delivery.
- Strike swaps on odd running totals and again at the end of every legal over.
- No bowler may bowl consecutive overs or more than 4 overs (24 legal balls).

## Environment setup

Copy `.env.example` to `.env` in `krikbuzz-live/` (or `krikbuzz-live/server/.env`) and set:

- `MONGODB_URI` — MongoDB Atlas replica set connection string (transactions require a replica set).
- `JWT_SECRET` — random string of at least 16 characters (32+ recommended).
- `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` — used by the seed script (password 8+ characters).
- `GEMINI_API_KEY`, `GEMINI_MODEL` — required for live AI chat moderation and optional AI commentary upgrades. Without `GEMINI_API_KEY`, commentary falls back to system templates and chat moderation fails closed (`503`).
- `EVENT_BUS_ADAPTER` — `ipc` (default, forks worker from `server.js`) or `redis` (requires `REDIS_URL` and running `npm run worker` separately).

## Installing and running

From `krikbuzz-live/`:

```bash
npm --prefix server install
npm --prefix client install
```

Seed the initial admin user and demo match:

```bash
npm run seed
```

Start the API server (which forks the simulator worker automatically when `EVENT_BUS_ADAPTER=ipc`):

```bash
npm run dev:server
```

If running with `EVENT_BUS_ADAPTER=redis`, start the simulator worker separately:

```bash
npm --prefix server run worker
```

Start the client in a second terminal:

```bash
npm run dev:client
```

Open `http://localhost:5173`.

## Tests and measured performance

Run the server and client automated test suites (uses `MongoMemoryReplSet` on the server and zero-dependency `node --test` on the client):

```bash
npm test
npm --prefix client test
```

See [MANUAL_TEST_PLAN.md](MANUAL_TEST_PLAN.md), [ENGINEERING_CHANGELOG.md](ENGINEERING_CHANGELOG.md), and [INTERVIEW_TECHNICAL_TALKING_POINTS.md](INTERVIEW_TECHNICAL_TALKING_POINTS.md). Browser support is intentionally not claimed for untested browsers; real microphone, speaker, and mobile checks are marked `Not run` in `MANUAL_TEST_PLAN.md`.

Run lint, format check, and client production build:

```bash
npm run lint
npm run format:check
npm run build:client
```

Run the 50-client WebSocket load test:

```bash
npm --prefix server run loadtest:ws
```

Measured local run (self-contained `MongoMemoryReplSet`, 50 concurrent WS clients, 10 balls = 500 deliveries):
- Missing deliveries: `0`
- Duplicate deliveries: `0`
- Delivery latency (commit to client receive): min `2 ms`, p50 `3 ms`, p95 `4 ms`, p99 `4 ms`, max `4 ms`
- MongoDB transaction commit latency: min `21 ms`, p50 `27 ms`, p95 `36 ms`, max `36 ms`

## Deployment notes

- Build client with `npm run build:client` and serve `client/dist/` from a static host or CDN with SPA fallback to `index.html`.
- Set `VITE_API_BASE_URL` and `VITE_WS_URL` at client build time when API/WS run on a separate origin.
- Run server on a Node 20+/24+ host with WebSocket support, `CLIENT_ORIGIN` set to the deployed client URL, and MongoDB Atlas URI configured.
- For multiple API instances, set `EVENT_BUS_ADAPTER=redis`, configure `REDIS_URL`, and run a single simulator worker (or redundant workers coordinated by `SimulatorLease`).

## Known limitations and unfinished items

- **Browser screenshots & visual viewport audit:** Automated Chrome checks at `390x844`, `768x1024`, and `1440x900` were not completed in this environment because Chrome remote debugging (`DevToolsActivePort`) was unavailable. Live API/proxy smoke checks through `http://localhost:5173` passed, but visual screenshots still need to be captured and reviewed with Chrome debugging enabled.
- **Live Gemini & Redis verification:** Automated tests verify Gemini commentary/moderation/Ask logic with injected mocks and verify the IPC event bus end to end. Live calls against a real `GEMINI_API_KEY`, a real MongoDB Atlas cluster, and a real `REDIS_URL` instance were not executed here because no credentials were supplied.
- **Single demo fixture:** The match catalogue currently seeds one live fixture (`demo`). Adding additional matches works with the schema and routes, but no multi-match scheduler UI is included.
- **In-memory chat rate limiter:** The sliding-window limiter (`5 messages / 10 seconds`) is per API instance; multi-instance deployments should move rate-limit counters to Redis.
- **Client bundle size:** `vite build` currently prints a chunk size warning (`933 kB` minified / `277 kB` gzipped) because Recharts and Framer Motion are bundled in one chunk.

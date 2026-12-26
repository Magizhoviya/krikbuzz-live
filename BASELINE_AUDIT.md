# Baseline Audit — Krikbuzz Live

Audit performed against repository commit `10b6187` (`main`). **No application code was modified for this audit.**

---

## 1. Architecture Summary

- **Repository layout:** `krikbuzz-live/` containing `server/` (Express 5 + Mongoose 8 + `ws` + forked simulator worker), `client/` (React 19 + Vite 6 + Tailwind CSS 3 + React Router 7 + Framer Motion + Recharts + Axios), root scripts, and docs.
- **Process model:** Two OS processes when `EVENT_BUS_ADAPTER=ipc` (default): API/WebSocket process (`server/src/server.js`) forks `server/src/modules/simulator/worker.js` and communicates over `server/src/config/eventBus.js` (`ipc` or optional `redis` Pub/Sub).
- **Transaction & recovery model:** `Ball` insert, `Innings` update, `Match` update, `lastSeq` increment, and `SimulatorLease` fencing check run inside one MongoDB WiredTiger transaction (`withTransaction` with bounded transient retry). WebSocket gateway (`wsGateway.js`) subscribes and buffers before reading high-water mark `H`, replays `since < seq <= H`, flushes buffered balls `seq > H` deduplicated, and forwards non-ball events.
- **AI modules:** Server-side only Gemini REST wrapper (`server/src/utils/gemini.js`) powers:
  - Bounded/rate-limited non-blocking commentary queue (`commentary.service.js`) with varied system templates.
  - Chat moderation (`moderation.service.js`) running local rules then Gemini JSON, failing closed with `503`.
  - Grounded `Ask the Match` (`ask.service.js` + `ask.intents.js`) with fixed intents, MongoDB-computed figures, and forgiving player-name lookup.
- **Working tree note:** `INTERVIEW_TECHNICAL_TALKING_POINTS.md` shows as modified (`M`) in `git status`; left untouched during audit.

---

## 2. Database Models & Indexes

| Model | File | Key fields | Indexes |
| --- | --- | --- | --- |
| `User` | `server/src/modules/users/user.model.js` | `name`, `email`, `passwordHash` (`select: false`), `role` (`fan`/`admin`), `createdAt` | `{ email: 1 }` unique |
| `Match` | `server/src/modules/matches/match.model.js` | `matchId`, `teams`, `status`, `toss`, `battingTeam`, `bowlingTeam`, `target`, `result`, `cycle`, `currentInnings`, `score`, `wickets`, `legalBalls`, `runRate`, `currentOver`, `lastStartedOver`, `currentOverBalls`, `striker`, `nonStriker`, `bowler`, `freeHit`, `lastSeq`, `predictionRevision`, `nextCycleAt` | `{ matchId: 1 }` unique |
| `Innings` | `server/src/modules/innings/innings.model.js` | `matchId`, `cycle`, `number`, `battingTeam`, `bowlingTeam`, `runs`, `wickets`, `legalBalls`, `target`, `status`, `battingStats`, `bowlingStats`, `extras`, `fallOfWickets`, `overSummaries`, `nextBatterIndex`, `lastBowlerId` | `{ matchId: 1, cycle: 1, number: 1 }` unique |
| `Ball` | `server/src/modules/balls/ball.model.js` | `matchId`, `cycle`, `innings`, `seq`, `over`, `ballInOver`, `deliveryNumberInOver`, `batter`, `batterId`, `bowler`, `bowlerId`, `runs`, `extras`, `extrasType`, `totalRuns`, `wicket`, `dismissalType`, `dismissedBatter`, `legalBall`, `freeHitDelivery`, `displayToken`, `scoreAfter`, `commentary`, `commentarySource`, `createdAt` | `{ matchId: 1, seq: 1 }` unique; `{ matchId: 1, cycle: 1, innings: 1, over: 1, seq: 1 }`; `{ matchId: 1, cycle: 1, seq: -1 }` |
| `Prediction` | `server/src/modules/predictions/prediction.model.js` | `userId`, `matchId`, `cycle`, `innings`, `over`, `bucket`, `actualRuns`, `actualBucket`, `points`, `status`, `scoredAt` | `{ userId: 1, matchId: 1, cycle: 1, innings: 1, over: 1 }` unique; settlement index; leaderboard index |
| `ChatMessage` | `server/src/modules/chat/chat.model.js` | `userId`, `userName`, `userRole`, `matchId`, `text`, `moderationStatus` (`approved`/`rejected`), `moderationSource`, `createdAt` | `{ matchId: 1, createdAt: -1 }` |
| `SimulatorLease` | `server/src/modules/simulator/lease.model.js` | `matchId`, `ownerId`, `fencingToken`, `expiresAt` | `{ matchId: 1 }` unique; `{ expiresAt: 1 }` |

**Missing models needed for upcoming work:**
- `ModerationAction` (append-only audit log: `userId`, `action`, `reason`, `duration`, `expiresAt`, `adminId`, `createdAt`, `status`)
- `ChatReport` (`messageId`, `reporterId`, `matchId`, `reason`, `status`, `resolvedBy`, `resolutionNote`, `createdAt`, `resolvedAt`)
- Account-wide moderation fields on `User` (`moderationStatus`, `mutedUntil`, `bannedAt`, `moderationReason`, `lastActiveAt`)
- Soft-hide fields on `ChatMessage` (`hidden`, `hiddenAt`, `hiddenBy`, `hiddenReason`, keeping audit trail intact)
- `Ball` missing fields going forward for complete scorecard reconstruction from balls: `nonStriker`, `nonStrikerId`, `dismissedBatterId`, `fielderName`, `bowlerChargedRuns`, `isPowerplay` (legacy rows must display `"Not available"` instead of guessing).

---

## 3. Existing REST Routes & WebSocket Contract

| Method & Path | Auth | Status |
| --- | --- | --- |
| `GET /api/health` | public | Implemented (`{ "status": "ok" }`); lacks DB status helper endpoint/field option |
| `POST /api/auth/signup` | public | Implemented (always `role: 'fan'`) |
| `POST /api/auth/login` | public | Implemented |
| `GET /api/auth/me` | JWT | Implemented |
| `GET /api/matches` | public | Implemented |
| `GET /api/matches/:id` | public | Implemented |
| `GET /api/matches/:id/scorecard` | public | Partial (reads pre-aggregated `Innings`; lacks partnerships, powerplay, recent overs, match overview winner/margin/date, and hand-worked fixture test) |
| `GET /api/matches/:id/balls?since=<seq>` | public | Implemented |
| `GET /api/matches/:id/leaderboard` | optional JWT | Implemented |
| `POST /api/matches/:id/predictions` | JWT | Implemented (transactional lock via `predictionRevision`) |
| `GET /api/matches/:id/predictions/me` | JWT | Implemented |
| `GET /api/matches/:id/chat?limit=50` | public | Implemented (must filter out `hidden: true`) |
| `POST /api/matches/:id/chat` | JWT + 5/10s limiter | Implemented (missing account-wide warn/mute/ban DB check) |
| `GET /api/matches/:id/ask/suggestions` | public | Implemented |
| `POST /api/matches/:id/ask` | optional JWT + 15/60s limiter | Implemented (includes Part 12 Voice Ask integration) |
| `POST /api/matches/:id/simulate` | admin | Implemented |
| `GET /api/admin/overview` | admin | Implemented |
| `POST /api/admin/simulator/start` | admin | Implemented |
| `POST /api/admin/simulator/stop` | admin | Implemented |
| `WS /ws?matchId=<id>&since=<seq>` | public | Implemented (events: `connected`, `ball`, `commentary_update`, `chat_message`, `prediction_results`, `match_cycle`; missing `chat_message_hidden` and `user_moderation_updated` events) |

**Missing routes requested by enhancement brief:**
- `GET /api/admin/users`, `GET /api/admin/users/:userId`
- `POST /api/admin/users/:userId/warn`, `/mute`, `/ban`, `/unban`
- `GET /api/admin/moderation`, `GET /api/admin/reports`
- `POST /api/admin/reports/:reportId/action`
- `POST /api/admin/messages/:messageId/hide`
- `POST /api/messages/:messageId/report`
- Real-match endpoints/adapter (after provider choice)

---

## 4. Latest Verified Automated Test Results

Latest recorded run from commit `ef9d32f` (no code changed since then):
- **Server (`npm --prefix server test`):** **26 / 26 passing** across 6 suites (`ai`, `auth`, `chat`, `predictions`, `simulator`, `websocket`) on `MongoMemoryReplSet`.
- **Client (`npm --prefix client test`):** **7 / 7 passing** (`formatTextForSpeech`, capability checks, error mapping).
- **ESLint / Prettier / Vite build:** 0 errors, 0 warnings; `vite build` passes (`948.34 kB` minified / `281.85 kB` gzipped, single chunk warning).
- **50-client WS load test (`server/src/scripts/loadTestWs.js`):** 500/500 delivered, `0` missing, `0` duplicates, delivery latency p50 `3 ms` / p95 `4 ms` / max `4 ms`, tx commit p50 `27 ms` / max `36 ms` (measured locally on `MongoMemoryReplSet`).
- **Not run / not verified:**
  - Real MongoDB Atlas connection & index check (no `.env` file present).
  - Real Gemini API calls (no `GEMINI_API_KEY`).
  - Real Redis Pub/Sub adapter (no `REDIS_URL`).
  - Playwright / browser visual screenshots at `390x844`, `768x1024`, `1440x900` (Chrome remote debugging `DevToolsActivePort` unavailable earlier).
  - Real microphone/speaker/mobile tests (`MANUAL_TEST_PLAN.md` rows marked `Not run`).
  - `100`-client WS load test and `k6`/`Artillery` API load test (not yet written).

---

## 5. Complete vs Partial vs Missing Feature Matrix

| Area | Status | Notes / Gaps |
| --- | --- | --- |
| Auth (signup/login/JWT/roles) | Complete | Bcrypt, forced `fan` role, expiring JWT, `401`/`403` tests passing |
| T20 simulator & fenced lease | Complete | Separate worker, `fencingToken`, demo cycles, monotonic `seq` |
| WebSocket replay & reconnect | Complete | Buffer -> `H` -> replay -> flush, backoff + jitter, REST gap backfill |
| Predictions & leaderboard | Complete | Transactional lock, idempotent scoring, cycle isolation, tie-breaks |
| AI commentary queue & Ask | Complete | Bounded/rate-limited queue, templates, grounded Ask, Part 12 Voice Ask |
| Automatic AI chat moderation | Complete | Local rules + Gemini JSON + fail-closed `503` + `5/10s` rate limit |
| **Manual chat moderation & blocking** | **Missing** | No hide/delete message, warn, mute (10m/1h/24h/7d), ban, unban, report, audit log, admin user page, or real-time WS enforcement |
| **Admin tab in mobile bottom nav** | **Missing** | `AppShell.jsx` lines 127–148 render 6 fixed fan tabs only; no admin-only mobile nav tab |
| **Complete scorecard** | **Partial** | Missing partnerships, powerplay summary, recent overs, winner/margin/date overview, `Statistics` & `Live` tabs, extra fields on `Ball`, and hand-worked scorecard test fixture |
| **Central `rem` typography tokens** | **Partial** | Uses Tailwind defaults (`text-xs` 12px, `text-[11px]`, `text-[10px]`) instead of central `rem` CSS variables enforcing minimum 13px labels / 16px body / 28–36px page headings / 36–48px score |
| **MongoDB Atlas verification & retention** | **Missing** | No `.env`, no read-only DB check script, no DB health sub-endpoint, no retention policy approved |
| **Real match mode** | **Missing** | No provider adapter, cache, stale badge, or disabled-predictions-on-real-match flag |
| **5 Formal Test & Review Iterations** | **Missing** | `ITERATION_1..5_REPORT.md`, `SECURITY_REVIEW.md`, `PERFORMANCE_REPORT.md`, `CODE_REVIEW_REPORT.md`, `TEST_EXECUTION_REPORT.md`, `FINAL_PROJECT_QUALITY_REPORT.md` not yet run |

---

## 6. Known Defects & Risks

1. **Mobile Admin navigation missing:** `client/src/components/layout/AppShell.jsx` shows no `Admin` tab for admins on mobile (`grid-cols-6` fixed list).
2. **Manual chat moderation absent:** `ChatMessage` only has `approved`/`rejected`; no soft-hide, no `User` restriction state, no `ModerationAction` audit trail, no `ChatReport`, and `postChatMessage` never checks DB mute/ban restrictions.
3. **Typography below minimums:** Numerous `text-[10px]`, `text-[11px]`, and `text-xs` (12px) classes violate Section 5 minimums (`label >= 13px`, `body 16–17px`).
4. **Scorecard gaps:** `Ball` omits `nonStriker`/`nonStrikerId`/`dismissedBatterId`/`fielderName`/`bowlerChargedRuns`; `GET /api/matches/:id/scorecard` returns raw `Innings` subdocs without calculated partnerships, powerplay, recent overs, or winner/margin.
5. **No `Statistics` or `Live` tab:** `MatchCentrePage.jsx` currently has 6 tabs (`Commentary`, `Scorecard`, `Predictions`, `Leaderboard`, `Chat`, `Ask`), missing `Live` and `Statistics`.
6. **Atlas demo storage growth:** At 1 ball every 2.5s = `34,560 balls/day` (~`36–42 MB/day` uncompressed with 3 indexes, ~`12–16 MB/day` compressed in WiredTiger). On an Atlas **M0 (512 MB)** free tier, leaving old demo cycles forever will exhaust storage in roughly **12–14 days uncompressed (~30–40 days compressed)**. **Proposed retention rule (pending approval, no deletions performed):** keep the latest `5` completed demo cycles (plus the active cycle) and prune older `demo` balls/innings/predictions via a manual or scheduled job.
7. **Single client bundle warning:** `vite build` warns about `948 kB` minified single chunk.
8. **In-memory rate limiters:** Chat (`5/10s`) and Ask (`15/60s`) limiters are per API instance.

---

## 7. Real Match Mode — Provider Comparison (Official Sources)

| Provider | Coverage | Live Scores & Ball-by-Ball | Free Tier / Trial | Paid Starting Price | Auth & Delay | Official Links |
| --- | --- | --- | --- | --- | --- | --- |
| **CricketData.org (CricAPI)** | Int'l & major leagues | Live scores & scorecards; limited granularity vs dedicated feeds | **Lifetime Free:** 100 hits/day (all endpoints) | **$5.99/mo** (2k/day), **$12.99/mo** (10k/day), **$29.99/mo** (100k/day) | API key param; free/low tiers **a few minutes delayed** via caching | [cricketdata.org](https://cricketdata.org/) |
| **Sportmonks Cricket API** | 20+ leagues (Major) to 150+ (World) | Full live scores, scorecards & **ball-by-ball** included on base tier | **14-day free trial** (self-serve, no sales wait) | **~€29/mo** (Major, 2,000 req/hr/endpoint), **~€75/mo** (World) | Bearer token / query param; REST JSON | [sportmonks.com](https://www.sportmonks.com/cricket-api/), [docs.sportmonks.com](https://docs.sportmonks.com/) |
| **EntitySport Cricket API** | Int'l (Starter), + T20 leagues (Pro), + FC/List A (Elite) | Live scores, **ball-by-ball & commentary** (commentary add-on tiers) | Restricted test/archive token only (no live free tier) | **$150/mo** (Starter, 500k/mo), **$250/mo** (Pro), commentary **$250–$750/mo** | API token; low-latency REST/WS (commercial license required) | [entitysport.com](https://www.entitysport.com/cricket-api/) |

**Recommendation:** **CricketData.org (CricAPI)** if you want a zero-cost permanent key for interview demos (100 hits/day easily covers server-side caching when polling slowly while keeping `demo` at 2.5s), **OR Sportmonks** if you want full ball-by-ball data during a 14-day trial window (~€29/mo after). Do **not** scrape sites against their terms.

*(Important: per Section 6, whichever you choose, predictions will be disabled on real matches, missing fields will render `"Not available"`, and a provider outage will never affect the `demo` match.)*

---

## 8. Phased Enhancement Plan (After Gate 1 Approval)

1. **Safety net & DB check (Slice 1):** Read-only Atlas verification script (`server/src/scripts/verifyDb.js`), DB health detail on `GET /api/health/db` (keeping `GET /api/health` returning `{ "status": "ok" }`), and baseline contract regression tests.
2. **Manual chat moderation + Mobile Admin nav (Slice 2):**
   - Models: `ModerationAction`, `ChatReport`, restriction fields on `User`, soft-hide fields on `ChatMessage`.
   - Routes: all 10 routes in Section 4 with strict DB role + restriction checks on every request, self/admin protection, append-only audit log, expiry evaluated at check time, real-time WS `chat_message_hidden` and `user_moderation_updated` events.
   - UI: inline admin actions (`Hide`, `Warn`, `Mute 10m/1h/24h/7d`, `Ban`, `Unban`) with mandatory reason + confirmation modal, fan `Report` action (once per message), restricted-fan status banner (reason + until when), Admin Users & Reports dashboard, and **Admin tab in mobile bottom nav (admins only, responsive with no overlap)**.
3. **Complete scorecard & tabs (Slice 3):** Add missing `Ball` fields going forward, backend-computed scorecard (overview, winner/margin, partnerships, powerplay, recent overs, maidens, extras by type, FoW, bowling/batting), add `Live` and `Statistics` tabs, prove math with a hand-worked fixture test.
4. **Typography system (Slice 4):** Central `rem` CSS variables in `index.css` matching Section 5 table across all screens, readable 390px scorecard tables with no clipping or page-level horizontal scroll.
5. **Real match mode adapter (Slice 5):** Server-side adapter for your chosen provider (`CRICKET_API_KEY`, `CRICKET_API_BASE_URL`), single shared server cache, source/updated/stale badges, predictions disabled on real matches, isolated from `demo`.
6. **Five Test & Review Iterations (Gates after each):** Separate implementer, tester, and reviewer agents producing `ITERATION_1..5_REPORT.md`, `SECURITY_REVIEW.md`, `PERFORMANCE_REPORT.md`, `TEST_EXECUTION_REPORT.md`, `CODE_REVIEW_REPORT.md`, updated `MANUAL_TEST_PLAN.md`, `ENGINEERING_CHANGELOG.md`, `INTERVIEW_TECHNICAL_TALKING_POINTS.md`, `README.md`, and `FINAL_PROJECT_QUALITY_REPORT.md`.

---

## 9. Decisions Needed at Gate 1

Please confirm before I write any code:
1. **Approve starting Slice 1 & Slice 2** (safety net + complete manual chat moderation + mobile Admin nav)?
2. **Real match provider choice:** **CricketData.org (free 100 hits/day)**, **Sportmonks (14-day trial)**, or **EntitySport**?
3. **Demo cycle retention policy:** Approve retaining the latest `5` completed demo cycles (no deletion runs automatically until you explicitly confirm)?
4. **Atlas URI / `.env`:** When you add `MONGODB_URI` to `krikbuzz-live/.env` yourself, let me know so I can run the read-only `verifyDb.js` check (automated tests will always use a separate local/test DB).
5. **Testing tools:** May I add `vitest` / `playwright` / `artillery` (or keep Node's built-in `node --test` + `supertest` + custom WS load test script to avoid extra installs)?

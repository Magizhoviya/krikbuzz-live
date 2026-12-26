# Engineering Changelog — Part 12 (Voice Ask the Match)

## Summary of Changes

### Server
- `server/src/modules/matches/match.routes.js` — Added `optionalAuth` and sliding-window rate limiter (`15 requests / 60s` per caller across all matches, returning `429 RATE_LIMITED`) to `POST /api/matches/:id/ask`.
- `server/src/app.js` — Passed optional `askLimiter` dependency into `createMatchesRouter` for isolated testing.
- `server/src/modules/ask/ask.intents.js` — Fixed regex priority bug (`fall_of_wickets` moved above `most_wickets`'s broad `/wickets?/i`), added `player_stats` to `SUPPORTED_INTENTS`, and implemented `findMatchingPlayers()` with exact and bounded fuzzy surname matching plus initial disambiguation.
- `server/src/modules/ask/ask.service.js` — Added exact-first / intent-second / fuzzy-fallback player stats lookup returning verified MongoDB figures or `"not available yet"` when a player has not batted/bowled, refusing ambiguous multi-player matches (`ambiguous_player`). Changed missing `matchId` response to HTTP `404 MATCH_NOT_FOUND`. Escaped `<`/`>` inside `<question>` delimiter for Gemini intent prompt. Guarded `!match.striker` null edge case in `current_batters`.
- `server/tests/ai.test.js` — Added tests for `fall_of_wickets` priority, `400` validation, `404` missing match, `429` cross-match rate limit, prompt-injection refusal, forgiving player-name lookup, unavailable stats, and ambiguous player refusal.

### Client
- `client/src/utils/speechFormat.js` — Added pure `formatTextForSpeech(text)` helper converting cricket scores, overs, bowling figures, fall of wickets, `W`, `Wd`, `Nb`, `b`, `lb`, `CRR`, `RRR`, `LBW`, `4s`, and `6s` into natural speech without changing displayed text.
- `client/src/utils/voiceErrors.js` — Added capability/secure-context detectors (`SpeechRecognition`, `webkitSpeechRecognition`, `SpeechSynthesis`) and plain error message mapping.
- `client/src/hooks/useVoiceInput.js` — Added single-session voice capture hook with explicit states, interim text preview, full rebuild from `event.results[0]` (Android Chrome safety), external `aborted` handling, preserved typed input, `onBeforeStart` TTS cancel hook, and unmount cleanup.
- `client/src/hooks/useSpeechPlayback.js` — Added single-utterance `SpeechSynthesis` hook with stop/replay, persisted `autoRead` preference (off by default), and `unmountedRef` guard.
- `client/src/components/ask/AskPanel.jsx` — Integrated voice input, privacy notice, explicit text+shape state indicator, editable review box, `AbortController` + per-request `10s` timeout + Retry preserving failed text, double-submit protection, over label snapshot per answer, speaker/stop/replay controls, `44px+` touch targets, and non-duplicated screen-reader announcements.
- `client/src/pages/AskPage.jsx` — Connected `useMatchStream('demo')` to label answers with the live over.
- `client/src/pages/MatchCentrePage.jsx` — Passed `key={id}` and `scoreboard` into `AskPanel`; upgraded match tabs with `id`/`aria-controls`/`tabpanel`/roving `tabIndex`/arrow-key navigation and `min-h-[44px]` height.
- `client/src/components/common/Feedback.jsx` — Bumped `ErrorBanner` Retry button to `min-h-[44px]`.
- `client/package.json` & `client/tests/voice.test.js` — Added zero-dependency `node --test` script and unit tests covering `formatTextForSpeech`, capability checks, and error mapping.

### Dependencies
- None added on either client or server.

## Independent Senior Review Findings & Fixes

An independent read-only review pass audited accessibility, security, maintainability, error handling, session cleanup, and dependencies. All 15 concrete findings were fixed:

1. **(High) In-flight Ask POST could trigger TTS after unmount:** Added `AbortController` in `AskPanel` (aborted on unmount) plus `unmountedRef` guard in `useSpeechPlayback.speak()`.
2. **(Medium) `AskPanel` state leaked across `/match/:id` route changes:** Added `key={id}` on `<AskPanel>` in `MatchCentrePage.jsx`.
3. **(Medium) Ask rate-limit key scoped by `:id`:** Changed limiter key to `ask:${userId || ip}` across all matches.
4. **(Medium) Playing history answer did not cancel active mic:** Added `if (isListening) cancelListening()` in `handlePlayAnswer`.
5. **(Medium) External `aborted` misreported as `no-speech`:** Added `abortedExternallyRef` in `useVoiceInput` so external aborts return cleanly to `idle`.
6. **(Medium) Match tabs & `ErrorBanner` Retry below 44px + missing tabpanel ARIA:** Added `min-h-[44px]`, `aria-controls`/`aria-labelledby`, roving `tabIndex`, and arrow-key navigation.
7. **(Medium) Double screen-reader announcements for errors:** Kept `role="alert"` exclusively on `ErrorBanner` and polite `aria-live` strictly for non-error transitions.
8. **(Low) Retry after failed suggestion cleared unrelated typed input:** Stored `{ question, clearInputOnSuccess }` on `lastFailed`.
9. **(Low) Unescaped `<question>` delimiter in Gemini prompt:** Escaped `<` and `>` before prompt interpolation.
10. **(Low) Fuzzy player match ran before local intent + hardcoded `<= 2`:** Separated exact vs fuzzy matching, reused `maxDist`, and gated fuzzy matching behind `!matchIntentLocally(question)`.
11. **(Low) Potential null dereference on `match.striker`:** Guarded `s` and `ns` individually in `current_batters`.
12. **(Low) Stale `voiceState`, unstable `useCallback` deps, uncleaned focus timer:** Used functional state update in `clearVoiceFeedback`, destructured stable hook callbacks in `AskPanel`, and cleared `focusTimerRef` on unmount.
13. **(Low) Redundant `aria-pressed` with swapping labels:** Standardized constant accessible names (`Auto-read answers`, `Read answer aloud`, `Voice input`).
14. **(Low) Standalone `W` token not expanded for speech:** Added case-sensitive `\bW\b` -> `wicket` in `formatTextForSpeech`.
15. **(Low) `event.resultIndex` duplicate-finalization quirk:** Rebuilt final transcript from `i = 0` on each `onresult`.


## Enhancement Slices 1–5 (Moderation, Mobile Admin Nav, Scorecard, Typography, Real Match Adapter)

### Added
- `server/src/scripts/verifyDb.js` — Read-only Atlas/MongoDB verification script with index listing and `34,560 balls/day` storage projection.
- `server/src/modules/moderation/moderationAction.model.js` — Append-only moderation audit log.
- `server/src/modules/moderation/chatReport.model.js` — Fan message reports with unique `{ messageId, reporterId }` index.
- `server/src/modules/moderation/moderation.admin.service.js` — Warn, mute (`10m`/`1h`/`24h`/`7d`), ban, unban, soft-hide, report, resolve report, user search/filter/detail, audit listing.
- `server/src/modules/matches/scorecard.service.js` — Backend-computed complete scorecard (overview, winner/margin, partnerships with legacy fallback, powerplay, recent overs, live state).
- `server/src/modules/realMatches/cricketProvider.service.js` — Cached, stale-aware CricketData.org adapter with redacted errors and predictions disabled on real matches.
- `server/tests/moderation.test.js` & `server/tests/scorecard.test.js` — Automated coverage including hand-worked 2-over cricket scorecard fixture.
- Quality reports: `BASELINE_AUDIT.md`, `SECURITY_REVIEW.md`, `PERFORMANCE_REPORT.md`, `CODE_REVIEW_REPORT.md`, `TEST_EXECUTION_REPORT.md`, `FINAL_PROJECT_QUALITY_REPORT.md`.

### Updated
- `server/src/config/db.js` — Disconnect/reconnect listeners, `getDbHealth()`, bounded commit retry loop (`F-02`).
- `server/src/modules/users/user.model.js` — Account-wide moderation fields and check-time `getEffectiveModeration()`.
- `server/src/modules/chat/chat.model.js` & `chat.service.js` — Soft-hide filter, check-time DB restriction check before AND after AI moderation (`F-07`), ISO `mutedUntil` (`F-16`).
- `server/src/modules/websocket/wsGateway.js` — Optional JWT auth for private `user_moderation_updated` routing (`F-01`), origin check, `MAX_TOTAL_CLIENTS`, `MAX_REPLAY_BALLS` (`F-08`).
- `server/src/modules/admin/admin.routes.js` & `server/src/app.js` — All 10 moderation/report routes, `GET /api/health/db`, `/api/real-matches*`, Zod query validation (`F-04`), rate limiters (`F-05`, `F-06`).
- `client/src/components/layout/AppShell.jsx` — Admin tab added to mobile bottom nav strictly for `user.role === 'admin'`.
- `client/src/components/chat/ChatPanel.jsx` & `client/src/pages/AdminPage.jsx` — Inline moderation + confirmation forms, fan report action, Users/Reports/Audit tabs, WCAG AA button contrast (`F-11`), `44px` touch targets (`F-14`).
- `client/src/components/match/ScorecardTable.jsx` & `client/src/pages/MatchCentrePage.jsx` — Complete scorecard sections, `Live` and `Statistics` tabs (8 total), fixed duplicate victory margin (`F-12`).
- `client/src/index.css` — Central `rem` typography CSS variables matching target role sizes.


## Admin Login Fix & Chat Performance Optimization

### Root Causes & Fixes
- **Admin provisioning safety (`seedDemoData.js`, `seed.js`):** Detected that Atlas had zero admin accounts (`admin@krikbuzz.local` was created via public `/signup` as a `fan`, and `ADMIN_PASSWORD` was still the placeholder). Stopped `seed.js` from silently promoting fan accounts; both scripts now reject placeholder passwords and refuse to silently promote existing fans.
- **Express 5 audit query validation (`admin.routes.js`):** Added Zod `auditQuerySchema` on `GET /api/admin/moderation` reading `req.validatedQuery?.limit`.
- **Auth expiration & route guards (`api/client.js`, `AuthContext.jsx`, `LoginPage.jsx`, `AdminPage.jsx`):** Added `401 TOKEN_EXPIRED` / `INVALID_TOKEN` interceptor clearing auth and notifying login screen; waited for `authLoading` before guarding `/admin`; redirected unauthenticated `/admin` visitors to `/login`, fans to an explicit `403 Access denied` panel, and admins straight to `/admin` on login.
- **Chat query & index optimization (`chat.model.js`, `chat.service.js`, `chat.controller.js`, `env.js`, `moderation.service.js`):** Added compound ESR index `{ matchId: 1, moderationStatus: 1, hidden: 1, createdAt: -1 }`, switched query to equality `hidden: false` (eliminating Atlas in-memory `SORT` stage), parallelized match + user lookups with `.lean()` projections, added cursor pagination (`?limit=&before=`), moved `lastActiveAt` / `blockedMessagesCount` writes off the critical path, and added `MODERATION_TIMEOUT_MS` (`4000ms` default) while keeping mandatory moderation before storage/broadcast.
- **Frontend chat speed & reliability (`ChatPanel.jsx`, `ChatPage.jsx`, `MatchCentrePage.jsx`, `useMatchStream.js`):** Implemented optimistic UI (`pending` / `sent` / `failed` + `Retry` / `Dismiss`), deduplication across REST/WS/reconnect, `React.memo` on `ChatPanel` & `ChatMessageRow`, cursor pagination (**Load older messages**), batched `events[]` queue (fixing rapid-burst event drops), reconnect catch-up fetch, and WebSocket reconnect on `authToken` change.

### Verification
- `npm --prefix server test`: `32/32` passed.
- `npm --prefix client test`: `7/7` passed.
- ESLint & Prettier: `0` errors on server and client.
- `npm --prefix client run build`: passed.
- Live Atlas measurements: warm `GET /chat` `115.0 ms -> 56.0–64.5 ms`; Atlas `explain` `LIMIT -> FETCH -> IXSCAN` (`0 ms`, zero `SORT`); `POST /chat` fanout `1178.7 ms` (before sender HTTP `1181.7 ms` completed); local abuse reject `153.1 ms` (`422`); WS reconnect open `3.5 ms`; fan `/api/admin/*` `403`; `seed:demo` placeholder rejected; rate limit burst `[422, 422, 422, 429]`.
- Remaining manual step: set distinct `ADMIN_EMAIL` and strong `ADMIN_PASSWORD` in `krikbuzz-live/.env` and run `npm --prefix krikbuzz-live/server run seed:demo` (plus verify UI checks in `MANUAL_TEST_PLAN.md`).

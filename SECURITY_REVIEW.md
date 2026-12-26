# Security Review — Krikbuzz Live

Independent audit findings and verified remediation status for commit baseline + enhancement Slices 1–5.

## Summary
- **High findings fixed:** 3 (`F-01`, `F-02`, `F-03`)
- **Medium findings fixed:** 6 (`F-04`, `F-05`, `F-06`, `F-07`, `F-08`, `F-09`)
- **Medium findings open (non-security / UI batching):** 1 (`F-10` single-value chat event state slot)
- **Secrets check:** `MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `CRICKET_API_KEY`, `ADMIN_PASSWORD` live strictly in server environment variables; no `.env` committed.

## Key Security Findings & Fixes

| ID | Severity | Area | Status | Fix Applied |
| --- | --- | --- | --- | --- |
| F-01 | High | WS moderation leak | Fixed | Optional JWT verification on `/ws?token=...`; `user_moderation_updated` routed only to the affected user's sockets (`sendToUser`), never `broadcastAll`. |
| F-02 | High | `withTransaction` infinite commit loop | Fixed | Replaced `while (true)` with bounded `for` loop + backoff on `UnknownTransactionCommitResult`. |
| F-03 | High | `resolveReport` race condition | Fixed | Atomic `ChatReport.findOneAndUpdate({ _id, status: 'open' })` claim before applying penalties; explicit `duration` required for mute. |
| F-04 | Medium | Admin query operator injection | Fixed | Added Zod schemas validating `status` enum and `matchId` string on `/api/admin/*`. |
| F-05 | Medium | Real match proxy cache/key leak/limiter | Fixed | Added `30/60s` rate limiter, capped `detailCache` at 100 entries (FIFO), and sanitized error messages to redact `apiKey`. |
| F-06 | Medium | Missing report rate limit | Fixed | Added `10/60s` per-user limiter on `POST /api/messages/:messageId/report`. |
| F-07 | Medium | TOCTOU mute/ban bypass during AI call | Fixed | Re-checked `getEffectiveModeration(User)` immediately before `ChatMessage.create`. |
| F-08 | Medium | WS origin, connection cap, replay cap | Fixed | Added `verifyClient` origin check, `MAX_TOTAL_CLIENTS = 1000`, and `MAX_REPLAY_BALLS = 200`. |
| F-09 | Medium | Post-limit status filter in `listAdminUsers` | Fixed | Pushed effective `status` (`active`/`muted`/`banned`) into MongoDB query before `.limit()`. |
| F-13 | Low | Duplicate audit/broadcast on hidden msg | Fixed | `hideMessage` short-circuits idempotently when already hidden; `unbanUser` blocks self/admin targeting. |

## Remaining Security Hardening Notes
- **In-memory rate limiters:** Move chat (`5/10s`), Ask (`15/60s`), report (`10/60s`), and real-match (`30/60s`) limiters to Redis before horizontal scaling.
- **WS token in query string:** Query parameters may appear in proxy logs; for production deployments prefer short-lived WS tickets or cookies.
- **Chat report access for banned users:** Currently banned/muted users are rate-limited on `/report` (`10/60s`) but still permitted to report abusive messages.

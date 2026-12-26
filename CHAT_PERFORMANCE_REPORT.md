# Chat Performance Report — Krikbuzz Live

All measurements below were collected directly against the live MongoDB Atlas (`krikbuzz`) backend on `http://localhost:5000` and live Gemini API (`gemini-3.5-flash-lite`). No numbers are estimated or invented.

## 1. Root Causes of Chat Slowness
1. **No optimistic UI in `ChatPanel.jsx`:** Clicking Send waited for the full server round-trip (~`1.2s`+ with live Gemini moderation) before displaying anything in the chat list.
2. **Sequential Atlas round-trips in `chat.service.js`:**
   - `getRecentChat` awaited `getMatchOrThrow(matchId)` before querying `ChatMessage.find(...)`.
   - `postChatMessage` awaited `getMatchOrThrow` → `User.findById` → Gemini moderation → `User.findById` → `ChatMessage.create` → **`User.updateOne(lastActiveAt)`** before publishing to WebSocket or returning HTTP `201`.
3. **In-memory `SORT` stage on `ChatMessage` query:**
   - Existing index `{ matchId: 1, hidden: 1, createdAt: -1 }` did not match `{ matchId, moderationStatus: 'approved', hidden: { $ne: true } }`.
   - Even after adding `{ matchId: 1, moderationStatus: 1, hidden: 1, createdAt: -1 }`, MongoDB's ESR rule forced an in-memory `SORT` because `$ne` is an inequality before `createdAt`. Switching to equality `hidden: false` eliminated the `SORT` stage completely.
4. **Slow Gemini timeout default (`8000ms`):** Moderation used the full `8000ms` commentary/Ask timeout instead of a tighter chat moderation timeout.
5. **Single-slot event dropping (`ChatPage.jsx` / `MatchCentrePage.jsx`):** Storing only the latest `incomingMessage` / `hiddenEvent` in state could drop messages during rapid bursts.
6. **Unnecessary re-renders & missing reconnect/pagination support:** `ChatPanel` was not memoized, so live 2.5s ball updates re-rendered the entire chat list. It loaded 60 messages at once with no pagination and did not catch up missed chat messages after WebSocket reconnect.

## 2. Optimizations Applied
- **`server/src/modules/chat/chat.model.js`:** Added compound index `{ matchId: 1, moderationStatus: 1, hidden: 1, createdAt: -1 }` (synced on Atlas via `init:db`).
- **`server/src/modules/chat/chat.service.js` & `chat.controller.js`:**
  - `getRecentChat`: parallelized `getMatchOrThrow` + `ChatMessage.find`, switched to equality `hidden: false`, added `.select(...).lean()`, added cursor pagination (`?limit=30&before=<iso>` returning `{ messages, hasMore, nextCursor }`).
  - `postChatMessage`: parallelized `getMatchOrThrow` + lean `User` check, kept mandatory `moderateMessage` (never broadcasts unmoderated messages!), kept post-AI lean restriction re-check against mid-flight mute/ban, published WS `chat_message` immediately after `ChatMessage.create`, and moved `lastActiveAt` / `blockedMessagesCount` updates off the critical path.
- **`server/src/config/env.js` & `server/src/modules/moderation/moderation.service.js`:** Added `MODERATION_TIMEOUT_MS` (default `4000ms`) so a slow AI provider fails closed faster instead of stalling for `8s`.
- **`client/src/components/chat/ChatPanel.jsx`:**
  - Added **optimistic UI** (`0 ms` immediate append with `"Checking moderation..."` status, `"Sent"` confirmation on reconcile, `"Not sent"` with server reason + `Retry` for transient errors / `Dismiss`).
  - Deduplicates across optimistic IDs, REST responses, WebSocket events, and reconnect sync.
  - Wrapped `ChatPanel` and `ChatMessageRow` in `React.memo`.
  - Added cursor pagination (**Load older messages**) preserving scroll position.
  - Refetches missed messages silently on WebSocket reconnect (`reconnectCount`).
  - Drains batched `events` arrays instead of single-slot props.
- **`client/src/pages/ChatPage.jsx`, `MatchCentrePage.jsx`, `useMatchStream.js`:** Replaced single-slot chat event state with bounded batch arrays and exposed `reconnectCount`.

## 3. Measured Before vs After (Live Atlas `krikbuzz` + Live Gemini)

| Metric | Before | After | Change |
| --- | --- | --- | --- |
| `GET /api/matches/demo/chat` (warm) | `115.0 ms` (`limit=60`) | `56.0–64.5 ms` (`limit=30`, parallel + `.lean()`) | **~44–51% faster** |
| MongoDB `explain` winning stage | `SORT → FETCH → IXSCAN` (`matchId_1_hidden_1_createdAt_-1`) | **`LIMIT → FETCH → IXSCAN`** (`matchId_1_moderationStatus_1_hidden_1_createdAt_-1`) | **In-memory `SORT` eliminated** (`0 ms` DB exec) |
| Sender perceived send latency (UI) | ~`1,200 ms+` (blank until API resolved) | **`0 ms` optimistic** (`Checking moderation...` → reconciled on save) | **Instant UI feedback** |
| `POST /api/matches/demo/chat` (approved, live Gemini) | Not measured pre-fix (baseline Gemini ~`920–1018 ms` + serial Atlas RTTs) | `1,181.7 ms` HTTP (`201`) | Mandatory AI moderation preserved |
| Second client WS fan-out from send | Not measured pre-fix | **`1,178.7 ms`** (`3 ms` before sender HTTP response completed) | Immediate post-DB broadcast |
| Local moderation block (`422`) | Not measured pre-fix | **`153.1 ms`** (never hits Gemini) | Fast abuse rejection |
| WS initial open | `8.7 ms` | `6.4–6.6 ms` | Fast handshake |
| WS `connected` event (Atlas replay `since=0`) | `588.1 ms` | `269.6–535.8 ms` | Faster replay |
| WS reconnect open | Not measured pre-fix | **`3.5 ms`** | Fast recovery |
| Login (`POST /api/auth/login`, real bcrypt + Atlas) | `60.0 ms` (missing user) | `74.5 ms` (missing) / `198.9 ms` (valid bcrypt + Atlas) | Normal bcrypt cost |
| Rate limit burst (6th msg in 10s) | `429` | `[422, 422, 422, 429]` | Enforced |
| Cursor pagination (`limit=1` → `before=cursor`) | Not supported | Page 1 `hasMore: true`, Page 2 `hasMore: false`, distinct message | Verified live |

## 4. Automated Test & Build Results
- `npm --prefix server test`: **32 / 32 passed** (including `chat.test.js` 5/5, `moderation.test.js` 3/3, `auth.test.js` 5/5, `websocket.test.js` 4/4).
- `npm --prefix client test`: **7 / 7 passed**.
- `npm --prefix server run lint` & `npm --prefix client run lint`: **0 errors**.
- `npm --prefix client run build`: **Succeeded**.
- Temporary Atlas probe user and message created during `qaLiveE2E` were cleaned up immediately (`users: 2`, `chatMessages: 2`).

## 5. Honest Notes & Limits
- Every approved chat message still passes mandatory live Gemini moderation (`~900–1050 ms` on the free tier) **before** storage or broadcast, as required for safety. Optimistic UI hides this delay visually for the sender without ever broadcasting unmoderated text to other fans.
- Browser-level visual checks on a real phone for the new optimistic `"Checking moderation..."` and `"Load older messages"` UI are listed as `Not run` in `MANUAL_TEST_PLAN.md`.

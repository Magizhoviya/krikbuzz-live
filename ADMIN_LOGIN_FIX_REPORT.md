# Admin Login Fix Report — Krikbuzz Live

No passwords, tokens, or connection strings are included in this report.

## 1. Root Causes Identified
1. **No admin account existed in MongoDB Atlas (`krikbuzz.users`).**
   - Atlas contained 2 user documents, both with `role: "fan"`.
   - `admin@krikbuzz.local` had been created via public `/signup`, which intentionally assigns `role: "fan"`.
   - `ADMIN_PASSWORD` in gitignored `krikbuzz-live/.env` was still the placeholder (`replace-with-strong-password`).
2. **Unsafe silent promotion in `seed.js` & unclear skip in `seedDemoData.js`.**
   - `server/src/scripts/seed.js` silently promoted an existing fan account if its email matched `ADMIN_EMAIL` and accepted placeholder passwords.
   - `server/src/scripts/seedDemoData.js` silently skipped without warning when `ADMIN_EMAIL` already belonged to a fan account.
3. **Express 5 query validation gap on `GET /api/admin/moderation`.**
   - `server/src/modules/admin/admin.routes.js` read raw `req.query.limit` instead of validating through `validate(auditQuerySchema, 'query')` and reading `req.validatedQuery?.limit`.
4. **Expired token / 401 handling gap on client.**
   - `client/src/api/client.js` did not notify `AuthContext` when protected requests returned `401 TOKEN_EXPIRED` or `INVALID_TOKEN`.
5. **Admin login redirect & refresh UX.**
   - `client/src/pages/LoginPage.jsx` always redirected admins to `/match/demo` instead of `/admin`.
   - `client/src/pages/AdminPage.jsx` flashed `"Admin access required"` during session hydration (`authLoading`) and showed a generic empty state instead of redirecting unauthenticated visitors to `/login` or showing a clear `403 Access denied` message to signed-in fans.
6. **WebSocket auth token staleness on login/logout.**
   - `useMatchStream` did not reconnect when `token` changed, so a user logging in on a match page kept an anonymous WebSocket and would not receive private `user_moderation_updated` events.

## 2. Fixes Applied
- `server/src/scripts/seedDemoData.js` & `server/src/scripts/seed.js`: Reject placeholder `ADMIN_PASSWORD` (`replace-with-*`) or `< 8` chars. Refuse to silently promote an existing `fan` account; exit with an explicit message instructing the operator to set a separate `ADMIN_EMAIL` in `.env`.
- `server/src/modules/admin/admin.routes.js`: Added Zod `auditQuerySchema` validation for `GET /api/admin/moderation` reading `req.validatedQuery?.limit`.
- `client/src/api/client.js` & `client/src/context/AuthContext.jsx`: Added `setUnauthorizedHandler` for `401 TOKEN_EXPIRED` / `INVALID_TOKEN` (ignoring `/auth/login` and `/auth/signup`), clearing token/user and setting `sessionExpired` for clean redirect to `/login`.
- `client/src/pages/LoginPage.jsx`: Redirects admins to `/admin` (or requested `state.from`) and fans to `/match/demo`; shows a session-expired notice when redirected after expiry.
- `client/src/pages/AdminPage.jsx`: Waits for `authLoading`, redirects unauthenticated users to `/login` (`state: { from: '/admin' }`), and renders an explicit `Access denied (403)` panel for signed-in fans with a link back to `/match/demo`.
- `client/src/hooks/useMatchStream.js`: Reconnects WebSocket when `authToken` changes.

## 3. Tests Executed & Results

| Test Case | Environment | Result | Evidence |
| --- | --- | --- | --- |
| Public signup ignores `role: "admin"` | Live Atlas (`qaLiveE2E`) | **PASS** | Returned `201` with `user.role === "fan"` |
| Valid login response & bcrypt | Live Atlas (`qaLiveE2E`) | **PASS** | Returned `200` in `198.9 ms` |
| Wrong password login | Live Atlas (`qaLiveE2E`) | **PASS** | Returned `401 INVALID_CREDENTIALS` |
| Unauthenticated `/api/admin/overview` | Live Atlas | **PASS** | Returned `401` |
| Fan calling `/api/admin/overview` & `/api/admin/moderation` | Live Atlas (`qaLiveE2E`) | **PASS** | Both returned `403 FORBIDDEN` |
| Seed rejects placeholder `ADMIN_PASSWORD` | Live Atlas (`npm run seed:demo`) | **PASS** | Exited `1` with explicit placeholder-rejection message |
| Admin login, wrong password, expired token, fan 403, admin access | `server/tests/auth.test.js` | **PASS** | `5/5` passed |
| Manual moderation (warn/mute/ban/unban/hide/report/audit/self-protect) | `server/tests/moderation.test.js` | **PASS** | `3/3` passed |
| Client build & lint | Local | **PASS** | Zero ESLint errors, `vite build` succeeded |

## 4. Separate Admin Database (`krikbuzz_admin`) Implemented & Verified
Per user request, admin authentication now uses a dedicated MongoDB Atlas database **`krikbuzz_admin`** (collection `admins`, unique `{ email: 1 }` index) reusing the existing Atlas connection pool via `mongoose.connection.useDb('krikbuzz_admin', { useCache: true })`:

- `server/src/modules/admin/admin.model.js` — `Admin` schema bound to `krikbuzz_admin.admins` (`role: 'admin'`, immutable).
- `server/src/modules/admin/adminAuth.service.js` — `loginAdmin()` signs `{ sub, role: 'admin', scope: 'admin_db' }`.
- `server/src/modules/admin/admin.routes.js` — rate-limited `POST /api/admin/auth/login` mounted before `requireAuth`.
- `server/src/middleware/auth.js` & `auth.controller.js` — resolve `scope: 'admin_db'` tokens strictly against `krikbuzz_admin.admins`.
- `server/src/modules/chat/chat.service.js` — allows `admin_db` admins to post moderated chat messages with the `Admin` badge without looking up `krikbuzz.users`.
- `server/src/scripts/initAdminDb.js` (`npm --prefix server run init:admin-db`) — created `krikbuzz_admin.admins` and provisioned `ADMIN_EMAIL` from `.env` without modifying `krikbuzz.users`.
- `client/src/pages/AdminLoginPage.jsx` (`/admin/login`) — dedicated admin login screen linked from `/login` and the `403` denied view.

**Live Atlas verification (`krikbuzz_admin`):**
- `POST /api/admin/auth/login`: `200` (`258.1 ms`, `role: "admin"`, `authScope: "admin_db"`).
- `GET /api/auth/me`: `200` (`role: "admin"`).
- `GET /api/admin/overview`: `200` (`278.9 ms`, `totalBallsAllCycles: 503`, `simulatorRunning: true`, `users: 2`, `chatMessages: 4`).
- `GET /api/admin/users`: `200` — both accounts in `krikbuzz.users` (`admin@krikbuzz.local`, `magizhoviya@gmail.com`) remained untouched with `role: "fan"`.
- Automated test added in `server/tests/auth.test.js` covering separate admin DB isolation.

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

## 4. Remaining Action Needed From You (No Passwords in Chat)
Because `admin@krikbuzz.local` was already signed up as a `fan` account (and I will not silently promote an existing fan), complete these two steps to provision your real admin account:

1. In gitignored `krikbuzz-live/.env`, set a **separate** admin email and a strong password (8+ chars):
   ```env
   ADMIN_EMAIL=ops-admin@krikbuzz.local
   ADMIN_PASSWORD=<your-strong-password>
   ```
2. Run:
   ```powershell
   npm --prefix krikbuzz-live/server run seed:demo
   ```
3. Sign in at `http://localhost:5173/login` with that email and password — you will be redirected straight to `http://localhost:5173/admin`.

*(Alternatively, if you prefer to keep `admin@krikbuzz.local` as your admin email, explicitly confirm deleting or promoting that account and I can wait for your instruction.)*

# Manual Test Plan — Voice Ask the Match (Part 12)

Automated unit and API tests use mocks and cannot prove real microphones, speakers, mobile OS permissions, or browser-vendor speech services work. Execute every check below manually on real hardware and update the Status column when verified.

## Summary Matrix (20 Cases)

| # | Case | Automated status | Manual status | Evidence / Notes |
| --- | --- | --- | --- | --- |
| 1 | Permission granted | Not run (needs mic) | Not run | Verify live mic prompt and transition to `listening` |
| 2 | Permission denied | Passed (error mapping unit test) | Not run | Block mic in site settings; confirm actionable message |
| 3 | Recognition unsupported | Passed (`voice.test.js`) | Not run | Open in Firefox desktop or HTTP LAN IP |
| 4 | Empty input | Passed (`ai.test.js` 400 test) | Not run | Press Ask with blank/whitespace input |
| 5 | Unclear speech | Passed (`no-speech` error unit test) | Not run | Stay silent / mumble; confirm message and input preserved |
| 6 | Correct transcription | Not run (needs real voice) | Not run | Speak `"Who is the top scorer?"` and check box |
| 7 | Editing the text | Not run (manual UI) | Not run | Speak, edit text before pressing Ask |
| 8 | Submitting by voice | Not run (needs real voice) | Not run | Speak, review, press Ask manually (no auto-submit) |
| 9 | Correct answer, checked vs DB | Passed (`ai.test.js`) | Not run | Cross-check score/top scorer against Scorecard tab |
| 10 | Unavailable statistics | Passed (`ai.test.js`) | Not run | Ask for a player who has not batted/bowled yet |
| 11 | Gemini/API timeout | Not run (manual network throttle) | Not run | Throttle or stop API; confirm retry preserves question |
| 12 | Playback | Passed (`speechFormat.js` tests) | Not run | Tap speaker on answer; hear `"142 for 3"` etc. |
| 13 | Stop playback | Not run (needs real speaker) | Not run | Tap stop button mid-sentence; verify silence |
| 14 | Replay | Not run (needs real speaker) | Not run | Tap speaker again after completion |
| 15 | Several questions in a row | Passed (`ai.test.js`) | Not run | Ask 3+ questions sequentially; check over labels |
| 16 | Mobile browsers | Not run (needs real phone) | Not run | Test Android Chrome and iOS Safari |
| 17 | Switching typing & voice | Not run (manual UI) | Not run | Type half, cancel voice, verify typed text stays |
| 18 | Unauthorised request | Passed (`auth.test.js` + `/ask` public rate-limit note) | Not run | Confirm invalid token gives 401 on protected routes |
| 19 | Network disconnection | Not run (manual offline toggle) | Not run | Go offline, submit, verify error + Retry preserves input |
| 20 | Voice use during live update | Not run (manual live match) | Not run | Speak/play while simulator ticks every 2.5s |

## Hardware & Browser Test Steps

### Desktop (Chrome / Edge on `http://localhost:5173`)
1. **Permission granted & transcription (#1, #6, #7, #8)**
   - Open `/match/demo` -> `Ask` tab.
   - Click the microphone button and click **Allow** on the browser prompt.
   - Speak `"Who is the top scorer"` clearly.
   - Expected: status reads `"Listening — speak your question, then stop to review."`, interim text displays inside the dashed box, final text lands in `#ask-input` without auto-submitting.
   - Edit the text (for example add `"?"`) and press **Ask**.
   - Expected: answer appears with an `Asked at X.Y ov · Inn N` label matching the scoreboard at submission time.

2. **Permission denied (#2)**
   - Reset site permissions and block Microphone.
   - Click the microphone button.
   - Expected: alert displays `"Microphone permission was blocked. Allow microphone access in your browser site settings, or type your question."` and typing continues to work.

3. **No speech / unclear speech (#5)**
   - Allow microphone, click mic, remain silent until the session ends.
   - Expected: alert displays `"No speech was heard. Tap the microphone and speak clearly, or type your question."` Any previously typed text remains in `#ask-input`.

4. **Switching between typing and voice (#17)**
   - Type `"What is"` into `#ask-input`.
   - Start listening, press **Cancel** (or press `Escape`).
   - Expected: `"What is"` is still in `#ask-input`.
   - Start listening again and say `"the current score"`.
   - Expected: input appends the transcript rather than wiping what you typed, and still waits for manual Ask.

5. **Spoken playback, stop, replay, auto-read (#12, #13, #14)**
   - Ask `"What is the current score?"`.
   - Click the speaker button on the answer.
   - Expected: audio reads `"142 for 3"` / `"12 overs and 3 balls"` naturally (not `"slash"` or `"point"`). Button changes to stop icon.
   - Click stop mid-playback; audio stops immediately. Click again; answer replays from the beginning.
   - Click a second answer's speaker while the first is playing; the first stops and only the second plays.
   - Start the microphone while an answer is playing; playback stops immediately so the mic does not record the speaker.
   - Toggle **Auto-read** on, reload the page; verify **Auto-read: On** persists. Turn it off again to restore default.

6. **Live match updates while using voice (#20)**
   - Keep the simulator running (1 ball every 2.5s).
   - Start speaking and leave text unsubmitted while 2–3 balls arrive; also play an answer aloud across 2–3 ball ticks.
   - Expected: incoming deliveries do NOT clear `#ask-input`, stop listening, or stop playback.

7. **API timeout / offline retry (#11, #19)**
   - Stop the backend server or enable DevTools **Offline**.
   - Enter or dictate a question and press **Ask**.
   - Expected: after error/timeout (`10s` per request), the question stays in `#ask-input` and a **Retry** button appears. Reconnect and press **Retry** to get the answer.

8. **Cleanup on route/tab switch**
   - Start listening (or start speaking an answer aloud), then switch to the `Scorecard` tab or navigate to `/`.
   - Expected: microphone indicator stops immediately and spoken audio stops immediately.

9. **Unsupported browser / insecure origin (#3)**
   - Open on Firefox (without Web Speech recognition) or via an `http://<LAN-IP>:5173` URL.
   - Expected: mic button is disabled with a clear explanation (HTTPS/localhost or unsupported browser). Typing and Ask continue to work.

10. **Mobile browsers (#16)**
    - Test on Android Chrome and iOS Safari over HTTPS (or tunnel/localhost forwarding).
    - Verify no horizontal overflow at `390x844`, all Ask buttons/inputs are easy to tap (`44px+`), Android Chrome does not duplicate finalized words, and iOS Safari audio playback unlocks cleanly on user tap.

## Accessibility Checks (manual screen reader + keyboard)
- Navigate tabs with `ArrowLeft`, `ArrowRight`, `Home`, `End`, and `Tab`.
- Start listening, press `Escape` to cancel, edit input, submit with `Enter`, press `Tab` to speaker button and press `Enter`/`Space`.
- Verify VoiceOver / NVDA announces listening/checking/answer changes once, does NOT spam interim text, and does NOT double-announce error alerts.
- Enable OS "Reduce Motion" and verify listening/checking pulse animations stop.


## Manual Moderation & Mobile Admin Navigation Checks

| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| M-1 | Fan cannot see mobile Admin tab | Resize to `390x844`, sign in as fan (`riya@krikbuzz.local`) | Bottom nav shows 6 tabs only (`Home`, `Match`, `Predict`, `Ranks`, `Chat`, `Ask`); no `Admin` tab | Not run |
| M-2 | Admin sees mobile Admin tab | Resize to `390x844`, sign in as admin (`admin@krikbuzz.local`) | Bottom nav shows 7 tabs including `Admin` with zero overlap; tapping navigates to `/admin` | Not run |
| M-3 | Hide message during live chat | Open two tabs (admin + fan); admin clicks `Hide` on fan message with reason and confirms | Message disappears immediately in both tabs; remains in DB and Admin user detail (`Hidden`) | Not run |
| M-4 | Mute / Ban across refresh & match switch | Admin mutes fan for `1h` with reason; fan refreshes page and tries posting in chat | Fan sees restriction banner with reason + expiry time; server rejects POST with `403 USER_MUTED` | Not run |
| M-5 | Fan reports message once | Fan clicks `Report`, submits reason; tries reporting same message again | First succeeds; second returns `409`; report appears under Admin -> `Reports` | Not run |
| M-6 | Admin audit trail | Perform warn, mute, ban, unban on a test fan; open Admin -> `Audit log` | All actions appear permanently with admin name, target, duration, reason, and timestamp | Not run |


## Admin Login Fix & Chat Performance Checks

| ID | Scenario | Steps | Expected Result | Status |
| --- | --- | --- | --- | --- |
| A-1 | Admin provisioning safety | Keep `ADMIN_PASSWORD` placeholder and run `seed:demo`; also point `ADMIN_EMAIL` at existing fan email | Script exits non-zero; refuses placeholder and refuses silently promoting fan account | Passed (CLI verified) |
| A-2 | Unauthenticated `/admin` redirect | Sign out and navigate directly to `http://localhost:5173/admin` | Redirects to `/login` cleanly (no flash of `"Admin access required"`) | Not run (manual browser) |
| A-3 | Fan opens `/admin` | Sign in as fan and navigate to `http://localhost:5173/admin` | Shows explicit `Access denied (403)` panel with link back to Match Centre; admin APIs return `403` | API Passed (`403` live Atlas); UI Not run |
| A-4 | Admin logs in | Provision distinct `ADMIN_EMAIL` + strong `ADMIN_PASSWORD`, run `seed:demo`, log in at `/login` | Redirects straight to `/admin` and loads real Atlas data; refresh keeps session | Not run (awaiting user `.env` `ADMIN_EMAIL`/`ADMIN_PASSWORD`) |
| C-1 | Optimistic send + moderation | Send a normal message in Fan Chat | Appears immediately (`Checking moderation...`), switches to `Sent`, delivers to other clients in real time | API/WS Passed (`1178.7 ms` fanout); UI Not run |
| C-2 | Local abuse reject + Retry | Send blocked text (e.g. `"free crypto"`); also test offline send | Blocked text marks bubble `Not sent` (`422`); network/`503` marks `Not sent` with `Retry` button | API Passed (`153.1 ms` `422`); UI Not run |
| C-3 | Load older messages pagination | Send >30 messages, click **Load older messages** | Prepends older page via `?before=` cursor without jumping scroll position | API Passed (2-page Atlas cursor verified); UI Not run |
| C-4 | Burst delivery without drops | Send 5 messages rapidly across two clients | All 5 appear in order with no missing or duplicated bubbles | Queue fixed (`events[]`); manual UI Not run |
| C-5 | WebSocket reconnect catch-up | Toggle offline, send message from second tab, reconnect | Missing message is fetched automatically and merged deduplicated by `id` | Reconnect open Passed (`3.5 ms`); manual UI Not run |

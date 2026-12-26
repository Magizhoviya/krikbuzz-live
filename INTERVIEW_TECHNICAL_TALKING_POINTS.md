# Interview Technical Talking Points — Voice Ask the Match

Plain-language notes anchored to the actual files in this repository.

## 1. Speech to text (and why there is no backend audio pipeline)
We use the browser's built-in `SpeechRecognition` / `webkitSpeechRecognition` inside [useVoiceInput.js](file:///c:/Users/MAGIZHOVIYA/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/client/src/hooks/useVoiceInput.js). That means zero paid speech APIs, zero new dependencies, and our server never receives, stores, or uploads audio.

Two practical browser details we handle explicitly:
- **Privacy transparency:** Some browsers (for example Chrome) send audio to the browser vendor's servers for recognition. We say that plainly next to the microphone and in `README.md`.
- **Android Chrome `resultIndex` quirk:** Instead of appending from `event.resultIndex`, we rebuild the final transcript from `i = 0` on every `onresult` so finalized phrases never duplicate.

## 2. Text to speech & cricket phrasing
[useSpeechPlayback.js](file:///c:/Users/MAGIZHOVIYA/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/client/src/hooks/useSpeechPlayback.js) uses `window.speechSynthesis` and cancels any previous utterance before speaking the next one so two answers never talk over each other. An `unmountedRef` guard ensures an async API response cannot start talking after the user leaves the screen.

Before speaking, [speechFormat.js](file:///c:/Users/MAGIZHOVIYA/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/client/src/utils/speechFormat.js) converts display strings into natural commentary phrasing without mutating what appears on screen:
- `142/3` -> `"142 for 3"`
- `12.3 overs` -> `"12 overs and 3 balls"`
- `1-24 (A. Nair, 2.3)` -> `"1 for 24 (A. Nair, 2.3)"`
- `W`, `Wd`, `Nb`, `1lb` -> `"wicket"`, `"wide"`, `"no-ball"`, `"1 leg-bye"`

Auto-read is off by default and persisted in `localStorage` (`krikbuzz:askAutoRead`).

## 3. How a voice question reaches Express (same single system)
Voice only populates the existing `#ask-input` text box and **never auto-submits**. The fan checks or edits misheard cricket words or player names, then presses **Ask**. From that point onward, typed and spoken questions follow the exact same path:

1. [AskPanel.jsx](file:///c:/Users/MAGIZHOVIYA/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/client/src/components/ask/AskPanel.jsx) sends `POST /api/matches/:id/ask` with `{ question }` (`timeout: 10000ms` and an `AbortController` signal).
2. [match.routes.js](file:///c:/Users/MAGIZHOVIYA/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/server/src/modules/matches/match.routes.js) runs `optionalAuth`, a caller-wide sliding-window rate limiter (`15 req / 60s` -> `429`), and Zod validation (`askSchema`: trim, `2..240` chars -> `400`).
3. [ask.service.js](file:///c:/Users/MAGIZHOVIYA/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/server/src/modules/ask/ask.service.js) reuses the exact same `Match`, `Innings`, and `Ball` queries and returns `{ answer, intent, groundedFacts, supported }`.

## 4. How numbers stay accurate (and how player ambiguity is handled)
- Every number is computed in Node from MongoDB documents filtered by `cycle: match.cycle`. Gemini (when configured and local regexes miss) may only select one intent label from `SUPPORTED_INTENTS` inside `<question>` tags with `<` and `>` escaped.
- For voice-misheard player names, `findMatchingPlayers()` in [ask.intents.js](file:///c:/Users/MAGIZHOVIYA/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/server/src/modules/ask/ask.intents.js) runs exact matching first, local intents second, and bounded edit-distance fuzzy matching only when no local intent matches. If two players match, it refuses to guess and asks the fan to include the initial/team.
- Because a live T20 match moves on every 2.5 seconds, `AskPanel` captures `Asked at X.Y ov · Inn N` when the request starts so an answer stays accurate to the moment it was asked.

## 5. Preventing feedback loops & handling browser differences
- **No self-listening:** Starting the mic calls `stopPlayback()`, and pressing Play on a past answer cancels an active mic session.
- **No live-update clobbering:** Incoming WebSocket balls update `scoreboard` via a ref (`scoreboardRef`), never resetting `#ask-input`, aborting recognition, or stopping speech playback.
- **Secure-origin & capability checks:** [voiceErrors.js](file:///c:/Users/MAGIZHOVIYA/OneDrive/Desktop/Krikbuzz%20Live/krikbuzz-live/client/src/utils/voiceErrors.js) checks `isSecureContext` (HTTPS or `localhost`), `SpeechRecognition || webkitSpeechRecognition`, and `speechSynthesis`, disabling only the unavailable control with a plain explanation while typing always stays available.

## 6. Honest limitations
- Browser speech recognition accuracy varies with accent, noise, and player surnames; the editable preview is the main safeguard.
- Real microphone/speaker behavior on desktop and mobile phones requires manual verification (tracked in `MANUAL_TEST_PLAN.md`) because automated Node tests mock the browser APIs.
- Rate limiting on `/ask` is in-memory per server instance (swap to Redis for multi-instance deployments).
- `POST /api/matches/:id/ask` is intentionally public (rate-limited by caller IP/user) so guests can ask match questions; protected routes enforce `requireAuth` (`401`).


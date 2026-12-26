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

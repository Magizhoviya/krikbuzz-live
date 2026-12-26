import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, RotateCw, Send, Square, Volume2, VolumeX, X } from 'lucide-react';
import { apiClient } from '../../api/client.js';
import { useVoiceInput } from '../../hooks/useVoiceInput.js';
import { useSpeechPlayback } from '../../hooks/useSpeechPlayback.js';
import { ErrorBanner } from '../common/Feedback.jsx';

const ASK_TIMEOUT_MS = 10000;
const MAX_QUESTION_LEN = 240;

function formatAskedAtLabel(scoreboard) {
  if (!scoreboard) return 'Live match snapshot';
  if (scoreboard.status === 'completed') return `Final (${scoreboard.overs} ov)`;
  return `Asked at ${scoreboard.overs} ov · Inn ${scoreboard.currentInnings}`;
}

export function AskPanel({ matchId = 'demo', scoreboard = null }) {
  const [suggestions, setSuggestions] = useState([]);
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState([]);
  const [requestState, setRequestState] = useState('idle'); // idle | submitting | answered | error
  const [requestError, setRequestError] = useState(null);
  const [lastFailed, setLastFailed] = useState(null);
  const [announcement, setAnnouncement] = useState('');

  const inputRef = useRef(null);
  const focusTimerRef = useRef(null);
  const requestAbortRef = useRef(null);
  const mountedRef = useRef(true);
  const submittingRef = useRef(false);
  const scoreboardRef = useRef(scoreboard);
  scoreboardRef.current = scoreboard;

  const {
    supported: playbackSupported,
    playingId,
    autoRead,
    setAutoRead,
    speak,
    stop: stopPlayback,
  } = useSpeechPlayback();

  const handleFinalTranscript = useCallback((transcript) => {
    setQuestion((prev) => {
      const merged = prev.trim() ? `${prev.trim()} ${transcript}` : transcript;
      return merged.slice(0, MAX_QUESTION_LEN);
    });
    setRequestError(null);
    setAnnouncement('Speech captured. Review or edit your question, then press Ask.');
    if (focusTimerRef.current) window.clearTimeout(focusTimerRef.current);
    focusTimerRef.current = window.setTimeout(() => {
      focusTimerRef.current = null;
      inputRef.current?.focus();
    }, 0);
  }, []);

  const {
    supported: voiceSupported,
    unavailableMessage,
    voiceState,
    interimText,
    voiceError,
    isListening,
    startListening,
    stopListening,
    cancelListening,
    clearVoiceFeedback,
  } = useVoiceInput({
    onBeforeStart: () => {
      // Prevent the microphone from picking up the app's own spoken answer.
      stopPlayback();
      setRequestError(null);
    },
    onFinalTranscript: handleFinalTranscript,
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (focusTimerRef.current) {
        window.clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
      if (requestAbortRef.current) {
        requestAbortRef.current.abort();
        requestAbortRef.current = null;
      }
    };
  }, []);

  const uiState = isListening
    ? 'listening'
    : requestState === 'submitting'
      ? 'submitting'
      : voiceState === 'error' || requestState === 'error'
        ? 'error'
        : voiceState === 'review'
          ? 'review'
          : requestState === 'answered'
            ? 'answered'
            : 'idle';

  // Announce non-error voice state changes politely; errors are announced via ErrorBanner role="alert".
  const prevVoiceStateRef = useRef('idle');
  useEffect(() => {
    if (prevVoiceStateRef.current === voiceState) return;
    prevVoiceStateRef.current = voiceState;
    if (voiceState === 'listening') {
      setAnnouncement('Listening. Speak your question.');
    }
  }, [voiceState]);

  useEffect(() => {
    let cancelled = false;
    async function loadSuggestions() {
      try {
        const { data } = await apiClient.get(
          `/matches/${encodeURIComponent(matchId)}/ask/suggestions`
        );
        if (!cancelled) setSuggestions(data.questions || []);
      } catch {
        // Optional suggestions fail silently.
      }
    }
    void loadSuggestions();
    return () => {
      cancelled = true;
    };
  }, [matchId]);

  const askQuestion = useCallback(
    async (promptText, { clearInputOnSuccess = false } = {}) => {
      const cleaned = String(promptText || '').trim();
      if (!cleaned) {
        setRequestState('error');
        setRequestError('Enter or speak a question before sending.');
        return;
      }
      if (cleaned.length < 2) {
        setRequestState('error');
        setRequestError('Enter at least 2 characters for your question.');
        return;
      }
      if (cleaned.length > MAX_QUESTION_LEN) {
        setRequestState('error');
        setRequestError(`Question must be ${MAX_QUESTION_LEN} characters or fewer.`);
        return;
      }
      if (submittingRef.current) return;

      if (isListening) {
        cancelListening();
      }
      clearVoiceFeedback();

      const controller = new AbortController();
      requestAbortRef.current = controller;
      submittingRef.current = true;
      setRequestState('submitting');
      setRequestError(null);
      setLastFailed(null);
      setAnnouncement('Checking match records.');

      const askedAtLabel = formatAskedAtLabel(scoreboardRef.current);

      try {
        const { data } = await apiClient.post(
          `/matches/${encodeURIComponent(matchId)}/ask`,
          { question: cleaned },
          { timeout: ASK_TIMEOUT_MS, signal: controller.signal }
        );
        if (!mountedRef.current || controller.signal.aborted) return;

        const entry = {
          id: `ask-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          question: cleaned,
          answer: data.answer,
          intent: data.intent,
          supported: data.supported,
          askedAtLabel,
        };
        setHistory((prev) => [...prev, entry]);
        if (clearInputOnSuccess) {
          setQuestion('');
        }
        setRequestState('answered');
        setAnnouncement(data.answer);

        if (autoRead && playbackSupported) {
          speak(entry.id, entry.answer);
        }
      } catch (err) {
        if (!mountedRef.current || controller.signal.aborted || err.code === 'ERR_CANCELED') {
          return;
        }
        // Keep the user's typed or transcribed text so they can retry without re-speaking.
        setRequestState('error');
        setRequestError(err.message || 'Could not reach the match desk. Please retry.');
        setLastFailed({ question: cleaned, clearInputOnSuccess });
      } finally {
        if (requestAbortRef.current === controller) {
          requestAbortRef.current = null;
        }
        submittingRef.current = false;
      }
    },
    [autoRead, cancelListening, clearVoiceFeedback, isListening, matchId, playbackSupported, speak]
  );

  function handleMicToggle() {
    if (uiState === 'submitting') return;
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }

  function handlePlayAnswer(entry) {
    if (playingId === entry.id) {
      stopPlayback();
      return;
    }
    // Cancel active listening so the microphone does not pick up our spoken answer.
    if (isListening) {
      cancelListening();
    }
    speak(entry.id, entry.answer);
  }

  function handleKeyDown(e) {
    if (e.key === 'Escape' && isListening) {
      e.preventDefault();
      cancelListening();
      setAnnouncement('Voice input cancelled. Existing text kept.');
    }
  }

  return (
    <div className="space-y-4" onKeyDown={handleKeyDown}>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">
          Every figure is read directly from the match database. Unsupported questions are refused.
        </p>

        {playbackSupported ? (
          <button
            type="button"
            aria-label="Auto-read answers"
            aria-pressed={autoRead}
            onClick={() => setAutoRead(!autoRead)}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-sm border px-3 text-xs font-medium transition-colors ${
              autoRead
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-rule bg-secondary text-muted hover:text-ink'
            }`}
          >
            {autoRead ? (
              <Volume2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Auto-read: {autoRead ? 'On' : 'Off'}</span>
          </button>
        ) : (
          <span className="text-[11px] text-muted">
            Spoken playback is unavailable in this browser.
          </span>
        )}
      </div>

      {suggestions.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {suggestions.slice(0, 6).map((item) => (
            <button
              key={item}
              type="button"
              disabled={uiState === 'submitting'}
              onClick={() => void askQuestion(item, { clearInputOnSuccess: false })}
              className="min-h-[44px] rounded-sm border border-rule bg-secondary px-3 py-2 text-xs text-muted hover:border-accent/60 hover:text-ink disabled:opacity-50"
            >
              {item}
            </button>
          ))}
        </div>
      ) : null}

      <div className="max-h-[360px] space-y-3 overflow-y-auto border-y border-rule py-3">
        {history.length === 0 ? (
          <p className="text-xs text-muted">
            Ask about the current score, run rate, target, top scorer, wickets, fall of wickets,
            last over, last bowler, last five balls, extras, boundaries, or a player by name.
          </p>
        ) : (
          history.map((item) => {
            const isPlaying = playingId === item.id;
            return (
              <article
                key={item.id}
                className="space-y-1.5 border-b border-rule pb-3 last:border-b-0"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-medium text-accent">{item.question}</p>
                    <p className="text-sm leading-snug text-ink">{item.answer}</p>
                    <p className="tabular text-[11px] text-muted">
                      {item.askedAtLabel} ·{' '}
                      {item.supported ? `Intent: ${item.intent}` : 'Not available / unsupported'}
                    </p>
                  </div>

                  {playbackSupported ? (
                    <button
                      type="button"
                      aria-label="Read answer aloud"
                      aria-pressed={isPlaying}
                      onClick={() => handlePlayAnswer(item)}
                      className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-sm border transition-colors ${
                        isPlaying
                          ? 'border-wicket/60 bg-wicket/15 text-wicket'
                          : 'border-rule bg-secondary text-muted hover:border-accent/60 hover:text-ink'
                      }`}
                    >
                      {isPlaying ? (
                        <Square className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Volume2 className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  ) : null}
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Explicit status indicator using text and shape, never colour alone */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-muted">
          <span
            aria-hidden="true"
            className={`inline-block h-2.5 w-2.5 shrink-0 ${
              uiState === 'listening'
                ? 'rounded-full bg-wicket motion-safe:animate-pulse'
                : uiState === 'review'
                  ? 'rotate-45 rounded-none bg-boundary'
                  : uiState === 'submitting'
                    ? 'rounded-sm bg-accent motion-safe:animate-pulse'
                    : uiState === 'answered'
                      ? 'rounded-full bg-success'
                      : uiState === 'error'
                        ? 'rounded-none bg-wicket'
                        : 'rounded-sm border border-rule bg-secondary'
            }`}
          />
          <span>
            {uiState === 'listening'
              ? 'Listening — speak your question, then stop to review.'
              : uiState === 'review'
                ? 'Transcript ready — check or edit the text, then press Ask.'
                : uiState === 'submitting'
                  ? 'Checking match records...'
                  : uiState === 'answered'
                    ? 'Answer ready.'
                    : uiState === 'error'
                      ? 'Action needed — see message below.'
                      : 'Ready — type a question or use the microphone.'}
          </span>
        </div>

        {isListening ? (
          <button
            type="button"
            onClick={() => {
              cancelListening();
              setAnnouncement('Voice input cancelled. Existing text kept.');
            }}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-sm border border-rule bg-secondary px-3 text-xs text-muted hover:text-ink"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Cancel
          </button>
        ) : null}
      </div>

      {isListening && interimText ? (
        <p
          aria-live="off"
          className="rounded-sm border border-dashed border-accent/50 bg-secondary px-3 py-2 text-xs text-muted"
        >
          Hearing: <span className="text-ink">{interimText}</span>
        </p>
      ) : null}

      {voiceError ? <ErrorBanner message={voiceError} /> : null}
      {!voiceSupported && !voiceError ? (
        <p className="rounded-sm border border-rule bg-secondary px-3 py-2 text-xs text-muted">
          {unavailableMessage}
        </p>
      ) : null}
      {requestError ? (
        <ErrorBanner
          message={requestError}
          onRetry={
            lastFailed
              ? () =>
                  void askQuestion(lastFailed.question, {
                    clearInputOnSuccess: lastFailed.clearInputOnSuccess,
                  })
              : undefined
          }
        />
      ) : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void askQuestion(question, { clearInputOnSuccess: true });
        }}
        className="flex items-stretch gap-2"
      >
        <label htmlFor="ask-input" className="sr-only">
          Ask a match question
        </label>
        <input
          ref={inputRef}
          id="ask-input"
          type="text"
          value={question}
          onChange={(e) => {
            setQuestion(e.target.value);
            if (requestError) setRequestError(null);
          }}
          maxLength={MAX_QUESTION_LEN}
          placeholder="Who is the top scorer?"
          className="min-h-[44px] min-w-0 flex-1 rounded-sm border border-rule bg-secondary px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-accent"
        />

        <button
          type="button"
          onClick={handleMicToggle}
          disabled={!voiceSupported || uiState === 'submitting'}
          aria-label="Voice input"
          aria-pressed={isListening}
          title={
            voiceSupported
              ? isListening
                ? 'Stop listening'
                : 'Speak your question'
              : unavailableMessage
          }
          className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-sm border transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
            isListening
              ? 'border-wicket bg-wicket/15 text-wicket'
              : 'border-rule bg-secondary text-ink hover:border-accent'
          }`}
        >
          {isListening ? (
            <Square className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Mic className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        <button
          type="submit"
          disabled={!question.trim() || uiState === 'submitting' || isListening}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-sm bg-accent px-4 py-2 text-xs font-semibold text-canvas hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {uiState === 'submitting' ? (
            <RotateCw className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <Send className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{uiState === 'submitting' ? 'Checking' : 'Ask'}</span>
        </button>
      </form>

      <p className="text-[11px] leading-snug text-muted">
        Krikbuzz Live never records, uploads, or stores audio. Some browsers send speech to their
        vendor&apos;s servers to transcribe it.
      </p>
    </div>
  );
}

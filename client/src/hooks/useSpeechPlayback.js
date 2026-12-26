import { useCallback, useEffect, useRef, useState } from 'react';
import { formatTextForSpeech } from '../utils/speechFormat.js';
import { isSynthesisSupported } from '../utils/voiceErrors.js';

const AUTO_READ_STORAGE_KEY = 'krikbuzz:askAutoRead';

function readAutoReadPreference() {
  try {
    return window.localStorage.getItem(AUTO_READ_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeAutoReadPreference(enabled) {
  try {
    window.localStorage.setItem(AUTO_READ_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

/**
 * Manages SpeechSynthesis playback for Ask the Match answers.
 * Guarantees only one answer plays at a time and cancels cleanly on unmount.
 */
export function useSpeechPlayback() {
  const supported = isSynthesisSupported();
  const [playingId, setPlayingId] = useState(null);
  const [autoRead, setAutoReadState] = useState(() => readAutoReadPreference());
  const activeIdRef = useRef(null);
  const unmountedRef = useRef(false);

  const stop = useCallback(() => {
    activeIdRef.current = null;
    if (!unmountedRef.current) {
      setPlayingId(null);
    }
    if (!isSynthesisSupported()) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors.
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      stop();
    };
  }, [stop]);

  const setAutoRead = useCallback((nextValue) => {
    const enabled = Boolean(nextValue);
    setAutoReadState(enabled);
    writeAutoReadPreference(enabled);
  }, []);

  const speak = useCallback((answerId, rawText) => {
    if (unmountedRef.current || !isSynthesisSupported()) return false;
    const spokenText = formatTextForSpeech(rawText);
    if (!spokenText) return false;

    // Cancel any currently playing answer before starting the next one.
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore cancel failures before speaking.
    }

    const utterance = new window.SpeechSynthesisUtterance(spokenText);
    utterance.lang = 'en-IN';
    utterance.rate = 1;
    utterance.pitch = 1;

    activeIdRef.current = answerId;
    setPlayingId(answerId);

    const handleFinish = () => {
      if (activeIdRef.current === answerId) {
        activeIdRef.current = null;
        setPlayingId(null);
      }
    };
    utterance.onend = handleFinish;
    utterance.onerror = handleFinish;

    try {
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      handleFinish();
      return false;
    }
  }, []);

  return {
    supported,
    playingId,
    autoRead,
    setAutoRead,
    speak,
    stop,
  };
}

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getRecognitionAvailability,
  getSpeechRecognitionConstructor,
  mapSpeechError,
} from '../utils/voiceErrors.js';

/**
 * Manages a single browser SpeechRecognition / webkitSpeechRecognition session.
 * Never auto-submits, preserves existing typed input on cancel/error, and
 * always cleans up active sessions on unmount or route change.
 */
export function useVoiceInput({ onBeforeStart, onFinalTranscript } = {}) {
  const availability = getRecognitionAvailability();
  const [voiceState, setVoiceState] = useState('idle'); // idle | listening | review | error
  const [interimText, setInterimText] = useState('');
  const [voiceError, setVoiceError] = useState(null);

  const recognitionRef = useRef(null);
  const finalBufferRef = useRef('');
  const hadErrorRef = useRef(false);
  const abortedExternallyRef = useRef(false);
  const cancelledRef = useRef(false);
  const callbacksRef = useRef({ onBeforeStart, onFinalTranscript });
  callbacksRef.current = { onBeforeStart, onFinalTranscript };

  const cleanupSession = useCallback((mode = 'abort') => {
    const active = recognitionRef.current;
    recognitionRef.current = null;
    if (!active) return;
    active.onresult = null;
    active.onerror = null;
    active.onend = null;
    try {
      if (mode === 'stop' && typeof active.stop === 'function') {
        active.stop();
      } else if (typeof active.abort === 'function') {
        active.abort();
      }
    } catch {
      // Browser may throw if the session already ended.
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      cleanupSession('abort');
    };
  }, [cleanupSession]);

  const startListening = useCallback(() => {
    const currentAvailability = getRecognitionAvailability();
    if (!currentAvailability.supported) {
      setVoiceError(currentAvailability.message);
      setVoiceState('error');
      return false;
    }

    // Stop any existing playback or stale session so only one session runs at once.
    callbacksRef.current.onBeforeStart?.();
    cleanupSession('abort');

    const SpeechRecognitionCtor = getSpeechRecognitionConstructor();
    let recognition;
    try {
      recognition = new SpeechRecognitionCtor();
    } catch {
      setVoiceError(mapSpeechError('unsupported'));
      setVoiceState('error');
      return false;
    }

    recognition.lang = 'en-IN';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    finalBufferRef.current = '';
    hadErrorRef.current = false;
    abortedExternallyRef.current = false;
    cancelledRef.current = false;
    setInterimText('');
    setVoiceError(null);
    setVoiceState('listening');
    recognitionRef.current = recognition;

    recognition.onresult = (event) => {
      // Rebuild from index 0 so browsers that re-emit finalized results do not duplicate text.
      let interim = '';
      let finalFull = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || '';
        if (result.isFinal) {
          finalFull = `${finalFull} ${transcript}`.trim();
        } else {
          interim = `${interim} ${transcript}`.trim();
        }
      }
      finalBufferRef.current = finalFull;
      setInterimText(interim);
    };

    recognition.onerror = (event) => {
      if (cancelledRef.current) return;
      const code = event?.error;
      if (code === 'aborted') {
        abortedExternallyRef.current = true;
        setInterimText('');
        return;
      }
      const message = mapSpeechError(code);
      if (message) {
        hadErrorRef.current = true;
        setVoiceError(message);
        setInterimText('');
        setVoiceState('error');
      }
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      setInterimText('');
      if (cancelledRef.current) return;
      if (hadErrorRef.current) return;
      if (abortedExternallyRef.current) {
        abortedExternallyRef.current = false;
        setVoiceState('idle');
        return;
      }

      const finalText = finalBufferRef.current.trim();
      if (finalText) {
        callbacksRef.current.onFinalTranscript?.(finalText);
        setVoiceState('review');
      } else {
        setVoiceError(mapSpeechError('no-speech'));
        setVoiceState('error');
      }
    };

    try {
      recognition.start();
      return true;
    } catch {
      recognitionRef.current = null;
      setVoiceError(mapSpeechError('default'));
      setVoiceState('error');
      return false;
    }
  }, [cleanupSession]);

  const stopListening = useCallback(() => {
    const active = recognitionRef.current;
    if (!active) {
      setVoiceState('idle');
      setInterimText('');
      return;
    }
    try {
      active.stop();
    } catch {
      cleanupSession('abort');
      setInterimText('');
      setVoiceState(finalBufferRef.current.trim() ? 'review' : 'idle');
    }
  }, [cleanupSession]);

  const cancelListening = useCallback(() => {
    cancelledRef.current = true;
    finalBufferRef.current = '';
    setInterimText('');
    setVoiceError(null);
    cleanupSession('abort');
    setVoiceState('idle');
  }, [cleanupSession]);

  const clearVoiceFeedback = useCallback(() => {
    setVoiceError(null);
    setInterimText('');
    setVoiceState((prev) => (prev === 'listening' ? prev : 'idle'));
  }, []);

  return {
    supported: availability.supported,
    unavailableMessage: availability.message,
    unavailableReason: availability.reason,
    voiceState,
    interimText,
    voiceError,
    isListening: voiceState === 'listening',
    startListening,
    stopListening,
    cancelListening,
    clearVoiceFeedback,
    setVoiceState,
  };
}

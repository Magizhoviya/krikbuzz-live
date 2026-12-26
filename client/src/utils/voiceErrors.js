export function getSpeechRecognitionConstructor(
  win = typeof window !== 'undefined' ? window : null
) {
  if (!win) return null;
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isSecureOriginForSpeech(win = typeof window !== 'undefined' ? window : null) {
  if (!win) return false;
  if (typeof win.isSecureContext === 'boolean') return win.isSecureContext;
  const host = win.location?.hostname || '';
  const proto = win.location?.protocol || '';
  return proto === 'https:' || host === 'localhost' || host === '127.0.0.1';
}

export function isSynthesisSupported(win = typeof window !== 'undefined' ? window : null) {
  return Boolean(
    win && 'speechSynthesis' in win && typeof win.SpeechSynthesisUtterance === 'function'
  );
}

export function getRecognitionAvailability(win = typeof window !== 'undefined' ? window : null) {
  if (!isSecureOriginForSpeech(win)) {
    return {
      supported: false,
      reason: 'insecure-context',
      message:
        'Voice input requires HTTPS or localhost. Open this site over HTTPS or type your question below.',
    };
  }
  const Ctor = getSpeechRecognitionConstructor(win);
  if (!Ctor) {
    return {
      supported: false,
      reason: 'unsupported',
      message:
        'Voice input is not supported in this browser. Try Chrome, Edge, or Safari, or type your question below.',
    };
  }
  return { supported: true, reason: null, message: null };
}

export function mapSpeechError(code) {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone permission was blocked. Allow microphone access in your browser site settings, or type your question.';
    case 'audio-capture':
      return 'No microphone was found. Connect or enable a microphone, or type your question.';
    case 'no-speech':
      return 'No speech was heard. Tap the microphone and speak clearly, or type your question.';
    case 'network':
      return 'Speech recognition could not reach the browser speech service. Check your connection and try again, or type your question.';
    case 'language-not-supported':
      return 'English speech recognition is unavailable on this device. Type your question instead.';
    case 'insecure-context':
      return 'Voice input requires HTTPS or localhost. Open this site over HTTPS or type your question.';
    case 'unsupported':
      return 'Voice input is not supported in this browser. Try Chrome, Edge, or Safari, or type your question.';
    case 'aborted':
      return null;
    default:
      return 'Voice input stopped unexpectedly. Tap the microphone to try again, or type your question.';
  }
}

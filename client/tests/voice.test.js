import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { formatTextForSpeech } from '../src/utils/speechFormat.js';
import {
  getRecognitionAvailability,
  getSpeechRecognitionConstructor,
  isSecureOriginForSpeech,
  isSynthesisSupported,
  mapSpeechError,
} from '../src/utils/voiceErrors.js';

describe('formatTextForSpeech', () => {
  it('reads scores and bowling figures naturally without changing source text', () => {
    const raw = 'HK are 142/3 after 12.3 overs in innings 2.';
    assert.equal(formatTextForSpeech(raw), 'HK are 142 for 3 after 12 overs and 3 balls in innings 2.');
    assert.equal(raw, 'HK are 142/3 after 12.3 overs in innings 2.');
  });

  it('handles singular and exact overs properly', () => {
    assert.equal(formatTextForSpeech('1.0 overs bowled'), '1 over bowled');
    assert.equal(formatTextForSpeech('0.1 overs'), '0 overs and 1 ball');
    assert.equal(formatTextForSpeech('12.0 ov'), '12 overs');
    assert.equal(formatTextForSpeech('2/29 in 3.3 overs'), '2 for 29 in 3 overs and 3 balls');
  });

  it('expands fall of wickets, extras tokens, and shorthand cricket terms', () => {
    assert.equal(
      formatTextForSpeech('Fall of wickets: 1-24 (A. Nair, 2.3), 2-41 (R. Verma, 4.1).'),
      'Fall of wickets: 1 for 24 (A. Nair, 2.3), 2 for 41 (R. Verma, 4.1).'
    );
    assert.equal(
      formatTextForSpeech('Last 3 balls: 4 · Wd · 1lb'),
      'Last 3 balls: 4, wide, 1 leg-bye'
    );
    assert.equal(
      formatTextForSpeech('Last 4 balls: 1 · W · 0 · Nb'),
      'Last 4 balls: 1, wicket, 0, no-ball'
    );
    assert.equal(
      formatTextForSpeech('CRR 8.5, RRR 9.2, 4s and 6s, LBW'),
      'current run rate 8.5, required run rate 9.2, fours and sixes, L B W'
    );
    assert.equal(formatTextForSpeech(''), '');
  });
});

describe('Voice availability and error mapping', () => {
  it('detects secure context and vendor-prefixed SpeechRecognition', () => {
    const FakeCtor = function FakeCtor() {};
    const secureWin = {
      isSecureContext: true,
      webkitSpeechRecognition: FakeCtor,
      speechSynthesis: {},
      SpeechSynthesisUtterance: function FakeUtterance() {},
    };
    assert.equal(isSecureOriginForSpeech(secureWin), true);
    assert.equal(getSpeechRecognitionConstructor(secureWin), FakeCtor);
    assert.equal(getRecognitionAvailability(secureWin).supported, true);
    assert.equal(isSynthesisSupported(secureWin), true);
  });

  it('rejects insecure HTTP origins with a plain HTTPS/localhost explanation', () => {
    const insecureWin = {
      isSecureContext: false,
      location: { protocol: 'http:', hostname: '192.168.1.50' },
      SpeechRecognition: function SR() {},
    };
    const result = getRecognitionAvailability(insecureWin);
    assert.equal(result.supported, false);
    assert.equal(result.reason, 'insecure-context');
    assert.match(result.message, /HTTPS or localhost/i);
  });

  it('reports unsupported browsers cleanly when SpeechRecognition and Synthesis are missing', () => {
    const bareWin = {
      isSecureContext: true,
      location: { protocol: 'https:', hostname: 'example.com' },
    };
    const result = getRecognitionAvailability(bareWin);
    assert.equal(result.supported, false);
    assert.equal(result.reason, 'unsupported');
    assert.match(result.message, /not supported/i);
    assert.equal(isSynthesisSupported(bareWin), false);
  });

  it('maps SpeechRecognition error codes to specific, actionable messages', () => {
    assert.match(mapSpeechError('not-allowed'), /permission/i);
    assert.match(mapSpeechError('service-not-allowed'), /permission/i);
    assert.match(mapSpeechError('audio-capture'), /No microphone/i);
    assert.match(mapSpeechError('no-speech'), /No speech/i);
    assert.match(mapSpeechError('network'), /speech service/i);
    assert.equal(mapSpeechError('aborted'), null);
    assert.match(mapSpeechError('something-else'), /unexpectedly/i);
  });
});

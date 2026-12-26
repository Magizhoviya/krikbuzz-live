/**
 * Converts displayed cricket match text into natural spoken phrasing for
 * SpeechSynthesis without altering the text shown on screen.
 */
export function formatTextForSpeech(rawText) {
  let text = String(rawText || '').trim();
  if (!text) return '';

  // Expand "12.3 overs" / "12.3 ov" -> "12 overs and 3 balls".
  text = text.replace(/\b(\d+)\.([0-5])\s*(?:overs?|ov)\b/gi, (_match, oversStr, ballsStr) => {
    const overs = Number.parseInt(oversStr, 10);
    const balls = Number.parseInt(ballsStr, 10);
    const overWord = overs === 1 ? 'over' : 'overs';
    if (balls === 0) return `${overs} ${overWord}`;
    const ballWord = balls === 1 ? 'ball' : 'balls';
    return `${overs} ${overWord} and ${balls} ${ballWord}`;
  });

  // Expand delivery tokens like "(12.3: Wd)" or "12.3: 4" -> "over 12 ball 3: ...".
  text = text.replace(/\((\d+)\.([1-6]):\s*/g, (_match, ov, ball) => `(over ${ov} ball ${ball}, `);

  // Expand score/wickets and bowling figures like "142/3" or "2/29" -> "142 for 3".
  text = text.replace(/\b(\d+)\/(\d+)\b/g, '$1 for $2');

  // Expand fall-of-wickets notation like "1-24" -> "1 for 24" (avoid ranges like "0-5" or "6-10").
  text = text.replace(/\b([1-9]|10)-(\d+)\s*\(/g, '$1 for $2 (');

  // Expand short cricket extra tokens when surrounded by spaces or separators.
  text = text
    .replace(/\b(\d+)Wd\b/g, '$1 wides')
    .replace(/\bWd\b/g, 'wide')
    .replace(/\b(\d+)Nb\b/g, '$1 off a no-ball')
    .replace(/\bNb\b/g, 'no-ball')
    .replace(/\b(\d+)lb\b/gi, (_m, n) => `${n} ${n === '1' ? 'leg-bye' : 'leg-byes'}`)
    .replace(/\b(\d+)b\b/g, (_m, n) => `${n} ${n === '1' ? 'bye' : 'byes'}`)
    .replace(/\bW\b/g, 'wicket');

  // Expand common shorthand terms.
  text = text
    .replace(/\bCRR\b/g, 'current run rate')
    .replace(/\bRRR\b/g, 'required run rate')
    .replace(/\bLBW\b/gi, 'L B W')
    .replace(/\b4s\b/g, 'fours')
    .replace(/\b6s\b/g, 'sixes')
    .replace(/\s*·\s*/g, ', ')
    .replace(/\s*—\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();

  return text;
}

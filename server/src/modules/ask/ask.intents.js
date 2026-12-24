export const SUPPORTED_INTENTS = [
  'top_scorer',
  'most_wickets',
  'current_score',
  'run_rate',
  'required_runs',
  'last_over',
  'last_bowler',
  'last_five_balls',
  'current_batters',
  'extras_summary',
  'fall_of_wickets',
  'boundaries_count',
  'toss_info',
  'match_status',
  'unsupported',
];

const PATTERN_RULES = [
  { intent: 'last_five_balls', patterns: [/last\s+(5|five)\s+balls?/i, /recent\s+balls?/i] },
  {
    intent: 'last_over',
    patterns: [/last\s+over/i, /previous\s+over/i, /summary\s+of\s+last\s+over/i],
  },
  {
    intent: 'last_bowler',
    patterns: [
      /last\s+bowler/i,
      /who\s+bowled\s+last/i,
      /current\s+bowler/i,
      /who\s+is\s+bowling/i,
    ],
  },
  {
    intent: 'top_scorer',
    patterns: [/top\s+scorer/i, /highest\s+(run\s+)?scorer/i, /most\s+runs/i, /leading\s+scorer/i],
  },
  {
    intent: 'most_wickets',
    patterns: [
      /most\s+wickets/i,
      /top\s+bowler/i,
      /highest\s+wicket/i,
      /how\s+many\s+wickets/i,
      /\bwickets?\b/i,
    ],
  },
  {
    intent: 'required_runs',
    patterns: [
      /required\s+runs/i,
      /need\s+to\s+win/i,
      /runs?\s+needed/i,
      /chase\s+equation/i,
      /\btarget\b/i,
      /\brrr\b/i,
    ],
  },
  { intent: 'run_rate', patterns: [/run\s*rate/i, /\bcrr\b/i, /scoring\s+rate/i] },
  {
    intent: 'current_batters',
    patterns: [
      /who\s+is\s+batting/i,
      /current\s+batters?/i,
      /on\s+strike/i,
      /batters?\s+at\s+the\s+crease/i,
    ],
  },
  {
    intent: 'extras_summary',
    patterns: [/\bextras?\b/i, /wides?/i, /no[- ]?balls?/i, /leg[- ]?byes?/i],
  },
  { intent: 'fall_of_wickets', patterns: [/fall\s+of\s+wickets?/i, /\bfow\b/i] },
  {
    intent: 'boundaries_count',
    patterns: [/boundar(y|ies)/i, /how\s+many\s+(fours|4s|sixes|6s)/i],
  },
  { intent: 'toss_info', patterns: [/\btoss\b/i, /chose\s+to\s+(bat|bowl)/i] },
  {
    intent: 'match_status',
    patterns: [/match\s+status/i, /who\s+(is\s+)?w(on|inning)/i, /result/i],
  },
  {
    intent: 'current_score',
    patterns: [/current\s+score/i, /what\s+is\s+the\s+score/i, /\bscore\b/i],
  },
];

export function matchIntentLocally(question) {
  const cleaned = String(question || '').trim();
  if (!cleaned) return 'unsupported';
  for (const rule of PATTERN_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(cleaned))) {
      return rule.intent;
    }
  }
  return null;
}

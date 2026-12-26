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
  'player_stats',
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
      /who\s+bowled\s+the\s+last/i,
      /current\s+bowler/i,
      /who\s+is\s+bowling/i,
    ],
  },
  // Kept above most_wickets so "fall of wickets" does not match the broad /wickets?/ rule.
  { intent: 'fall_of_wickets', patterns: [/fall\s+of\s+wickets?/i, /\bfow\b/i] },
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

// Common words and cricket terms that should never be fuzzy-matched as player surnames.
const NON_NAME_TOKENS = new Set([
  'about',
  'after',
  'again',
  'ball',
  'balls',
  'batter',
  'batters',
  'batting',
  'been',
  'best',
  'both',
  'bound',
  'boundary',
  'boundaries',
  'bowled',
  'bowler',
  'bowlers',
  'bowling',
  'byes',
  'chase',
  'chose',
  'could',
  'crease',
  'current',
  'does',
  'extra',
  'extras',
  'fall',
  'fallen',
  'figures',
  'five',
  'four',
  'fours',
  'free',
  'from',
  'give',
  'harbour',
  'have',
  'here',
  'highest',
  'innings',
  'kings',
  'last',
  'leading',
  'left',
  'many',
  'match',
  'more',
  'most',
  'much',
  'need',
  'needed',
  'over',
  'overs',
  'played',
  'player',
  'players',
  'previous',
  'rate',
  'recent',
  'redwood',
  'required',
  'result',
  'runs',
  'score',
  'scored',
  'scorer',
  'scoring',
  'should',
  'show',
  'sixes',
  'stats',
  'status',
  'strike',
  'strikers',
  'summary',
  'taken',
  'target',
  'team',
  'teams',
  'tell',
  'that',
  'their',
  'them',
  'there',
  'they',
  'this',
  'toss',
  'total',
  'update',
  'were',
  'what',
  'when',
  'where',
  'which',
  'white',
  'whom',
  'whose',
  'wide',
  'wides',
  'wicket',
  'wickets',
  'will',
  'winning',
  'with',
  'would',
  'your',
]);

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function editDistance(a, b) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 3;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const dp = Array.from({ length: rows }, () => new Array(cols).fill(0));
  for (let i = 0; i < rows; i += 1) dp[i][0] = i;
  for (let j = 0; j < cols; j += 1) dp[0][j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[a.length][b.length];
}

function getSurname(playerName) {
  const parts = normalizeText(playerName).split(' ').filter(Boolean);
  return parts[parts.length - 1] || '';
}

function getInitial(playerName) {
  const parts = normalizeText(playerName).split(' ').filter(Boolean);
  return parts.length > 1 ? parts[0] : '';
}

/**
 * Matches spoken/typed player references against both match squads using exact
 * or bounded fuzzy surname matching. Returns all matches so callers never guess
 * between two players.
 */
export function findMatchingPlayers(question, match, { allowFuzzy = true } = {}) {
  const squadHome = (match?.teams?.home?.squad || []).map((p) => ({
    ...p,
    team: match.teams.home.code,
  }));
  const squadAway = (match?.teams?.away?.squad || []).map((p) => ({
    ...p,
    team: match.teams.away.code,
  }));
  const players = [...squadHome, ...squadAway];
  if (players.length === 0) return [];

  const tokens = normalizeText(question)
    .split(' ')
    .filter((tok) => tok.length >= 3 && !NON_NAME_TOKENS.has(tok));
  if (tokens.length === 0) return [];

  const exactMatches = [];
  const fuzzyMatches = [];

  for (const player of players) {
    const surname = getSurname(player.name);
    if (!surname) continue;
    const initial = getInitial(player.name);
    const maxDist = surname.length >= 6 ? 2 : 1;

    const exactHit = tokens.some((tok) => tok === surname);
    if (exactHit) {
      exactMatches.push({ player, initial, maxDist });
      continue;
    }

    if (allowFuzzy) {
      const fuzzyHit = tokens.some(
        (tok) => tok.length >= 4 && editDistance(tok, surname) <= maxDist
      );
      if (fuzzyHit) {
        fuzzyMatches.push({ player, initial, maxDist });
      }
    }
  }

  const candidates = exactMatches.length > 0 ? exactMatches : fuzzyMatches;
  if (candidates.length <= 1) {
    return candidates.map((c) => c.player);
  }

  // If the question also gives a matching first initial (e.g. "A Nair"), disambiguate cleanly.
  const allTokens = normalizeText(question).split(' ').filter(Boolean);
  const refined = candidates.filter((c) => {
    if (!c.initial) return false;
    const surname = getSurname(c.player.name);
    const idx = allTokens.findIndex(
      (t) => t === surname || (allowFuzzy && editDistance(t, surname) <= c.maxDist)
    );
    return idx > 0 && allTokens[idx - 1] === c.initial;
  });
  if (refined.length === 1) {
    return [refined[0].player];
  }
  return candidates.map((c) => c.player);
}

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

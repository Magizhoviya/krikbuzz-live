export function formatOverText(legalBalls) {
  const safeBalls = Math.max(0, legalBalls || 0);
  const completedOvers = Math.floor(safeBalls / 6);
  const remainder = safeBalls % 6;
  return `${completedOvers}.${remainder}`;
}

export function computeRunRate(runs, legalBalls) {
  if (!legalBalls || legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function computeStrikeRate(runs, balls) {
  if (!balls || balls <= 0) return 0;
  return Number(((runs * 100) / balls).toFixed(2));
}

export function computeRequiredRunRate(target, currentRuns, legalBalls) {
  if (target === null || target === undefined) return null;
  const remainingRuns = Math.max(0, target - currentRuns);
  const remainingBalls = Math.max(0, 120 - legalBalls);
  if (remainingRuns === 0) return 0;
  if (remainingBalls === 0) return null;
  return Number(((remainingRuns * 6) / remainingBalls).toFixed(2));
}

export function buildEquation(match) {
  if (match.status === 'completed' && match.result) {
    return match.result;
  }
  if (match.currentInnings === 2 && match.target !== null) {
    const runsNeeded = Math.max(0, match.target - match.score);
    const ballsLeft = Math.max(0, 120 - match.legalBalls);
    if (runsNeeded === 0) {
      return match.result || 'Target reached';
    }
    return `Need ${runsNeeded} from ${ballsLeft}`;
  }
  if (match.status === 'innings_break' && match.target !== null) {
    return `Target ${match.target} to win`;
  }
  return null;
}

export function formatScoreboard(match) {
  const overs = formatOverText(match.legalBalls);
  const runRate = computeRunRate(match.score, match.legalBalls);
  const requiredRunRate =
    match.currentInnings === 2
      ? computeRequiredRunRate(match.target, match.score, match.legalBalls)
      : null;
  const runsNeeded =
    match.currentInnings === 2 && match.target !== null
      ? Math.max(0, match.target - match.score)
      : null;
  const ballsRemaining = match.currentInnings === 2 ? Math.max(0, 120 - match.legalBalls) : null;

  return {
    matchId: match.matchId,
    title: match.title,
    format: match.format,
    venue: match.venue,
    status: match.status,
    toss: match.toss,
    teams: {
      home: {
        code: match.teams.home.code,
        name: match.teams.home.name,
        shortName: match.teams.home.shortName,
        color: match.teams.home.color,
      },
      away: {
        code: match.teams.away.code,
        name: match.teams.away.name,
        shortName: match.teams.away.shortName,
        color: match.teams.away.color,
      },
    },
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    cycle: match.cycle,
    currentInnings: match.currentInnings,
    score: match.score,
    wickets: match.wickets,
    legalBalls: match.legalBalls,
    overs,
    runRate,
    target: match.target,
    requiredRunRate,
    runsNeeded,
    ballsRemaining,
    equation: buildEquation(match),
    result: match.result,
    currentOver: match.currentOver,
    lastStartedOver: match.lastStartedOver,
    currentOverBalls: match.currentOverBalls || [],
    striker: match.striker,
    nonStriker: match.nonStriker,
    bowler: match.bowler,
    freeHit: Boolean(match.freeHit),
    predictionsOpen: match.predictionsOpen !== false,
    predictionsClosedReason: match.predictionsClosedReason || null,
    lastSeq: match.lastSeq,
    nextCycleAt: match.nextCycleAt || null,
    updatedAt: match.updatedAt,
  };
}

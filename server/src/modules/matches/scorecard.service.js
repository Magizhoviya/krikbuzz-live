import { computeRunRate, formatOverText } from '../scoreboard/scoreboard.service.js';

function parseWinnerAndMargin(result) {
  if (!result) return { winner: null, margin: null };
  if (/tied/i.test(result)) return { winner: 'Tie', margin: 'Match tied' };
  const match = /^(.+?)\s+won\s+by\s+(.+)$/i.exec(result);
  if (!match) return { winner: null, margin: null };
  return { winner: match[1].trim(), margin: match[2].trim() };
}

/**
 * Computes wicket-to-wicket partnerships strictly from stored Ball documents.
 * Returns available: false when legacy balls lack nonStriker details rather than guessing.
 */
export function computePartnershipsFromBalls(balls = []) {
  if (balls.length === 0) {
    return { available: true, items: [] };
  }
  const hasAllPairs = balls.every((b) => Boolean(b.batterId) && Boolean(b.nonStrikerId));
  if (!hasAllPairs) {
    return {
      available: false,
      reason: 'Legacy ball records do not contain non-striker data.',
      items: [],
    };
  }

  const items = [];
  let current = null;
  let wicketNumber = 1;

  for (const ball of balls) {
    const pairKey = [ball.batterId, ball.nonStrikerId].sort().join('|');
    if (!current || current.pairKey !== pairKey) {
      if (current) {
        items.push({
          wicket: current.wicket,
          batters: [current.batterA, current.batterB],
          runs: current.runs,
          balls: current.balls,
          extras: current.extras,
          broken: current.broken,
        });
      }
      current = {
        wicket: wicketNumber,
        pairKey,
        batterA: { id: ball.batterId, name: ball.batter, runs: 0, balls: 0 },
        batterB: { id: ball.nonStrikerId, name: ball.nonStriker, runs: 0, balls: 0 },
        runs: 0,
        balls: 0,
        extras: 0,
        broken: false,
      };
    }

    current.runs += ball.totalRuns || 0;
    current.extras += ball.extras || 0;
    if (ball.legalBall) current.balls += 1;

    const striker = current.batterA.id === ball.batterId ? current.batterA : current.batterB;
    if (ball.extrasType !== 'wide') striker.balls += 1;
    if (ball.extrasType === 'none' || ball.extrasType === 'noball') striker.runs += ball.runs || 0;

    if (ball.wicket) {
      current.broken = true;
      items.push({
        wicket: current.wicket,
        batters: [current.batterA, current.batterB],
        runs: current.runs,
        balls: current.balls,
        extras: current.extras,
        broken: true,
      });
      current = null;
      wicketNumber += 1;
    }
  }

  if (current) {
    items.push({
      wicket: current.wicket,
      batters: [current.batterA, current.batterB],
      runs: current.runs,
      balls: current.balls,
      extras: current.extras,
      broken: false,
    });
  }

  return { available: true, items };
}

export function computePowerplaySummary(overSummaries = []) {
  const ppOvers = overSummaries.filter((o) => o.over <= 6);
  const runs = ppOvers.reduce((sum, o) => sum + (o.runs || 0), 0);
  const wickets = ppOvers.reduce((sum, o) => sum + (o.wickets || 0), 0);
  const legalBalls = ppOvers.reduce((sum, o) => sum + (o.legalBalls || 0), 0);
  return {
    oversRange: '1-6',
    runs,
    wickets,
    legalBalls,
    overs: formatOverText(legalBalls),
    runRate: computeRunRate(runs, legalBalls),
  };
}

export function buildCompleteScorecard({ match, scoreboard, innings = [], ballsByInnings = {} }) {
  const { winner, margin } = parseWinnerAndMargin(match.result);
  const currentBalls = ballsByInnings[match.currentInnings] || [];
  const lastSixBalls = currentBalls.slice(-6).map((b) => ({
    seq: b.seq,
    over: b.over,
    ballInOver: b.ballInOver,
    displayToken: b.displayToken,
    totalRuns: b.totalRuns,
    wicket: b.wicket,
  }));

  const inningsDetails = innings.map((inn) => {
    const innBalls = ballsByInnings[inn.number] || [];
    const partnerships = computePartnershipsFromBalls(innBalls);
    const powerplay = computePowerplaySummary(inn.overSummaries || []);
    const recentOvers = (inn.overSummaries || []).slice(-6);
    return {
      number: inn.number,
      battingTeam: inn.battingTeam,
      bowlingTeam: inn.bowlingTeam,
      runs: inn.runs,
      wickets: inn.wickets,
      legalBalls: inn.legalBalls,
      overs: formatOverText(inn.legalBalls),
      runRate: computeRunRate(inn.runs, inn.legalBalls),
      target: inn.target,
      status: inn.status,
      battingStats: inn.battingStats,
      bowlingStats: inn.bowlingStats,
      extras: inn.extras,
      fallOfWickets: inn.fallOfWickets,
      overSummaries: inn.overSummaries,
      recentOvers,
      powerplay,
      partnerships,
    };
  });

  const activeInningsDetail = inningsDetails.find((i) => i.number === match.currentInnings) || null;

  return {
    matchId: match.matchId,
    cycle: match.cycle,
    overview: {
      matchId: match.matchId,
      title: match.title,
      teams: scoreboard.teams,
      toss: match.toss,
      format: match.format,
      venue: match.venue,
      date: match.createdAt || match.updatedAt || null,
      status: match.status,
      currentInnings: match.currentInnings,
      inningsTotals: inningsDetails.map((i) => ({
        number: i.number,
        team: i.battingTeam,
        runs: i.runs,
        wickets: i.wickets,
        overs: i.overs,
      })),
      result: match.result,
      winner,
      margin,
    },
    scoreboard,
    liveState: {
      score: scoreboard.score,
      wickets: scoreboard.wickets,
      overs: scoreboard.overs,
      runRate: scoreboard.runRate,
      target: scoreboard.target,
      requiredRunRate: scoreboard.requiredRunRate,
      runsNeeded: scoreboard.runsNeeded,
      ballsRemaining: scoreboard.ballsRemaining,
      striker: scoreboard.striker,
      nonStriker: scoreboard.nonStriker,
      bowler: scoreboard.bowler,
      lastSixBalls,
      recentOvers: activeInningsDetail?.recentOvers || [],
    },
    innings: inningsDetails,
  };
}

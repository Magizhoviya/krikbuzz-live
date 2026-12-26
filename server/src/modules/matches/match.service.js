import { ApiError } from '../../middleware/errorHandler.js';
import { Match } from './match.model.js';
import { Ball } from '../balls/ball.model.js';
import { getCycleInnings } from '../innings/innings.service.js';
import { formatScoreboard } from '../scoreboard/scoreboard.service.js';
import { buildCompleteScorecard } from './scorecard.service.js';

export async function listMatches() {
  const matches = await Match.find().sort({ matchId: 1 }).lean();
  return matches.map((match) => formatScoreboard(match));
}

export async function getMatchOrThrow(matchId) {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    throw new ApiError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found.`);
  }
  return match;
}

export async function getMatchDetail(matchId) {
  const match = await getMatchOrThrow(matchId);
  const innings = await getCycleInnings(matchId, match.cycle);
  return {
    match: formatScoreboard(match),
    innings,
  };
}

export async function getMatchScorecard(matchId) {
  const match = await getMatchOrThrow(matchId);
  const [innings, cycleBalls] = await Promise.all([
    getCycleInnings(matchId, match.cycle),
    Ball.find({ matchId, cycle: match.cycle }).sort({ innings: 1, seq: 1 }).lean(),
  ]);

  const ballsByInnings = {};
  for (const ball of cycleBalls) {
    if (!ballsByInnings[ball.innings]) ballsByInnings[ball.innings] = [];
    ballsByInnings[ball.innings].push(ball);
  }

  return buildCompleteScorecard({
    match,
    scoreboard: formatScoreboard(match),
    innings,
    ballsByInnings,
  });
}

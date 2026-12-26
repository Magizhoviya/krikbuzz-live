import { ApiError } from '../../middleware/errorHandler.js';
import { env } from '../../config/env.js';
import { createMicroCache } from '../../utils/microCache.js';
import { Match } from './match.model.js';
import { Ball } from '../balls/ball.model.js';
import { getCycleInnings } from '../innings/innings.service.js';
import { formatScoreboard } from '../scoreboard/scoreboard.service.js';
import { buildCompleteScorecard } from './scorecard.service.js';

const matchReadCache = createMicroCache({ defaultTtlMs: env.readCacheTtlMs });

export function invalidateMatchReadCache(matchId = null) {
  if (!matchId) {
    matchReadCache.clear();
    return;
  }
  matchReadCache.del('list');
  matchReadCache.del(`detail:${matchId}`);
  matchReadCache.del(`scorecard:${matchId}`);
}

export async function listMatches() {
  const cached = matchReadCache.get('list');
  if (cached) return cached;
  const matches = await Match.find().sort({ matchId: 1 }).lean();
  const result = matches.map((match) => formatScoreboard(match));
  return matchReadCache.set('list', result);
}

export async function getMatchOrThrow(matchId) {
  const match = await Match.findOne({ matchId }).lean();
  if (!match) {
    throw new ApiError(404, 'MATCH_NOT_FOUND', `Match "${matchId}" was not found.`);
  }
  return match;
}

export async function getMatchDetail(matchId) {
  const cacheKey = `detail:${matchId}`;
  const cached = matchReadCache.get(cacheKey);
  if (cached) return cached;
  const match = await getMatchOrThrow(matchId);
  const innings = await getCycleInnings(matchId, match.cycle);
  const result = {
    match: formatScoreboard(match),
    innings,
  };
  return matchReadCache.set(cacheKey, result);
}

export async function getMatchScorecard(matchId) {
  const cacheKey = `scorecard:${matchId}`;
  const cached = matchReadCache.get(cacheKey);
  if (cached) return cached;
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

  const result = buildCompleteScorecard({
    match,
    scoreboard: formatScoreboard(match),
    innings,
    ballsByInnings,
  });
  return matchReadCache.set(cacheKey, result);
}

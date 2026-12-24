import { ApiError } from '../../middleware/errorHandler.js';
import { Match } from './match.model.js';
import { getCycleInnings } from '../innings/innings.service.js';
import { formatScoreboard } from '../scoreboard/scoreboard.service.js';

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
  const innings = await getCycleInnings(matchId, match.cycle);
  return {
    matchId: match.matchId,
    cycle: match.cycle,
    scoreboard: formatScoreboard(match),
    innings: innings.map((inn) => ({
      number: inn.number,
      battingTeam: inn.battingTeam,
      bowlingTeam: inn.bowlingTeam,
      runs: inn.runs,
      wickets: inn.wickets,
      legalBalls: inn.legalBalls,
      target: inn.target,
      status: inn.status,
      battingStats: inn.battingStats,
      bowlingStats: inn.bowlingStats,
      extras: inn.extras,
      fallOfWickets: inn.fallOfWickets,
      overSummaries: inn.overSummaries,
    })),
  };
}

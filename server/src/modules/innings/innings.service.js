import { Innings } from './innings.model.js';

export function buildInitialInnings({
  matchId,
  cycle,
  number,
  battingTeamObj,
  bowlingTeamObj,
  target = null,
}) {
  const battingStats = battingTeamObj.squad.map((player, index) => ({
    playerId: player.id,
    name: player.name,
    order: index + 1,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    strikeRate: 0,
    isOut: false,
    dismissalText: index < 2 ? 'not out' : 'yet to bat',
    bowlerId: null,
    fielderName: null,
    didBat: index < 2,
  }));

  const bowlingCandidates = bowlingTeamObj.squad.filter(
    (player) => player.role === 'bowler' || player.role === 'allrounder'
  );
  const bowlingStats = bowlingCandidates.map((player) => ({
    playerId: player.id,
    name: player.name,
    legalBalls: 0,
    overs: '0.0',
    maidens: 0,
    runsConceded: 0,
    wickets: 0,
    economy: 0,
    wides: 0,
    noBalls: 0,
  }));

  return {
    matchId,
    cycle,
    number,
    battingTeam: battingTeamObj.code,
    bowlingTeam: bowlingTeamObj.code,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    target,
    status: 'in_progress',
    battingStats,
    bowlingStats,
    extras: { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 },
    fallOfWickets: [],
    overSummaries: [],
    nextBatterIndex: 2,
    lastBowlerId: null,
  };
}

export async function getCycleInnings(matchId, cycle) {
  return Innings.find({ matchId, cycle }).sort({ number: 1 }).lean();
}

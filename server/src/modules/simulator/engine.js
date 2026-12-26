import { withTransaction } from '../../config/db.js';
import { Match } from '../matches/match.model.js';
import { Innings } from '../innings/innings.model.js';
import { Ball } from '../balls/ball.model.js';
import { BattingScorecard } from '../scorecards/battingScorecard.model.js';
import { BowlingScorecard } from '../scorecards/bowlingScorecard.model.js';
import { buildInitialInnings } from '../innings/innings.service.js';
import {
  computeRunRate,
  computeStrikeRate,
  formatOverText,
  formatScoreboard,
} from '../scoreboard/scoreboard.service.js';
import { DEMO_VENUE, HARBOUR_KINGS, REDWOOD_STRIKERS } from './rosters.js';
import { generateOutcome } from './probabilities.js';
import { buildSystemCommentary } from './commentaryTemplates.js';
import { assertLeaseInSession } from './lease.js';

function getTeamByCode(match, code) {
  return match.teams.home.code === code ? match.teams.home : match.teams.away;
}

function toActiveBatter(stat) {
  if (!stat) return null;
  return {
    id: stat.playerId,
    name: stat.name,
    runs: stat.runs,
    balls: stat.balls,
    fours: stat.fours,
    sixes: stat.sixes,
  };
}

function toActiveBowler(stat) {
  if (!stat) return null;
  return {
    id: stat.playerId,
    name: stat.name,
    legalBalls: stat.legalBalls,
    runsConceded: stat.runsConceded,
    wickets: stat.wickets,
    wides: stat.wides,
    noBalls: stat.noBalls,
    economy: stat.economy,
  };
}

function pickNextBowler(innings) {
  const candidates = innings.bowlingStats.filter(
    (b) => b.legalBalls < 24 && b.playerId !== innings.lastBowlerId
  );
  const pool =
    candidates.length > 0 ? candidates : innings.bowlingStats.filter((b) => b.legalBalls < 24);
  if (pool.length === 0) return innings.bowlingStats[0];

  // Pick the bowler with fewest balls bowled so overs rotate realistically.
  pool.sort((a, b) => a.legalBalls - b.legalBalls);
  return pool[0];
}

function buildDisplayToken({ extrasType, runs, extras, wicket }) {
  if (wicket && extrasType === 'none') return 'W';
  if (extrasType === 'wide') return extras > 1 ? `${extras}Wd` : 'Wd';
  if (extrasType === 'noball') return runs > 0 ? `${runs}Nb` : 'Nb';
  if (extrasType === 'bye') return `${extras}b`;
  if (extrasType === 'legbye') return `${extras}lb`;
  return String(runs);
}

function buildDismissalText(dismissalType, bowlerName) {
  switch (dismissalType) {
    case 'bowled':
      return `b ${bowlerName}`;
    case 'caught':
      return `c field b ${bowlerName}`;
    case 'lbw':
      return `lbw b ${bowlerName}`;
    case 'stumped':
      return `st keeper b ${bowlerName}`;
    case 'run_out':
      return 'run out';
    default:
      return `out b ${bowlerName}`;
  }
}

export async function ensureDemoMatch(matchId = 'demo') {
  const existing = await Match.findOne({ matchId });
  if (existing) return existing;

  const tossWinner = HARBOUR_KINGS;
  const tossLoser = REDWOOD_STRIKERS;
  const inningsDoc = buildInitialInnings({
    matchId,
    cycle: 1,
    number: 1,
    battingTeamObj: tossWinner,
    bowlingTeamObj: tossLoser,
  });

  const opener1 = inningsDoc.battingStats[0];
  const opener2 = inningsDoc.battingStats[1];
  const openingBowler = inningsDoc.bowlingStats[0];

  try {
    await withTransaction(async (session) => {
      const check = await Match.findOne({ matchId }).session(session);
      if (check) return;
      await Match.create(
        [
          {
            matchId,
            title: `${HARBOUR_KINGS.name} vs ${REDWOOD_STRIKERS.name}`,
            format: 'T20',
            venue: DEMO_VENUE,
            teams: { home: HARBOUR_KINGS, away: REDWOOD_STRIKERS },
            status: 'live',
            toss: {
              winner: tossWinner.code,
              decision: 'bat',
              summary: `${tossWinner.code} won toss, chose to bat`,
            },
            battingTeam: tossWinner.code,
            bowlingTeam: tossLoser.code,
            target: null,
            result: null,
            cycle: 1,
            currentInnings: 1,
            score: 0,
            wickets: 0,
            legalBalls: 0,
            runRate: 0,
            currentOver: 1,
            lastStartedOver: 0,
            currentOverBalls: [],
            striker: toActiveBatter(opener1),
            nonStriker: toActiveBatter(opener2),
            bowler: toActiveBowler(openingBowler),
            freeHit: false,
            lastSeq: 0,
            predictionRevision: 0,
            nextCycleAt: null,
          },
        ],
        { session }
      );
      await Innings.create([inningsDoc], { session });
    });
  } catch (err) {
    if (err?.code !== 11000) throw err;
  }

  return Match.findOne({ matchId });
}

export async function startNewCycleInSession(match, session) {
  const nextCycle = match.cycle + 1;
  const homeBatsFirst = nextCycle % 2 === 1;
  const battingTeamObj = homeBatsFirst ? match.teams.home : match.teams.away;
  const bowlingTeamObj = homeBatsFirst ? match.teams.away : match.teams.home;

  const inningsDoc = buildInitialInnings({
    matchId: match.matchId,
    cycle: nextCycle,
    number: 1,
    battingTeamObj,
    bowlingTeamObj,
  });

  await Innings.create([inningsDoc], { session });

  match.cycle = nextCycle;
  match.status = 'live';
  match.toss = {
    winner: battingTeamObj.code,
    decision: 'bat',
    summary: `${battingTeamObj.code} won toss, chose to bat`,
  };
  match.battingTeam = battingTeamObj.code;
  match.bowlingTeam = bowlingTeamObj.code;
  match.target = null;
  match.result = null;
  match.currentInnings = 1;
  match.score = 0;
  match.wickets = 0;
  match.legalBalls = 0;
  match.runRate = 0;
  match.currentOver = 1;
  match.lastStartedOver = 0;
  match.currentOverBalls = [];
  match.striker = toActiveBatter(inningsDoc.battingStats[0]);
  match.nonStriker = toActiveBatter(inningsDoc.battingStats[1]);
  match.bowler = toActiveBowler(inningsDoc.bowlingStats[0]);
  match.freeHit = false;
  match.nextCycleAt = null;
  match.predictionRevision += 1;
  // Intentionally never reset match.lastSeq.
  await match.save({ session });

  return { cycle: nextCycle, scoreboard: formatScoreboard(match.toObject()) };
}

/**
 * Simulates exactly one delivery (or advances a completed demo match to the next
 * cycle once nextCycleAt has elapsed) inside a single MongoDB transaction.
 */
export async function simulateNextBall(
  matchId,
  { lease = null, outcomeOverride = null, cyclePauseMs = 15000, onOverCompleted = null } = {}
) {
  const result = await withTransaction(async (session) => {
    await assertLeaseInSession(lease, session);

    const match = await Match.findOne({ matchId }).session(session);
    if (!match) {
      return { committed: false, reason: 'match_not_found' };
    }

    const now = new Date();
    if (match.status === 'completed') {
      if (match.nextCycleAt && match.nextCycleAt.getTime() <= now.getTime()) {
        const cycled = await startNewCycleInSession(match, session);
        return {
          committed: false,
          cycleStarted: true,
          cycle: cycled.cycle,
          scoreboard: cycled.scoreboard,
        };
      }
      return { committed: false, reason: 'match_completed_waiting' };
    }

    const innings = await Innings.findOne({
      matchId,
      cycle: match.cycle,
      number: match.currentInnings,
    }).session(session);

    if (!innings || innings.status === 'completed') {
      return { committed: false, reason: 'innings_not_active' };
    }

    const over = Math.floor(innings.legalBalls / 6) + 1;
    const isStartOfNewOver = innings.legalBalls % 6 === 0;
    const existingDeliveriesInOver = await Ball.countDocuments({
      matchId,
      cycle: match.cycle,
      innings: match.currentInnings,
      over,
    }).session(session);

    if (match.status === 'innings_break') {
      match.status = 'live';
    }

    let bowlerStat = innings.bowlingStats.find((b) => b.playerId === match.bowler?.id);
    if (
      !bowlerStat ||
      bowlerStat.legalBalls >= 24 ||
      (isStartOfNewOver &&
        existingDeliveriesInOver === 0 &&
        bowlerStat.playerId === innings.lastBowlerId)
    ) {
      bowlerStat = pickNextBowler(innings);
    }

    let strikerStat = innings.battingStats.find(
      (b) => b.playerId === match.striker?.id && !b.isOut
    );
    let nonStrikerStat = innings.battingStats.find(
      (b) => b.playerId === match.nonStriker?.id && !b.isOut
    );
    if (!strikerStat) {
      strikerStat = innings.battingStats.find((b) => !b.isOut);
    }
    if (!nonStrikerStat) {
      nonStrikerStat = innings.battingStats.find(
        (b) => !b.isOut && b.playerId !== strikerStat.playerId
      );
    }

    const freeHitDelivery = Boolean(match.freeHit);
    const rawOutcome = outcomeOverride
      ? { ...outcomeOverride }
      : generateOutcome({ isDeathOvers: over >= 16 });

    let extrasType = rawOutcome.extrasType || 'none';
    let runs = rawOutcome.runs || 0;
    let extras = rawOutcome.extras || 0;
    let wicket = Boolean(rawOutcome.wicket);
    let dismissalType = wicket ? rawOutcome.dismissalType || 'caught' : null;

    // On a no-ball or free hit, only run-outs can dismiss a batter.
    if ((extrasType === 'noball' || freeHitDelivery) && wicket && dismissalType !== 'run_out') {
      wicket = false;
      dismissalType = null;
      runs = 0;
    }
    if (extrasType === 'wide' && wicket && dismissalType !== 'stumped') {
      wicket = false;
      dismissalType = null;
    }

    const legalBall = extrasType !== 'wide' && extrasType !== 'noball';
    const totalRuns = runs + extras;
    const deliveryNumberInOver = existingDeliveriesInOver + 1;
    const ballInOver = legalBall
      ? (innings.legalBalls % 6) + 1
      : Math.min(6, (innings.legalBalls % 6) + 1);

    // Update batter stats
    strikerStat.didBat = true;
    if (extrasType !== 'wide') {
      strikerStat.balls += 1;
    }
    if (extrasType === 'none' || extrasType === 'noball') {
      strikerStat.runs += runs;
      if (runs === 4) strikerStat.fours += 1;
      if (runs === 6) strikerStat.sixes += 1;
    }
    strikerStat.strikeRate = computeStrikeRate(strikerStat.runs, strikerStat.balls);

    // Update bowler stats (byes and leg-byes are NOT charged to the bowler).
    const runsChargedToBowler = extrasType === 'bye' || extrasType === 'legbye' ? 0 : runs + extras;
    bowlerStat.runsConceded += runsChargedToBowler;
    if (legalBall) {
      bowlerStat.legalBalls += 1;
      bowlerStat.overs = formatOverText(bowlerStat.legalBalls);
    }
    if (extrasType === 'wide') bowlerStat.wides += 1;
    if (extrasType === 'noball') bowlerStat.noBalls += 1;
    if (wicket && dismissalType !== 'run_out') {
      bowlerStat.wickets += 1;
    }
    bowlerStat.economy = computeRunRate(bowlerStat.runsConceded, bowlerStat.legalBalls);

    // Update extras and innings totals
    innings.runs += totalRuns;
    if (legalBall) {
      innings.legalBalls += 1;
    }
    if (extras > 0) {
      innings.extras.total += extras;
      if (extrasType === 'wide') innings.extras.wides += extras;
      if (extrasType === 'noball') innings.extras.noBalls += extras;
      if (extrasType === 'bye') innings.extras.byes += extras;
      if (extrasType === 'legbye') innings.extras.legByes += extras;
    }

    const nextSeq = match.lastSeq + 1;
    const displayToken = buildDisplayToken({ extrasType, runs, extras, wicket });
    const scoreAfterOverText = formatOverText(innings.legalBalls);

    let dismissedBatter = null;
    if (wicket) {
      innings.wickets += 1;
      strikerStat.isOut = true;
      strikerStat.dismissalText = buildDismissalText(dismissalType, bowlerStat.name);
      strikerStat.bowlerId = dismissalType === 'run_out' ? null : bowlerStat.playerId;
      dismissedBatter = strikerStat.name;
      innings.fallOfWickets.push({
        wicket: innings.wickets,
        runs: innings.runs,
        overText: scoreAfterOverText,
        batterName: strikerStat.name,
        seq: nextSeq,
      });
    }

    // Update over summary entry for charts, Ask the Match, and maiden tracking.
    let overSummary = innings.overSummaries.find((item) => item.over === over);
    if (!overSummary) {
      overSummary = {
        over,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        extras: 0,
        endScore: innings.runs,
        bowlerId: bowlerStat.playerId,
        bowlerName: bowlerStat.name,
        tokens: [],
      };
      innings.overSummaries.push(overSummary);
      overSummary = innings.overSummaries[innings.overSummaries.length - 1];
    }
    overSummary.runs += totalRuns;
    overSummary.extras += extras;
    overSummary.endScore = innings.runs;
    if (wicket) overSummary.wickets += 1;
    if (legalBall) overSummary.legalBalls += 1;
    overSummary.tokens.push(displayToken);

    const ballPayload = {
      matchId,
      cycle: match.cycle,
      innings: match.currentInnings,
      seq: nextSeq,
      over,
      ballInOver,
      deliveryNumberInOver,
      batter: strikerStat.name,
      batterId: strikerStat.playerId,
      nonStriker: nonStrikerStat?.name || null,
      nonStrikerId: nonStrikerStat?.playerId || null,
      bowler: bowlerStat.name,
      bowlerId: bowlerStat.playerId,
      runs,
      extras,
      extrasType,
      totalRuns,
      bowlerChargedRuns: runsChargedToBowler,
      wicket,
      dismissalType,
      dismissedBatter,
      dismissedBatterId: wicket ? strikerStat.playerId : null,
      fielderName: wicket && dismissalType === 'caught' ? 'field' : null,
      legalBall,
      isPowerplay: over <= 6,
      freeHitDelivery,
      displayToken,
      scoreAfter: {
        runs: innings.runs,
        wickets: innings.wickets,
        legalBalls: innings.legalBalls,
        overText: scoreAfterOverText,
      },
      commentarySource: 'system',
    };
    ballPayload.commentary = buildSystemCommentary(ballPayload);

    const [createdBall] = await Ball.create([ballPayload], { session });

    // Free hit persists on wides/no-balls; resets after a legal delivery.
    if (extrasType === 'noball') {
      match.freeHit = true;
    } else if (legalBall) {
      match.freeHit = false;
    }

    // Bring in next batter if wicket fell and team is not all out.
    if (wicket && innings.wickets < 10 && innings.nextBatterIndex < innings.battingStats.length) {
      const incoming = innings.battingStats[innings.nextBatterIndex];
      innings.nextBatterIndex += 1;
      incoming.didBat = true;
      incoming.dismissalText = 'not out';
      strikerStat = incoming;
    }

    // Strike rotation during the delivery.
    const runningScoreForSwap =
      extrasType === 'wide' ? Math.max(0, extras - 1) : extrasType === 'noball' ? runs : totalRuns;
    if (runningScoreForSwap % 2 === 1 && strikerStat && nonStrikerStat) {
      const temp = strikerStat;
      strikerStat = nonStrikerStat;
      nonStrikerStat = temp;
    }

    // Check over completion (only legal deliveries complete an over).
    const overCompleted = legalBall && innings.legalBalls % 6 === 0;
    if (overCompleted) {
      const priorBowlerRuns = await Ball.aggregate([
        {
          $match: {
            matchId,
            cycle: match.cycle,
            innings: match.currentInnings,
            over,
            extrasType: { $in: ['none', 'wide', 'noball'] },
          },
        },
        { $group: { _id: null, charged: { $sum: '$totalRuns' } } },
      ]).session(session);
      const chargedInOver = priorBowlerRuns[0]?.charged ?? 0;
      if (chargedInOver === 0) {
        bowlerStat.maidens += 1;
      }

      innings.lastBowlerId = bowlerStat.playerId;
      if (strikerStat && nonStrikerStat) {
        const temp = strikerStat;
        strikerStat = nonStrikerStat;
        nonStrikerStat = temp;
      }
      if (innings.legalBalls < 120 && innings.wickets < 10) {
        bowlerStat = pickNextBowler(innings);
      }
    }

    // Check innings / match completion.
    const chaseWon =
      match.currentInnings === 2 && match.target !== null && innings.runs >= match.target;
    const allOut = innings.wickets >= 10;
    const oversFinished = innings.legalBalls >= 120;
    const inningsCompleted = chaseWon || allOut || oversFinished;
    let matchCompleted = false;

    match.lastSeq = nextSeq;
    match.lastStartedOver = Math.max(match.lastStartedOver, over);
    match.predictionRevision += 1;
    match.currentOverBalls =
      existingDeliveriesInOver === 0 ? [displayToken] : [...match.currentOverBalls, displayToken];

    if (inningsCompleted) {
      innings.status = 'completed';
      match.freeHit = false;

      if (match.currentInnings === 1) {
        const target = innings.runs + 1;
        const nextBattingObj = getTeamByCode(match, match.bowlingTeam);
        const nextBowlingObj = getTeamByCode(match, match.battingTeam);
        const secondInningsDoc = buildInitialInnings({
          matchId,
          cycle: match.cycle,
          number: 2,
          battingTeamObj: nextBattingObj,
          bowlingTeamObj: nextBowlingObj,
          target,
        });
        await Innings.create([secondInningsDoc], { session });

        match.target = target;
        match.currentInnings = 2;
        match.battingTeam = nextBattingObj.code;
        match.bowlingTeam = nextBowlingObj.code;
        match.status = 'innings_break';
        match.score = 0;
        match.wickets = 0;
        match.legalBalls = 0;
        match.runRate = 0;
        match.currentOver = 1;
        match.lastStartedOver = 0;
        match.currentOverBalls = [];
        match.striker = toActiveBatter(secondInningsDoc.battingStats[0]);
        match.nonStriker = toActiveBatter(secondInningsDoc.battingStats[1]);
        match.bowler = toActiveBowler(secondInningsDoc.bowlingStats[0]);
      } else {
        matchCompleted = true;
        match.status = 'completed';
        match.score = innings.runs;
        match.wickets = innings.wickets;
        match.legalBalls = innings.legalBalls;
        match.runRate = computeRunRate(innings.runs, innings.legalBalls);
        match.currentOver = Math.min(20, Math.floor(Math.max(0, innings.legalBalls - 1) / 6) + 1);
        match.striker = toActiveBatter(strikerStat);
        match.nonStriker = toActiveBatter(nonStrikerStat);
        match.bowler = toActiveBowler(bowlerStat);

        const battingTeamName = getTeamByCode(match, match.battingTeam).name;
        const bowlingTeamName = getTeamByCode(match, match.bowlingTeam).name;
        if (chaseWon) {
          const wicketsLeft = 10 - innings.wickets;
          match.result = `${battingTeamName} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
        } else if (innings.runs === match.target - 1) {
          match.result = 'Match tied';
        } else {
          const margin = match.target - 1 - innings.runs;
          match.result = `${bowlingTeamName} won by ${margin} run${margin === 1 ? '' : 's'}`;
        }
        match.nextCycleAt = new Date(now.getTime() + cyclePauseMs);
      }
    } else {
      match.status = 'live';
      match.score = innings.runs;
      match.wickets = innings.wickets;
      match.legalBalls = innings.legalBalls;
      match.runRate = computeRunRate(innings.runs, innings.legalBalls);
      match.currentOver = Math.min(20, Math.floor(innings.legalBalls / 6) + 1);
      match.striker = toActiveBatter(strikerStat);
      match.nonStriker = toActiveBatter(nonStrikerStat);
      match.bowler = toActiveBowler(bowlerStat);
    }

    await innings.save({ session });
    await match.save({ session });

    // Keep normalized BattingScorecard and BowlingScorecard collections in sync inside the same transaction.
    await BattingScorecard.findOneAndUpdate(
      {
        matchId,
        cycle: match.cycle,
        innings: createdBall.innings,
        playerId: createdBall.batterId,
      },
      {
        $set: {
          team: innings.battingTeam,
          name: createdBall.batter,
          order: innings.battingStats.find((b) => b.playerId === createdBall.batterId)?.order || 1,
          runs: innings.battingStats.find((b) => b.playerId === createdBall.batterId)?.runs || 0,
          balls: innings.battingStats.find((b) => b.playerId === createdBall.batterId)?.balls || 0,
          fours: innings.battingStats.find((b) => b.playerId === createdBall.batterId)?.fours || 0,
          sixes: innings.battingStats.find((b) => b.playerId === createdBall.batterId)?.sixes || 0,
          strikeRate:
            innings.battingStats.find((b) => b.playerId === createdBall.batterId)?.strikeRate || 0,
          isOut: Boolean(
            innings.battingStats.find((b) => b.playerId === createdBall.batterId)?.isOut
          ),
          dismissalText:
            innings.battingStats.find((b) => b.playerId === createdBall.batterId)?.dismissalText ||
            'not out',
          bowlerId:
            innings.battingStats.find((b) => b.playerId === createdBall.batterId)?.bowlerId || null,
          didBat: true,
        },
      },
      { session, upsert: true }
    );

    await BowlingScorecard.findOneAndUpdate(
      {
        matchId,
        cycle: match.cycle,
        innings: createdBall.innings,
        playerId: bowlerStat.playerId,
      },
      {
        $set: {
          team: innings.bowlingTeam,
          name: bowlerStat.name,
          legalBalls: bowlerStat.legalBalls,
          overs: bowlerStat.overs,
          maidens: bowlerStat.maidens,
          runsConceded: bowlerStat.runsConceded,
          wickets: bowlerStat.wickets,
          economy: bowlerStat.economy,
          wides: bowlerStat.wides,
          noBalls: bowlerStat.noBalls,
        },
      },
      { session, upsert: true }
    );

    return {
      committed: true,
      cycleStarted: false,
      ball: createdBall.toEventPayload(),
      scoreboard: formatScoreboard(match.toObject()),
      overCompleted,
      inningsCompleted,
      matchCompleted,
      completedOverContext:
        overCompleted || inningsCompleted
          ? {
              matchId,
              cycle: createdBall.cycle,
              innings: createdBall.innings,
              over: createdBall.over,
              actualRuns: overSummary.runs,
              voided: !overCompleted && inningsCompleted,
            }
          : null,
    };
  });

  if (result.committed && result.completedOverContext && onOverCompleted) {
    await onOverCompleted(result.completedOverContext);
  }

  return result;
}

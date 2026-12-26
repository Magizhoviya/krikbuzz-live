import { env } from '../../config/env.js';
import { createMicroCache } from '../../utils/microCache.js';
import { Prediction } from '../predictions/prediction.model.js';
import { getMatchOrThrow } from '../matches/match.service.js';

const leaderboardCache = createMicroCache({ defaultTtlMs: Math.max(env.readCacheTtlMs, 3000) });

export function invalidateLeaderboardCache(matchId = null) {
  if (!matchId) {
    leaderboardCache.clear();
    return;
  }
  leaderboardCache.del(matchId);
}

/**
 * Computes leaderboard exclusively from stored scored predictions for the
 * match's current cycle. Caches the base ranking briefly to absorb 100k-fan
 * read bursts; `isCurrentUser` is computed per caller.
 * Tie-break order: points desc -> correct desc -> accuracy desc -> equal rank.
 */
export async function getLeaderboard(matchId, currentUserId = null) {
  let base = leaderboardCache.get(matchId);
  if (!base) {
    const match = await getMatchOrThrow(matchId);

    const rows = await Prediction.aggregate([
      {
        $match: {
          matchId,
          cycle: match.cycle,
          status: 'scored',
        },
      },
      {
        $group: {
          _id: '$userId',
          points: { $sum: '$points' },
          correct: { $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] } },
          total: { $sum: 1 },
        },
      },
      {
        $addFields: {
          accuracy: {
            $cond: [
              { $gt: ['$total', 0] },
              { $round: [{ $multiply: [{ $divide: ['$correct', '$total'] }, 100] }, 1] },
              0,
            ],
          },
        },
      },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'user',
        },
      },
      { $unwind: '$user' },
      {
        $project: {
          _id: 0,
          userId: { $toString: '$_id' },
          name: '$user.name',
          points: 1,
          correct: 1,
          total: 1,
          accuracy: 1,
        },
      },
      {
        $sort: {
          points: -1,
          correct: -1,
          accuracy: -1,
          name: 1,
        },
      },
    ]);

    let lastRank = 0;
    let prev = null;
    const ranked = rows.map((row, index) => {
      const isTie =
        prev &&
        prev.points === row.points &&
        prev.correct === row.correct &&
        prev.accuracy === row.accuracy;
      const rank = isTie ? lastRank : index + 1;
      lastRank = rank;
      prev = row;
      return { rank, ...row };
    });

    base = leaderboardCache.set(matchId, { matchId, cycle: match.cycle, ranked });
  }

  const currentIdStr = currentUserId ? currentUserId.toString() : null;
  const entries = base.ranked.map((row) => ({
    ...row,
    isCurrentUser: Boolean(currentIdStr && row.userId === currentIdStr),
  }));

  return {
    matchId: base.matchId,
    cycle: base.cycle,
    entries,
  };
}

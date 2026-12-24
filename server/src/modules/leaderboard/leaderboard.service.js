import { Prediction } from '../predictions/prediction.model.js';
import { getMatchOrThrow } from '../matches/match.service.js';

/**
 * Computes leaderboard exclusively from stored scored predictions for the
 * match's current cycle.
 * Tie-break order: points desc -> correct desc -> accuracy desc -> equal rank.
 */
export async function getLeaderboard(matchId, currentUserId = null) {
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

  const currentIdStr = currentUserId ? currentUserId.toString() : null;
  let lastRank = 0;
  let prev = null;

  const entries = rows.map((row, index) => {
    const isTie =
      prev &&
      prev.points === row.points &&
      prev.correct === row.correct &&
      prev.accuracy === row.accuracy;
    const rank = isTie ? lastRank : index + 1;
    lastRank = rank;
    prev = row;
    return {
      rank,
      ...row,
      isCurrentUser: Boolean(currentIdStr && row.userId === currentIdStr),
    };
  });

  return {
    matchId,
    cycle: match.cycle,
    entries,
  };
}

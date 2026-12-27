import { env } from '../../config/env.js';
import { createMicroCache } from '../../utils/microCache.js';
import { Prediction } from '../predictions/prediction.model.js';
import { User } from '../users/user.model.js';
import { getAdminModel } from '../admin/admin.model.js';
import { getMatchOrThrow } from '../matches/match.service.js';

const leaderboardCache = createMicroCache({ defaultTtlMs: Math.max(env.readCacheTtlMs, 3000) });

export function invalidateLeaderboardCache(matchId = null) {
  if (!matchId) {
    leaderboardCache.clear();
    return;
  }
  leaderboardCache.delByPrefix(`${matchId}:`);
}

function normalizeScope(scope) {
  return String(scope || '').toLowerCase() === 'all' ? 'all' : 'cycle';
}

/**
 * Resolves account names & roles across both `krikbuzz.users` and the isolated
 * `krikbuzz_admin.admins` database so scored admin predictions are never dropped
 * by a single-collection `$lookup`.
 */
async function resolveAccountsByIds(userIds) {
  if (userIds.length === 0) return new Map();

  const Admin = getAdminModel();
  const [fanDocs, adminDocs] = await Promise.all([
    User.find({ _id: { $in: userIds } })
      .select('name role')
      .lean(),
    Admin.find({ _id: { $in: userIds } })
      .select('name role')
      .lean(),
  ]);

  const map = new Map();
  for (const doc of fanDocs) {
    map.set(doc._id.toString(), { name: doc.name, role: doc.role || 'fan' });
  }
  for (const doc of adminDocs) {
    map.set(doc._id.toString(), { name: doc.name, role: 'admin' });
  }
  return map;
}

/**
 * Computes leaderboard exclusively from stored scored predictions.
 * Supports `scope=cycle` (default, current match cycle) and `scope=all`
 * (cumulative across all cycles). Caches base standings briefly; `isCurrentUser`
 * is stamped per caller.
 * Tie-break order: points desc -> correct desc -> accuracy desc -> name asc (equal rank on stat ties).
 */
export async function getLeaderboard(matchId, currentUserId = null, options = {}) {
  const scope = normalizeScope(options.scope);
  const cacheKey = `${matchId}:${scope}`;

  let base = leaderboardCache.get(cacheKey);
  if (!base) {
    const match = await getMatchOrThrow(matchId);
    const matchFilter =
      scope === 'all'
        ? { matchId, status: 'scored' }
        : { matchId, cycle: match.cycle, status: 'scored' };

    const [rows, allScoredCount] = await Promise.all([
      Prediction.aggregate([
        { $match: matchFilter },
        {
          $group: {
            _id: '$userId',
            points: { $sum: '$points' },
            correct: { $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] } },
            partial: { $sum: { $cond: [{ $eq: ['$points', 3] }, 1, 0] } },
            losses: { $sum: { $cond: [{ $eq: ['$points', 0] }, 1, 0] } },
            total: { $sum: 1 },
            cycles: { $addToSet: '$cycle' },
          },
        },
        {
          $project: {
            _id: 0,
            userObjectId: '$_id',
            userId: { $toString: '$_id' },
            points: 1,
            correct: 1,
            partial: 1,
            losses: 1,
            total: 1,
            matchesPlayed: { $size: '$cycles' },
            accuracy: {
              $cond: [
                { $gt: ['$total', 0] },
                { $round: [{ $multiply: [{ $divide: ['$correct', '$total'] }, 100] }, 1] },
                0,
              ],
            },
            winRate: {
              $cond: [
                { $gt: ['$total', 0] },
                {
                  $round: [
                    {
                      $multiply: [{ $divide: [{ $add: ['$correct', '$partial'] }, '$total'] }, 100],
                    },
                    1,
                  ],
                },
                0,
              ],
            },
          },
        },
      ]),
      scope === 'cycle'
        ? Prediction.countDocuments({ matchId, status: 'scored' })
        : Promise.resolve(0),
    ]);

    const accountMap = await resolveAccountsByIds(rows.map((r) => r.userObjectId));

    const enriched = rows
      .map((row) => {
        const account = accountMap.get(row.userId);
        if (!account) return null;
        return {
          userId: row.userId,
          name: account.name,
          role: account.role,
          points: row.points,
          correct: row.correct,
          partial: row.partial,
          wins: row.correct + row.partial,
          losses: row.losses,
          total: row.total,
          matchesPlayed: row.matchesPlayed,
          accuracy: row.accuracy,
          winRate: row.winRate,
        };
      })
      .filter(Boolean)
      .sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.correct !== a.correct) return b.correct - a.correct;
        if (b.accuracy !== a.accuracy) return b.accuracy - a.accuracy;
        return a.name.localeCompare(b.name);
      });

    let lastRank = 0;
    let prev = null;
    const ranked = enriched.map((row, index) => {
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

    base = leaderboardCache.set(cacheKey, {
      matchId,
      cycle: match.cycle,
      scope,
      hasAllTimeEntries: scope === 'all' ? ranked.length > 0 : allScoredCount > 0,
      ranked,
    });
  }

  const currentIdStr = currentUserId ? currentUserId.toString() : null;
  const entries = base.ranked.map((row) => ({
    ...row,
    isCurrentUser: Boolean(currentIdStr && row.userId === currentIdStr),
  }));

  return {
    matchId: base.matchId,
    cycle: base.cycle,
    scope: base.scope,
    hasAllTimeEntries: base.hasAllTimeEntries,
    entries,
  };
}

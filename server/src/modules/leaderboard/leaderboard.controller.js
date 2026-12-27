import { getLeaderboard } from './leaderboard.service.js';

export async function getLeaderboardController(req, res, next) {
  try {
    const scope = req.query.scope === 'all' ? 'all' : 'cycle';
    const data = await getLeaderboard(req.params.id, req.user?._id || null, { scope });
    return res.json(data);
  } catch (err) {
    return next(err);
  }
}

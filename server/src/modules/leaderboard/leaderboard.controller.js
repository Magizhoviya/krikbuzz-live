import { getLeaderboard } from './leaderboard.service.js';

export async function getLeaderboardController(req, res, next) {
  try {
    const data = await getLeaderboard(req.params.id, req.user?._id || null);
    return res.json(data);
  } catch (err) {
    return next(err);
  }
}

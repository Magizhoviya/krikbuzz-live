import { getBallsSince } from './ball.service.js';

export async function getBallsController(req, res, next) {
  try {
    const rawSince = req.query.since;
    const since = rawSince === undefined ? 0 : Number.parseInt(rawSince, 10);
    const balls = await getBallsSince(req.params.id, Number.isNaN(since) ? 0 : since);
    return res.json({ balls });
  } catch (err) {
    return next(err);
  }
}

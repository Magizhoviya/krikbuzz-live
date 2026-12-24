import { Ball } from './ball.model.js';
import { getMatchOrThrow } from '../matches/match.service.js';

export async function getBallsSince(matchId, since = 0) {
  await getMatchOrThrow(matchId);
  const safeSince = Number.isFinite(since) && since >= 0 ? Math.floor(since) : 0;
  const docs = await Ball.find({ matchId, seq: { $gt: safeSince } })
    .sort({ seq: 1 })
    .exec();
  return docs.map((doc) => doc.toEventPayload());
}

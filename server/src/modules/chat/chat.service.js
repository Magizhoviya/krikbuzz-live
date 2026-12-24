import { ApiError } from '../../middleware/errorHandler.js';
import { BUS_CHANNELS } from '../../config/eventBus.js';
import { getMatchOrThrow } from '../matches/match.service.js';
import { moderateMessage } from '../moderation/moderation.service.js';
import { ChatMessage } from './chat.model.js';

export async function getRecentChat(matchId, limit = 50) {
  await getMatchOrThrow(matchId);
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 50));
  const docs = await ChatMessage.find({ matchId, moderationStatus: 'approved' })
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .exec();

  return docs.reverse().map((doc) => doc.toSafeObject());
}

export async function postChatMessage({ user, matchId, text, eventBus }) {
  await getMatchOrThrow(matchId);

  const verdict = await moderateMessage(text);
  if (verdict.status === 'unavailable') {
    throw new ApiError(503, 'MODERATION_UNAVAILABLE', verdict.reason);
  }
  if (!verdict.allowed) {
    throw new ApiError(422, 'MODERATION_REJECTED', verdict.reason);
  }

  const created = await ChatMessage.create({
    userId: user._id,
    userName: user.name,
    userRole: user.role,
    matchId,
    text: text.trim(),
    moderationStatus: 'approved',
    moderationSource: verdict.source,
  });

  const payload = created.toSafeObject();

  if (eventBus) {
    await eventBus.publish(BUS_CHANNELS.MATCH_EVENTS, {
      type: 'chat_message',
      matchId,
      message: payload,
    });
  }

  return payload;
}

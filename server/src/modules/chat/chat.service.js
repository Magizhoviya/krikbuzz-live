import { ApiError } from '../../middleware/errorHandler.js';
import { BUS_CHANNELS } from '../../config/eventBus.js';
import { getMatchOrThrow } from '../matches/match.service.js';
import { moderateMessage } from '../moderation/moderation.service.js';
import { getEffectiveModeration, User } from '../users/user.model.js';
import { ChatMessage } from './chat.model.js';

export async function getRecentChat(matchId, limit = 50) {
  await getMatchOrThrow(matchId);
  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 50));
  const filter = { matchId, moderationStatus: 'approved', hidden: { $ne: true } };
  const docs = await ChatMessage.find(filter).sort({ createdAt: -1 }).limit(safeLimit).exec();

  return docs.reverse().map((doc) => doc.toSafeObject());
}

function assertCanChat(userDoc) {
  const effective = getEffectiveModeration(userDoc);
  if (effective.status === 'banned') {
    throw new ApiError(403, 'USER_BANNED', `Chat blocked: ${effective.reason}`, {
      moderation: effective,
    });
  }
  if (effective.status === 'muted') {
    const untilText = effective.mutedUntil ? ` until ${effective.mutedUntil}` : '';
    throw new ApiError(403, 'USER_MUTED', `You are muted${untilText}: ${effective.reason}`, {
      moderation: effective,
    });
  }
}

export async function postChatMessage({ user, matchId, text, eventBus }) {
  await getMatchOrThrow(matchId);

  // Check DB restriction before calling AI moderation, and again before storing
  // so a mute/ban applied during an in-flight AI check cannot be bypassed.
  const freshUser = await User.findById(user._id);
  if (!freshUser) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Account no longer exists.');
  }
  assertCanChat(freshUser);

  const verdict = await moderateMessage(text);
  if (verdict.status === 'unavailable') {
    throw new ApiError(503, 'MODERATION_UNAVAILABLE', verdict.reason);
  }
  if (!verdict.allowed) {
    await User.updateOne({ _id: freshUser._id }, { $inc: { blockedMessagesCount: 1 } });
    throw new ApiError(422, 'MODERATION_REJECTED', verdict.reason);
  }

  const latestUser = await User.findById(freshUser._id);
  if (!latestUser) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Account no longer exists.');
  }
  assertCanChat(latestUser);

  const created = await ChatMessage.create({
    userId: freshUser._id,
    userName: freshUser.name,
    userRole: freshUser.role,
    matchId,
    text: text.trim(),
    moderationStatus: 'approved',
    moderationSource: verdict.source,
    hidden: false,
  });

  await User.updateOne({ _id: freshUser._id }, { $set: { lastActiveAt: new Date() } });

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

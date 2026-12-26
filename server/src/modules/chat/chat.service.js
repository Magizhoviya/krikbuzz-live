import { ApiError } from '../../middleware/errorHandler.js';
import { BUS_CHANNELS } from '../../config/eventBus.js';
import { logger } from '../../utils/logger.js';
import { getMatchOrThrow } from '../matches/match.service.js';
import { moderateMessage } from '../moderation/moderation.service.js';
import { getEffectiveModeration, User } from '../users/user.model.js';
import { getAdminModel } from '../admin/admin.model.js';
import { ChatMessage } from './chat.model.js';

function toSafeChatObject(doc) {
  return {
    id: doc._id.toString(),
    userId: doc.userId.toString(),
    userName: doc.userName,
    userRole: doc.userRole,
    matchId: doc.matchId,
    text: doc.text,
    moderationStatus: doc.moderationStatus,
    hidden: Boolean(doc.hidden),
    hiddenAt: doc.hiddenAt || null,
    hiddenReason: doc.hiddenReason || null,
    createdAt: doc.createdAt,
  };
}

/**
 * Fetches approved, visible chat messages ordered oldest -> newest with optional
 * cursor pagination (`before` ISO timestamp). Runs match validation and message
 * lookup in parallel to eliminate an unnecessary Atlas round-trip.
 */
export async function getRecentChat(matchId, optionsOrLimit = 30) {
  const opts =
    typeof optionsOrLimit === 'object' && optionsOrLimit !== null
      ? optionsOrLimit
      : { limit: optionsOrLimit };

  const safeLimit = Math.min(100, Math.max(1, Number.parseInt(opts.limit, 10) || 30));
  const filter = { matchId, moderationStatus: 'approved', hidden: false };

  if (opts.before) {
    const beforeDate = new Date(opts.before);
    if (!Number.isNaN(beforeDate.getTime())) {
      filter.createdAt = { $lt: beforeDate };
    }
  }

  const [, docs] = await Promise.all([
    getMatchOrThrow(matchId),
    ChatMessage.find(filter)
      .select(
        'userId userName userRole matchId text moderationStatus hidden hiddenAt hiddenReason createdAt'
      )
      .sort({ createdAt: -1 })
      .limit(safeLimit + 1)
      .lean()
      .exec(),
  ]);

  const hasMore = docs.length > safeLimit;
  const page = hasMore ? docs.slice(0, safeLimit) : docs;
  const messages = page.reverse().map(toSafeChatObject);
  const nextCursor =
    hasMore && messages.length > 0 ? new Date(messages[0].createdAt).toISOString() : null;

  return { messages, hasMore, nextCursor };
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
  const isSeparateAdmin = user.authScope === 'admin_db';
  // Run match existence check and fresh restriction lookup in parallel.
  const [, freshUser] = await Promise.all([
    getMatchOrThrow(matchId),
    isSeparateAdmin
      ? getAdminModel().findById(user._id).select('name role').lean()
      : User.findById(user._id)
          .select('name role moderationStatus mutedUntil moderationReason')
          .lean(),
  ]);
  if (!freshUser) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Account no longer exists.');
  }
  if (!isSeparateAdmin) {
    assertCanChat(freshUser);
  }

  const verdict = await moderateMessage(text);
  if (verdict.status === 'unavailable') {
    throw new ApiError(503, 'MODERATION_UNAVAILABLE', verdict.reason);
  }
  if (!verdict.allowed) {
    if (!isSeparateAdmin) {
      User.updateOne({ _id: freshUser._id }, { $inc: { blockedMessagesCount: 1 } }).catch((err) =>
        logger.warn('Failed to increment blockedMessagesCount', { err: err.message })
      );
    }
    throw new ApiError(422, 'MODERATION_REJECTED', verdict.reason);
  }

  // Re-check restriction after AI moderation so a mute/ban issued mid-flight still blocks.
  if (!isSeparateAdmin) {
    const latestUser = await User.findById(freshUser._id)
      .select('moderationStatus mutedUntil moderationReason')
      .lean();
    if (!latestUser) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Account no longer exists.');
    }
    assertCanChat(latestUser);
  }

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

  const payload = created.toSafeObject();

  // Publish immediately after persistence; do not block broadcast on activity metadata update.
  if (eventBus) {
    await eventBus.publish(BUS_CHANNELS.MATCH_EVENTS, {
      type: 'chat_message',
      matchId,
      message: payload,
    });
  }

  if (!isSeparateAdmin) {
    User.updateOne({ _id: freshUser._id }, { $set: { lastActiveAt: new Date() } }).catch((err) =>
      logger.warn('Failed to update user lastActiveAt', { err: err.message })
    );
  }

  return payload;
}

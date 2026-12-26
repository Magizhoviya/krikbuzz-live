import { z } from 'zod';
import { ApiError } from '../../middleware/errorHandler.js';
import { BUS_CHANNELS } from '../../config/eventBus.js';
import { getEffectiveModeration, User } from '../users/user.model.js';
import { ChatMessage } from '../chat/chat.model.js';
import { ModerationAction } from './moderationAction.model.js';
import { ChatReport } from './chatReport.model.js';
import { Notification } from '../notifications/notification.model.js';

export const MUTE_DURATIONS = {
  '10m': 10 * 60 * 1000,
  '1h': 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
};

export const reasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Provide a short reason (at least 3 characters).')
    .max(300, 'Reason must be 300 characters or fewer.'),
});

export const muteSchema = reasonSchema.extend({
  duration: z.enum(['10m', '1h', '24h', '7d'], {
    errorMap: () => ({ message: 'Duration must be 10m, 1h, 24h, or 7d.' }),
  }),
});

export const reportSchema = reasonSchema;

export const reportActionSchema = z.object({
  decision: z.enum(['dismiss', 'hide_message', 'warn', 'mute', 'ban']),
  reason: z
    .string()
    .trim()
    .min(3, 'Provide a short reason (at least 3 characters).')
    .max(300, 'Reason must be 300 characters or fewer.'),
  duration: z.enum(['10m', '1h', '24h', '7d']).optional(),
});

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function assertTargetNotSelfOrAdmin(targetUser, adminUser, actionName) {
  if (targetUser._id.toString() === adminUser._id.toString()) {
    throw new ApiError(403, 'CANNOT_MODERATE_SELF', `Admins cannot ${actionName} themselves.`);
  }
  if (targetUser.role === 'admin') {
    throw new ApiError(403, 'CANNOT_MODERATE_ADMIN', `Admins cannot ${actionName} other admins.`);
  }
}

async function publishModerationEvent(eventBus, payload) {
  if (!eventBus) return;
  await eventBus.publish(BUS_CHANNELS.MATCH_EVENTS, payload);
}

export async function warnUser({ userId, admin, reason, eventBus }) {
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found.');
  assertTargetNotSelfOrAdmin(user, admin, 'warn');

  user.warningsCount = (user.warningsCount || 0) + 1;
  await user.save();

  const audit = await ModerationAction.create({
    userId: user._id,
    action: 'warn',
    reason,
    adminId: admin._id,
    adminName: admin.name,
    status: 'applied',
  });

  await Notification.create({
    userId: user._id,
    type: 'warning',
    title: 'Moderator warning',
    message: reason,
    metadata: { actionId: audit._id.toString() },
  });

  await publishModerationEvent(eventBus, {
    type: 'user_moderation_updated',
    scope: 'global',
    matchId: '*',
    userId: user._id.toString(),
    moderation: getEffectiveModeration(user),
    warning: { reason, at: audit.createdAt },
  });

  return { user: user.toSafeObject(), action: audit.toSafeObject() };
}

export async function muteUser({ userId, admin, reason, duration, eventBus }) {
  const ms = MUTE_DURATIONS[duration];
  if (!ms) throw new ApiError(400, 'INVALID_DURATION', 'Duration must be 10m, 1h, 24h, or 7d.');

  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found.');
  assertTargetNotSelfOrAdmin(user, admin, 'mute');

  const expiresAt = new Date(Date.now() + ms);
  user.moderationStatus = 'muted';
  user.mutedUntil = expiresAt;
  user.bannedAt = null;
  user.moderationReason = reason;
  await user.save();

  const audit = await ModerationAction.create({
    userId: user._id,
    action: 'mute',
    reason,
    duration,
    expiresAt,
    adminId: admin._id,
    adminName: admin.name,
    status: 'applied',
  });

  await Notification.create({
    userId: user._id,
    type: 'mute',
    title: `Muted from chat (${duration})`,
    message: `${reason} (until ${expiresAt.toISOString()})`,
    metadata: { actionId: audit._id.toString(), duration, expiresAt },
  });

  const effective = getEffectiveModeration(user);
  await publishModerationEvent(eventBus, {
    type: 'user_moderation_updated',
    scope: 'global',
    matchId: '*',
    userId: user._id.toString(),
    moderation: effective,
  });

  return { user: user.toSafeObject(), action: audit.toSafeObject() };
}

export async function banUser({ userId, admin, reason, eventBus }) {
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found.');
  assertTargetNotSelfOrAdmin(user, admin, 'ban');

  const now = new Date();
  user.moderationStatus = 'banned';
  user.bannedAt = now;
  user.mutedUntil = null;
  user.moderationReason = reason;
  await user.save();

  const audit = await ModerationAction.create({
    userId: user._id,
    action: 'ban',
    reason,
    adminId: admin._id,
    adminName: admin.name,
    status: 'applied',
  });

  await Notification.create({
    userId: user._id,
    type: 'ban',
    title: 'Blocked from fan chat',
    message: reason,
    metadata: { actionId: audit._id.toString() },
  });

  const effective = getEffectiveModeration(user);
  await publishModerationEvent(eventBus, {
    type: 'user_moderation_updated',
    scope: 'global',
    matchId: '*',
    userId: user._id.toString(),
    moderation: effective,
  });

  return { user: user.toSafeObject(), action: audit.toSafeObject() };
}

export async function unbanUser({ userId, admin, reason, eventBus }) {
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found.');
  assertTargetNotSelfOrAdmin(user, admin, 'unban');

  user.moderationStatus = 'active';
  user.mutedUntil = null;
  user.bannedAt = null;
  user.moderationReason = null;
  await user.save();

  const audit = await ModerationAction.create({
    userId: user._id,
    action: 'unban',
    reason,
    adminId: admin._id,
    adminName: admin.name,
    status: 'lifted',
  });

  await Notification.create({
    userId: user._id,
    type: 'unban',
    title: 'Chat access restored',
    message: reason,
    metadata: { actionId: audit._id.toString() },
  });

  await publishModerationEvent(eventBus, {
    type: 'user_moderation_updated',
    scope: 'global',
    matchId: '*',
    userId: user._id.toString(),
    moderation: getEffectiveModeration(user),
  });

  return { user: user.toSafeObject(), action: audit.toSafeObject() };
}

export async function hideMessage({ messageId, admin, reason, eventBus }) {
  const message = await ChatMessage.findById(messageId);
  if (!message) throw new ApiError(404, 'MESSAGE_NOT_FOUND', 'Chat message not found.');

  // Idempotent: do not duplicate audit entries or re-broadcast if already hidden.
  if (message.hidden) {
    return { message: message.toSafeObject(), action: null, alreadyHidden: true };
  }

  const now = new Date();
  message.hidden = true;
  message.hiddenAt = now;
  message.hiddenBy = admin._id;
  message.hiddenReason = reason;
  await message.save();

  const audit = await ModerationAction.create({
    userId: message.userId,
    action: 'hide_message',
    reason,
    adminId: admin._id,
    adminName: admin.name,
    messageId: message._id,
    status: 'applied',
  });

  await publishModerationEvent(eventBus, {
    type: 'chat_message_hidden',
    matchId: message.matchId,
    messageId: message._id.toString(),
    hiddenReason: message.hiddenReason,
  });

  return { message: message.toSafeObject(), action: audit.toSafeObject(), alreadyHidden: false };
}

export async function reportMessage({ messageId, reporter, reason }) {
  const message = await ChatMessage.findById(messageId);
  if (!message || message.hidden) {
    throw new ApiError(404, 'MESSAGE_NOT_FOUND', 'Chat message not found.');
  }
  if (message.userId.toString() === reporter._id.toString()) {
    throw new ApiError(400, 'CANNOT_REPORT_SELF', 'You cannot report your own message.');
  }

  try {
    const report = await ChatReport.create({
      messageId: message._id,
      messageOwnerId: message.userId,
      reporterId: reporter._id,
      reporterName: reporter.name,
      matchId: message.matchId,
      reason,
      status: 'open',
    });
    return { report: report.toSafeObject() };
  } catch (err) {
    if (err?.code === 11000) {
      throw new ApiError(409, 'DUPLICATE_REPORT', 'You already reported this message.');
    }
    throw err;
  }
}

export async function listAdminUsers({ search = '', status = 'all', limit = 100 } = {}) {
  const now = new Date();
  const andClauses = [];
  const trimmed = String(search || '').trim();
  if (trimmed) {
    const safe = escapeRegex(trimmed);
    const or = [
      { name: { $regex: safe, $options: 'i' } },
      { email: { $regex: safe, $options: 'i' } },
    ];
    if (/^[0-9a-fA-F]{24}$/.test(trimmed)) {
      or.push({ _id: trimmed });
    }
    andClauses.push({ $or: or });
  }

  // Push effective status predicate into MongoDB BEFORE limit() so older
  // muted/banned users are never dropped by pagination.
  if (status === 'banned') {
    andClauses.push({ moderationStatus: 'banned' });
  } else if (status === 'muted') {
    andClauses.push({ moderationStatus: 'muted', mutedUntil: { $gt: now } });
  } else if (status === 'active') {
    andClauses.push({
      $or: [
        { moderationStatus: 'active' },
        { moderationStatus: 'muted', mutedUntil: { $lte: now } },
        { moderationStatus: 'muted', mutedUntil: null },
      ],
    });
  }

  const query = andClauses.length > 0 ? { $and: andClauses } : {};
  const safeLimit = Math.min(200, Math.max(1, Number.parseInt(limit, 10) || 100));
  const users = await User.find(query).sort({ createdAt: -1 }).limit(safeLimit).exec();
  const userIds = users.map((u) => u._id);

  const [msgAgg, reportAgg] = await Promise.all([
    ChatMessage.aggregate([
      { $match: { userId: { $in: userIds } } },
      {
        $group: {
          _id: '$userId',
          count: { $sum: 1 },
          hiddenCount: { $sum: { $cond: ['$hidden', 1, 0] } },
          lastMessageAt: { $max: '$createdAt' },
        },
      },
    ]),
    ChatReport.aggregate([
      { $match: { messageOwnerId: { $in: userIds } } },
      {
        $group: {
          _id: '$messageOwnerId',
          reportedCount: { $sum: 1 },
          openReports: { $sum: { $cond: [{ $eq: ['$status', 'open'] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const msgMap = new Map(msgAgg.map((r) => [r._id.toString(), r]));
  const reportMap = new Map(reportAgg.map((r) => [r._id.toString(), r]));

  const results = users.map((u) => {
    const safe = u.toSafeObject();
    const m = msgMap.get(safe.id) || { count: 0, hiddenCount: 0, lastMessageAt: null };
    const rep = reportMap.get(safe.id) || { reportedCount: 0, openReports: 0 };
    return {
      ...safe,
      chatCount: m.count,
      hiddenMessagesCount: m.hiddenCount,
      reportedMessagesCount: rep.reportedCount,
      openReportsCount: rep.openReports,
      lastActivityAt: safe.lastActiveAt || m.lastMessageAt || safe.createdAt,
    };
  });

  return { users: results };
}

export async function getAdminUserDetail(userId) {
  const user = await User.findById(userId);
  if (!user) throw new ApiError(404, 'USER_NOT_FOUND', 'User not found.');

  const [messages, reports, actions] = await Promise.all([
    ChatMessage.find({ userId: user._id }).sort({ createdAt: -1 }).limit(30).exec(),
    ChatReport.find({ messageOwnerId: user._id }).sort({ createdAt: -1 }).limit(30).exec(),
    ModerationAction.find({ userId: user._id }).sort({ createdAt: -1 }).limit(50).exec(),
  ]);

  return {
    user: user.toSafeObject(),
    messages: messages.map((m) => m.toSafeObject()),
    reports: reports.map((r) => r.toSafeObject()),
    actions: actions.map((a) => a.toSafeObject()),
  };
}

export async function listModerationAudit({ limit = 100 } = {}) {
  const safeLimit = Math.min(200, Math.max(1, Number.parseInt(limit, 10) || 100));
  const actions = await ModerationAction.find().sort({ createdAt: -1 }).limit(safeLimit).exec();
  const userIds = [...new Set(actions.map((a) => a.userId.toString()))];
  const users = await User.find({ _id: { $in: userIds } })
    .select('name email')
    .lean();
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  return {
    actions: actions.map((a) => {
      const obj = a.toSafeObject();
      const target = userMap.get(obj.userId);
      return {
        ...obj,
        targetName: target?.name || 'Unknown user',
        targetEmail: target?.email || '',
      };
    }),
  };
}

export async function listReports({ status = 'all', limit = 100 } = {}) {
  const query = status && status !== 'all' ? { status } : {};
  const safeLimit = Math.min(200, Math.max(1, Number.parseInt(limit, 10) || 100));
  const reports = await ChatReport.find(query).sort({ createdAt: -1 }).limit(safeLimit).exec();

  const messageIds = reports.map((r) => r.messageId);
  const messages = await ChatMessage.find({ _id: { $in: messageIds } }).exec();
  const messageMap = new Map(messages.map((m) => [m._id.toString(), m.toSafeObject()]));

  return {
    reports: reports.map((r) => {
      const obj = r.toSafeObject();
      return {
        ...obj,
        message: messageMap.get(obj.messageId) || null,
      };
    }),
  };
}

export async function resolveReport({ reportId, admin, decision, reason, duration, eventBus }) {
  if (decision === 'mute' && !duration) {
    throw new ApiError(400, 'INVALID_DURATION', 'Select a mute duration (10m, 1h, 24h, or 7d).');
  }

  // Atomically claim the open report first so concurrent admins cannot double-apply penalties.
  const report = await ChatReport.findOneAndUpdate(
    { _id: reportId, status: 'open' },
    {
      $set: {
        status: decision === 'dismiss' ? 'dismissed' : 'actioned',
        resolvedBy: admin._id,
        resolutionNote: reason,
        resolvedAt: new Date(),
      },
    },
    { new: true }
  );
  if (!report) {
    const existing = await ChatReport.findById(reportId).lean();
    if (!existing) throw new ApiError(404, 'REPORT_NOT_FOUND', 'Report not found.');
    throw new ApiError(409, 'REPORT_ALREADY_RESOLVED', 'This report has already been resolved.');
  }

  let outcome = null;
  if (decision === 'hide_message') {
    outcome = await hideMessage({
      messageId: report.messageId,
      admin,
      reason,
      eventBus,
    });
  } else if (decision === 'warn') {
    outcome = await warnUser({ userId: report.messageOwnerId, admin, reason, eventBus });
  } else if (decision === 'mute') {
    outcome = await muteUser({
      userId: report.messageOwnerId,
      admin,
      reason,
      duration,
      eventBus,
    });
  } else if (decision === 'ban') {
    outcome = await banUser({ userId: report.messageOwnerId, admin, reason, eventBus });
  }

  const audit = await ModerationAction.create({
    userId: report.messageOwnerId,
    action: decision === 'dismiss' ? 'dismiss_report' : 'action_report',
    reason,
    adminId: admin._id,
    adminName: admin.name,
    messageId: report.messageId,
    reportId: report._id,
    status: 'resolved',
  });

  return {
    report: report.toSafeObject(),
    action: audit.toSafeObject(),
    outcome,
  };
}

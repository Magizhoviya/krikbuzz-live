import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { ApiError } from '../../middleware/errorHandler.js';
import { Notification } from './notification.model.js';

export async function createNotification({ userId, type, title, message, metadata = null }) {
  const doc = await Notification.create({ userId, type, title, message, metadata });
  return doc.toSafeObject();
}

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get('/', async (req, res, next) => {
  try {
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 30));
    const [docs, unreadCount] = await Promise.all([
      Notification.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(limit).exec(),
      Notification.countDocuments({ userId: req.user._id, read: false }),
    ]);
    return res.json({
      notifications: docs.map((d) => d.toSafeObject()),
      unreadCount,
    });
  } catch (err) {
    return next(err);
  }
});

notificationsRouter.patch('/:id/read', async (req, res, next) => {
  try {
    const updated = await Notification.findOneAndUpdate(
      { _id: req.params.id, userId: req.user._id },
      { $set: { read: true, readAt: new Date() } },
      { new: true }
    );
    if (!updated) {
      throw new ApiError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
    }
    return res.json({ notification: updated.toSafeObject() });
  } catch (err) {
    return next(err);
  }
});

notificationsRouter.post('/read-all', async (req, res, next) => {
  try {
    const result = await Notification.updateMany(
      { userId: req.user._id, read: false },
      { $set: { read: true, readAt: new Date() } }
    );
    return res.json({ updated: result.modifiedCount });
  } catch (err) {
    return next(err);
  }
});

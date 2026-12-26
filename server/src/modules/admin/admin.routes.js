import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { createSlidingWindowLimiter } from '../../middleware/rateLimit.js';
import { env } from '../../config/env.js';
import { getAdminOverview, sendSimulatorCommand, setPredictionsOpen } from './admin.service.js';
import { loginAdmin } from './adminAuth.service.js';

const adminLoginSchema = z.object({
  email: z.string().trim().email('Enter a valid admin email.'),
  password: z.string().min(1, 'Password is required.'),
});
const predictionsToggleSchema = z.object({
  matchId: z.string().trim().min(1).max(64).optional(),
  open: z.boolean(),
  reason: z.string().trim().max(200).optional(),
});

const matchIdQuerySchema = z.object({
  matchId: z.string().trim().min(1).max(64).optional(),
});
const matchIdBodySchema = z.object({
  matchId: z.string().trim().min(1).max(64).optional(),
});
const adminUsersQuerySchema = z.object({
  search: z.string().trim().max(80).optional(),
  status: z.enum(['all', 'active', 'muted', 'banned']).optional(),
  limit: z.string().regex(/^\d+$/).optional(),
});
const reportsQuerySchema = z.object({
  status: z.enum(['all', 'open', 'dismissed', 'actioned']).optional(),
  limit: z.string().regex(/^\d+$/).optional(),
});
const auditQuerySchema = z.object({
  limit: z.string().regex(/^\d+$/).optional(),
});
import {
  banUser,
  getAdminUserDetail,
  hideMessage,
  listAdminUsers,
  listModerationAudit,
  listReports,
  muteSchema,
  muteUser,
  reasonSchema,
  reportActionSchema,
  resolveReport,
  unbanUser,
  warnUser,
} from '../moderation/moderation.admin.service.js';

export function createAdminRouter({ getEventBus, getWsGateway, getCommentaryStatus }) {
  const router = Router();
  const adminLoginLimiter = createSlidingWindowLimiter({
    maxRequests: 10,
    windowMs: 60000,
    keyFn: (req) => `admin-login:${req.ip}`,
    message: 'Too many admin sign-in attempts. Wait a minute and try again.',
  });

  // Public admin sign-in backed strictly by the separate krikbuzz_admin database.
  router.post(
    '/auth/login',
    adminLoginLimiter,
    validate(adminLoginSchema),
    async (req, res, next) => {
      try {
        const result = await loginAdmin(req.body);
        return res.status(200).json(result);
      } catch (err) {
        return next(err);
      }
    }
  );

  router.use(requireAuth, requireRole('admin'));

  router.get('/overview', validate(matchIdQuerySchema, 'query'), async (req, res, next) => {
    try {
      const overview = await getAdminOverview({
        eventBus: getEventBus(),
        wsGateway: getWsGateway(),
        matchId: req.validatedQuery?.matchId || env.demoMatchId,
        commentaryStatus: getCommentaryStatus?.() || null,
      });
      return res.json(overview);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/simulator/start', validate(matchIdBodySchema), async (req, res, next) => {
    try {
      const matchId = req.body?.matchId || env.demoMatchId;
      const result = await sendSimulatorCommand(getEventBus(), 'start', matchId);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/simulator/stop', validate(matchIdBodySchema), async (req, res, next) => {
    try {
      const matchId = req.body?.matchId || env.demoMatchId;
      const result = await sendSimulatorCommand(getEventBus(), 'stop', matchId);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/predictions/status', validate(predictionsToggleSchema), async (req, res, next) => {
    try {
      const matchId = req.body?.matchId || env.demoMatchId;
      const result = await setPredictionsOpen({
        matchId,
        open: req.body.open,
        reason: req.body.reason,
        eventBus: getEventBus(),
      });
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post(
    '/predictions/status',
    validate(predictionsToggleSchema),
    async (req, res, next) => {
      try {
        const matchId = req.body?.matchId || env.demoMatchId;
        const result = await setPredictionsOpen({
          matchId,
          open: req.body.open,
          reason: req.body.reason,
          eventBus: getEventBus(),
        });
        return res.json(result);
      } catch (err) {
        return next(err);
      }
    }
  );

  // User moderation & directory
  router.get('/users', validate(adminUsersQuerySchema, 'query'), async (req, res, next) => {
    try {
      const q = req.validatedQuery || {};
      const data = await listAdminUsers({
        search: q.search,
        status: q.status,
        limit: q.limit,
      });
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/users/:userId', async (req, res, next) => {
    try {
      const data = await getAdminUserDetail(req.params.userId);
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/users/:userId/warn', validate(reasonSchema), async (req, res, next) => {
    try {
      const data = await warnUser({
        userId: req.params.userId,
        admin: req.user,
        reason: req.body.reason,
        eventBus: getEventBus(),
      });
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/users/:userId/mute', validate(muteSchema), async (req, res, next) => {
    try {
      const data = await muteUser({
        userId: req.params.userId,
        admin: req.user,
        reason: req.body.reason,
        duration: req.body.duration,
        eventBus: getEventBus(),
      });
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/users/:userId/ban', validate(reasonSchema), async (req, res, next) => {
    try {
      const data = await banUser({
        userId: req.params.userId,
        admin: req.user,
        reason: req.body.reason,
        eventBus: getEventBus(),
      });
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/users/:userId/unban', validate(reasonSchema), async (req, res, next) => {
    try {
      const data = await unbanUser({
        userId: req.params.userId,
        admin: req.user,
        reason: req.body.reason,
        eventBus: getEventBus(),
      });
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/moderation', validate(auditQuerySchema, 'query'), async (req, res, next) => {
    try {
      const data = await listModerationAudit({ limit: req.validatedQuery?.limit });
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });

  router.get('/reports', validate(reportsQuerySchema, 'query'), async (req, res, next) => {
    try {
      const q = req.validatedQuery || {};
      const data = await listReports({ status: q.status, limit: q.limit });
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/reports/:reportId/action', validate(reportActionSchema), async (req, res, next) => {
    try {
      const data = await resolveReport({
        reportId: req.params.reportId,
        admin: req.user,
        decision: req.body.decision,
        reason: req.body.reason,
        duration: req.body.duration,
        eventBus: getEventBus(),
      });
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/messages/:messageId/hide', validate(reasonSchema), async (req, res, next) => {
    try {
      const data = await hideMessage({
        messageId: req.params.messageId,
        admin: req.user,
        reason: req.body.reason,
        eventBus: getEventBus(),
      });
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

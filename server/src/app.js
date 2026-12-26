import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env, getAllowedOrigins } from './config/env.js';
import { getDbHealth } from './config/db.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { requireAuth } from './middleware/auth.js';
import { validate } from './middleware/validate.js';
import { createSlidingWindowLimiter } from './middleware/rateLimit.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { createMatchesRouter } from './modules/matches/match.routes.js';
import { createAdminRouter } from './modules/admin/admin.routes.js';
import { notificationsRouter } from './modules/notifications/notification.routes.js';
import { reportMessage, reportSchema } from './modules/moderation/moderation.admin.service.js';
import { createCricketProvider } from './modules/realMatches/cricketProvider.service.js';

export function createApp({
  eventBus = null,
  getWsGateway = () => null,
  getCommentaryStatus = () => null,
  chatLimiter = null,
  askLimiter = null,
  cricketProvider = null,
  mountExtraRoutes = null,
} = {}) {
  const app = express();
  const getEventBus = () => eventBus;
  const realProvider = cricketProvider || createCricketProvider();

  if (env.nodeEnv === 'production') {
    // Render/reverse proxies forward real client IPs via X-Forwarded-For for rate limits.
    app.set('trust proxy', 1);
  }

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        const normalized = origin.trim().replace(/\/+$/, '');
        const allowed = getAllowedOrigins();
        if (allowed.includes(normalized)) {
          return callback(null, true);
        }
        if (env.nodeEnv !== 'production') {
          try {
            const host = new URL(normalized).hostname;
            if (host === 'localhost' || host === '127.0.0.1') {
              return callback(null, true);
            }
          } catch {
            // Fall through to reject malformed origins.
          }
        }
        return callback(null, false);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '64kb' }));

  app.get('/', (_req, res) => {
    res.json({
      name: 'Krikbuzz Live API',
      status: 'ok',
      health: '/api/health',
      dbHealth: '/api/health/db',
      matches: '/api/matches',
      websocket: '/ws',
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/health/db', (_req, res) => {
    const db = getDbHealth();
    res.status(db.connected ? 200 : 503).json({ status: db.connected ? 'ok' : 'degraded', db });
  });

  const realMatchesLimiter = createSlidingWindowLimiter({
    maxRequests: 30,
    windowMs: 60000,
    keyFn: (req) => `real:${req.ip}`,
    message: 'Too many real match requests. Try again shortly.',
  });
  const reportLimiter = createSlidingWindowLimiter({
    maxRequests: 10,
    windowMs: 60000,
    keyFn: (req) => `report:${req.user?._id?.toString() || req.ip}`,
    message: 'Too many reports submitted. Wait a moment before reporting again.',
  });

  app.use('/api/auth', authRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/matches', createMatchesRouter({ getEventBus, chatLimiter, askLimiter }));
  app.get('/api/real-matches', realMatchesLimiter, async (_req, res, next) => {
    try {
      const data = await realProvider.getCurrentMatches();
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });
  app.get('/api/real-matches/:id/scorecard', realMatchesLimiter, async (req, res, next) => {
    try {
      const data = await realProvider.getMatchScorecard(req.params.id);
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  });
  app.post(
    '/api/messages/:messageId/report',
    requireAuth,
    reportLimiter,
    validate(reportSchema),
    async (req, res, next) => {
      try {
        const data = await reportMessage({
          messageId: req.params.messageId,
          reporter: req.user,
          reason: req.body.reason,
        });
        return res.status(201).json(data);
      } catch (err) {
        return next(err);
      }
    }
  );
  app.use('/api/admin', createAdminRouter({ getEventBus, getWsGateway, getCommentaryStatus }));

  if (mountExtraRoutes) {
    mountExtraRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

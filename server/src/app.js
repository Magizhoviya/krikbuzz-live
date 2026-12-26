import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { createMatchesRouter } from './modules/matches/match.routes.js';
import { createAdminRouter } from './modules/admin/admin.routes.js';

export function createApp({
  eventBus = null,
  getWsGateway = () => null,
  getCommentaryStatus = () => null,
  chatLimiter = null,
  askLimiter = null,
  mountExtraRoutes = null,
} = {}) {
  const app = express();
  const getEventBus = () => eventBus;

  app.use(helmet());
  app.use(
    cors({
      origin: env.clientOrigin.split(',').map((item) => item.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/matches', createMatchesRouter({ getEventBus, chatLimiter, askLimiter }));
  app.use('/api/admin', createAdminRouter({ getEventBus, getWsGateway, getCommentaryStatus }));

  if (mountExtraRoutes) {
    mountExtraRoutes(app);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

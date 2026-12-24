import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { env } from '../../config/env.js';
import { getAdminOverview, sendSimulatorCommand } from './admin.service.js';

export function createAdminRouter({ getEventBus, getWsGateway, getCommentaryStatus }) {
  const router = Router();
  router.use(requireAuth, requireRole('admin'));

  router.get('/overview', async (req, res, next) => {
    try {
      const overview = await getAdminOverview({
        eventBus: getEventBus(),
        wsGateway: getWsGateway(),
        matchId: req.query.matchId || env.demoMatchId,
        commentaryStatus: getCommentaryStatus?.() || null,
      });
      return res.json(overview);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/simulator/start', async (req, res, next) => {
    try {
      const matchId = req.body?.matchId || env.demoMatchId;
      const result = await sendSimulatorCommand(getEventBus(), 'start', matchId);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  router.post('/simulator/stop', async (req, res, next) => {
    try {
      const matchId = req.body?.matchId || env.demoMatchId;
      const result = await sendSimulatorCommand(getEventBus(), 'stop', matchId);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

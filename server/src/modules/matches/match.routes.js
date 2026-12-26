import { Router } from 'express';
import { optionalAuth, requireAuth, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { createSlidingWindowLimiter } from '../../middleware/rateLimit.js';
import {
  getMatchController,
  getScorecardController,
  listMatchesController,
} from './match.controller.js';
import { getBallsController } from '../balls/ball.controller.js';
import {
  createPredictionController,
  getMyPredictionsController,
} from '../predictions/prediction.controller.js';
import { createPredictionSchema } from '../predictions/prediction.schemas.js';
import { getLeaderboardController } from '../leaderboard/leaderboard.controller.js';
import { createPostChatController, getChatController } from '../chat/chat.controller.js';
import { createChatSchema } from '../chat/chat.schemas.js';
import {
  askController,
  askSchema,
  getSuggestedQuestionsController,
} from '../ask/ask.controller.js';
import { sendSimulatorCommand } from '../admin/admin.service.js';

export function createMatchesRouter({ getEventBus, chatLimiter = null, askLimiter = null }) {
  const router = Router();
  const limiter =
    chatLimiter ||
    createSlidingWindowLimiter({
      maxRequests: 5,
      windowMs: 10000,
      keyFn: (req) => `${req.params.id}:${req.user?._id?.toString() || req.ip}`,
      message: 'Rate limit reached: max 5 messages per 10 seconds.',
    });
  const askRateLimiter =
    askLimiter ||
    createSlidingWindowLimiter({
      maxRequests: 15,
      windowMs: 60000,
      keyFn: (req) => `ask:${req.user?._id?.toString() || req.ip}`,
      message: 'Too many Ask requests. Wait a moment before asking again.',
    });

  router.get('/', listMatchesController);
  router.get('/:id', getMatchController);
  router.get('/:id/scorecard', getScorecardController);
  router.get('/:id/balls', getBallsController);
  router.get('/:id/leaderboard', optionalAuth, getLeaderboardController);

  router.post(
    '/:id/predictions',
    requireAuth,
    validate(createPredictionSchema),
    createPredictionController
  );
  router.get('/:id/predictions/me', requireAuth, getMyPredictionsController);

  router.get('/:id/chat', getChatController);
  router.post(
    '/:id/chat',
    requireAuth,
    limiter,
    validate(createChatSchema),
    createPostChatController(getEventBus)
  );

  router.get('/:id/ask/suggestions', getSuggestedQuestionsController);
  router.post('/:id/ask', optionalAuth, askRateLimiter, validate(askSchema), askController);

  router.post('/:id/simulate', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      const result = await sendSimulatorCommand(getEventBus(), 'simulate', req.params.id);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

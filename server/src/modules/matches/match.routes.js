import { Router } from 'express';
import {
  getMatchController,
  getScorecardController,
  listMatchesController,
} from './match.controller.js';
import { getBallsController } from '../balls/ball.controller.js';

export const matchesRouter = Router();

matchesRouter.get('/', listMatchesController);
matchesRouter.get('/:id', getMatchController);
matchesRouter.get('/:id/scorecard', getScorecardController);
matchesRouter.get('/:id/balls', getBallsController);

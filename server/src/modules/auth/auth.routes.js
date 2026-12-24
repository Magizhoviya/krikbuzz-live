import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/auth.js';
import { loginSchema, signupSchema } from './auth.schemas.js';
import { loginController, meController, signupController } from './auth.controller.js';

export const authRouter = Router();

authRouter.post('/signup', validate(signupSchema), signupController);
authRouter.post('/login', validate(loginSchema), loginController);
authRouter.get('/me', requireAuth, meController);

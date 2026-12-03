import { Router } from 'express';
import { requireAuth } from '../../middlewares/auth';
import { csrfProtection } from '../../middlewares/csrf';
import * as controller from './telegram.controller';

export const telegramRouter = Router();

// Telegram llama a este endpoint sin sesión; se protege con el secret del webhook.
telegramRouter.post('/webhook', controller.webhook);

telegramRouter.use(requireAuth);
telegramRouter.get('/status', controller.status);
telegramRouter.post('/unlink', csrfProtection, controller.unlink);
telegramRouter.post('/test', csrfProtection, controller.test);

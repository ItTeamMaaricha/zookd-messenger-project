import { Router } from 'express';
import { callsController } from './calls.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { callInitiateSchema } from '@messenger/shared';

const router = Router();

router.use(requireAuth);

router.post('/', validateRequest(callInitiateSchema), (req, res, next) => {
  callsController.initiate(req, res, next);
});

router.patch('/:id/state', (req, res, next) => {
  callsController.updateState(req, res, next);
});

router.get('/history', (req, res, next) => {
  callsController.getHistory(req, res, next);
});

export const callRoutes = router;


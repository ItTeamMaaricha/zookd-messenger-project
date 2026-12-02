import { Router } from 'express';
import { callsController } from './calls.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { callInitiateSchema, escalateCallSchema, inviteToCallSchema } from '@messenger/shared';

const router = Router();

router.use(requireAuth);

router.get('/ice-servers', (req, res) => {
  callsController.getIceServers(req, res);
});

router.post('/', validateRequest(callInitiateSchema), (req, res, next) => {
  callsController.initiate(req, res, next);
});

router.post('/group', (req, res) => {
  callsController.initiateGroup(req, res);
});

router.post('/:id/escalate', validateRequest(escalateCallSchema), (req, res) => {
  callsController.escalate(req, res);
});

router.post('/:id/invite', validateRequest(inviteToCallSchema), (req, res) => {
  callsController.invite(req, res);
});

router.post('/:id/token', (req, res) => {
  callsController.getToken(req, res);
});

router.patch('/:id/state', (req, res, next) => {
  callsController.updateState(req, res, next);
});

router.get('/history', (req, res, next) => {
  callsController.getHistory(req, res, next);
});

export const callRoutes = router;

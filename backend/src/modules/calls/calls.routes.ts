import { Router } from 'express';
import { callsController } from './calls.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import {
  callGroupInitiateSchema,
  callInitiateSchema,
  callKeyPublishSchema,
  callSettingsUpdateSchema,
  callTokenRequestSchema,
  escalateCallSchema,
  inviteToCallSchema,
} from '@messenger/shared';

const router = Router();

router.use(requireAuth);

router.get('/ice-servers', (req, res) => {
  callsController.getIceServers(req, res);
});

router.get('/settings', (req, res) => {
  callsController.getSettings(req, res);
});

router.patch('/settings', validateRequest(callSettingsUpdateSchema), (req, res) => {
  callsController.updateSettings(req, res);
});

router.post('/translate', (req, res) => {
  callsController.translateSubtitle(req, res);
});

router.get('/history', (req, res, next) => {
  callsController.getHistory(req, res, next);
});

router.get('/active', (req, res) => {
  callsController.getActive(req, res);
});

router.post('/', validateRequest(callInitiateSchema), (req, res, next) => {
  callsController.initiate(req, res, next);
});

router.post('/group', validateRequest(callGroupInitiateSchema), (req, res) => {
  callsController.initiateGroup(req, res);
});

router.post('/:id/upgrade-video', (req, res) => {
  callsController.upgradeVideo(req, res);
});

router.get('/:id', (req, res) => {
  callsController.getById(req, res);
});

router.post('/:id/accept', (req, res) => {
  callsController.accept(req, res);
});

router.post('/:id/reject', (req, res) => {
  callsController.reject(req, res);
});

router.post('/:id/cancel', (req, res) => {
  callsController.cancel(req, res);
});

router.post('/:id/end', (req, res) => {
  callsController.end(req, res);
});

router.post('/:id/escalate', validateRequest(escalateCallSchema), (req, res) => {
  callsController.escalate(req, res);
});

router.post('/:id/invite', validateRequest(inviteToCallSchema), (req, res) => {
  callsController.invite(req, res);
});

router.post('/:id/participants/:userId/remove', (req, res) => {
  callsController.removeParticipant(req, res);
});

router.post('/:id/token', validateRequest(callTokenRequestSchema), (req, res) => {
  callsController.getToken(req, res);
});

router.post('/:id/join-token', validateRequest(callTokenRequestSchema), (req, res) => {
  callsController.getToken(req, res);
});

router.post('/:id/keys', validateRequest(callKeyPublishSchema), (req, res) => {
  callsController.publishKeys(req, res);
});

router.get('/:id/keys', (req, res) => {
  callsController.getKeys(req, res);
});

router.patch('/:id/state', (req, res, next) => {
  callsController.updateState(req, res, next);
});

router.post('/:id/respond', (req, res) => {
  callsController.respond(req, res);
});

router.post('/:id/invitation/respond', (req, res) => {
  callsController.respondToGroupInvitation(req, res);
});

export const callRoutes = router;

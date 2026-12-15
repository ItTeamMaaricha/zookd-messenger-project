import { Router } from 'express';
import { messagesController } from './messages.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { sendMessageSchema, editMessageSchema, toggleReactionSchema, syncEnvelopesSchema } from '@messenger/shared';

const router = Router();

router.use(requireAuth);

router.post('/sync-envelopes', validateRequest(syncEnvelopesSchema), (req, res) => {
  messagesController.syncEnvelopes(req, res);
});

router.get('/:conversationId', (req, res, next) => {
  messagesController.getMessages(req, res, next);
});

router.post('/', validateRequest(sendMessageSchema), (req, res, next) => {
  messagesController.sendMessage(req, res, next);
});

router.patch('/:id', validateRequest(editMessageSchema), (req, res, next) => {
  messagesController.editMessage(req, res, next);
});

router.delete('/:id', (req, res, next) => {
  messagesController.deleteMessage(req, res, next);
});

router.post('/:id/reactions', validateRequest(toggleReactionSchema), (req, res) => {
  messagesController.toggleReaction(req, res);
});

router.post('/:id/pin', (req, res) => {
  messagesController.pinMessage(req, res);
});

router.post('/:id/star', (req, res) => {
  messagesController.starMessage(req, res);
});

export const messageRoutes = router;


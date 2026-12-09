import { Router } from 'express';
import { conversationsController } from './conversations.controller.js';
import { messagesController } from '../messages/messages.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { createConversationSchema } from '@messenger/shared';

const router = Router();

router.use(requireAuth);

router.get('/', (req, res, next) => {
  conversationsController.getConversations(req, res, next);
});

router.post('/private', validateRequest(createConversationSchema), (req, res, next) => {
  conversationsController.createPrivateConversation(req, res, next);
});

router.get('/:conversationId/messages', (req, res, next) => {
  messagesController.getMessages(req, res, next);
});

router.get('/:id', (req, res, next) => {
  conversationsController.getConversation(req, res, next);
});

router.patch('/:id/preferences', (req, res) => {
  conversationsController.updatePreferences(req, res);
});

router.delete('/:id/permanent', (req, res) => {
  conversationsController.deleteConversationPermanently(req, res);
});

export const conversationRoutes = router;


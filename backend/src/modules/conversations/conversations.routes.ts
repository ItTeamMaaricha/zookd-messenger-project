import { Router } from 'express';
import { conversationsController } from './conversations.controller.js';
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

router.get('/:id', (req, res, next) => {
  conversationsController.getConversation(req, res, next);
});

export const conversationRoutes = router;


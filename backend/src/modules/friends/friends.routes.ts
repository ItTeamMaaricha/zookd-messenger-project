import { Router } from 'express';
import { friendsController } from './friends.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { friendRequestSchema } from '@messenger/shared';

const router = Router();

router.use(requireAuth);

router.get('/', (req, res, next) => {
  friendsController.getFriends(req, res, next);
});

router.post('/requests', validateRequest(friendRequestSchema), (req, res, next) => {
  friendsController.sendFriendRequest(req, res, next);
});

router.get('/requests/incoming', (req, res, next) => {
  friendsController.getIncomingRequests(req, res, next);
});

router.get('/requests/outgoing', (req, res, next) => {
  friendsController.getOutgoingRequests(req, res, next);
});

router.post('/requests/:id/accept', (req, res, next) => {
  friendsController.acceptFriendRequest(req, res, next);
});

router.post('/requests/:id/reject', (req, res, next) => {
  friendsController.rejectFriendRequest(req, res, next);
});

router.delete('/requests/:id', (req, res, next) => {
  friendsController.cancelFriendRequest(req, res, next);
});

router.delete('/:id', (req, res, next) => {
  friendsController.removeFriend(req, res, next);
});

router.post('/blocks/:userId', (req, res, next) => {
  friendsController.blockUser(req, res, next);
});

router.delete('/blocks/:userId', (req, res, next) => {
  friendsController.unblockUser(req, res, next);
});

export const friendRoutes = router;


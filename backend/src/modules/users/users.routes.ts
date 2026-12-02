import { Router } from 'express';
import { usersController } from './users.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import {
  updateProfileSchema,
  updateAppearanceSchema,
  registerPushTokenSchema,
} from '@messenger/shared';

const router = Router();

router.use(requireAuth);

router.get('/me', (req, res, next) => {
  usersController.getMe(req, res, next);
});

router.patch('/me/profile', validateRequest(updateProfileSchema.partial()), (req, res, next) => {
  usersController.updateProfile(req, res, next);
});

router.patch('/me/appearance', validateRequest(updateAppearanceSchema), (req, res) => {
  usersController.updateAppearance(req, res);
});

router.post('/me/push-token', validateRequest(registerPushTokenSchema), (req, res) => {
  usersController.registerPushToken(req, res);
});

router.get('/search', (req, res, next) => {
  usersController.searchUsers(req, res, next);
});

export const userRoutes = router;


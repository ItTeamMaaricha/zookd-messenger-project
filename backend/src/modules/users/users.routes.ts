import multer from 'multer';
import { Router } from 'express';
import { usersController } from './users.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import {
  updateProfileSchema,
  updateAppearanceSchema,
  registerPushTokenSchema,
} from '@messenger/shared';

const avatarUpload = multer({
  limits: { fileSize: 10 * 1024 * 1024 },
});

const router = Router();

router.use(requireAuth);

router.get('/me', (req, res, next) => {
  usersController.getMe(req, res, next);
});

router.get('/username-available', (req, res) => {
  usersController.checkUsernameAvailability(req, res);
});

router.patch('/me/profile', validateRequest(updateProfileSchema.partial()), (req, res, next) => {
  usersController.updateProfile(req, res, next);
});

router.post('/me/avatar', avatarUpload.single('file'), (req, res) => {
  usersController.uploadAvatar(req, res);
});

router.delete('/me/avatar', (req, res) => {
  usersController.removeAvatar(req, res);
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

router.get('/:id/profile', (req, res) => {
  usersController.getUserProfile(req, res);
});

export const userRoutes = router;


import { Router } from 'express';
import { notificationsController } from './notifications.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import {
  registerPushTokenSchema,
  updateNotificationPreferencesSchema,
} from '@messenger/shared';

const router = Router();

router.use(requireAuth);

router.get('/', (req, res) => notificationsController.list(req, res));
router.post('/read-all', (req, res) => notificationsController.markAllRead(req, res));
router.delete('/', (req, res) => notificationsController.clearAll(req, res));

router.get('/preferences', (req, res) => notificationsController.getPreferences(req, res));
router.patch(
  '/preferences',
  validateRequest(updateNotificationPreferencesSchema),
  (req, res) => notificationsController.updatePreferences(req, res)
);

router.post('/tokens', validateRequest(registerPushTokenSchema), (req, res) =>
  notificationsController.registerToken(req, res)
);
router.delete('/tokens', (req, res) => notificationsController.unregisterToken(req, res));

router.patch('/:id/read', (req, res) => notificationsController.markRead(req, res));
router.post('/:id/ack', (req, res) => notificationsController.ackDelivery(req, res));
router.delete('/:id', (req, res) => notificationsController.deleteOne(req, res));

export const notificationRoutes = router;

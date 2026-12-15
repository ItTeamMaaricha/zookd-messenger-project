import { Router } from 'express';
import { devicesController } from './devices.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { registerDeviceSchema, replenishPreKeysSchema, upsertKeyBackupSchema } from '@messenger/shared';

const router = Router();
router.use(requireAuth);

router.get('/key-backup', (req, res) => devicesController.getKeyBackup(req, res));
router.post('/key-backup', validateRequest(upsertKeyBackupSchema), (req, res) =>
  devicesController.upsertKeyBackup(req, res)
);
router.get('/', (req, res) => devicesController.getMyDevices(req, res));
router.post('/register', validateRequest(registerDeviceSchema), (req, res) =>
  devicesController.registerDevice(req, res)
);
router.post('/:deviceId/prekeys', validateRequest(replenishPreKeysSchema), (req, res) =>
  devicesController.replenishPreKeys(req, res)
);
router.delete('/:deviceId', (req, res) => devicesController.revokeDevice(req, res));
router.get('/user/:userId/bundles', (req, res) => devicesController.getUserBundles(req, res));
router.get('/conversation/:conversationId/bundles', (req, res) =>
  devicesController.getConversationBundles(req, res)
);

export const deviceRoutes = router;

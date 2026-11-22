import { Router } from 'express';
import { accountDeletionController } from './account-deletion.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { deleteAccountConfirmSchema } from '@messenger/shared';

const router = Router();

router.use(requireAuth);

router.post('/request', (req, res, next) => {
  accountDeletionController.requestOtp(req, res, next);
});

router.post('/confirm', validateRequest(deleteAccountConfirmSchema), (req, res, next) => {
  accountDeletionController.confirmDeletion(req, res, next);
});

router.get('/status/:jobId', (req, res, next) => {
  accountDeletionController.getStatus(req, res, next);
});

export const accountDeletionRoutes = router;


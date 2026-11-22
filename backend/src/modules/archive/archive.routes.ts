import { Router } from 'express';
import { archiveController } from './archive.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';

const router = Router();

router.use(requireAuth);

router.get('/', (req, res, next) => {
  archiveController.getArchived(req, res, next);
});

router.post('/:id', (req, res, next) => {
  archiveController.archive(req, res, next);
});

router.delete('/:id', (req, res, next) => {
  archiveController.unarchive(req, res, next);
});

export const archiveRoutes = router;


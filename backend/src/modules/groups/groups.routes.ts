import { Router } from 'express';
import { groupsController } from './groups.controller.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { createGroupSchema, addGroupMemberSchema } from '@messenger/shared';

const router = Router();

router.use(requireAuth);

router.post('/', validateRequest(createGroupSchema), (req, res, next) => {
  groupsController.createGroup(req, res, next);
});

router.post('/:id/members', validateRequest(addGroupMemberSchema), (req, res, next) => {
  groupsController.addMember(req, res, next);
});

router.delete('/:id/members/:memberId', (req, res, next) => {
  groupsController.removeMember(req, res, next);
});

router.post('/:id/leave', (req, res, next) => {
  groupsController.leaveGroup(req, res, next);
});

export const groupRoutes = router;


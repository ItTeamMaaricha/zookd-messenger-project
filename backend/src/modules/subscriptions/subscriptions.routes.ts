import { Router, Request, Response } from 'express';
import { prisma } from '../../database/prisma.js';
import { requireAuth, invalidateAuthUserCache } from '../../middleware/auth.middleware.js';
import { SubscriptionStatus } from '@messenger/shared';
import { logBufferService } from '../../services/log-buffer.service.js';

const router = Router();
router.use(requireAuth);

router.get('/me', async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        phoneNumber: true,
        subscriptionStatus: true,
        subscriptionPlan: true,
        subscriptionRequestedAt: true,
        subscriptionActivatedAt: true,
        subscriptionExpiresAt: true,
        subscriptionDisabledReason: true,
      },
    });

    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    let status = user.subscriptionStatus;
    if (
      status === SubscriptionStatus.ACTIVE &&
      user.subscriptionExpiresAt &&
      user.subscriptionExpiresAt <= new Date()
    ) {
      status = SubscriptionStatus.EXPIRED;
      await prisma.user.update({
        where: { id: user.id },
        data: { subscriptionStatus: SubscriptionStatus.EXPIRED },
      });
      invalidateAuthUserCache(user.id);
    }

    res.status(200).json({
      success: true,
      data: {
        ...user,
        subscriptionStatus: status,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, message: err.message });
  }
});

router.post('/request', async (req: Request, res: Response): Promise<void> => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
      select: {
        id: true,
        phoneNumber: true,
        subscriptionStatus: true,
        subscriptionExpiresAt: true,
      },
    });

    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    if (
      user.subscriptionStatus === SubscriptionStatus.ACTIVE &&
      (!user.subscriptionExpiresAt || user.subscriptionExpiresAt > new Date())
    ) {
      res.status(200).json({
        success: true,
        message: 'Your subscription is already active.',
        data: user,
      });
      return;
    }

    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 500) : null;
    const now = new Date();

    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: user.id },
        data: {
          subscriptionStatus: SubscriptionStatus.REQUESTED,
          subscriptionRequestedAt: now,
          subscriptionDisabledReason: null,
        },
        select: {
          id: true,
          phoneNumber: true,
          subscriptionStatus: true,
          subscriptionRequestedAt: true,
        },
      });

      await tx.subscriptionHistory.create({
        data: {
          userId: user.id,
          action: SubscriptionStatus.REQUESTED,
          notes: notes || 'User requested subscription via app',
        },
      });

      return u;
    });

    invalidateAuthUserCache(user.id);

    logBufferService.push({
      level: 'info',
      category: 'ADMIN',
      userContext: user.phoneNumber,
      message: `Subscription requested by ${user.phoneNumber}`,
      metadata: { userId: user.id, notes },
    });

    res.status(200).json({
      success: true,
      message: 'Request sent! Our team will contact you for the subscription process over your registered number.',
      data: updated,
    });
  } catch (err: any) {
    res.status(400).json({ success: false, message: err.message });
  }
});

export { router as subscriptionRoutes };

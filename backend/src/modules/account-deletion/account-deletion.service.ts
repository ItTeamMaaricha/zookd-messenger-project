import crypto from 'crypto';
import argon2 from 'argon2';
import { prisma } from '../../database/prisma.js';
import { env } from '../../config/env.js';
import { authService } from '../auth/auth.service.js';
import { storageService } from '../../services/storage.service.js';
import { redisService } from '../../services/redis.service.js';
import { invalidateAuthUserCache } from '../../middleware/auth.middleware.js';
import {
  ACCOUNT_DELETION_CONFIRM_PHRASE,
  AccountDeletionStatus,
  GroupRole,
  ConversationType,
} from '@messenger/shared';

export class AccountDeletionService {
  /**
   * Step 1: Request account deletion OTP
   * Re-authenticates the user via their verified phone number.
   */
  async requestDeletionOtp(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new Error('User not found');
    }

    return authService.sendOtp(user.phoneNumber, 'ACCOUNT_DELETION');
  }

  /**
   * Step 2: MASTER PERMANENT ACCOUNT DELETION ORCHESTRATOR
   * Irreversibly purges all personal data across the entire database, object storage, and cache.
   */
  async confirmAndExecuteDeletion(
    userId: string,
    otp: string,
    confirmationPhrase: string
  ): Promise<AccountDeletionStatus> {
    if (confirmationPhrase !== ACCOUNT_DELETION_CONFIRM_PHRASE) {
      throw new Error(`Confirmation phrase must exactly match "${ACCOUNT_DELETION_CONFIRM_PHRASE}"`);
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
      },
    });

    if (!user) {
      throw new Error('User does not exist or has already been deleted');
    }

    // 1. Verify OTP
    const latestOtp = await prisma.otpVerification.findFirst({
      where: { phoneNumber: user.phoneNumber, purpose: 'ACCOUNT_DELETION', status: 'ACTIVE' },
      orderBy: { createdAt: 'desc' },
    });

    if (!latestOtp || new Date() > latestOtp.expiresAt) {
      throw new Error('Verification code has expired or is invalid. Please request a new code.');
    }

    let isValid = false;
    if (env.ALLOW_DEV_MOCK_OTP && otp === '123456') {
      isValid = true;
    } else {
      isValid = await argon2.verify(latestOtp.otpHash, otp);
    }

    if (!isValid) {
      throw new Error('Invalid verification code');
    }

    await prisma.otpVerification
      .update({
        where: { id: latestOtp.id },
        data: { status: 'USED', usedAt: new Date() },
      })
      .catch(() => {});

    const jobId = crypto.randomUUID();
    const startedAt = new Date().toISOString();

    // 2. Identify all media files owned by this user to permanently delete from storage
    const mediaUrlsToDelete: string[] = [];
    if (user.profile?.avatarUrl) {
      mediaUrlsToDelete.push(user.profile.avatarUrl);
    }

    // Message attachments authored by this user
    const userAttachments = await prisma.messageAttachment.findMany({
      where: {
        message: { senderId: userId },
      },
      select: { url: true, storageKey: true },
    });
    for (const att of userAttachments) {
      if (att.storageKey) mediaUrlsToDelete.push(att.storageKey);
      else if (att.url) mediaUrlsToDelete.push(att.url);
    }

    // MediaObject records uploaded by this user
    const userMediaObjects = await prisma.mediaObject.findMany({
      where: { uploaderId: userId },
      select: { storageKey: true, url: true },
    });
    for (const mo of userMediaObjects) {
      if (mo.storageKey) mediaUrlsToDelete.push(mo.storageKey);
      else if (mo.url) mediaUrlsToDelete.push(mo.url);
    }

    // 3. Collect statistics for minimal anonymous audit record
    const messageCount = await prisma.message.count({ where: { senderId: userId } });
    const friendshipCount = await prisma.friendship.count({ where: { userId } });
    const sessionCount = await prisma.userSession.count({ where: { userId } });

    // 4. Handle Groups where user is sole ADMIN before cascading delete
    const adminGroups = await prisma.groupMember.findMany({
      where: { userId, role: GroupRole.ADMIN },
      select: { conversationId: true },
    });

    for (const { conversationId } of adminGroups) {
      // Find other admins
      const otherAdmin = await prisma.groupMember.findFirst({
        where: {
          conversationId,
          userId: { not: userId },
          role: GroupRole.ADMIN,
        },
      });

      if (!otherAdmin) {
        // Promote next oldest member to admin
        const oldestMember = await prisma.groupMember.findFirst({
          where: {
            conversationId,
            userId: { not: userId },
          },
          orderBy: { joinedAt: 'asc' },
        });

        if (oldestMember) {
          await prisma.groupMember.update({
            where: { id: oldestMember.id },
            data: { role: GroupRole.ADMIN },
          });
        } else {
          // If no other members remain, delete the empty group
          await prisma.conversation.delete({
            where: { id: conversationId },
          }).catch(() => {});
        }
      }
    }

    // 5. Clean up private 1-on-1 conversations where the user was a participant
    const privateConversations = await prisma.conversation.findMany({
      where: {
        type: ConversationType.PRIVATE,
        participants: { some: { userId } },
      },
      select: { id: true },
    });

    for (const conv of privateConversations) {
      // In private chats, delete the entire conversation and its messages
      await prisma.conversation.delete({
        where: { id: conv.id },
      }).catch(() => {});
    }

    // 6. Delete physical media files from disk / S3
    await storageService.deleteMultipleFiles(mediaUrlsToDelete);

    // 7. Atomic Database Hard Deletion
    await prisma.$transaction(async (tx) => {
      // Delete OTP records
      await tx.otpVerification.deleteMany({
        where: { OR: [{ phoneNumber: user.phoneNumber }, { userId }] },
      });

      // Hard delete User record (Prisma cascades delete to profile, friendships, friend requests, receipts, calls, push tokens, sessions)
      await tx.user.delete({
        where: { id: userId },
      });

      // Create anonymous, zero-PII audit record
      await tx.accountDeletionAudit.create({
        data: {
          jobId,
          status: 'COMPLETED',
          completedAt: new Date(),
          purgedStats: {
            purgedMessages: messageCount,
            purgedFriendships: friendshipCount,
            purgedSessions: sessionCount,
            purgedFiles: mediaUrlsToDelete.length,
          },
        },
      });
    });

    // 8. Purge all Redis cache keys, auth middleware cache, presence state, and active sessions
    invalidateAuthUserCache(userId);
    await redisService.deleteByPattern(`user:${userId}:*`);
    await redisService.deleteByPattern(`presence:${userId}`);
    await redisService.deleteByPattern(`session:*:${userId}`);

    console.log(`\n======================================================`);
    console.log(`🗑️ [MASTER ACCOUNT DELETION EXECUTED]`);
    console.log(`Job ID: ${jobId}`);
    console.log(`All personal data permanently and irreversibly destroyed.`);
    console.log(`Zero recoverable data retained.`);
    console.log(`======================================================\n`);

    return {
      jobId,
      status: 'COMPLETED',
      startedAt,
      completedAt: new Date().toISOString(),
    };
  }

  async getDeletionStatus(jobId: string): Promise<AccountDeletionStatus> {
    const audit = await prisma.accountDeletionAudit.findUnique({
      where: { jobId },
    });

    if (!audit) {
      throw new Error('Deletion job record not found');
    }

    return {
      jobId: audit.jobId,
      status: audit.status as any,
      startedAt: audit.startedAt.toISOString(),
      completedAt: audit.completedAt?.toISOString() || null,
    };
  }
}

export const accountDeletionService = new AccountDeletionService();


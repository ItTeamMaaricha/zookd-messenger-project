import crypto from 'crypto';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { prisma } from '../../database/prisma.js';
import { env } from '../../config/env.js';
import {
  ADMIN_ROLE_PERMISSIONS,
  AdminRole,
  CallStatus,
  ConversationType,
  GroupRole,
  MAX_FRIENDS_LIMIT,
  MAX_GROUP_MEMBERS_LIMIT,
  SOCKET_EVENTS,
  SubscriptionStatus,
} from '@messenger/shared';
import { AuthenticatedAdmin } from './admin.middleware.js';
import { SocketServer } from '../../sockets/socket.server.js';
import { storageService } from '../../services/storage.service.js';
import { redisService } from '../../services/redis.service.js';
import { logBufferService } from '../../services/log-buffer.service.js';
import { seedDemoAccounts } from '../../services/seed.service.js';
import { serializeAdminOtp } from '../auth/auth.service.js';
import { invalidateAuthUserCache } from '../../middleware/auth.middleware.js';

export class AdminService {
  private async recordAudit(
    actor: AuthenticatedAdmin,
    action: string,
    targetType: string,
    targetId?: string | null,
    details?: Record<string, any>,
    ipAddress?: string
  ) {
    try {
      await prisma.adminAuditLog.create({
        data: {
          adminId: actor.id,
          adminEmail: actor.email,
          adminRole: actor.role,
          action,
          targetType,
          targetId: targetId || null,
          details: details || undefined,
          ipAddress: ipAddress || null,
        },
      });
      logBufferService.push({
        level: 'info',
        category: 'ADMIN',
        userContext: actor.email,
        message: `[${actor.role}] ${action} on ${targetType}${targetId ? ` (${targetId})` : ''}`,
        metadata: details,
      });
    } catch {}
  }

  async login(email: string, password: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const admin = await prisma.adminUser.findUnique({ where: { email: normalizedEmail } });

    if (!admin || !admin.isActive) {
      throw new Error('Invalid credentials or inactive admin account');
    }

    const valid = await argon2.verify(admin.passwordHash, password);
    if (!valid) {
      throw new Error('Invalid email or password');
    }

    await prisma.adminUser.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });

    const accessToken = jwt.sign(
      { sub: admin.id, email: admin.email, role: admin.role, type: 'admin' },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '12h' }
    );

    logBufferService.push({
      level: 'info',
      category: 'ADMIN',
      userContext: admin.email,
      message: `Admin signed in: ${admin.name} (${admin.role})`,
    });

    return {
      accessToken,
      admin: {
        id: admin.id,
        email: admin.email,
        name: admin.name,
        role: admin.role,
        permissions: ADMIN_ROLE_PERMISSIONS[admin.role as AdminRole] || [],
        lastLoginAt: new Date().toISOString(),
      },
    };
  }

  async getMe(adminId: string) {
    const admin = await prisma.adminUser.findUnique({
      where: { id: adminId },
      select: { id: true, email: true, name: true, role: true, isActive: true, lastLoginAt: true, createdAt: true },
    });
    if (!admin) throw new Error('Admin account not found');
    return {
      ...admin,
      permissions: ADMIN_ROLE_PERMISSIONS[admin.role as AdminRole] || [],
    };
  }

  async getOverview() {
    const [
      totalUsers,
      onlineUsers,
      suspendedUsers,
      totalFriendships,
      pendingFriendRequests,
      totalConversations,
      groupConversations,
      totalMessages,
      encryptedMessages,
      totalMedia,
      mediaSizeAgg,
      totalCalls,
      activeCalls,
      sfuCalls,
      totalDevices,
      activeDevices,
      unusedOtpks,
      deletionAuditsCount,
      recentAudits,
      activeOtpsCount,
      recentOtps,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.userProfile.count({ where: { isOnline: true } }),
      prisma.user.count({ where: { isSuspended: true } }),
      prisma.friendship.count(),
      prisma.friendRequest.count({ where: { status: 'PENDING' } }),
      prisma.conversation.count(),
      prisma.conversation.count({ where: { type: ConversationType.GROUP } }),
      prisma.message.count(),
      prisma.message.count({ where: { isEncrypted: true } }),
      prisma.mediaObject.count(),
      prisma.mediaObject.aggregate({ _sum: { fileSize: true } }),
      prisma.callRecord.count(),
      prisma.callSession.count({
        where: { status: { in: [CallStatus.INITIATING, CallStatus.RINGING, CallStatus.CONNECTING, CallStatus.CONNECTED] } },
      }),
      prisma.callSession.count({ where: { mode: 'SFU_GROUP' } }),
      prisma.userDevice.count(),
      prisma.userDevice.count({ where: { isRevoked: false } }),
      prisma.oneTimePreKey.count({ where: { isUsed: false } }),
      prisma.accountDeletionAudit.count(),
      prisma.adminAuditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 8 }),
      prisma.otpVerification.count({ where: { status: 'ACTIVE', expiresAt: { gt: new Date() } } }),
      prisma.otpVerification.findMany({
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: {
          user: {
            select: {
              id: true,
              phoneNumber: true,
              profile: { select: { displayName: true, username: true } },
            },
          },
        },
      }),
    ]);

    const mem = process.memoryUsage();
    const recentErrors = logBufferService.query({ level: 'error', limit: 5 }).entries;

    return {
      kpis: {
        totalUsers,
        onlineUsers,
        suspendedUsers,
        totalFriendships: Math.floor(totalFriendships / 2),
        pendingFriendRequests,
        totalConversations,
        privateConversations: totalConversations - groupConversations,
        groupConversations,
        totalMessages,
        encryptedMessages,
        totalMedia,
        totalMediaBytes: mediaSizeAgg._sum.fileSize || 0,
        totalCalls,
        activeCalls,
        sfuCalls,
        totalDevices,
        activeDevices,
        unusedOtpks,
        deletionAuditsCount,
        activeOtpsCount,
      },
      system: {
        nodeVersion: process.version,
        uptimeSeconds: Math.floor(process.uptime()),
        rssMb: Math.round(mem.rss / 1024 / 1024),
        heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
        redisEnabled: env.REDIS_ENABLED,
        storageDriver: env.STORAGE_DRIVER,
        smsProvider: env.SMS_PROVIDER,
        livekitConfigured: Boolean(env.LIVEKIT_URL && env.LIVEKIT_API_KEY),
        turnConfigured: Boolean(env.TURN_SERVER_URL),
        socketOnline: Boolean(SocketServer.getInstance()),
      },
      recentAudits,
      recentErrors,
      recentOtps: recentOtps.map(serializeAdminOtp),
    };
  }

  async listUsers(params: { search?: string; status?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 25));
    const skip = (page - 1) * limit;

    const where: any = {};
    if (params.status === 'SUSPENDED') where.isSuspended = true;
    if (params.status === 'ACTIVE') where.isSuspended = false;
    if (params.status === 'ONLINE') where.profile = { isOnline: true };
    if (params.search?.trim()) {
      const q = params.search.trim();
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q);
      where.OR = [
        ...(isUuid ? [{ id: q }] : []),
        { phoneNumber: { contains: q, mode: 'insensitive' } },
        { profile: { displayName: { contains: q, mode: 'insensitive' } } },
        { profile: { username: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          phoneNumber: true,
          isSuspended: true,
          suspendedReason: true,
          maxFriends: true,
          createdAt: true,
          profile: {
            select: {
              displayName: true,
              username: true,
              avatarUrl: true,
              isOnline: true,
              lastSeenAt: true,
              themeMode: true,
              primaryColor: true,
              phoneNumberPrivacy: true,
              lastSeenPrivacy: true,
            },
          },
          _count: {
            select: {
              friendships: true,
              devices: true,
              sessions: true,
              messages: true,
            },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);

    return { users, total, page, limit };
  }

  async getUserDetails(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        phoneNumber: true,
        isSuspended: true,
        suspendedReason: true,
        maxFriends: true,
        createdAt: true,
        updatedAt: true,
        profile: true,
        sessions: {
          orderBy: { createdAt: 'desc' },
          select: { id: true, deviceName: true, platform: true, ipAddress: true, expiresAt: true, createdAt: true },
        },
        devices: {
          orderBy: { lastSeenAt: 'desc' },
          select: {
            id: true,
            deviceId: true,
            deviceName: true,
            platform: true,
            registrationId: true,
            isRevoked: true,
            lastSeenAt: true,
            createdAt: true,
            _count: { select: { oneTimePreKeys: { where: { isUsed: false } } } },
          },
        },
        _count: {
          select: {
            friendships: true,
            conversations: true,
            messages: true,
            mediaObjects: true,
            callerCalls: true,
            recipientCalls: true,
          },
        },
      },
    });
    if (!user) throw new Error('User not found');
    return user;
  }

  async setUserSuspended(
    actor: AuthenticatedAdmin,
    userId: string,
    isSuspended: boolean,
    reason?: string,
    ip?: string
  ) {
    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        isSuspended,
        suspendedReason: isSuspended ? reason?.trim() || 'Suspended by administrator' : null,
      },
      select: { id: true, phoneNumber: true, isSuspended: true, suspendedReason: true },
    });

    if (isSuspended) {
      await prisma.userSession.deleteMany({ where: { userId } });
      SocketServer.getInstance()?.evictUser(userId);
    }
    invalidateAuthUserCache(userId);

    await this.recordAudit(
      actor,
      isSuspended ? 'USER_SUSPENDED' : 'USER_UNSUSPENDED',
      'User',
      userId,
      { phoneNumber: updated.phoneNumber, reason: updated.suspendedReason },
      ip
    );

    return updated;
  }

  async revokeUserSessions(actor: AuthenticatedAdmin, userId: string, ip?: string) {
    const res = await prisma.userSession.deleteMany({ where: { userId } });
    SocketServer.getInstance()?.evictUser(userId);
    await this.recordAudit(actor, 'USER_SESSIONS_REVOKED', 'User', userId, { deletedSessions: res.count }, ip);
    return { deletedSessions: res.count };
  }

  async updateUserFriendLimit(actor: AuthenticatedAdmin, userId: string, maxFriends: number, ip?: string) {
    const parsed = Math.floor(Number(maxFriends));
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10000) {
      throw new Error('Friend limit must be an integer between 0 and 10,000');
    }

    const existing = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, phoneNumber: true, maxFriends: true },
    });
    if (!existing) {
      throw new Error('User not found');
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { maxFriends: parsed },
      select: { id: true, phoneNumber: true, maxFriends: true },
    });

    SocketServer.getInstance()?.emitToUser(userId, SOCKET_EVENTS.USER_FRIEND_LIMIT_UPDATED, {
      userId,
      maxFriends: updated.maxFriends,
    });

    await this.recordAudit(
      actor,
      'USER_FRIEND_LIMIT_UPDATED',
      'User',
      userId,
      {
        phoneNumber: updated.phoneNumber,
        previousLimit: existing.maxFriends,
        newLimit: updated.maxFriends,
      },
      ip
    );

    return updated;
  }

  async deleteUserPermanently(actor: AuthenticatedAdmin, userId: string, ip?: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, phoneNumber: true } });
    if (!user) throw new Error('User not found');

    const jobId = crypto.randomUUID();
    const startedAt = new Date();

    const userMedia = await prisma.mediaObject.findMany({ where: { uploaderId: userId } });
    for (const m of userMedia) {
      await storageService.deleteFile(m.storageKey).catch(() => {});
    }

    const purgedStats = await prisma.$transaction(async (tx) => {
      const msgCount = await tx.message.count({ where: { senderId: userId } });
      const friendCount = await tx.friendship.count({ where: { OR: [{ userId }, { friendId: userId }] } });
      const deviceCount = await tx.userDevice.count({ where: { userId } });

      const memberships = await tx.groupMember.findMany({ where: { userId } });
      for (const m of memberships) {
        const remaining = await tx.groupMember.findMany({
          where: { conversationId: m.conversationId, userId: { not: userId } },
          orderBy: { joinedAt: 'asc' },
        });
        if (remaining.length === 0) {
          await tx.conversation.delete({ where: { id: m.conversationId } });
        } else if (m.role === GroupRole.ADMIN && !remaining.some((r) => r.role === GroupRole.ADMIN)) {
          await tx.groupMember.update({ where: { id: remaining[0].id }, data: { role: GroupRole.ADMIN } });
        }
      }

      const privateParts = await tx.conversationParticipant.findMany({
        where: { userId, conversation: { type: ConversationType.PRIVATE } },
        select: { conversationId: true },
      });
      if (privateParts.length > 0) {
        await tx.conversation.deleteMany({ where: { id: { in: privateParts.map((p) => p.conversationId) } } });
      }

      await tx.user.delete({ where: { id: userId } });

      const stats = {
        messages: msgCount,
        friendships: friendCount,
        devices: deviceCount,
        mediaObjects: userMedia.length,
        triggeredByAdmin: true,
      };

      await tx.accountDeletionAudit.create({
        data: { jobId, status: 'COMPLETED', startedAt, completedAt: new Date(), purgedStats: stats },
      });

      return stats;
    });

    invalidateAuthUserCache(userId);
    await redisService.del(`user:${userId}`).catch(() => {});
    SocketServer.getInstance()?.evictUser(userId);
    await this.recordAudit(actor, 'USER_PERMANENTLY_DELETED', 'User', userId, { jobId, purgedStats }, ip);

    return { jobId, purgedStats };
  }

  async listConversations(params: { search?: string; type?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 25));
    const skip = (page - 1) * limit;

    const where: any = {};
    if (params.type === 'PRIVATE' || params.type === 'GROUP') where.type = params.type;
    if (params.search?.trim()) {
      where.name = { contains: params.search.trim(), mode: 'insensitive' };
    }

    const [conversations, total] = await Promise.all([
      prisma.conversation.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          participants: {
            include: {
              user: { select: { id: true, phoneNumber: true, profile: { select: { displayName: true, username: true } } } },
            },
          },
          _count: { select: { messages: true, groupMembers: true } },
        },
      }),
      prisma.conversation.count({ where }),
    ]);

    return { conversations, total, page, limit };
  }

  async deleteConversation(actor: AuthenticatedAdmin, conversationId: string, ip?: string) {
    const conv = await prisma.conversation.findUnique({ where: { id: conversationId }, select: { id: true, name: true, type: true } });
    if (!conv) throw new Error('Conversation not found');
    await prisma.conversation.delete({ where: { id: conversationId } });
    await this.recordAudit(actor, 'CONVERSATION_DELETED', 'Conversation', conversationId, { name: conv.name, type: conv.type }, ip);
    return { deleted: true };
  }

  async removeGroupMember(actor: AuthenticatedAdmin, conversationId: string, userId: string, ip?: string) {
    await prisma.$transaction(async (tx) => {
      await tx.groupMember.deleteMany({ where: { conversationId, userId } });
      await tx.conversationParticipant.deleteMany({ where: { conversationId, userId } });
    });
    await this.recordAudit(actor, 'GROUP_MEMBER_REMOVED', 'Conversation', conversationId, { removedUserId: userId }, ip);
    return { removed: true };
  }

  async listCalls(params: {
    mode?: string;
    callType?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 25));
    const skip = (page - 1) * limit;

    const where: any = {};
    if (params.mode && params.mode !== 'ALL') where.mode = params.mode;
    if (params.callType && params.callType !== 'ALL') where.callType = params.callType;
    if (params.status && params.status !== 'ALL') where.status = params.status;

    const [calls, total] = await Promise.all([
      prisma.callRecord.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          caller: { select: { id: true, phoneNumber: true, profile: { select: { displayName: true } } } },
          recipient: { select: { id: true, phoneNumber: true, profile: { select: { displayName: true } } } },
        },
      }),
      prisma.callRecord.count({ where }),
    ]);

    return { calls, total, page, limit };
  }

  async listNotificationDeliveries(limit = 100) {
    const take = Math.min(250, Math.max(1, Number(limit) || 100));
    const [deliveries, activePushTokens, sentDeliveries, failedDeliveries] = await Promise.all([
      prisma.notificationDeliveryLog.findMany({
        orderBy: { createdAt: 'desc' },
        take,
        select: {
          id: true,
          provider: true,
          status: true,
          attempts: true,
          lastAttemptAt: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              phoneNumber: true,
              profile: { select: { displayName: true } },
            },
          },
          pushToken: {
            select: { platform: true, deviceName: true },
          },
          notification: {
            select: { type: true, title: true },
          },
        },
      }),
      prisma.pushToken.count({
        where: {
          isActive: true,
          OR: [
            { notificationProvider: 'expo' },
            { notificationProvider: 'fcm' },
            { platform: 'expo' },
            { platform: 'fcm' },
          ],
        },
      }),
      prisma.notificationDeliveryLog.count({ where: { status: 'SENT' } }),
      prisma.notificationDeliveryLog.count({ where: { status: 'FAILED' } }),
    ]);

    return {
      deliveries,
      activePushTokens,
      sentDeliveries,
      failedDeliveries,
    };
  }

  async forceEndCall(actor: AuthenticatedAdmin, callRecordId: string, ip?: string) {
    const record = await prisma.callRecord.findUnique({ where: { id: callRecordId } });
    if (!record) throw new Error('Call record not found');

    const endedAt = new Date();
    await prisma.callRecord.update({
      where: { id: callRecordId },
      data: { status: CallStatus.ENDED, endedAt },
    });

    if (record.callSessionId) {
      await prisma.callSession.updateMany({
        where: { id: record.callSessionId },
        data: { status: CallStatus.ENDED, endedAt },
      });
    }

    SocketServer.getInstance()?.emitToUser(record.callerId, 'call:end', { callId: record.id });
    SocketServer.getInstance()?.emitToUser(record.recipientId, 'call:end', { callId: record.id });

    await this.recordAudit(actor, 'CALL_FORCE_ENDED', 'CallRecord', callRecordId, { mode: record.mode }, ip);
    return { ended: true };
  }

  async listMedia(params: { search?: string; driver?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 25));
    const skip = (page - 1) * limit;

    const where: any = {};
    if (params.driver && params.driver !== 'ALL') where.storageDriver = params.driver;
    if (params.search?.trim()) {
      where.OR = [
        { fileName: { contains: params.search.trim(), mode: 'insensitive' } },
        { mimeType: { contains: params.search.trim(), mode: 'insensitive' } },
      ];
    }

    const [items, total, sizeAgg] = await Promise.all([
      prisma.mediaObject.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          uploader: { select: { id: true, phoneNumber: true, profile: { select: { displayName: true } } } },
        },
      }),
      prisma.mediaObject.count({ where }),
      prisma.mediaObject.aggregate({ where, _sum: { fileSize: true } }),
    ]);

    return { items, total, totalBytes: sizeAgg._sum.fileSize || 0, page, limit };
  }

  async deleteMedia(actor: AuthenticatedAdmin, mediaId: string, ip?: string) {
    const media = await prisma.mediaObject.findUnique({ where: { id: mediaId } });
    if (!media) throw new Error('Media object not found');
    await storageService.deleteFile(media.storageKey).catch(() => {});
    await prisma.mediaObject.delete({ where: { id: mediaId } });
    await this.recordAudit(actor, 'MEDIA_DELETED', 'MediaObject', mediaId, { fileName: media.fileName, fileSize: media.fileSize }, ip);
    return { deleted: true };
  }

  async listDevices(params: { search?: string; platform?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 25));
    const skip = (page - 1) * limit;

    const where: any = {};
    if (params.platform && params.platform !== 'ALL') where.platform = params.platform;
    if (params.search?.trim()) {
      const q = params.search.trim();
      where.OR = [
        { deviceName: { contains: q, mode: 'insensitive' } },
        { deviceId: { contains: q, mode: 'insensitive' } },
        { user: { phoneNumber: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [devices, total] = await Promise.all([
      prisma.userDevice.findMany({
        where,
        skip,
        take: limit,
        orderBy: { lastSeenAt: 'desc' },
        select: {
          id: true,
          userId: true,
          deviceId: true,
          deviceName: true,
          platform: true,
          registrationId: true,
          signedPreKeyId: true,
          isRevoked: true,
          lastSeenAt: true,
          createdAt: true,
          user: { select: { phoneNumber: true, profile: { select: { displayName: true } } } },
          _count: { select: { oneTimePreKeys: { where: { isUsed: false } } } },
        },
      }),
      prisma.userDevice.count({ where }),
    ]);

    return { devices, total, page, limit };
  }

  async revokeDevice(actor: AuthenticatedAdmin, id: string, ip?: string) {
    const device = await prisma.userDevice.update({
      where: { id },
      data: { isRevoked: true },
      select: { id: true, userId: true, deviceId: true, deviceName: true },
    });
    SocketServer.getInstance()?.emitToUser(device.userId, 'device:revoked', { deviceId: device.deviceId });
    await this.recordAudit(actor, 'DEVICE_REVOKED', 'UserDevice', id, { deviceId: device.deviceId, userId: device.userId }, ip);
    return device;
  }

  async listDeletionAudits(page = 1, limit = 25) {
    const skip = (page - 1) * limit;
    const [audits, total] = await Promise.all([
      prisma.accountDeletionAudit.findMany({ skip, take: limit, orderBy: { createdAt: 'desc' } }),
      prisma.accountDeletionAudit.count(),
    ]);
    return { audits, total, page, limit };
  }

  async listAuditLogs(params: { action?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 40));
    const skip = (page - 1) * limit;

    const where: any = {};
    if (params.action && params.action !== 'ALL') where.action = params.action;

    const [logs, total] = await Promise.all([
      prisma.adminAuditLog.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
      prisma.adminAuditLog.count({ where }),
    ]);
    return { logs, total, page, limit };
  }

  async listAdmins() {
    const admins = await prisma.adminUser.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
    return { admins, rolePermissions: ADMIN_ROLE_PERMISSIONS };
  }

  async createAdmin(
    actor: AuthenticatedAdmin,
    data: { email: string; name: string; password: string; role: string },
    ip?: string
  ) {
    const normalizedEmail = data.email.trim().toLowerCase();
    if (!Object.values(AdminRole).includes(data.role as AdminRole)) {
      throw new Error('Invalid admin role');
    }
    if (!data.password || data.password.length < 8) {
      throw new Error('Admin password must be at least 8 characters');
    }

    const existing = await prisma.adminUser.findUnique({ where: { email: normalizedEmail } });
    if (existing) throw new Error('An admin user with this email already exists');

    const passwordHash = await argon2.hash(data.password);
    const created = await prisma.adminUser.create({
      data: {
        email: normalizedEmail,
        name: data.name.trim(),
        role: data.role,
        passwordHash,
        isActive: true,
        createdById: actor.id,
      },
      select: { id: true, email: true, name: true, role: true, isActive: true, createdAt: true },
    });

    await this.recordAudit(actor, 'ADMIN_USER_CREATED', 'AdminUser', created.id, { email: created.email, role: created.role }, ip);
    return created;
  }

  async updateAdmin(
    actor: AuthenticatedAdmin,
    id: string,
    data: { name?: string; role?: string; isActive?: boolean; password?: string },
    ip?: string
  ) {
    if (id === actor.id && data.isActive === false) {
      throw new Error('You cannot deactivate your own active admin account');
    }
    if (data.role && !Object.values(AdminRole).includes(data.role as AdminRole)) {
      throw new Error('Invalid admin role');
    }

    const updateData: any = {};
    if (data.name !== undefined) updateData.name = data.name.trim();
    if (data.role !== undefined) updateData.role = data.role;
    if (data.isActive !== undefined) updateData.isActive = data.isActive;
    if (data.password && data.password.length >= 8) {
      updateData.passwordHash = await argon2.hash(data.password);
    }

    const updated = await prisma.adminUser.update({
      where: { id },
      data: updateData,
      select: { id: true, email: true, name: true, role: true, isActive: true, lastLoginAt: true },
    });

    await this.recordAudit(
      actor,
      'ADMIN_USER_UPDATED',
      'AdminUser',
      id,
      { email: updated.email, role: updated.role, isActive: updated.isActive },
      ip
    );
    return updated;
  }

  async deleteAdmin(actor: AuthenticatedAdmin, id: string, ip?: string) {
    if (id === actor.id) {
      throw new Error('You cannot delete your own admin account');
    }
    const target = await prisma.adminUser.findUnique({ where: { id }, select: { email: true, role: true } });
    if (!target) throw new Error('Admin user not found');
    await prisma.adminUser.delete({ where: { id } });
    await this.recordAudit(actor, 'ADMIN_USER_DELETED', 'AdminUser', id, { email: target.email, role: target.role }, ip);
    return { deleted: true };
  }

  getSystemConfig() {
    return {
      environment: env.NODE_ENV,
      apiPrefix: env.API_PREFIX,
      limits: {
        maxFriendsLimit: MAX_FRIENDS_LIMIT,
        maxGroupMembersLimit: MAX_GROUP_MEMBERS_LIMIT,
        messageEditWindowMinutes: env.MESSAGE_EDIT_WINDOW_MINUTES,
        messageDeleteEveryoneWindowHours: env.MESSAGE_DELETE_EVERYONE_WINDOW_HOURS,
        otpExpirySeconds: env.OTP_EXPIRY_SECONDS,
        maxOtpAttempts: env.MAX_OTP_ATTEMPTS,
      },
      services: {
        redisEnabled: env.REDIS_ENABLED,
        smsProvider: env.SMS_PROVIDER,
        allowDevMockOtp: env.ALLOW_DEV_MOCK_OTP,
        firebaseProjectId: env.FIREBASE_PROJECT_ID,
        storageDriver: env.STORAGE_DRIVER,
        s3Bucket: env.STORAGE_DRIVER === 'local' ? env.STORAGE_LOCAL_DIR : env.S3_BUCKET,
        mediaRetentionDays: env.MEDIA_RETENTION_DAYS,
        stunServers: env.STUN_SERVERS,
        turnConfigured: Boolean(env.TURN_SERVER_URL),
        livekitConfigured: Boolean(env.LIVEKIT_URL && env.LIVEKIT_API_KEY),
        metricsEnabled: env.METRICS_ENABLED,
        logLevel: env.LOG_LEVEL,
      },
    };
  }

  async triggerDemoSeed(actor: AuthenticatedAdmin, ip?: string) {
    const result = await seedDemoAccounts(false);
    await this.recordAudit(actor, 'DEMO_ACCOUNTS_SEEDED', 'System', null, { usersCount: result.users.length }, ip);
    return result;
  }

  async listSubscriptions(params: { status?: string; search?: string; page?: number; limit?: number }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 30));
    const skip = (page - 1) * limit;

    // Auto-expire any ACTIVE subscriptions whose expiresAt has passed
    await prisma.user.updateMany({
      where: {
        subscriptionStatus: SubscriptionStatus.ACTIVE,
        subscriptionExpiresAt: { lte: new Date() },
      },
      data: { subscriptionStatus: SubscriptionStatus.EXPIRED },
    });

    const where: any = {};
    if (params.status && params.status !== 'ALL') {
      where.subscriptionStatus = params.status;
    }
    if (params.search?.trim()) {
      const q = params.search.trim();
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q);
      where.OR = [
        ...(isUuid ? [{ id: q }] : []),
        { phoneNumber: { contains: q, mode: 'insensitive' } },
        { profile: { displayName: { contains: q, mode: 'insensitive' } } },
        { profile: { username: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [users, total, groupedCounts] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: [
          { subscriptionRequestedAt: 'desc' },
          { createdAt: 'desc' },
        ],
        select: {
          id: true,
          phoneNumber: true,
          subscriptionStatus: true,
          subscriptionPlan: true,
          subscriptionRequestedAt: true,
          subscriptionActivatedAt: true,
          subscriptionExpiresAt: true,
          subscriptionDisabledReason: true,
          subscriptionProofUrl: true,
          subscriptionProofName: true,
          subscriptionNotes: true,
          createdAt: true,
          profile: {
            select: { displayName: true, username: true, avatarUrl: true, isOnline: true },
          },
        },
      }),
      prisma.user.count({ where }),
      prisma.user.groupBy({
        by: ['subscriptionStatus'],
        _count: { _all: true },
      }),
    ]);

    const counts: Record<string, number> = {
      NONE: 0,
      REQUESTED: 0,
      ACTIVE: 0,
      EXPIRED: 0,
      DISABLED: 0,
    };
    for (const g of groupedCounts) {
      counts[g.subscriptionStatus] = g._count._all;
    }

    return { users, total, counts, page, limit };
  }

  async getSubscriptionHistory(userId: string) {
    return prisma.subscriptionHistory.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
  }

  async activateSubscription(
    actor: AuthenticatedAdmin,
    userId: string,
    input: {
      durationType: 'MONTH' | 'YEAR' | 'CUSTOM';
      customExpiresAt?: string;
      planName?: string;
      notes?: string;
      proofFile?: { originalname: string; buffer: Buffer; mimetype: string };
    },
    ip?: string
  ) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, phoneNumber: true, subscriptionProofUrl: true, subscriptionProofName: true },
    });
    if (!user) throw new Error('User not found');

    const now = new Date();
    let expiresAt: Date;
    let defaultPlan = 'Custom Plan';

    if (input.durationType === 'MONTH') {
      expiresAt = new Date(now);
      expiresAt.setMonth(expiresAt.getMonth() + 1);
      defaultPlan = 'Monthly Plan';
    } else if (input.durationType === 'YEAR') {
      expiresAt = new Date(now);
      expiresAt.setFullYear(expiresAt.getFullYear() + 1);
      defaultPlan = 'Annual Plan';
    } else {
      if (!input.customExpiresAt) {
        throw new Error('Custom expiration date is required');
      }
      expiresAt = new Date(input.customExpiresAt);
      if (Number.isNaN(expiresAt.getTime()) || expiresAt <= now) {
        throw new Error('Custom expiration date must be a valid future date');
      }
    }

    let proofUrl = user.subscriptionProofUrl;
    let proofName = user.subscriptionProofName;
    if (input.proofFile) {
      const uploaded = await storageService.saveFile(
        input.proofFile.originalname,
        input.proofFile.buffer,
        input.proofFile.mimetype,
        { uploaderId: userId, isEncrypted: false }
      );
      proofUrl = uploaded.url;
      proofName = input.proofFile.originalname;
    }

    const planName = input.planName?.trim() || defaultPlan;
    const notes = input.notes?.trim() || null;

    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: userId },
        data: {
          subscriptionStatus: SubscriptionStatus.ACTIVE,
          subscriptionPlan: planName,
          subscriptionActivatedAt: now,
          subscriptionExpiresAt: expiresAt,
          subscriptionDisabledReason: null,
          subscriptionProofUrl: proofUrl,
          subscriptionProofName: proofName,
          subscriptionNotes: notes,
          subscriptionActivatedById: actor.id,
        },
        select: {
          id: true,
          phoneNumber: true,
          subscriptionStatus: true,
          subscriptionPlan: true,
          subscriptionActivatedAt: true,
          subscriptionExpiresAt: true,
          subscriptionProofUrl: true,
          subscriptionProofName: true,
          subscriptionNotes: true,
        },
      });

      await tx.subscriptionHistory.create({
        data: {
          userId,
          action: SubscriptionStatus.ACTIVE,
          planName,
          durationType: input.durationType,
          expiresAt,
          proofUrl,
          proofName,
          notes,
          actorAdminId: actor.id,
          actorAdminEmail: actor.email,
        },
      });

      return u;
    });

    invalidateAuthUserCache(userId);
    SocketServer.getInstance()?.emitToUser(userId, SOCKET_EVENTS.SUBSCRIPTION_UPDATED, {
      subscriptionStatus: updated.subscriptionStatus,
      subscriptionPlan: updated.subscriptionPlan,
      subscriptionExpiresAt: updated.subscriptionExpiresAt?.toISOString() || null,
    });

    await this.recordAudit(
      actor,
      'SUBSCRIPTION_ACTIVATED',
      'User',
      userId,
      { phoneNumber: user.phoneNumber, planName, durationType: input.durationType, expiresAt: expiresAt.toISOString(), hasProof: Boolean(proofUrl) },
      ip
    );

    return updated;
  }

  async disableSubscription(actor: AuthenticatedAdmin, userId: string, reason?: string, ip?: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, phoneNumber: true } });
    if (!user) throw new Error('User not found');

    const disableReason = reason?.trim() || 'Disabled by administrator';

    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: userId },
        data: {
          subscriptionStatus: SubscriptionStatus.DISABLED,
          subscriptionDisabledReason: disableReason,
        },
        select: {
          id: true,
          phoneNumber: true,
          subscriptionStatus: true,
          subscriptionDisabledReason: true,
        },
      });

      await tx.subscriptionHistory.create({
        data: {
          userId,
          action: SubscriptionStatus.DISABLED,
          notes: disableReason,
          actorAdminId: actor.id,
          actorAdminEmail: actor.email,
        },
      });

      return u;
    });

    invalidateAuthUserCache(userId);
    SocketServer.getInstance()?.emitToUser(userId, SOCKET_EVENTS.SUBSCRIPTION_UPDATED, {
      subscriptionStatus: SubscriptionStatus.DISABLED,
      subscriptionDisabledReason: disableReason,
    });

    await this.recordAudit(
      actor,
      'SUBSCRIPTION_DISABLED',
      'User',
      userId,
      { phoneNumber: user.phoneNumber, reason: disableReason },
      ip
    );

    return updated;
  }

  async listOtps(params: {
    search?: string;
    purpose?: string;
    status?: string;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 50));
    const skip = (page - 1) * limit;
    const now = new Date();

    const andConditions: any[] = [];
    if (params.purpose && params.purpose !== 'ALL') {
      andConditions.push({ purpose: params.purpose });
    }
    if (params.status && params.status !== 'ALL') {
      if (params.status === 'ACTIVE') {
        andConditions.push({ status: 'ACTIVE', expiresAt: { gt: now } });
      } else if (params.status === 'EXPIRED') {
        andConditions.push({
          OR: [{ status: 'EXPIRED' }, { status: 'ACTIVE', expiresAt: { lte: now } }],
        });
      } else {
        andConditions.push({ status: params.status });
      }
    }
    if (params.search?.trim()) {
      const q = params.search.trim();
      andConditions.push({
        OR: [
          { phoneNumber: { contains: q, mode: 'insensitive' } },
          { otpCode: { contains: q, mode: 'insensitive' } },
          { user: { profile: { displayName: { contains: q, mode: 'insensitive' } } } },
          { user: { profile: { username: { contains: q, mode: 'insensitive' } } } },
        ],
      });
    }

    const where = andConditions.length > 0 ? { AND: andConditions } : {};

    const [items, total, activeCount] = await Promise.all([
      prisma.otpVerification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              phoneNumber: true,
              profile: { select: { displayName: true, username: true } },
            },
          },
        },
      }),
      prisma.otpVerification.count({ where }),
      prisma.otpVerification.count({ where: { status: 'ACTIVE', expiresAt: { gt: now } } }),
    ]);

    return {
      otps: items.map(serializeAdminOtp),
      total,
      activeCount,
      page,
      limit,
    };
  }
}

export const adminService = new AdminService();

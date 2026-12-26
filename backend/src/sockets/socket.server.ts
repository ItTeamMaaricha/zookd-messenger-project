import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import { env } from '../config/env.js';
import { prisma } from '../database/prisma.js';
import { SOCKET_EVENTS, CallStatus, hasAdminPermission } from '@messenger/shared';
import { messagesService } from '../modules/messages/messages.service.js';
import { callsService } from '../modules/calls/calls.service.js';
import { devicesService } from '../modules/devices/devices.service.js';
import {
  socketActiveConnections,
  socketConnectionFailuresTotal,
  logger,
} from '../services/metrics.service.js';
import { logBufferService } from '../services/log-buffer.service.js';
import { verifyCachedUserById } from '../middleware/auth.middleware.js';

interface AuthenticatedSocket extends Socket {
  userId?: string;
  phoneNumber?: string;
  isSubscribed?: boolean;
  isAdmin?: boolean;
  adminId?: string;
  adminEmail?: string;
  adminRole?: string;
}

export class SocketServer {
  private io: Server;
  private static instance: SocketServer | null = null;

  constructor(httpServer: HttpServer) {
    const isOriginAllowed = (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (!origin) return callback(null, true);
      const allowedList = env.CORS_ORIGINS.split(',').map((o) => o.trim());
      if (env.CORS_ORIGINS === '*' || allowedList.includes('*') || allowedList.includes(origin)) {
        return callback(null, true);
      }
      if (
        origin.endsWith('.vercel.app') ||
        origin.includes('localhost') ||
        origin.includes('127.0.0.1')
      ) {
        return callback(null, true);
      }
      return callback(null, false);
    };

    this.io = new Server(httpServer, {
      cors: {
        origin: isOriginAllowed,
        credentials: true,
      },
      pingTimeout: 30000,
      pingInterval: 10000,
    });

    SocketServer.instance = this;

    if (env.REDIS_ENABLED) {
      try {
        const pubClient = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
        const subClient = pubClient.duplicate();
        this.io.adapter(createAdapter(pubClient, subClient));
        logger.info('Socket.IO Redis adapter enabled for multi-instance scaling');
      } catch (err: any) {
        logger.warn({ err: err.message }, 'Socket.IO Redis adapter skipped; running single-instance');
      }
    }

    this.setupAuthMiddleware();
    this.setupEventHandlers();

    logBufferService.subscribe((entry) => {
      this.io.to('admin:logs').emit(SOCKET_EVENTS.ADMIN_LOG, entry);
    });
  }

  public static getInstance(): SocketServer | null {
    return SocketServer.instance;
  }

  private setupAuthMiddleware() {
    this.io.use(async (socket: AuthenticatedSocket, next) => {
      try {
        const token =
          socket.handshake.auth?.token ||
          socket.handshake.headers?.authorization?.replace('Bearer ', '');

        if (!token) {
          return next(new Error('Authentication token required'));
        }

        const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as {
          sub: string;
          phoneNumber?: string;
          type?: string;
          role?: string;
          email?: string;
        };

        if (decoded.type === 'admin') {
          const admin = await prisma.adminUser.findUnique({
            where: { id: decoded.sub },
            select: { id: true, email: true, role: true, isActive: true },
          });
          if (!admin || !admin.isActive) {
            return next(new Error('Admin account inactive or not found'));
          }
          socket.isAdmin = true;
          socket.adminId = admin.id;
          socket.adminEmail = admin.email;
          socket.adminRole = admin.role;
          return next();
        }

        const user = await verifyCachedUserById(decoded.sub);

        if (!user) {
          return next(new Error('User does not exist or has been permanently deleted'));
        }
        if (user.isSuspended) {
          return next(new Error('Account suspended by administrator'));
        }

        socket.userId = user.id;
        socket.phoneNumber = user.phoneNumber;
        socket.isSubscribed =
          user.subscriptionStatus === 'ACTIVE' &&
          (!user.subscriptionExpiresAt || user.subscriptionExpiresAt > new Date());
        (socket as any).displayName = user.displayName || user.phoneNumber;
        next();
      } catch (err) {
        socketConnectionFailuresTotal.inc();
        next(new Error('Invalid or expired socket token'));
      }
    });
  }

  private setupEventHandlers() {
    this.io.on('connection', async (socket: AuthenticatedSocket) => {
      if (socket.isAdmin) {
        if (socket.adminRole && hasAdminPermission(socket.adminRole, 'logs:read')) {
          socket.join('admin:logs');
        }
        if (socket.adminRole && hasAdminPermission(socket.adminRole, 'otps:read')) {
          socket.join('admin:otps');
        }
        logBufferService.push({
          level: 'info',
          category: 'ADMIN',
          userContext: socket.adminEmail,
          message: `Admin log stream connected (${socket.adminEmail} / ${socket.adminRole})`,
        });
        return;
      }

      const userId = socket.userId!;
      const userLabel = (socket as any).displayName || socket.phoneNumber || userId;
      socketActiveConnections.inc();
      console.log(`🔌 [SOCKET] Connected: ${userLabel} (${socket.phoneNumber}) [id: ${socket.id}]`);
      logBufferService.push({
        level: 'info',
        category: 'SOCKET',
        userContext: socket.phoneNumber,
        message: `Socket connected: ${userLabel} (${socket.phoneNumber})`,
      });

      // Join user's personal notification room
      socket.join(`user:${userId}`);
      if (!socket.isSubscribed) {
        // Unsubscribed users only receive subscription:updated / account:deleted events
        return;
      }
      const deviceId = socket.handshake.auth?.deviceId as string | undefined;
      if (deviceId) {
        socket.join(`device:${deviceId}`);
      }

      // Update online status in database without blocking conversation room joins
      prisma.userProfile
        .updateMany({
          where: { userId },
          data: { isOnline: true },
        })
        .catch(() => {});

      // Broadcast user online to their friends
      this.broadcastToFriends(userId, SOCKET_EVENTS.USER_ONLINE, {
        userId,
        timestamp: new Date().toISOString(),
      });

      // Join active conversations rooms
      const userConversations = await prisma.conversationParticipant.findMany({
        where: { userId },
        select: { conversationId: true },
      });
      userConversations.forEach((p) => {
        socket.join(`conversation:${p.conversationId}`);
      });

      // Dynamic conversation room subscription
      socket.on('conversation:join', ({ conversationId }: { conversationId: string }) => {
        if (conversationId) {
          socket.join(`conversation:${conversationId}`);
        }
      });

      socket.on('conversation:leave', ({ conversationId }: { conversationId: string }) => {
        if (conversationId) {
          socket.leave(`conversation:${conversationId}`);
        }
      });

      // --- MESSAGING EVENTS ---

      socket.on(SOCKET_EVENTS.MESSAGE_SEND, async (data, callback) => {
        try {
          const message = await messagesService.sendMessage(userId, data);
          console.log(`💬 [SOCKET] Message sent in conv ${data.conversationId} by ${userLabel}`);

          const participants = await prisma.conversationParticipant.findMany({
            where: { conversationId: data.conversationId },
            select: { userId: true },
          });

          if (message.isEncrypted) {
            const rawMsg = await prisma.message.findUnique({
              where: { id: message.id },
              include: {
                sender: { include: { profile: true } },
                replyTo: { include: { sender: { include: { profile: true } } } },
                attachments: true,
                receipts: true,
                reactions: true,
                starredBy: true,
                envelopes: true,
              },
            });
            if (rawMsg) {
              participants.forEach((p) => {
                this.io
                  .to(`user:${p.userId}`)
                  .emit(SOCKET_EVENTS.MESSAGE_NEW, messagesService.formatMessage(rawMsg, p.userId));
              });
            }
          } else {
            this.io.to(`conversation:${data.conversationId}`).emit(SOCKET_EVENTS.MESSAGE_NEW, message);
            participants.forEach((p) => {
              if (p.userId !== userId) {
                this.io.to(`user:${p.userId}`).emit(SOCKET_EVENTS.MESSAGE_NEW, message);
              }
            });
          }

          if (typeof callback === 'function') {
            callback({ success: true, data: message });
          }
        } catch (err: any) {
          if (typeof callback === 'function') {
            callback({ success: false, error: err.message });
          }
        }
      });

      socket.on(SOCKET_EVENTS.MESSAGE_DELIVERED, async ({ messageId, conversationId }) => {
        try {
          await messagesService.markDelivered(userId, messageId);
          this.io.to(`conversation:${conversationId}`).emit(SOCKET_EVENTS.MESSAGE_DELIVERED, {
            messageId,
            userId,
            status: 'DELIVERED',
            timestamp: new Date().toISOString(),
          });
        } catch (err) {}
      });

      socket.on(SOCKET_EVENTS.MESSAGE_READ, async ({ messageId, conversationId }) => {
        try {
          await messagesService.markRead(userId, messageId, conversationId);
          this.io.to(`conversation:${conversationId}`).emit(SOCKET_EVENTS.MESSAGE_READ, {
            messageId,
            userId,
            status: 'READ',
            timestamp: new Date().toISOString(),
          });
        } catch (err) {}
      });

      // --- TYPING INDICATORS ---

      socket.on(SOCKET_EVENTS.TYPING_START, async ({ conversationId, activity }: { conversationId: string; activity?: string }) => {
        const payload = activity ? { conversationId, userId, activity } : { conversationId, userId };
        socket.to(`conversation:${conversationId}`).emit(SOCKET_EVENTS.TYPING_START, payload);

        try {
          const participants = await prisma.conversationParticipant.findMany({
            where: { conversationId },
            select: { userId: true },
          });
          participants.forEach((p) => {
            if (p.userId !== userId) {
              this.io.to(`user:${p.userId}`).emit(SOCKET_EVENTS.TYPING_START, payload);
            }
          });
        } catch {}
      });

      // Live E2EE Key Re-Sync Request for older/other-device messages & attachments
      socket.on(
        SOCKET_EVENTS.E2EE_KEY_SYNC_REQUEST,
        async (data: { conversationId: string; targetDeviceId: string; messageIds: string[] }) => {
          try {
            if (!data?.conversationId || !data?.targetDeviceId || !Array.isArray(data?.messageIds) || data.messageIds.length === 0) {
              return;
            }
            const participant = await prisma.conversationParticipant.findUnique({
              where: { conversationId_userId: { conversationId: data.conversationId, userId } },
            });
            if (!participant) return;

            const targetBundle = await devicesService.getSingleDevicePreKeyBundle(userId, data.targetDeviceId);
            if (!targetBundle) return;

            const participants = await prisma.conversationParticipant.findMany({
              where: { conversationId: data.conversationId },
              select: { userId: true },
            });

            const syncPayload = {
              conversationId: data.conversationId,
              requesterUserId: userId,
              targetDeviceId: data.targetDeviceId,
              targetBundle,
              messageIds: data.messageIds.slice(0, 100),
            };

            participants.forEach((p) => {
              this.io.to(`user:${p.userId}`).emit(SOCKET_EVENTS.E2EE_KEY_SYNC_REQUEST, syncPayload);
            });
          } catch {}
        }
      );

      socket.on(SOCKET_EVENTS.TYPING_STOP, async ({ conversationId }) => {
        socket.to(`conversation:${conversationId}`).emit(SOCKET_EVENTS.TYPING_STOP, {
          conversationId,
          userId,
        });

        try {
          const participants = await prisma.conversationParticipant.findMany({
            where: { conversationId },
            select: { userId: true },
          });
          participants.forEach((p) => {
            if (p.userId !== userId) {
              this.io.to(`user:${p.userId}`).emit(SOCKET_EVENTS.TYPING_STOP, {
                conversationId,
                userId,
              });
            }
          });
        } catch {}
      });

      // --- WEBRTC AUDIO CALL SIGNALING ---

      socket.on(SOCKET_EVENTS.CALL_INITIATE, async ({ recipientId, conversationId, callId, clientRequestId, callType }, callback) => {
        try {
          let call: any = null;
          if (callId) {
            call = await prisma.callRecord.findUnique({
              where: { id: callId },
              include: {
                caller: { include: { profile: true } },
                recipient: { include: { profile: true } },
              },
            });
          }
          if (!call) {
            call = await callsService.initiateCall(
              userId,
              recipientId,
              conversationId,
              clientRequestId,
              callType === 'VIDEO' ? ('VIDEO' as any) : ('AUDIO' as any)
            );
          }
          const resolvedType = call?.callType === 'VIDEO' || callType === 'VIDEO' ? 'VIDEO' : 'AUDIO';
          console.log(`📞 [CALL] Call initiated by ${userLabel} to recipient ${recipientId} (${resolvedType})`);
          this.io.to(`user:${recipientId}`).emit(SOCKET_EVENTS.CALL_INCOMING, {
            ...call,
            callId: call?.id || callId,
            callType: resolvedType,
            callerName: call?.caller?.profile?.displayName || 'Zookd Friend',
          });
          if (typeof callback === 'function') callback({ success: true, data: call });
        } catch (err: any) {
          if (typeof callback === 'function') callback({ success: false, error: err.message });
        }
      });

      socket.on(SOCKET_EVENTS.CALL_RINGING, async ({ callId, targetUserId }) => {
        await callsService.updateCallState(userId, callId, CallStatus.RINGING).catch(() => {});
        this.io.to(`user:${targetUserId}`).emit(SOCKET_EVENTS.CALL_RINGING, { callId, userId });
      });

      socket.on(SOCKET_EVENTS.CALL_OFFER, ({ callId, targetUserId, payload }) => {
        this.io.to(`user:${targetUserId}`).emit(SOCKET_EVENTS.CALL_OFFER, {
          callId,
          callerId: userId,
          payload,
        });
      });

      socket.on(SOCKET_EVENTS.CALL_ANSWER, ({ callId, targetUserId, payload }) => {
        this.io.to(`user:${targetUserId}`).emit(SOCKET_EVENTS.CALL_ANSWER, {
          callId,
          responderId: userId,
          payload,
        });
      });

      socket.on(SOCKET_EVENTS.CALL_ICE_CANDIDATE, ({ callId, targetUserId, payload }) => {
        this.io.to(`user:${targetUserId}`).emit(SOCKET_EVENTS.CALL_ICE_CANDIDATE, {
          callId,
          senderId: userId,
          payload,
        });
      });

      socket.on(SOCKET_EVENTS.CALL_ACCEPT, async ({ callId, targetUserId, deviceId }) => {
        try {
          await callsService.respondToCall(userId, callId, 'ACCEPT', deviceId);
        } catch (err: any) {
          const msg = String(err?.message || '');
          if (msg.includes('already accepted on another device') || msg.includes('Call has already')) {
            socket.emit(SOCKET_EVENTS.CALL_END, { callId, userId, reason: msg });
            return;
          }
          await callsService.updateCallState(userId, callId, CallStatus.CONNECTED).catch(() => {});
        }
        this.io.to(`user:${targetUserId}`).emit(SOCKET_EVENTS.CALL_ACCEPT, { callId, userId, deviceId });
      });

      socket.on(SOCKET_EVENTS.CALL_REJECT, async ({ callId, targetUserId }) => {
        try {
          await callsService.respondToCall(userId, callId, 'REJECT');
        } catch {
          await callsService.updateCallState(userId, callId, CallStatus.REJECTED).catch(() => {});
        }
        this.io.to(`user:${targetUserId}`).emit(SOCKET_EVENTS.CALL_REJECT, { callId, userId });
      });

      socket.on(SOCKET_EVENTS.CALL_CANCEL, async ({ callId, targetUserId }) => {
        const updated = await callsService.cancelCall(userId, callId).catch(async () => {
          return callsService.updateCallState(userId, callId, CallStatus.CANCELED).catch(() => null);
        });
        const peerId =
          targetUserId ||
          (updated && (updated.callerId === userId ? updated.recipientId : updated.callerId));
        if (peerId) {
          this.io.to(`user:${peerId}`).emit(SOCKET_EVENTS.CALL_CANCEL, { callId, userId });
        }
      });

      socket.on(SOCKET_EVENTS.CALL_BUSY, async ({ callId, targetUserId }) => {
        await callsService.updateCallState(userId, callId, CallStatus.BUSY).catch(() => {});
        this.io.to(`user:${targetUserId}`).emit(SOCKET_EVENTS.CALL_BUSY, { callId, userId });
      });

      socket.on(SOCKET_EVENTS.CALL_MUTE, ({ callId, targetUserId, isMuted }) => {
        this.io.to(`user:${targetUserId}`).emit(SOCKET_EVENTS.CALL_MUTE, { callId, userId, isMuted });
      });

      socket.on(
        SOCKET_EVENTS.CALL_MEDIA_STATE,
        async ({ callId, targetUserId, callSessionId, isMuted, isVideoEnabled, isScreenSharing, callType }) => {
          const payload = {
            callId,
            callSessionId,
            userId,
            ...(typeof isMuted === 'boolean' ? { isMuted } : {}),
            ...(typeof isVideoEnabled === 'boolean' ? { isVideoEnabled } : {}),
            ...(typeof isScreenSharing === 'boolean' ? { isScreenSharing } : {}),
            ...(callType ? { callType } : {}),
          };
          if (targetUserId) {
            this.io.to(`user:${targetUserId}`).emit(SOCKET_EVENTS.CALL_MEDIA_STATE, payload);
            return;
          }
          const sessionLookupId = callSessionId || callId;
          if (sessionLookupId) {
            const participants = await prisma.callParticipant
              .findMany({
                where: {
                  callSessionId: sessionLookupId,
                  userId: { not: userId },
                  status: { in: ['JOINED', 'INVITED'] },
                },
                select: { userId: true },
              })
              .catch(() => []);
            for (const p of participants) {
              this.io.to(`user:${p.userId}`).emit(SOCKET_EVENTS.CALL_MEDIA_STATE, payload);
            }
          }
        }
      );

      socket.on(SOCKET_EVENTS.CALL_UPGRADE_VIDEO, async ({ callId, targetUserId }) => {
        await callsService.upgradeToVideo(userId, callId).catch(() => {
          if (targetUserId) {
            this.io.to(`user:${targetUserId}`).emit(SOCKET_EVENTS.CALL_UPGRADE_VIDEO, {
              callId,
              userId,
              callType: 'VIDEO',
            });
          }
        });
      });

      socket.on(SOCKET_EVENTS.CALL_MEDIA_RELAY, ({ callId, targetUserId, kind, seq, ts, payload, iv, enc }) => {
        if (!callId || !targetUserId || !payload) return;
        this.io.to(`user:${targetUserId}`).emit(SOCKET_EVENTS.CALL_MEDIA_RELAY, {
          callId,
          senderId: userId,
          kind,
          seq,
          ts,
          payload,
          ...(iv ? { iv } : {}),
          ...(enc ? { enc } : {}),
        });
      });

      socket.on(
        SOCKET_EVENTS.CALL_SUBTITLE,
        async ({
          callId,
          targetUserId,
          callSessionId,
          speakerName,
          kind,
          sourceLang,
          isFinal,
          seq,
          ts,
          payload,
          iv,
          enc,
        }) => {
          if (!callId || !payload) return;
          const out = {
            callId,
            callSessionId,
            senderId: userId,
            speakerName,
            kind,
            sourceLang,
            isFinal: Boolean(isFinal),
            seq,
            ts,
            payload,
            ...(iv ? { iv } : {}),
            ...(enc ? { enc } : {}),
          };
          if (targetUserId) {
            this.io.to(`user:${targetUserId}`).emit(SOCKET_EVENTS.CALL_SUBTITLE, out);
            return;
          }
          const sessionLookupId = callSessionId || callId;
          if (sessionLookupId) {
            const participants = await prisma.callParticipant
              .findMany({
                where: {
                  callSessionId: sessionLookupId,
                  userId: { not: userId },
                  status: { in: ['JOINED', 'INVITED'] },
                },
                select: { userId: true },
              })
              .catch(() => []);
            for (const p of participants) {
              this.io.to(`user:${p.userId}`).emit(SOCKET_EVENTS.CALL_SUBTITLE, out);
            }
          }
        }
      );

      socket.on(SOCKET_EVENTS.CALL_END, async ({ callId, targetUserId, durationSeconds }) => {
        console.log(`📞 [CALL] Call ${callId} ended by ${userLabel} (duration: ${durationSeconds || 0}s)`);
        const updated = await callsService
          .updateCallState(userId, callId, CallStatus.ENDED, durationSeconds)
          .catch(() => null);
        const peerId =
          targetUserId ||
          (updated && (updated.callerId === userId ? updated.recipientId : updated.callerId));
        if (peerId) {
          this.io.to(`user:${peerId}`).emit(SOCKET_EVENTS.CALL_END, { callId, userId, durationSeconds });
        }
      });

      // --- DISCONNECT ---

      socket.on('disconnect', async () => {
        socketActiveConnections.dec();
        console.log(`🔌 [SOCKET] Disconnected: ${userLabel} [id: ${socket.id}]`);

        // Check if user has other active socket connections
        const activeSockets = await this.io.in(`user:${userId}`).fetchSockets();
        if (activeSockets.length === 0) {
          const now = new Date();
          await prisma.userProfile.updateMany({
            where: { userId },
            data: {
              isOnline: false,
              lastSeenAt: now,
            },
          });

          this.broadcastToFriends(userId, SOCKET_EVENTS.USER_OFFLINE, {
            userId,
            lastSeenAt: now.toISOString(),
          });
        }
      });
    });
  }

  private async broadcastToFriends(userId: string, event: string, payload: any) {
    try {
      const friendships = await prisma.friendship.findMany({
        where: { userId },
        select: { friendId: true },
      });

      friendships.forEach((f) => {
        this.io.to(`user:${f.friendId}`).emit(event, payload);
      });
    } catch (err) {
      console.error('Error broadcasting presence to friends:', err);
    }
  }

  // Force disconnect a permanently deleted user across all instances
  public evictUser(userId: string) {
    this.io.to(`user:${userId}`).emit(SOCKET_EVENTS.ACCOUNT_DELETED, {
      message: 'This account has been permanently deleted.',
    });
    this.io.in(`user:${userId}`).disconnectSockets(true);
  }

  public emitToUser(userId: string, event: string, payload: any): void {
    this.io.to(`user:${userId}`).emit(event, payload);
  }

  public emitAdminOtp(payload: any): void {
    this.io.to('admin:otps').emit(SOCKET_EVENTS.ADMIN_OTP, payload);
  }

  // Broadcast message lifecycle events (new, edit, delete) to active conversation room and participant user rooms
  public async broadcastMessageToConversation(
    conversationId: string,
    event: string,
    payload: any,
    excludeUserId?: string
  ): Promise<void> {
    try {
      // 1. Emit to conversation room (for currently open chat windows)
      this.io.to(`conversation:${conversationId}`).emit(event, payload);

      // 2. Also emit to individual user rooms of all participants (for chat list preview & notifications)
      const participants = await prisma.conversationParticipant.findMany({
        where: { conversationId },
        select: { userId: true },
      });

      participants.forEach((p) => {
        if (!excludeUserId || p.userId !== excludeUserId) {
          this.io.to(`user:${p.userId}`).emit(event, payload);
        }
      });
    } catch (err) {
      console.error('Error broadcasting message to conversation participants:', err);
    }
  }

  public getIo(): Server {
    return this.io;
  }
}


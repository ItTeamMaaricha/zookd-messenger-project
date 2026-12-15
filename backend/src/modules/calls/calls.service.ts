import crypto from 'crypto';
import { AccessToken } from 'livekit-server-sdk';
import { prisma } from '../../database/prisma.js';
import { env } from '../../config/env.js';
import { CallStatus, CallMode, NotificationType, SOCKET_EVENTS } from '@messenger/shared';
import { callsInitiatedTotal, callsEscalatedTotal } from '../../services/metrics.service.js';
import { notificationsService } from '../notifications/notifications.service.js';
import { SocketServer } from '../../sockets/socket.server.js';

export class CallsService {
  private formatCallRecord(call: any, status = call.status) {
    return {
      id: call.id,
      callerId: call.callerId,
      recipientId: call.recipientId,
      conversationId: call.conversationId,
      callSessionId: call.callSessionId,
      mode: (call.mode || CallMode.P2P) as CallMode,
      roomName: call.roomName,
      status: status as CallStatus,
      startedAt: call.startedAt?.toISOString() || null,
      endedAt: call.endedAt?.toISOString() || null,
      durationSeconds: call.durationSeconds,
      createdAt: call.createdAt.toISOString(),
      caller: { id: call.caller.id, profile: call.caller.profile },
      recipient: { id: call.recipient.id, profile: call.recipient.profile },
    };
  }

  private formatGroupCallSession(session: any, userId: string, status?: CallStatus) {
    const self = session.participants.find((participant: any) => participant.userId === userId);
    const startedAt = session.startedAt || session.createdAt;
    const participantStartedAt = self?.joinedAt || startedAt;
    const endedAt = self?.leftAt || session.endedAt;
    const callStatus =
      status ||
      (self?.status === 'INVITED'
        ? CallStatus.RINGING
        : self?.status === 'REJECTED'
          ? CallStatus.REJECTED
          : (session.status as CallStatus));
    const durationSeconds = self?.joinedAt
      ? Math.max(
          0,
          Math.floor(
            ((endedAt ? endedAt.getTime() : Date.now()) - participantStartedAt.getTime()) / 1000
          )
        )
      : 0;

    return {
      id: session.id,
      callerId: session.initiatorId,
      recipientId: userId,
      conversationId: session.conversationId,
      callSessionId: session.id,
      mode: CallMode.SFU_GROUP,
      roomName: session.roomName,
      e2eeKeySalt: session.e2eeKeySalt,
      status: callStatus,
      startedAt: self?.joinedAt?.toISOString() || startedAt?.toISOString() || null,
      endedAt: endedAt?.toISOString() || null,
      durationSeconds,
      createdAt: session.createdAt.toISOString(),
      caller: { id: session.initiator.id, profile: session.initiator.profile },
      recipient: {
        id: self?.user?.id || userId,
        profile: self?.user?.profile || null,
      },
    };
  }

  getIceServers() {
    const stunUrls = env.STUN_SERVERS.split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const iceServers: any[] = stunUrls.length > 0 ? [{ urls: stunUrls }] : [];

    if (env.TURN_SERVER_URL) {
      const turnUrls = env.TURN_SERVER_URL.split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (turnUrls.length > 0) {
        iceServers.push({
          urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls,
          ...(env.TURN_SERVER_USERNAME ? { username: env.TURN_SERVER_USERNAME } : {}),
          ...(env.TURN_SERVER_CREDENTIAL ? { credential: env.TURN_SERVER_CREDENTIAL } : {}),
        });
      }
    }

    return { iceServers };
  }

  async initiateCall(callerId: string, recipientId: string, conversationId?: string) {
    if (callerId === recipientId) {
      throw new Error('Cannot start a call with yourself');
    }

    const isFriend = await prisma.friendship.findFirst({
      where: { userId: callerId, friendId: recipientId },
    });
    if (!isFriend) {
      throw new Error('You must be accepted friends to call this user');
    }

    const isBlocked = await prisma.blockedUser.findFirst({
      where: {
        OR: [
          { blockerId: callerId, blockedId: recipientId },
          { blockerId: recipientId, blockedId: callerId },
        ],
      },
    });
    if (isBlocked) {
      throw new Error('Cannot call this user');
    }

    // Expire stale un-answered ringing calls older than 90s before starting a new call
    await prisma.callRecord
      .updateMany({
        where: {
          OR: [{ callerId }, { recipientId: callerId }],
          status: { in: [CallStatus.INITIATING, CallStatus.RINGING] },
          createdAt: { lt: new Date(Date.now() - 90 * 1000) },
        },
        data: { status: CallStatus.MISSED, endedAt: new Date() },
      })
      .catch(() => {});

    const { call, callerName } = await prisma.$transaction(async (tx) => {
      const session = await tx.callSession.create({
        data: {
          mode: CallMode.P2P,
          status: CallStatus.INITIATING,
          initiatorId: callerId,
          conversationId: conversationId || null,
          participants: {
            create: [
              { userId: callerId, status: 'JOINED', joinedAt: new Date() },
              { userId: recipientId, status: 'INVITED' },
            ],
          },
          events: {
            create: {
              actorUserId: callerId,
              eventType: 'CALL_INITIATED',
              metadata: { mode: CallMode.P2P, recipientId },
            },
          },
        },
      });

      const createdCall = await tx.callRecord.create({
        data: {
          callerId,
          recipientId,
          conversationId,
          callSessionId: session.id,
          mode: CallMode.P2P,
          status: CallStatus.INITIATING,
        },
        include: {
          caller: { include: { profile: true } },
          recipient: { include: { profile: true } },
        },
      });

      return {
        call: createdCall,
        callerName: createdCall.caller.profile?.displayName || 'Zookd Friend',
      };
    });

    callsInitiatedTotal.inc({ mode: CallMode.P2P });

    void notificationsService
      .notifyIncomingCall({
        callId: call.id,
        callerId,
        recipientId,
        callerName,
        callerAvatarUrl: call.caller.profile?.avatarUrl || null,
        conversationId: conversationId || null,
      })
      .catch(() => {});

    return {
      id: call.id,
      callerId: call.callerId,
      recipientId: call.recipientId,
      conversationId: call.conversationId,
      callSessionId: call.callSessionId,
      mode: CallMode.P2P,
      roomName: call.roomName,
      status: call.status as CallStatus,
      createdAt: call.createdAt.toISOString(),
      caller: {
        id: call.caller.id,
        profile: call.caller.profile,
      },
      recipient: {
        id: call.recipient.id,
        profile: call.recipient.profile,
      },
    };
  }

  async initiateGroupCall(initiatorId: string, conversationId: string) {
    const participant = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId: initiatorId } },
      include: {
        user: { include: { profile: true } },
        conversation: { include: { participants: true } },
      },
    });

    if (!participant) {
      throw new Error('Access denied to group conversation');
    }

    const roomName = `zookd_group_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const e2eeKeySalt = crypto.randomBytes(32).toString('base64');
    const otherUserIds = participant.conversation.participants
      .map((p) => p.userId)
      .filter((id) => id !== initiatorId);

    const session = await prisma.$transaction(async (tx) => {
      const created = await tx.callSession.create({
        data: {
          mode: CallMode.SFU_GROUP,
          status: CallStatus.CONNECTED,
          roomName,
          initiatorId,
          conversationId,
          e2eeKeySalt,
          startedAt: new Date(),
          participants: {
            create: [
              { userId: initiatorId, status: 'JOINED', joinedAt: new Date() },
              ...otherUserIds.map((uid) => ({ userId: uid, status: 'INVITED' })),
            ],
          },
          invitations: {
            create: otherUserIds.map((uid) => ({
              inviterId: initiatorId,
              inviteeId: uid,
              status: 'PENDING',
            })),
          },
          events: {
            create: {
              actorUserId: initiatorId,
              eventType: 'GROUP_CALL_CREATED',
              metadata: { roomName, inviteeCount: otherUserIds.length },
            },
          },
        },
        include: {
          participants: { include: { user: { include: { profile: true } } } },
        },
      });

      return created;
    });

    callsInitiatedTotal.inc({ mode: CallMode.SFU_GROUP });

    if (otherUserIds.length > 0) {
      void notificationsService
        .notifyGroupCallInvite({
          callId: session.id,
          callSessionId: session.id,
          inviterId: initiatorId,
          inviterName:
            participant.conversation.name ||
            participant.user?.profile?.displayName ||
            'Group Call',
          recipientIds: otherUserIds,
          conversationId,
          roomName,
          e2eeKeySalt,
        })
        .catch(() => {});
    }

    return {
      callSession: session,
      roomName,
      e2eeKeySalt,
      invitedUserIds: otherUserIds,
    };
  }

  /**
   * Escalates an active 1-on-1 P2P call into an SFU group call without terminating
   * the existing call between User A and User B, then invites User C (and others).
   */
  async escalateToGroupCall(actorUserId: string, callIdOrSessionId: string, inviteeUserIds: string[]) {
    const callRecord = await prisma.callRecord.findUnique({
      where: { id: callIdOrSessionId },
    });

    const sessionId = callRecord?.callSessionId || callIdOrSessionId;
    const session = await prisma.callSession.findUnique({
      where: { id: sessionId },
      include: { participants: true },
    });

    if (!session) {
      throw new Error('Active call session not found');
    }

    const isActorInCall = session.participants.some((p) => p.userId === actorUserId);
    if (!isActorInCall) {
      throw new Error('You are not a participant in this active call');
    }

    // Verify all invitees are accepted friends of actor and not blocked
    const distinctInvitees = Array.from(
      new Set(inviteeUserIds.filter((uid) => !session.participants.some((p) => p.userId === uid)))
    );

    for (const inviteeId of distinctInvitees) {
      const isFriend = await prisma.friendship.findFirst({
        where: { userId: actorUserId, friendId: inviteeId },
      });
      if (!isFriend) {
        throw new Error('You can only add accepted friends to an active call');
      }
      const isBlocked = await prisma.blockedUser.findFirst({
        where: {
          OR: [
            { blockerId: actorUserId, blockedId: inviteeId },
            { blockerId: inviteeId, blockedId: actorUserId },
          ],
        },
      });
      if (isBlocked) {
        throw new Error('Cannot invite blocked user to call');
      }
    }

    const roomName = session.roomName || `zookd_sfu_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const e2eeKeySalt = session.e2eeKeySalt || crypto.randomBytes(32).toString('base64');

    const updatedSession = await prisma.$transaction(async (tx) => {
      const updated = await tx.callSession.update({
        where: { id: session.id },
        data: {
          mode: CallMode.SFU_GROUP,
          roomName,
          e2eeKeySalt,
          status: CallStatus.CONNECTED,
          startedAt: session.startedAt || new Date(),
        },
      });

      for (const inviteeId of distinctInvitees) {
        await tx.callParticipant.upsert({
          where: { callSessionId_userId: { callSessionId: session.id, userId: inviteeId } },
          create: { callSessionId: session.id, userId: inviteeId, status: 'INVITED' },
          update: { status: 'INVITED' },
        });

        await tx.callInvitation.create({
          data: {
            callSessionId: session.id,
            inviterId: actorUserId,
            inviteeId,
            status: 'PENDING',
          },
        });
      }

      if (callRecord) {
        await tx.callRecord.update({
          where: { id: callRecord.id },
          data: { mode: CallMode.SFU_GROUP, roomName },
        });
      }

      await tx.callEvent.create({
        data: {
          callSessionId: session.id,
          actorUserId,
          eventType: 'CALL_ESCALATED_TO_SFU',
          metadata: { roomName, invitedUserIds: distinctInvitees },
        },
      });

      return tx.callSession.findUnique({
        where: { id: session.id },
        include: {
          participants: { include: { user: { include: { profile: true } } } },
        },
      });
    });

    callsEscalatedTotal.inc();

    const actor = await prisma.user.findUnique({
      where: { id: actorUserId },
      include: { profile: true },
    });

    if (distinctInvitees.length > 0) {
      void notificationsService
        .notifyGroupCallInvite({
          callId: callRecord?.id || session.id,
          callSessionId: session.id,
          inviterId: actorUserId,
          inviterName: actor?.profile?.displayName || 'Zookd Group Call',
          recipientIds: distinctInvitees,
          conversationId: session.conversationId || null,
          roomName,
          e2eeKeySalt,
        })
        .catch(() => {});
    }

    return {
      callId: callRecord?.id || session.id,
      callSession: updatedSession,
      roomName,
      e2eeKeySalt,
      existingParticipantIds: session.participants.map((p) => p.userId),
      invitedUserIds: distinctInvitees,
    };
  }

  async mintLiveKitToken(userId: string, callIdOrSessionId: string) {
    const callRecord = await prisma.callRecord.findUnique({
      where: { id: callIdOrSessionId },
    });
    const sessionId = callRecord?.callSessionId || callIdOrSessionId;

    const session = await prisma.callSession.findUnique({
      where: { id: sessionId },
      include: {
        participants: {
          include: { user: { include: { profile: true } } },
        },
      },
    });

    if (!session || !session.roomName) {
      throw new Error('Group call session not found');
    }

    if (session.endedAt || session.status === CallStatus.ENDED) {
      throw new Error('This call has already ended');
    }

    const participant = session.participants.find((p) => p.userId === userId);
    if (!participant) {
      throw new Error('You are not authorized to join this call room');
    }

    const hasLiveKit = Boolean(env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET);

    await prisma.$transaction([
      prisma.callParticipant.update({
        where: { id: participant.id },
        data: { status: 'JOINED', joinedAt: participant.joinedAt || new Date(), leftAt: null },
      }),
      prisma.callInvitation.updateMany({
        where: { callSessionId: session.id, inviteeId: userId, status: 'PENDING' },
        data: { status: 'ACCEPTED', respondedAt: new Date() },
      }),
      prisma.callEvent.create({
        data: {
          callSessionId: session.id,
          actorUserId: userId,
          eventType: hasLiveKit ? 'PARTICIPANT_JOINED_SFU' : 'PARTICIPANT_JOINED_MESH',
        },
      }),
    ]);

    const updatedParticipants = session.participants.map((p) =>
      p.userId === userId ? { ...p, status: 'JOINED' } : p
    );

    if (!hasLiveKit) {
      return {
        transport: 'WEBRTC_MESH' as const,
        token: null,
        livekitUrl: null,
        roomName: session.roomName,
        e2eeKeySalt: session.e2eeKeySalt,
        callId: callRecord?.id || session.id,
        callSessionId: session.id,
        participants: updatedParticipants,
      };
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });

    const at = new AccessToken(env.LIVEKIT_API_KEY!, env.LIVEKIT_API_SECRET!, {
      identity: userId,
      name: user?.profile?.displayName || 'Zookd User',
      ttl: '2h',
    });

    at.addGrant({
      roomJoin: true,
      room: session.roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    return {
      transport: 'LIVEKIT' as const,
      token: await at.toJwt(),
      livekitUrl: env.LIVEKIT_URL!,
      roomName: session.roomName,
      e2eeKeySalt: session.e2eeKeySalt,
      callId: callRecord?.id || session.id,
      callSessionId: session.id,
      participants: updatedParticipants,
    };
  }

  async updateCallState(
    userId: string,
    callId: string,
    status: CallStatus,
    durationSeconds?: number
  ) {
    if (!Object.values(CallStatus).includes(status)) {
      throw new Error('Invalid call status');
    }

    const call = await prisma.callRecord.findUnique({
      where: { id: callId },
    });

    if (!call) {
      return this.updateGroupCallState(userId, callId, status);
    }

    if (
      call.mode === CallMode.SFU_GROUP &&
      call.callSessionId &&
      call.callerId !== userId &&
      call.recipientId !== userId
    ) {
      return this.updateGroupCallState(userId, call.callSessionId, status);
    }

    if (call.callerId !== userId && call.recipientId !== userId) {
      throw new Error('Call record not found or access denied');
    }
    if (call.mode === CallMode.SFU_GROUP && call.callSessionId && status === CallStatus.ENDED) {
      return this.updateGroupCallState(userId, call.callSessionId, status);
    }

    const terminalStatuses = new Set<string>([
      CallStatus.ENDED,
      CallStatus.REJECTED,
      CallStatus.CANCELED,
      CallStatus.BUSY,
      CallStatus.MISSED,
      CallStatus.FAILED,
    ]);
    if (call.status === status || terminalStatuses.has(call.status)) {
      const current = await prisma.callRecord.findUnique({
        where: { id: callId },
        include: {
          caller: { include: { profile: true } },
          recipient: { include: { profile: true } },
        },
      });
      if (!current) throw new Error('Call record not found or access denied');
      return this.formatCallRecord(current);
    }

    const updated = await prisma.callRecord.update({
      where: { id: callId },
      data: {
        status,
        durationSeconds: durationSeconds ?? call.durationSeconds,
        ...(status === CallStatus.CONNECTED && !call.startedAt && { startedAt: new Date() }),
        ...([
          CallStatus.ENDED,
          CallStatus.REJECTED,
          CallStatus.CANCELED,
          CallStatus.BUSY,
          CallStatus.MISSED,
          CallStatus.FAILED,
        ].includes(status as CallStatus) && { endedAt: new Date() }),
      },
      include: {
        caller: { include: { profile: true } },
        recipient: { include: { profile: true } },
      },
    });

    if (call.callSessionId) {
      const session = await prisma.callSession.findUnique({
        where: { id: call.callSessionId },
        select: { initiatorId: true },
      });
      const isTerminal = [
        CallStatus.ENDED,
        CallStatus.REJECTED,
        CallStatus.CANCELED,
        CallStatus.MISSED,
        CallStatus.FAILED,
      ].includes(status as CallStatus);
      const isGroupParticipantLeaving =
        call.mode === CallMode.SFU_GROUP && session?.initiatorId !== userId && status === CallStatus.ENDED;

      if (isGroupParticipantLeaving) {
        await prisma.callParticipant.updateMany({
          where: { callSessionId: call.callSessionId, userId },
          data: { status: 'LEFT', leftAt: new Date() },
        });
        await prisma.callEvent.create({
          data: {
            callSessionId: call.callSessionId,
            actorUserId: userId,
            eventType: 'PARTICIPANT_LEFT_SFU',
          },
        });
      } else {
        await prisma.callSession
          .update({
            where: { id: call.callSessionId },
            data: {
              status,
              ...(status === CallStatus.CONNECTED && { startedAt: updated.startedAt || new Date() }),
              ...(isTerminal && { endedAt: new Date() }),
            },
          })
          .catch(() => {});

        if (call.mode === CallMode.SFU_GROUP && status === CallStatus.ENDED) {
          await prisma.callParticipant.updateMany({
            where: { callSessionId: call.callSessionId, status: 'JOINED' },
            data: { status: 'LEFT', leftAt: new Date() },
          });
          const participants = await prisma.callParticipant.findMany({
            where: { callSessionId: call.callSessionId },
            select: { userId: true },
          });
          for (const participant of participants) {
            if (participant.userId !== userId) {
              SocketServer.getInstance()?.emitToUser(participant.userId, SOCKET_EVENTS.CALL_END, {
                callId: call.id,
                userId,
              });
            }
          }
        }
      }
    }

    const actorIsCaller = userId === updated.callerId;
    const peerId = actorIsCaller ? updated.recipientId : updated.callerId;
    const actorName = actorIsCaller
      ? updated.caller.profile?.displayName || 'Zookd Friend'
      : updated.recipient.profile?.displayName || 'Zookd Friend';

    if (status === CallStatus.CONNECTED) {
      void notificationsService.notifyCallDismissSilent(updated.recipientId, updated.id, 'CONNECTED');
      void notificationsService.notifyCallDismissSilent(updated.callerId, updated.id, 'CONNECTED');
    } else if (status === CallStatus.MISSED || (status === CallStatus.CANCELED && actorIsCaller)) {
      void notificationsService
        .notifyCallTerminal({
          callId: updated.id,
          recipientId: updated.recipientId,
          actorId: updated.callerId,
          actorName: updated.caller.profile?.displayName || 'Zookd Friend',
          type: NotificationType.CALL_MISSED,
          conversationId: updated.conversationId,
        })
        .catch(() => {});
    } else if (status === CallStatus.REJECTED) {
      void notificationsService
        .notifyCallTerminal({
          callId: updated.id,
          recipientId: peerId,
          actorId: userId,
          actorName,
          type: NotificationType.CALL_REJECTED,
          conversationId: updated.conversationId,
        })
        .catch(() => {});
    } else if (status === CallStatus.ENDED || status === CallStatus.FAILED) {
      void notificationsService.notifyCallDismissSilent(updated.recipientId, updated.id, status);
      void notificationsService.notifyCallDismissSilent(updated.callerId, updated.id, status);
    }

    return {
      id: updated.id,
      callerId: updated.callerId,
      recipientId: updated.recipientId,
      conversationId: updated.conversationId,
      callSessionId: updated.callSessionId,
      mode: updated.mode as CallMode,
      roomName: updated.roomName,
      status: updated.status as CallStatus,
      startedAt: updated.startedAt?.toISOString() || null,
      endedAt: updated.endedAt?.toISOString() || null,
      durationSeconds: updated.durationSeconds,
      createdAt: updated.createdAt.toISOString(),
      caller: { id: updated.caller.id, profile: updated.caller.profile },
      recipient: { id: updated.recipient.id, profile: updated.recipient.profile },
    };
  }

  async getCallHistory(userId: string) {
    const [calls, groupSessions] = await Promise.all([
      prisma.callRecord.findMany({
        where: {
          OR: [{ callerId: userId }, { recipientId: userId }],
          mode: { not: CallMode.SFU_GROUP },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          caller: { include: { profile: true } },
          recipient: { include: { profile: true } },
        },
      }),
      prisma.callSession.findMany({
        where: {
          mode: CallMode.SFU_GROUP,
          participants: {
            some: { userId, status: { in: ['JOINED', 'LEFT', 'REJECTED'] } },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
        include: {
          initiator: { include: { profile: true } },
          participants: {
            where: { userId },
            include: { user: { include: { profile: true } } },
          },
        },
      }),
    ]);

    const directCalls = calls.map((c) => ({
      id: c.id,
      callerId: c.callerId,
      recipientId: c.recipientId,
      conversationId: c.conversationId,
      callSessionId: c.callSessionId,
      mode: (c.mode || CallMode.P2P) as CallMode,
      roomName: c.roomName,
      status: c.status as CallStatus,
      startedAt: c.startedAt?.toISOString() || null,
      endedAt: c.endedAt?.toISOString() || null,
      durationSeconds: c.durationSeconds,
      createdAt: c.createdAt.toISOString(),
      caller: { id: c.caller.id, profile: c.caller.profile },
      recipient: { id: c.recipient.id, profile: c.recipient.profile },
    }));
    const groupCalls = groupSessions.map((session) =>
      this.formatGroupCallSession(session, userId)
    );

    return [...directCalls, ...groupCalls]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 50);
  }

  async getActiveCall(userId: string) {
    // Auto-expire ringing calls older than 90s first so reopened apps don't resurrect stale calls
    const staleRingCutoff = new Date(Date.now() - 90 * 1000);
    await prisma.callRecord
      .updateMany({
        where: {
          status: { in: [CallStatus.INITIATING, CallStatus.RINGING] },
          createdAt: { lt: staleRingCutoff },
        },
        data: { status: CallStatus.MISSED, endedAt: new Date() },
      })
      .catch(() => {});

    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const activeRecord = await prisma.callRecord.findFirst({
      where: {
        OR: [{ callerId: userId }, { recipientId: userId }],
        status: {
          in: [
            CallStatus.INITIATING,
            CallStatus.RINGING,
            CallStatus.CONNECTING,
            CallStatus.CONNECTED,
            CallStatus.RECONNECTING,
          ],
        },
        createdAt: { gte: twoHoursAgo },
      },
      orderBy: { createdAt: 'desc' },
      include: {
        caller: { include: { profile: true } },
        recipient: { include: { profile: true } },
      },
    });

    if (activeRecord) {
      return {
        id: activeRecord.id,
        callerId: activeRecord.callerId,
        recipientId: activeRecord.recipientId,
        conversationId: activeRecord.conversationId,
        callSessionId: activeRecord.callSessionId,
        mode: (activeRecord.mode || CallMode.P2P) as CallMode,
        roomName: activeRecord.roomName,
        status: activeRecord.status as CallStatus,
        startedAt: activeRecord.startedAt?.toISOString() || null,
        endedAt: activeRecord.endedAt?.toISOString() || null,
        durationSeconds: activeRecord.durationSeconds,
        createdAt: activeRecord.createdAt.toISOString(),
        caller: { id: activeRecord.caller.id, profile: activeRecord.caller.profile },
        recipient: { id: activeRecord.recipient.id, profile: activeRecord.recipient.profile },
      };
    }

    const activeGroupSession = await prisma.callSession.findFirst({
      where: {
        mode: CallMode.SFU_GROUP,
        endedAt: null,
        status: { in: [CallStatus.CONNECTING, CallStatus.CONNECTED, CallStatus.RECONNECTING] },
        AND: [
          { participants: { some: { userId, status: { in: ['JOINED', 'INVITED'] } } } },
          { participants: { some: { userId: { not: userId }, status: 'JOINED' } } },
        ],
        createdAt: { gte: twoHoursAgo },
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        initiator: { include: { profile: true } },
        participants: {
          where: { userId },
          include: { user: { include: { profile: true } } },
        },
      },
    });

    if (activeGroupSession) {
      return this.formatGroupCallSession(activeGroupSession, userId);
    }
    return null;
  }

  private async updateGroupCallState(
    userId: string,
    callSessionId: string,
    status: CallStatus
  ) {
    const session = await prisma.callSession.findUnique({
      where: { id: callSessionId },
      include: {
        initiator: { include: { profile: true } },
        participants: {
          include: { user: { include: { profile: true } } },
        },
      },
    });

    if (!session) {
      throw new Error('Call record not found or access denied');
    }

    const participant = session.participants.find((item) => item.userId === userId);
    if (!participant || participant.status === 'INVITED') {
      throw new Error('Call record not found or access denied');
    }

    const isEnding = status === CallStatus.ENDED;
    if (isEnding && (participant.status === 'LEFT' || participant.status === 'REJECTED')) {
      return this.formatGroupCallSession(session, userId, CallStatus.ENDED);
    }
    if (isEnding && session.endedAt) {
      return this.formatGroupCallSession(session, userId, CallStatus.ENDED);
    }
    const now = new Date();
    let responseStatus = status;
    let updatedSession = session;

    let sessionEndedForAll = isEnding && session.initiatorId === userId;

    if (isEnding && session.initiatorId !== userId) {
      await prisma.$transaction([
        prisma.callParticipant.updateMany({
          where: { callSessionId, userId, status: 'JOINED' },
          data: { status: 'LEFT', leftAt: now },
        }),
        prisma.callEvent.create({
          data: {
            callSessionId,
            actorUserId: userId,
            eventType: 'PARTICIPANT_LEFT_SFU',
          },
        }),
      ]);
      const remainingJoined = await prisma.callParticipant.count({
        where: { callSessionId, status: 'JOINED' },
      });
      if (remainingJoined === 0) {
        sessionEndedForAll = true;
        updatedSession = await prisma.callSession.update({
          where: { id: callSessionId },
          data: { status: CallStatus.ENDED, endedAt: now },
          include: {
            initiator: { include: { profile: true } },
            participants: {
              include: { user: { include: { profile: true } } },
            },
          },
        });
      } else {
        for (const p of session.participants) {
          if (p.userId !== userId) {
            SocketServer.getInstance()?.emitToUser(p.userId, SOCKET_EVENTS.CALL_PARTICIPANT_LEFT, {
              callId: callSessionId,
              callSessionId,
              userId,
            });
          }
        }
      }
    } else {
      updatedSession = await prisma.callSession.update({
        where: { id: callSessionId },
        data: {
          status,
          ...(status === CallStatus.CONNECTED && { startedAt: session.startedAt || now }),
          ...(isEnding && { endedAt: now }),
        },
        include: {
          initiator: { include: { profile: true } },
          participants: {
            include: { user: { include: { profile: true } } },
          },
        },
      });
    }

    if (sessionEndedForAll) {
      await prisma.$transaction([
        prisma.callParticipant.updateMany({
          where: { callSessionId, status: { in: ['JOINED', 'INVITED'] } },
          data: { status: 'LEFT', leftAt: now },
        }),
        prisma.callInvitation.updateMany({
          where: { callSessionId, status: 'PENDING' },
          data: { status: 'EXPIRED', respondedAt: now },
        }),
      ]);
      const linkedCalls = await prisma.callRecord.findMany({
        where: { callSessionId },
        select: { id: true },
      });
      const callIds = new Set([callSessionId, ...linkedCalls.map((call) => call.id)]);
      for (const item of session.participants) {
        if (item.userId !== userId) {
          for (const cid of callIds) {
            SocketServer.getInstance()?.emitToUser(item.userId, SOCKET_EVENTS.CALL_END, {
              callId: cid,
              userId,
            });
            void notificationsService.notifyCallDismissSilent(item.userId, cid, CallStatus.ENDED);
          }
        }
      }
    }

    if (isEnding) {
      await prisma.callRecord.updateMany({
        where: {
          callSessionId,
          ...(sessionEndedForAll
            ? {}
            : { OR: [{ callerId: userId }, { recipientId: userId }] }),
          status: {
            in: [
              CallStatus.INITIATING,
              CallStatus.RINGING,
              CallStatus.CONNECTING,
              CallStatus.CONNECTED,
              CallStatus.RECONNECTING,
            ],
          },
        },
        data: {
          status: CallStatus.ENDED,
          endedAt: now,
          durationSeconds: session.startedAt
            ? Math.max(0, Math.floor((now.getTime() - session.startedAt.getTime()) / 1000))
            : 0,
        },
      });
    }

    if (isEnding) responseStatus = CallStatus.ENDED;
    return this.formatGroupCallSession(updatedSession, userId, responseStatus);
  }

  async respondToCall(userId: string, callId: string, action: 'ACCEPT' | 'REJECT') {
    const call = await prisma.callRecord.findUnique({
      where: { id: callId },
      include: {
        caller: { include: { profile: true } },
        recipient: { include: { profile: true } },
      },
    });

    if (!call || (call.callerId !== userId && call.recipientId !== userId)) {
      throw new Error('Call not found or access denied');
    }
    if (call.recipientId !== userId) {
      throw new Error('Only the call recipient can answer or reject this call');
    }

    const terminalStates = new Set<string>([
      CallStatus.ENDED,
      CallStatus.REJECTED,
      CallStatus.CANCELED,
      CallStatus.BUSY,
      CallStatus.MISSED,
      CallStatus.FAILED,
    ]);

    if (terminalStates.has(call.status)) {
      throw new Error(`Call has already ${call.status.toLowerCase()}`);
    }

    const nextStatus = action === 'ACCEPT' ? CallStatus.CONNECTED : CallStatus.REJECTED;
    if (call.status === nextStatus) {
      return this.formatCallRecord(call);
    }
    const updated = await this.updateCallState(userId, callId, nextStatus);

    const peerId = call.callerId === userId ? call.recipientId : call.callerId;
    const socketServer = SocketServer.getInstance();
    if (socketServer) {
      socketServer.emitToUser(
        peerId,
        action === 'ACCEPT' ? SOCKET_EVENTS.CALL_ACCEPT : SOCKET_EVENTS.CALL_REJECT,
        { callId, userId }
      );
      if (action === 'REJECT') {
        // Also dismiss incoming ringing banner on the recipient's other active devices
        socketServer.emitToUser(userId, SOCKET_EVENTS.CALL_REJECT, { callId, userId });
      }
    }

    return updated;
  }

  async respondToGroupInvitation(
    userId: string,
    callSessionId: string,
    action: 'ACCEPT' | 'REJECT'
  ) {
    const invitation = await prisma.callInvitation.findFirst({
      where: { callSessionId, inviteeId: userId },
    });

    if (!invitation) {
      throw new Error('Group call invitation not found');
    }

    if (invitation.status === (action === 'ACCEPT' ? 'ACCEPTED' : 'REJECTED')) {
      return { callSessionId, status: invitation.status };
    }
    if (invitation.status !== 'PENDING') {
      throw new Error('Group call invitation is no longer active');
    }

    const now = new Date();
    const nextStatus = action === 'ACCEPT' ? 'ACCEPTED' : 'REJECTED';
    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.callInvitation.updateMany({
        where: { id: invitation.id, status: 'PENDING' },
        data: { status: nextStatus, respondedAt: now },
      });
      if (result.count !== 1) {
        const latest = await tx.callInvitation.findUnique({ where: { id: invitation.id } });
        if (latest?.status === nextStatus) {
          return { callSessionId, status: latest.status };
        }
        throw new Error('Group call invitation is no longer active');
      }

      await tx.callParticipant.updateMany({
        where: { callSessionId, userId },
        data:
          action === 'ACCEPT'
            ? { status: 'JOINED', joinedAt: now, leftAt: null }
            : { status: 'REJECTED', leftAt: now },
      });
      await tx.callEvent.create({
        data: {
          callSessionId,
          actorUserId: userId,
          eventType: action === 'ACCEPT' ? 'INVITATION_ACCEPTED' : 'INVITATION_REJECTED',
        },
      });
      return { callSessionId, status: nextStatus };
    });

    return updated;
  }
}

export const callsService = new CallsService();

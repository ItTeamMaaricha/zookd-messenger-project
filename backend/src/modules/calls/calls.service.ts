import crypto from 'crypto';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';
import { prisma } from '../../database/prisma.js';
import { env } from '../../config/env.js';
import { CallSettings, CallStatus, CallMode, CallType, NotificationType, SOCKET_EVENTS } from '@messenger/shared';
import { callsInitiatedTotal, callsEscalatedTotal } from '../../services/metrics.service.js';
import { notificationsService } from '../notifications/notifications.service.js';
import { SocketServer } from '../../sockets/socket.server.js';

const TERMINAL_CALL_STATUSES = new Set<string>([
  CallStatus.ENDED,
  CallStatus.REJECTED,
  CallStatus.CANCELED,
  CallStatus.BUSY,
  CallStatus.MISSED,
  CallStatus.FAILED,
]);

function getLiveKitRoomService(): RoomServiceClient | null {
  if (!env.LIVEKIT_URL || !env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET) {
    return null;
  }
  const httpUrl = env.LIVEKIT_URL.replace(/^wss:\/\//i, 'https://').replace(/^ws:\/\//i, 'http://');
  return new RoomServiceClient(httpUrl, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
}

export class CallsService {
  private formatCallRecord(call: any, status = call.status) {
    return {
      id: call.id,
      callerId: call.callerId,
      recipientId: call.recipientId,
      conversationId: call.conversationId,
      callSessionId: call.callSessionId,
      clientRequestId: call.clientRequestId || null,
      acceptedDeviceId: call.acceptedDeviceId || null,
      mode: (call.mode || CallMode.P2P) as CallMode,
      callType: (call.callType || CallType.AUDIO) as CallType,
      roomName: call.roomName,
      status: status as CallStatus,
      startedAt: call.startedAt?.toISOString() || null,
      endedAt: call.endedAt?.toISOString() || null,
      expiresAt: call.expiresAt?.toISOString() || null,
      durationSeconds: call.durationSeconds,
      createdAt: call.createdAt.toISOString(),
      caller: { id: call.caller.id, profile: call.caller.profile },
      recipient: { id: call.recipient.id, profile: call.recipient.profile },
    };
  }

  private subtitleTranslationCache = new Map<string, string>();

  async getCallSettings(userId: string): Promise<CallSettings> {
    const existing = await prisma.callSetting.findUnique({ where: { userId } });
    if (!existing) {
      return {
        allowCallsFrom: 'FRIENDS_ONLY',
        allowGroupInvites: true,
        lowDataMode: false,
        subtitlesEnabled: false,
        spokenLanguage: 'en-US',
        subtitleLanguage: 'en',
        showOriginalSubtitles: true,
        subtitleTextSize: 'MEDIUM',
      };
    }
    return {
      allowCallsFrom: existing.allowCallsFrom === 'NOBODY' ? 'NOBODY' : 'FRIENDS_ONLY',
      allowGroupInvites: existing.allowGroupInvites,
      lowDataMode: existing.lowDataMode,
      subtitlesEnabled: existing.subtitlesEnabled,
      spokenLanguage: existing.spokenLanguage || 'en-US',
      subtitleLanguage: existing.subtitleLanguage || 'en',
      showOriginalSubtitles: existing.showOriginalSubtitles,
      subtitleTextSize:
        existing.subtitleTextSize === 'SMALL' || existing.subtitleTextSize === 'LARGE'
          ? existing.subtitleTextSize
          : 'MEDIUM',
      updatedAt: existing.updatedAt.toISOString(),
    };
  }

  async updateCallSettings(
    userId: string,
    input: Partial<CallSettings>
  ): Promise<CallSettings> {
    const row = await prisma.callSetting.upsert({
      where: { userId },
      create: {
        userId,
        allowCallsFrom: input.allowCallsFrom || 'FRIENDS_ONLY',
        allowGroupInvites: input.allowGroupInvites ?? true,
        lowDataMode: input.lowDataMode ?? false,
        subtitlesEnabled: input.subtitlesEnabled ?? false,
        spokenLanguage: input.spokenLanguage || 'en-US',
        subtitleLanguage: input.subtitleLanguage || 'en',
        showOriginalSubtitles: input.showOriginalSubtitles ?? true,
        subtitleTextSize: input.subtitleTextSize || 'MEDIUM',
      },
      update: {
        ...(input.allowCallsFrom !== undefined ? { allowCallsFrom: input.allowCallsFrom } : {}),
        ...(input.allowGroupInvites !== undefined ? { allowGroupInvites: input.allowGroupInvites } : {}),
        ...(input.lowDataMode !== undefined ? { lowDataMode: input.lowDataMode } : {}),
        ...(input.subtitlesEnabled !== undefined ? { subtitlesEnabled: input.subtitlesEnabled } : {}),
        ...(input.spokenLanguage !== undefined ? { spokenLanguage: input.spokenLanguage } : {}),
        ...(input.subtitleLanguage !== undefined ? { subtitleLanguage: input.subtitleLanguage } : {}),
        ...(input.showOriginalSubtitles !== undefined
          ? { showOriginalSubtitles: input.showOriginalSubtitles }
          : {}),
        ...(input.subtitleTextSize !== undefined ? { subtitleTextSize: input.subtitleTextSize } : {}),
      },
    });
    const formatted: CallSettings = {
      allowCallsFrom: row.allowCallsFrom === 'NOBODY' ? 'NOBODY' : 'FRIENDS_ONLY',
      allowGroupInvites: row.allowGroupInvites,
      lowDataMode: row.lowDataMode,
      subtitlesEnabled: row.subtitlesEnabled,
      spokenLanguage: row.spokenLanguage || 'en-US',
      subtitleLanguage: row.subtitleLanguage || 'en',
      showOriginalSubtitles: row.showOriginalSubtitles,
      subtitleTextSize:
        row.subtitleTextSize === 'SMALL' || row.subtitleTextSize === 'LARGE'
          ? row.subtitleTextSize
          : 'MEDIUM',
      updatedAt: row.updatedAt.toISOString(),
    };
    SocketServer.getInstance()?.emitToUser(userId, SOCKET_EVENTS.CALL_SETTINGS_UPDATED, formatted);
    return formatted;
  }

  async translateSubtitleText(
    text: string,
    targetLang: string,
    sourceLang = 'auto'
  ): Promise<{ translatedText: string; detectedSourceLang?: string }> {
    const clean = text.trim().slice(0, 1000);
    if (!clean) return { translatedText: '' };

    const normTarget = (targetLang || 'en').split('-')[0].toLowerCase();
    const normSource = sourceLang && sourceLang !== 'auto' ? sourceLang.split('-')[0].toLowerCase() : 'auto';
    if (normSource !== 'auto' && normSource === normTarget) {
      return { translatedText: clean, detectedSourceLang: normSource };
    }

    const cacheKey = `${normSource}|${normTarget}|${clean}`;
    const cached = this.subtitleTranslationCache.get(cacheKey);
    if (cached) {
      return { translatedText: cached, detectedSourceLang: normSource === 'auto' ? undefined : normSource };
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
        normSource
      )}&tl=${encodeURIComponent(normTarget)}&dt=t&q=${encodeURIComponent(clean)}`;
      const res = await fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
      if (res.ok) {
        const data = (await res.json()) as any;
        if (Array.isArray(data?.[0])) {
          const translatedText = data[0].map((part: any) => part?.[0] || '').join('').trim();
          const detectedSourceLang = typeof data?.[2] === 'string' ? data[2] : undefined;
          if (translatedText) {
            if (this.subtitleTranslationCache.size > 400) {
              this.subtitleTranslationCache.clear();
            }
            this.subtitleTranslationCache.set(cacheKey, translatedText);
            return { translatedText, detectedSourceLang };
          }
        }
      }
    } catch {}

    try {
      if (normSource !== 'auto') {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2500);
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
          clean
        )}&langpair=${encodeURIComponent(normSource)}|${encodeURIComponent(normTarget)}`;
        const res = await fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
        if (res.ok) {
          const data = (await res.json()) as any;
          const translatedText = data?.responseData?.translatedText;
          if (typeof translatedText === 'string' && translatedText.trim()) {
            return { translatedText: translatedText.trim(), detectedSourceLang: normSource };
          }
        }
      }
    } catch {}

    return { translatedText: clean, detectedSourceLang: normSource === 'auto' ? undefined : normSource };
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
      callType: (session.callType || CallType.AUDIO) as CallType,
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

  private dynamicTurnCache: { expiresAt: number; iceServers: any[] } | null = null;

  private hasTurnServer(iceServers: any[]): boolean {
    return iceServers.some((entry) => {
      const urls = Array.isArray(entry?.urls) ? entry.urls : [entry?.urls];
      return urls.some((u: any) => typeof u === 'string' && /^turns?:/i.test(u.trim()));
    });
  }

  getIceServers() {
    const stunUrls = env.STUN_SERVERS.split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const iceServers: any[] = stunUrls.length > 0 ? [{ urls: stunUrls }] : [];

    if (env.ICE_SERVERS_JSON) {
      try {
        const parsed = JSON.parse(env.ICE_SERVERS_JSON);
        if (Array.isArray(parsed)) {
          for (const entry of parsed) {
            if (entry && entry.urls) iceServers.push(entry);
          }
        }
      } catch {}
    }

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

    return {
      iceServers,
      hasTurnRelay: this.hasTurnServer(iceServers),
    };
  }

  async resolveIceServers() {
    const base = this.getIceServers();
    const now = Date.now();
    if (this.dynamicTurnCache && this.dynamicTurnCache.expiresAt > now) {
      const combined = [...base.iceServers, ...this.dynamicTurnCache.iceServers];
      return {
        iceServers: combined,
        hasTurnRelay: this.hasTurnServer(combined),
      };
    }

    const extraServers: any[] = [];

    // 1. Metered.ca free / hosted TURN REST API
    const domain = env.METERED_TURN_DOMAIN?.trim();
    const apiKey = env.METERED_TURN_API_KEY?.trim();
    if (domain && apiKey) {
      try {
        const url = `https://${domain.replace(/^https?:\/\//i, '')}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        const response = await fetch(url, { signal: controller.signal }).finally(() => clearTimeout(timer));
        if (response.ok) {
          const list = (await response.json()) as any[];
          if (Array.isArray(list)) {
            for (const item of list) {
              if (item && item.urls) extraServers.push(item);
            }
          }
        }
      } catch {}
    }

    // 2. Cloudflare Calls free / hosted TURN credentials API
    const cfTokenId = env.CLOUDFLARE_TURN_TOKEN_ID?.trim();
    const cfApiToken = env.CLOUDFLARE_TURN_API_TOKEN?.trim();
    if (cfTokenId && cfApiToken) {
      try {
        const url = `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(cfTokenId)}/credentials/generate-ice-credentials`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3000);
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfApiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ttl: 86400 }),
          signal: controller.signal,
        }).finally(() => clearTimeout(timer));
        if (response.ok) {
          const data = (await response.json()) as any;
          if (Array.isArray(data?.iceServers)) {
            for (const item of data.iceServers) {
              if (item && item.urls) extraServers.push(item);
            }
          } else if (data?.iceServers?.urls) {
            extraServers.push(data.iceServers);
          }
        }
      } catch {}
    }

    if (extraServers.length > 0) {
      this.dynamicTurnCache = {
        expiresAt: now + 5 * 60 * 1000,
        iceServers: extraServers,
      };
      const combined = [...base.iceServers, ...extraServers];
      return {
        iceServers: combined,
        hasTurnRelay: this.hasTurnServer(combined),
      };
    }

    return base;
  }

  async initiateCall(
    callerId: string,
    recipientId: string,
    conversationId?: string,
    clientRequestId?: string,
    callType: CallType = CallType.AUDIO
  ) {
    if (callerId === recipientId) {
      throw new Error('Cannot start a call with yourself');
    }

    if (clientRequestId) {
      const existingByReq = await prisma.callRecord.findFirst({
        where: {
          callerId,
          clientRequestId,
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
        include: {
          caller: { include: { profile: true } },
          recipient: { include: { profile: true } },
        },
      });
      if (existingByReq) {
        return this.formatCallRecord(existingByReq);
      }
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

    const recipientSetting = await prisma.callSetting
      .findUnique({ where: { userId: recipientId } })
      .catch(() => null);
    if (recipientSetting?.allowCallsFrom === 'NOBODY') {
      throw new Error('Recipient is not accepting voice calls right now');
    }

    const ringTimeoutMs = env.CALL_RING_TIMEOUT_SECONDS * 1000;
    const expiresAt = new Date(Date.now() + ringTimeoutMs);

    // Expire stale un-answered ringing calls older than timeout before starting a new call
    await prisma.callRecord
      .updateMany({
        where: {
          OR: [{ callerId }, { recipientId: callerId }],
          status: { in: [CallStatus.INITIATING, CallStatus.RINGING] },
          createdAt: { lt: new Date(Date.now() - ringTimeoutMs) },
        },
        data: { status: CallStatus.MISSED, endedAt: new Date() },
      })
      .catch(() => {});

    const { call, callerName } = await prisma.$transaction(async (tx) => {
      const session = await tx.callSession.create({
        data: {
          mode: CallMode.P2P,
          callType,
          status: CallStatus.INITIATING,
          initiatorId: callerId,
          conversationId: conversationId || null,
          clientRequestId: clientRequestId || null,
          expiresAt,
          maxParticipants: env.LIVEKIT_DEFAULT_MAX_PARTICIPANTS,
          keyEpoch: 1,
          participants: {
            create: [
              { userId: callerId, role: 'HOST', status: 'JOINED', joinedAt: new Date() },
              { userId: recipientId, role: 'PARTICIPANT', status: 'INVITED' },
            ],
          },
          events: {
            create: {
              actorUserId: callerId,
              eventType: 'CALL_INITIATED',
              metadata: { mode: CallMode.P2P, callType, recipientId },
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
          clientRequestId: clientRequestId || null,
          expiresAt,
          mode: CallMode.P2P,
          callType,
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
        callType,
      })
      .catch(() => {});

    return {
      ...this.formatCallRecord(call),
      keyEpoch: 1,
    };
  }

  async initiateGroupCall(
    initiatorId: string,
    conversationId: string,
    callType: CallType = CallType.AUDIO
  ) {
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
    const maxParticipants = env.LIVEKIT_DEFAULT_MAX_PARTICIPANTS;
    const rawOtherUserIds = participant.conversation.participants
      .map((p) => p.userId)
      .filter((id) => id !== initiatorId);

    const optOutSettings = await prisma.callSetting
      .findMany({
        where: {
          userId: { in: rawOtherUserIds },
          OR: [{ allowGroupInvites: false }, { allowCallsFrom: 'NOBODY' }],
        },
        select: { userId: true },
      })
      .catch(() => []);
    const blockedInviteIds = new Set(optOutSettings.map((s) => s.userId));
    const otherUserIds = rawOtherUserIds
      .filter((id) => !blockedInviteIds.has(id))
      .slice(0, Math.max(0, maxParticipants - 1));

    const session = await prisma.$transaction(async (tx) => {
      const created = await tx.callSession.create({
        data: {
          mode: CallMode.SFU_GROUP,
          callType,
          status: CallStatus.CONNECTED,
          roomName,
          initiatorId,
          conversationId,
          keyEpoch: 1,
          maxParticipants,
          startedAt: new Date(),
          participants: {
            create: [
              { userId: initiatorId, role: 'HOST', status: 'JOINED', joinedAt: new Date() },
              ...otherUserIds.map((uid) => ({
                userId: uid,
                role: 'PARTICIPANT',
                status: 'INVITED',
              })),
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
              metadata: { roomName, callType, inviteeCount: otherUserIds.length },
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
          callType,
        })
        .catch(() => {});
    }

    return {
      callSession: session,
      roomName,
      callType,
      keyEpoch: 1,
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
    const nextEpoch = (session.keyEpoch || 1) + 1;

    const updatedSession = await prisma.$transaction(async (tx) => {
      const updated = await tx.callSession.update({
        where: { id: session.id },
        data: {
          mode: CallMode.SFU_GROUP,
          roomName,
          keyEpoch: nextEpoch,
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
          callType: (session.callType || CallType.AUDIO) as CallType,
        })
        .catch(() => {});
    }

    return {
      callId: callRecord?.id || session.id,
      callSession: updatedSession,
      roomName,
      callType: (session.callType || CallType.AUDIO) as CallType,
      keyEpoch: nextEpoch,
      existingParticipantIds: session.participants.map((p) => p.userId),
      invitedUserIds: distinctInvitees,
    };
  }

  async upgradeToVideo(userId: string, callIdOrSessionId: string) {
    const callRecord = await prisma.callRecord.findUnique({
      where: { id: callIdOrSessionId },
    });
    const sessionId = callRecord?.callSessionId || callIdOrSessionId;
    const session = await prisma.callSession.findUnique({
      where: { id: sessionId },
      include: { participants: true },
    });

    if (!session) {
      if (!callRecord || (callRecord.callerId !== userId && callRecord.recipientId !== userId)) {
        throw new Error('Call not found or access denied');
      }
      await prisma.callRecord.update({
        where: { id: callRecord.id },
        data: { callType: CallType.VIDEO },
      });
      const peerId = callRecord.callerId === userId ? callRecord.recipientId : callRecord.callerId;
      SocketServer.getInstance()?.emitToUser(peerId, SOCKET_EVENTS.CALL_UPGRADE_VIDEO, {
        callId: callRecord.id,
        userId,
        callType: CallType.VIDEO,
      });
      return {
        callId: callRecord.id,
        callSessionId: callRecord.id,
        callType: CallType.VIDEO,
        participantIds: [callRecord.callerId, callRecord.recipientId],
      };
    }

    const isMember = session.participants.some((p) => p.userId === userId && p.status !== 'REMOVED');
    if (!isMember) {
      throw new Error('Call not found or access denied');
    }

    await prisma.$transaction([
      prisma.callSession.update({
        where: { id: session.id },
        data: { callType: CallType.VIDEO },
      }),
      prisma.callRecord.updateMany({
        where: { callSessionId: session.id },
        data: { callType: CallType.VIDEO },
      }),
      prisma.callParticipant.updateMany({
        where: { callSessionId: session.id, userId },
        data: { isVideoEnabled: true },
      }),
      prisma.callEvent.create({
        data: {
          callSessionId: session.id,
          actorUserId: userId,
          eventType: 'CALL_UPGRADED_TO_VIDEO',
        },
      }),
    ]);

    const activeIds = session.participants
      .filter((p) => p.status !== 'REMOVED' && p.status !== 'LEFT' && p.status !== 'REJECTED')
      .map((p) => p.userId);
    const socketServer = SocketServer.getInstance();
    if (socketServer) {
      for (const pid of activeIds) {
        if (pid !== userId) {
          socketServer.emitToUser(pid, SOCKET_EVENTS.CALL_UPGRADE_VIDEO, {
            callId: callRecord?.id || session.id,
            callSessionId: session.id,
            userId,
            callType: CallType.VIDEO,
          });
        }
      }
    }

    return {
      callId: callRecord?.id || session.id,
      callSessionId: session.id,
      callType: CallType.VIDEO,
      participantIds: activeIds,
    };
  }

  async mintLiveKitToken(userId: string, callIdOrSessionId: string, deviceId?: string) {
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
    if (!participant || participant.status === 'REMOVED' || participant.status === 'REJECTED') {
      throw new Error('You are not authorized to join this call room');
    }

    const activeParticipantCount = session.participants.filter(
      (p) => p.status === 'JOINED' || p.status === 'INVITED'
    ).length;
    const maxCap = session.maxParticipants || env.LIVEKIT_DEFAULT_MAX_PARTICIPANTS;
    if (participant.status !== 'JOINED' && activeParticipantCount > maxCap) {
      throw new Error(`Call room is at maximum capacity (${maxCap} participants)`);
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
        serverUrl: null,
        token: null,
        livekitUrl: null,
        roomName: session.roomName,
        callType: (session.callType || CallType.AUDIO) as CallType,
        keyEpoch: session.keyEpoch || 1,
        expiresAt: null,
        callId: callRecord?.id || session.id,
        callSessionId: session.id,
        participants: updatedParticipants,
      };
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });

    const ttlSeconds = env.LIVEKIT_TOKEN_TTL_SECONDS;
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
    const at = new AccessToken(env.LIVEKIT_API_KEY!, env.LIVEKIT_API_SECRET!, {
      identity: deviceId ? `${userId}:${deviceId}` : userId,
      name: user?.profile?.displayName || 'Zookd User',
      ttl: `${ttlSeconds}s`,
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
      serverUrl: env.LIVEKIT_URL!,
      token: await at.toJwt(),
      livekitUrl: env.LIVEKIT_URL!,
      roomName: session.roomName,
      callType: (session.callType || CallType.AUDIO) as CallType,
      keyEpoch: session.keyEpoch || 1,
      expiresAt,
      callId: callRecord?.id || session.id,
      callSessionId: session.id,
      participants: updatedParticipants,
    };
  }

  async getCallById(userId: string, callIdOrSessionId: string) {
    const call = await prisma.callRecord.findUnique({
      where: { id: callIdOrSessionId },
      include: {
        caller: { include: { profile: true } },
        recipient: { include: { profile: true } },
        callSession: {
          include: {
            participants: { include: { user: { include: { profile: true } } } },
          },
        },
      },
    });

    if (call) {
      const isDirectMember = call.callerId === userId || call.recipientId === userId;
      const isSessionMember = Boolean(
        call.callSession?.participants.some((p) => p.userId === userId && p.status !== 'REMOVED')
      );
      if (!isDirectMember && !isSessionMember) {
        throw new Error('Call not found or access denied');
      }
      return {
        ...this.formatCallRecord(call),
        keyEpoch: call.callSession?.keyEpoch || 1,
        participants: call.callSession?.participants || [],
      };
    }

    const session = await prisma.callSession.findUnique({
      where: { id: callIdOrSessionId },
      include: {
        initiator: { include: { profile: true } },
        participants: { include: { user: { include: { profile: true } } } },
      },
    });
    if (!session || !session.participants.some((p) => p.userId === userId && p.status !== 'REMOVED')) {
      throw new Error('Call not found or access denied');
    }
    return {
      ...this.formatGroupCallSession(session, userId),
      keyEpoch: session.keyEpoch || 1,
      expiresAt: session.expiresAt?.toISOString() || null,
      participants: session.participants,
    };
  }

  async cancelCall(userId: string, callId: string) {
    const call = await prisma.callRecord.findUnique({ where: { id: callId } });
    if (!call || call.callerId !== userId) {
      throw new Error('Only the caller can cancel this call');
    }
    const updated = await this.updateCallState(userId, callId, CallStatus.CANCELED);
    void notificationsService.notifyCallDismissSilent(call.recipientId, callId, CallStatus.CANCELED);
    void notificationsService.notifyCallDismissSilent(call.callerId, callId, CallStatus.CANCELED);
    return updated;
  }

  async removeParticipant(actorUserId: string, callIdOrSessionId: string, targetUserId: string) {
    const callRecord = await prisma.callRecord.findUnique({
      where: { id: callIdOrSessionId },
    });
    const sessionId = callRecord?.callSessionId || callIdOrSessionId;

    const session = await prisma.callSession.findUnique({
      where: { id: sessionId },
      include: { participants: true },
    });
    if (!session) {
      throw new Error('Call session not found');
    }

    const actor = session.participants.find((p) => p.userId === actorUserId);
    if (!actor || (session.initiatorId !== actorUserId && actor.role !== 'HOST' && actor.role !== 'MODERATOR')) {
      throw new Error('Only the call host or moderator can remove participants');
    }
    if (targetUserId === actorUserId) {
      throw new Error('Use end call to leave the call yourself');
    }

    const target = session.participants.find((p) => p.userId === targetUserId);
    if (!target) {
      throw new Error('Participant is not in this call');
    }

    const now = new Date();
    const nextEpoch = (session.keyEpoch || 1) + 1;

    await prisma.$transaction([
      prisma.callParticipant.update({
        where: { id: target.id },
        data: { status: 'REMOVED', leftAt: now },
      }),
      prisma.callInvitation.updateMany({
        where: { callSessionId: session.id, inviteeId: targetUserId, status: 'PENDING' },
        data: { status: 'EXPIRED', respondedAt: now },
      }),
      prisma.callSession.update({
        where: { id: session.id },
        data: { keyEpoch: nextEpoch },
      }),
      prisma.callEvent.create({
        data: {
          callSessionId: session.id,
          actorUserId,
          eventType: 'PARTICIPANT_REMOVED',
          metadata: { removedUserId: targetUserId, nextEpoch },
        },
      }),
    ]);

    // Disconnect removed participant from LiveKit SFU room immediately if active
    const lkService = getLiveKitRoomService();
    if (lkService && session.roomName) {
      const participants = await lkService.listParticipants(session.roomName).catch(() => []);
      for (const lp of participants) {
        if (lp.identity === targetUserId || lp.identity.startsWith(`${targetUserId}:`)) {
          await lkService.removeParticipant(session.roomName, lp.identity).catch(() => {});
        }
      }
    }

    const socketServer = SocketServer.getInstance();
    if (socketServer) {
      socketServer.emitToUser(targetUserId, SOCKET_EVENTS.CALL_PARTICIPANT_REMOVED, {
        callId: callRecord?.id || session.id,
        callSessionId: session.id,
        removedUserId: targetUserId,
      });
      socketServer.emitToUser(targetUserId, SOCKET_EVENTS.CALL_END, {
        callId: callRecord?.id || session.id,
        userId: actorUserId,
      });
      for (const p of session.participants) {
        if (p.userId !== targetUserId && p.status !== 'REMOVED' && p.status !== 'LEFT') {
          socketServer.emitToUser(p.userId, SOCKET_EVENTS.CALL_PARTICIPANT_REMOVED, {
            callId: callRecord?.id || session.id,
            callSessionId: session.id,
            removedUserId: targetUserId,
            nextEpoch,
          });
          socketServer.emitToUser(p.userId, SOCKET_EVENTS.CALL_KEY_ROTATED, {
            callId: callRecord?.id || session.id,
            callSessionId: session.id,
            epoch: nextEpoch,
            reason: 'PARTICIPANT_REMOVED',
          });
        }
      }
    }
    void notificationsService.notifyCallDismissSilent(
      targetUserId,
      callRecord?.id || session.id,
      'REMOVED'
    );

    const remainingParticipantIds = session.participants
      .filter((p) => p.userId !== targetUserId && p.status !== 'REMOVED' && p.status !== 'LEFT')
      .map((p) => p.userId);

    return {
      callSessionId: session.id,
      removedUserId: targetUserId,
      keyEpoch: nextEpoch,
      remainingParticipantIds,
    };
  }

  async publishCallKeyEnvelopes(
    userId: string,
    callIdOrSessionId: string,
    input: {
      epoch: number;
      senderDeviceId: string;
      algorithm?: string;
      reason?: string;
      envelopes: Array<{
        recipientUserId: string;
        recipientDeviceId: string;
        ciphertext: string;
        nonce: string;
        x3dhHeader?: any;
      }>;
    }
  ) {
    const callRecord = await prisma.callRecord.findUnique({ where: { id: callIdOrSessionId } });
    const sessionId = callRecord?.callSessionId || callIdOrSessionId;

    const session = await prisma.callSession.findUnique({
      where: { id: sessionId },
      include: { participants: true },
    });
    if (!session) {
      throw new Error('Call session not found');
    }

    const senderParticipant = session.participants.find((p) => p.userId === userId);
    if (!senderParticipant || senderParticipant.status === 'REMOVED' || senderParticipant.status === 'REJECTED') {
      throw new Error('Not authorized to publish call keys for this session');
    }

    const authorizedUserIds = new Set(
      session.participants
        .filter((p) => p.status !== 'REMOVED' && p.status !== 'REJECTED' && p.status !== 'LEFT')
        .map((p) => p.userId)
    );
    const filteredEnvelopes = input.envelopes.filter((env) => authorizedUserIds.has(env.recipientUserId));
    if (filteredEnvelopes.length === 0) {
      throw new Error('No authorized recipients for call key envelopes');
    }

    await prisma.$transaction(async (tx) => {
      await tx.callKeyEpoch.upsert({
        where: { callSessionId_epoch: { callSessionId: session.id, epoch: input.epoch } },
        create: {
          callSessionId: session.id,
          epoch: input.epoch,
          creatorUserId: userId,
          creatorDeviceId: input.senderDeviceId,
          algorithm: input.algorithm || 'AES-256-GCM-X3DH',
          reason: input.reason || null,
        },
        update: {
          creatorUserId: userId,
          creatorDeviceId: input.senderDeviceId,
        },
      });

      for (const item of filteredEnvelopes) {
        await tx.callKeyEnvelope.upsert({
          where: {
            callSessionId_epoch_recipientUserId_recipientDeviceId: {
              callSessionId: session.id,
              epoch: input.epoch,
              recipientUserId: item.recipientUserId,
              recipientDeviceId: item.recipientDeviceId,
            },
          },
          create: {
            callSessionId: session.id,
            epoch: input.epoch,
            senderUserId: userId,
            senderDeviceId: input.senderDeviceId,
            recipientUserId: item.recipientUserId,
            recipientDeviceId: item.recipientDeviceId,
            ciphertext: item.ciphertext,
            nonce: item.nonce,
            x3dhHeader: item.x3dhHeader ?? undefined,
          },
          update: {
            senderUserId: userId,
            senderDeviceId: input.senderDeviceId,
            ciphertext: item.ciphertext,
            nonce: item.nonce,
            x3dhHeader: item.x3dhHeader ?? undefined,
          },
        });
      }

      if ((session.keyEpoch || 1) < input.epoch) {
        await tx.callSession.update({
          where: { id: session.id },
          data: { keyEpoch: input.epoch },
        });
      }
    });

    const socketServer = SocketServer.getInstance();
    if (socketServer) {
      const notified = new Set<string>();
      for (const item of filteredEnvelopes) {
        if (item.recipientUserId !== userId && !notified.has(item.recipientUserId)) {
          notified.add(item.recipientUserId);
          socketServer.emitToUser(item.recipientUserId, SOCKET_EVENTS.CALL_KEY_ROTATED, {
            callId: callRecord?.id || session.id,
            callSessionId: session.id,
            epoch: input.epoch,
            reason: input.reason || 'KEY_PUBLISHED',
          });
        }
      }
    }

    return {
      callSessionId: session.id,
      epoch: input.epoch,
      storedEnvelopesCount: filteredEnvelopes.length,
    };
  }

  async getCallKeyEnvelopes(
    userId: string,
    callIdOrSessionId: string,
    deviceId?: string,
    epoch?: number
  ) {
    const callRecord = await prisma.callRecord.findUnique({ where: { id: callIdOrSessionId } });
    const sessionId = callRecord?.callSessionId || callIdOrSessionId;

    const session = await prisma.callSession.findUnique({
      where: { id: sessionId },
      include: { participants: true },
    });
    if (!session) {
      throw new Error('Call session not found');
    }

    const participant = session.participants.find((p) => p.userId === userId);
    if (
      !participant ||
      participant.status === 'REMOVED' ||
      participant.status === 'REJECTED' ||
      participant.status === 'LEFT'
    ) {
      throw new Error('You are no longer authorized to access keys for this call');
    }

    const envelopes = await prisma.callKeyEnvelope.findMany({
      where: {
        callSessionId: session.id,
        recipientUserId: userId,
        ...(deviceId ? { recipientDeviceId: deviceId } : {}),
        ...(epoch ? { epoch } : {}),
      },
      orderBy: [{ epoch: 'desc' }, { createdAt: 'desc' }],
    });

    return {
      callId: callRecord?.id || session.id,
      callSessionId: session.id,
      currentEpoch: session.keyEpoch || 1,
      envelopes,
    };
  }

  async expireStaleRingingCalls(): Promise<number> {
    const now = new Date();
    const fallbackCutoff = new Date(now.getTime() - env.CALL_RING_TIMEOUT_SECONDS * 1000);
    const staleCalls = await prisma.callRecord.findMany({
      where: {
        status: { in: [CallStatus.INITIATING, CallStatus.RINGING] },
        OR: [
          { expiresAt: { lt: now } },
          { expiresAt: null, createdAt: { lt: fallbackCutoff } },
        ],
      },
      include: {
        caller: { include: { profile: true } },
        recipient: { include: { profile: true } },
      },
      take: 50,
    });

    let expiredCount = 0;
    for (const call of staleCalls) {
      const res = await prisma.callRecord.updateMany({
        where: {
          id: call.id,
          status: { in: [CallStatus.INITIATING, CallStatus.RINGING] },
        },
        data: { status: CallStatus.MISSED, endedAt: now },
      });
      if (res.count === 0) continue;
      expiredCount++;

      if (call.callSessionId) {
        await prisma.callSession
          .update({
            where: { id: call.callSessionId },
            data: { status: CallStatus.MISSED, endedAt: now },
          })
          .catch(() => {});
      }

      const socketServer = SocketServer.getInstance();
      if (socketServer) {
        socketServer.emitToUser(call.callerId, SOCKET_EVENTS.CALL_MISSED, {
          callId: call.id,
          reason: 'RING_TIMEOUT',
        });
        socketServer.emitToUser(call.recipientId, SOCKET_EVENTS.CALL_MISSED, {
          callId: call.id,
          reason: 'RING_TIMEOUT',
        });
      }

      void notificationsService
        .notifyCallTerminal({
          callId: call.id,
          recipientId: call.recipientId,
          actorId: call.callerId,
          actorName: call.caller?.profile?.displayName || 'Zookd Friend',
          type: NotificationType.CALL_MISSED,
          conversationId: call.conversationId,
        })
        .catch(() => {});
      void notificationsService.notifyCallDismissSilent(call.callerId, call.id, CallStatus.MISSED);
    }

    return expiredCount;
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
    const resolvedCallType = updated.callType === CallType.VIDEO ? 'VIDEO' : 'AUDIO';
    const socketServer = SocketServer.getInstance();

    if (status === CallStatus.CONNECTED) {
      void notificationsService.notifyCallDismissSilent(updated.recipientId, updated.id, 'CONNECTED');
      void notificationsService.notifyCallDismissSilent(updated.callerId, updated.id, 'CONNECTED');
    } else if (status === CallStatus.MISSED || (status === CallStatus.CANCELED && actorIsCaller)) {
      if (socketServer) {
        const evt = status === CallStatus.CANCELED ? SOCKET_EVENTS.CALL_CANCEL : SOCKET_EVENTS.CALL_MISSED;
        socketServer.emitToUser(peerId, evt, { callId: updated.id, userId });
        socketServer.emitToUser(userId, evt, { callId: updated.id, userId });
      }
      void notificationsService
        .notifyCallTerminal({
          callId: updated.id,
          recipientId: updated.recipientId,
          actorId: updated.callerId,
          actorName: updated.caller.profile?.displayName || 'Zookd Friend',
          callType: resolvedCallType,
          type: NotificationType.CALL_MISSED,
          conversationId: updated.conversationId,
        })
        .catch(() => {});
    } else if (status === CallStatus.REJECTED) {
      if (socketServer) {
        socketServer.emitToUser(peerId, SOCKET_EVENTS.CALL_REJECT, { callId: updated.id, userId });
        socketServer.emitToUser(userId, SOCKET_EVENTS.CALL_REJECT, { callId: updated.id, userId });
      }
      void notificationsService
        .notifyCallTerminal({
          callId: updated.id,
          recipientId: peerId,
          actorId: userId,
          actorName,
          callType: resolvedCallType,
          type: NotificationType.CALL_REJECTED,
          conversationId: updated.conversationId,
        })
        .catch(() => {});
    } else if (status === CallStatus.ENDED || status === CallStatus.FAILED) {
      if (socketServer) {
        socketServer.emitToUser(peerId, SOCKET_EVENTS.CALL_END, {
          callId: updated.id,
          userId,
          durationSeconds: updated.durationSeconds,
        });
        socketServer.emitToUser(userId, SOCKET_EVENTS.CALL_END, {
          callId: updated.id,
          userId,
          durationSeconds: updated.durationSeconds,
        });
      }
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
      callType: (updated.callType || CallType.AUDIO) as CallType,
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
      callType: (c.callType || CallType.AUDIO) as CallType,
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
        callType: (activeRecord.callType || CallType.AUDIO) as CallType,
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

  async respondToCall(
    userId: string,
    callId: string,
    action: 'ACCEPT' | 'REJECT',
    acceptedDeviceId?: string
  ) {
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

    if (TERMINAL_CALL_STATUSES.has(call.status)) {
      throw new Error(`Call has already ${call.status.toLowerCase()}`);
    }

    const nextStatus = action === 'ACCEPT' ? CallStatus.CONNECTED : CallStatus.REJECTED;
    if (call.status === nextStatus) {
      if (
        action === 'ACCEPT' &&
        acceptedDeviceId &&
        call.acceptedDeviceId &&
        call.acceptedDeviceId !== acceptedDeviceId
      ) {
        throw new Error('Call already accepted on another device');
      }
      return this.formatCallRecord(call);
    }

    // Atomic compare-and-set transition when deviceId is provided to prevent concurrent dual-device accept races
    if (action === 'ACCEPT' && acceptedDeviceId) {
      const claim = await prisma.callRecord.updateMany({
        where: {
          id: callId,
          status: { in: [CallStatus.INITIATING, CallStatus.RINGING, CallStatus.CONNECTING] },
        },
        data: {
          status: CallStatus.CONNECTED,
          acceptedDeviceId,
          startedAt: call.startedAt || new Date(),
        },
      });
      if (claim.count === 0) {
        const latest = await prisma.callRecord.findUnique({
          where: { id: callId },
          include: {
            caller: { include: { profile: true } },
            recipient: { include: { profile: true } },
          },
        });
        if (latest && latest.status === CallStatus.CONNECTED) {
          if (latest.acceptedDeviceId && latest.acceptedDeviceId !== acceptedDeviceId) {
            throw new Error('Call already accepted on another device');
          }
          return this.formatCallRecord(latest);
        }
        throw new Error(`Call has already ${(latest?.status || 'ENDED').toLowerCase()}`);
      }
    }

    const updated =
      action === 'ACCEPT' && acceptedDeviceId
        ? await this.getCallById(userId, callId)
        : await this.updateCallState(userId, callId, nextStatus);

    const peerId = call.callerId === userId ? call.recipientId : call.callerId;
    const socketServer = SocketServer.getInstance();
    if (socketServer) {
      socketServer.emitToUser(
        peerId,
        action === 'ACCEPT' ? SOCKET_EVENTS.CALL_ACCEPT : SOCKET_EVENTS.CALL_REJECT,
        { callId, userId, ...(acceptedDeviceId ? { acceptedDeviceId } : {}) }
      );
      if (action === 'REJECT') {
        // Also dismiss incoming ringing banner on the recipient's other active devices
        socketServer.emitToUser(userId, SOCKET_EVENTS.CALL_REJECT, { callId, userId });
      } else if (action === 'ACCEPT') {
        // Notify recipient's other devices to stop ringing silently
        void notificationsService.notifyCallDismissSilent(userId, callId, 'ACCEPTED_ON_DEVICE');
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

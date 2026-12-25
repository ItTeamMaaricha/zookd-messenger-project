import { createSign } from 'node:crypto';
import { prisma } from '../../database/prisma.js';
import { env } from '../../config/env.js';
import { logger } from '../../services/metrics.service.js';
import {
  NotificationCategory,
  NotificationType,
  LockScreenPrivacy,
  NotificationPreferenceItem,
  NotificationRecord,
  SOCKET_EVENTS,
} from '@messenger/shared';
import { SocketServer } from '../../sockets/socket.server.js';

export interface CreateNotificationInput {
  recipientId: string;
  senderId?: string | null;
  type: NotificationType;
  category: NotificationCategory;
  title: string;
  body: string;
  data?: Record<string, any>;
  referenceId?: string | null;
  conversationId?: string | null;
  dedupeKey?: string | null;
  channelId?: string;
  categoryId?: string;
  pushPriority?: 'high' | 'normal';
  allowSelf?: boolean;
  suppressIfBlocked?: boolean;
  bypassCategoryToggle?: boolean;
  skipPersist?: boolean;
}

export interface PushDispatchParams {
  notificationId: string | null;
  recipientId: string;
  title: string;
  body: string;
  data: Record<string, any>;
  channelId: string;
  categoryId?: string;
  priority: 'high' | 'normal';
  sound: boolean;
  vibrate: boolean;
  silent?: boolean;
}

function toFcmData(data: Record<string, any>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(data)
      .filter(([, value]) => value !== undefined && value !== null)
      .map(([key, value]) => [
        key,
        typeof value === 'string' ? value : typeof value === 'object' ? JSON.stringify(value) : String(value),
      ])
  );
}

export function buildFcmV1Message(token: string, params: PushDispatchParams) {
  const type = String(params.data.type || '');
  const isIncomingCall =
    type === NotificationType.CALL_INCOMING || type === NotificationType.CALL_GROUP_INVITE;
  const isSilent = params.silent === true;
  const data = toFcmData({
    ...params.data,
    ...(!isSilent ? { title: params.title, body: params.body, channelId: params.channelId } : {}),
  });
  const android: Record<string, any> = {
    priority: params.priority === 'high' || isIncomingCall || isSilent ? 'HIGH' : 'NORMAL',
    ttl: isIncomingCall || isSilent ? '60s' : '86400s',
  };

  if (isIncomingCall) {
    const callId = String(params.data.callId || '');
    android.collapseKey = `zookd-call-${callId}`;
  } else if (type === 'CALL_DISMISS') {
    const callId = String(params.data.callId || '');
    android.collapseKey = `zookd-call-dismiss-${callId}`;
  }

  // Send data-driven FCM payloads on Android so ZookdFirebaseMessagingService always
  // renders CallStyle / MessagingStyle / Material cards in foreground, background, and locked states.
  return {
    message: {
      token,
      data,
      android,
    },
  };
}

const DEFAULT_CATEGORIES: NotificationCategory[] = [
  NotificationCategory.ALL,
  NotificationCategory.MESSAGES,
  NotificationCategory.GROUPS,
  NotificationCategory.FRIENDS,
  NotificationCategory.CALLS,
  NotificationCategory.MISSED_CALLS,
  NotificationCategory.SECURITY,
  NotificationCategory.SYSTEM,
];

const DEFAULT_PREFERENCE_BASE = {
  enabled: true,
  soundEnabled: true,
  vibrationEnabled: true,
  showPreview: true,
  lockScreenPrivacy: 'SHOW_ALL' as LockScreenPrivacy,
};

export class NotificationsService {
  private prefCache = new Map<string, { expiresAt: number; items: NotificationPreferenceItem[] }>();
  private readonly PREF_CACHE_TTL_MS = 30_000;
  private fcmAccessToken: { value: string; expiresAt: number } | null = null;

  async registerPushToken(
    userId: string,
    params: {
      token: string;
      platform: string;
      deviceId?: string | null;
      deviceName?: string | null;
      notificationProvider?: string;
    }
  ) {
    const provider =
      params.notificationProvider ||
      (params.platform === 'fcm'
        ? 'fcm'
        : params.platform === 'apns' || params.platform === 'voip_apns'
          ? 'apns'
          : params.platform === 'web'
            ? 'webpush'
            : 'expo');

    // If registering a new token for the same deviceId & user, deactivate superseded tokens for that device
    if (params.deviceId) {
      await prisma.pushToken.updateMany({
        where: {
          userId,
          deviceId: params.deviceId,
          token: { not: params.token },
          platform: params.platform,
        },
        data: { isActive: false },
      });
    }

    return prisma.pushToken.upsert({
      where: { token: params.token },
      create: {
        userId,
        token: params.token,
        platform: params.platform,
        deviceId: params.deviceId || null,
        deviceName: params.deviceName || null,
        notificationProvider: provider,
        isActive: true,
        lastSeenAt: new Date(),
      },
      update: {
        userId,
        platform: params.platform,
        deviceId: params.deviceId || null,
        deviceName: params.deviceName || null,
        notificationProvider: provider,
        isActive: true,
        lastSeenAt: new Date(),
      },
    });
  }

  async unregisterPushToken(
    userId: string,
    params: { token?: string | null; deviceId?: string | null }
  ) {
    if (params.token) {
      await prisma.pushToken.updateMany({
        where: { userId, token: params.token },
        data: { isActive: false },
      });
      return;
    }
    if (params.deviceId) {
      await prisma.pushToken.updateMany({
        where: { userId, deviceId: params.deviceId },
        data: { isActive: false },
      });
      return;
    }
    await prisma.pushToken.updateMany({
      where: { userId },
      data: { isActive: false },
    });
  }

  async getPreferences(userId: string): Promise<NotificationPreferenceItem[]> {
    const cached = this.prefCache.get(userId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.items;
    }

    const rows = await prisma.notificationPreference.findMany({
      where: { userId },
    });

    const rowMap = new Map<string, any>(rows.map((r: any) => [r.category, r]));
    const merged: NotificationPreferenceItem[] = DEFAULT_CATEGORIES.map((category) => {
      const existing = rowMap.get(category);
      if (!existing) {
        return { category, ...DEFAULT_PREFERENCE_BASE };
      }
      return {
        category: existing.category,
        enabled: existing.enabled,
        soundEnabled: existing.soundEnabled,
        vibrationEnabled: existing.vibrationEnabled,
        showPreview: existing.showPreview,
        lockScreenPrivacy: existing.lockScreenPrivacy as LockScreenPrivacy,
        updatedAt: existing.updatedAt.toISOString(),
      };
    });

    this.prefCache.set(userId, {
      expiresAt: Date.now() + this.PREF_CACHE_TTL_MS,
      items: merged,
    });
    return merged;
  }

  async updatePreferences(
    userId: string,
    updates: Array<{
      category: string;
      enabled?: boolean;
      soundEnabled?: boolean;
      vibrationEnabled?: boolean;
      showPreview?: boolean;
      lockScreenPrivacy?: LockScreenPrivacy;
    }>
  ): Promise<NotificationPreferenceItem[]> {
    const existingList = await this.getPreferences(userId);
    const existingMap = new Map(existingList.map((p) => [p.category, p]));

    await prisma.$transaction(
      updates.map((u) => {
        const prev = existingMap.get(u.category) || {
          category: u.category,
          ...DEFAULT_PREFERENCE_BASE,
        };
        return prisma.notificationPreference.upsert({
          where: { userId_category: { userId, category: u.category } },
          create: {
            userId,
            category: u.category,
            enabled: u.enabled ?? prev.enabled,
            soundEnabled: u.soundEnabled ?? prev.soundEnabled,
            vibrationEnabled: u.vibrationEnabled ?? prev.vibrationEnabled,
            showPreview: u.showPreview ?? prev.showPreview,
            lockScreenPrivacy: u.lockScreenPrivacy ?? prev.lockScreenPrivacy,
          },
          update: {
            enabled: u.enabled ?? prev.enabled,
            soundEnabled: u.soundEnabled ?? prev.soundEnabled,
            vibrationEnabled: u.vibrationEnabled ?? prev.vibrationEnabled,
            showPreview: u.showPreview ?? prev.showPreview,
            lockScreenPrivacy: u.lockScreenPrivacy ?? prev.lockScreenPrivacy,
          },
        });
      })
    );

    this.prefCache.delete(userId);
    const updated = await this.getPreferences(userId);

    SocketServer.getInstance()?.emitToUser(
      userId,
      SOCKET_EVENTS.NOTIFICATION_PREFERENCES_UPDATED,
      { preferences: updated }
    );

    return updated;
  }

  private async evaluatePolicy(
    recipientId: string,
    category: NotificationCategory,
    conversationId?: string | null
  ) {
    const prefs = await this.getPreferences(recipientId);
    const allPref = prefs.find((p) => p.category === NotificationCategory.ALL);
    const catPref = prefs.find((p) => p.category === category);

    const masterEnabled = allPref ? allPref.enabled : true;
    const catEnabled = catPref ? catPref.enabled : true;

    let conversationMuted = false;
    if (conversationId) {
      const cp = await prisma.conversationParticipant.findUnique({
        where: { conversationId_userId: { conversationId, userId: recipientId } },
        select: { isMuted: true },
      });
      conversationMuted = Boolean(cp?.isMuted);
    }

    const soundEnabled =
      Boolean(allPref?.soundEnabled ?? true) && Boolean(catPref?.soundEnabled ?? true);
    const vibrationEnabled =
      Boolean(allPref?.vibrationEnabled ?? true) && Boolean(catPref?.vibrationEnabled ?? true);
    const showPreview =
      Boolean(allPref?.showPreview ?? true) && Boolean(catPref?.showPreview ?? true);

    let lockScreenPrivacy: LockScreenPrivacy =
      catPref?.lockScreenPrivacy || allPref?.lockScreenPrivacy || 'SHOW_ALL';
    if (allPref?.lockScreenPrivacy === 'HIDE_ALL') {
      lockScreenPrivacy = 'HIDE_ALL';
    } else if (
      allPref?.lockScreenPrivacy === 'HIDE_CONTENT' &&
      lockScreenPrivacy === 'SHOW_ALL'
    ) {
      lockScreenPrivacy = 'HIDE_CONTENT';
    }

    return {
      allowed: masterEnabled && catEnabled,
      pushAllowed: masterEnabled && catEnabled && !conversationMuted,
      conversationMuted,
      soundEnabled,
      vibrationEnabled,
      showPreview,
      lockScreenPrivacy,
    };
  }

  private formatNotification(row: any): NotificationRecord {
    return {
      id: row.id,
      recipientId: row.recipientId,
      senderId: row.senderId || null,
      category: row.category,
      type: row.type,
      title: row.title,
      body: row.body,
      data: (row.data as Record<string, any>) || null,
      referenceId: row.referenceId || null,
      isRead: row.isRead,
      readAt: row.readAt ? row.readAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      sender: row.sender
        ? {
            id: row.sender.id,
            profile: row.sender.profile
              ? {
                  displayName: row.sender.profile.displayName,
                  username: row.sender.profile.username,
                  avatarUrl: row.sender.profile.avatarUrl,
                }
              : null,
          }
        : null,
    };
  }

  async createAndDispatch(input: CreateNotificationInput): Promise<NotificationRecord | null> {
    if (input.senderId && input.senderId === input.recipientId && !input.allowSelf) {
      return null;
    }

    if (input.senderId && input.suppressIfBlocked !== false) {
      const blocked = await prisma.blockedUser.findFirst({
        where: {
          OR: [
            { blockerId: input.senderId, blockedId: input.recipientId },
            { blockerId: input.recipientId, blockedId: input.senderId },
          ],
        },
        select: { id: true },
      });
      if (blocked) return null;
    }

    const policy = await this.evaluatePolicy(
      input.recipientId,
      input.category,
      input.conversationId
    );

    if (!input.bypassCategoryToggle && !policy.allowed) {
      return null;
    }

    if (input.dedupeKey && !input.skipPersist) {
      const existing = await prisma.notification.findUnique({
        where: {
          recipientId_dedupeKey: {
            recipientId: input.recipientId,
            dedupeKey: input.dedupeKey,
          },
        },
        include: {
          sender: { include: { profile: { select: { displayName: true, username: true, avatarUrl: true } } } },
        },
      });
      if (existing) {
        return this.formatNotification(existing);
      }
    }

    let formatted: NotificationRecord | null = null;
    if (!input.skipPersist) {
      const created = await prisma.notification.create({
        data: {
          recipientId: input.recipientId,
          senderId: input.senderId || null,
          category: input.category,
          type: input.type,
          title: input.title.slice(0, 160),
          body: input.body,
          data: input.data ? (input.data as any) : undefined,
          referenceId: input.referenceId || null,
          dedupeKey: input.dedupeKey || null,
        },
        include: {
          sender: { include: { profile: { select: { displayName: true, username: true, avatarUrl: true } } } },
        },
      });
      formatted = this.formatNotification(created);

      SocketServer.getInstance()?.emitToUser(
        input.recipientId,
        SOCKET_EVENTS.NOTIFICATION_NEW,
        formatted
      );
    }

    if (policy.pushAllowed) {
      const pushText = this.buildPushText(input, policy);
      const pushData = { ...(input.data || {}) };
      const isCallNotification =
        input.type === NotificationType.CALL_INCOMING ||
        input.type === NotificationType.CALL_GROUP_INVITE;
      if (isCallNotification && (!policy.showPreview || policy.lockScreenPrivacy !== 'SHOW_ALL')) {
        delete pushData.callerName;
        delete pushData.callerAvatarUrl;
        delete pushData.callerId;
        delete pushData.inviterName;
        delete pushData.inviterId;
      }
      void this.dispatchPushToDevices({
        notificationId: formatted?.id || null,
        recipientId: input.recipientId,
        title: pushText.title,
        body: pushText.body,
        data: {
          ...pushData,
          notificationId: formatted?.id,
          type: input.type,
          category: input.category,
          referenceId: input.referenceId,
          conversationId: input.conversationId,
          showPreview: policy.showPreview,
          lockScreenPrivacy: policy.lockScreenPrivacy,
        },
        channelId: input.channelId || this.defaultChannelForCategory(input.category, input.type),
        categoryId: input.categoryId,
        priority: input.pushPriority || (input.category === NotificationCategory.CALLS ? 'high' : 'high'),
        sound: policy.soundEnabled,
        vibrate: policy.vibrationEnabled,
      });
    }

    return formatted;
  }

  private buildPushText(
    input: CreateNotificationInput,
    policy: { showPreview: boolean; lockScreenPrivacy: LockScreenPrivacy }
  ): { title: string; body: string } {
    if (policy.lockScreenPrivacy === 'HIDE_ALL') {
      return {
        title: 'Zookd Messenger',
        body:
          input.type === NotificationType.CALL_INCOMING ||
          input.type === NotificationType.CALL_GROUP_INVITE
            ? 'Incoming call'
            : 'New notification',
      };
    }

    if (policy.lockScreenPrivacy === 'HIDE_CONTENT' || !policy.showPreview) {
      const isCall =
        input.type === NotificationType.CALL_INCOMING ||
        input.type === NotificationType.CALL_GROUP_INVITE;
      const isVideo = input.data?.callType === 'VIDEO';
      const fallbackBody = isCall
        ? isVideo
          ? 'Incoming video call'
          : 'Incoming voice call'
        : input.category === NotificationCategory.MESSAGES
          ? 'New message'
          : 'Open Zookd to view';
      return {
        title: isCall ? 'Zookd Messenger' : input.title,
        body: fallbackBody,
      };
    }

    return {
      title: input.title,
      body: input.body,
    };
  }

  private defaultChannelForCategory(category: NotificationCategory, type: NotificationType): string {
    if (
      type === NotificationType.CALL_INCOMING ||
      type === NotificationType.CALL_GROUP_INVITE
    ) {
      return 'calls_incoming';
    }
    if (type === NotificationType.CALL_MISSED || category === NotificationCategory.MISSED_CALLS) {
      return 'calls_missed';
    }
    if (category === NotificationCategory.MESSAGES) return 'messages';
    if (category === NotificationCategory.GROUPS || category === NotificationCategory.FRIENDS) {
      return 'groups_friends';
    }
    return 'security_system';
  }

  async dispatchPushToDevices(params: PushDispatchParams): Promise<void> {
    const tokens = await prisma.pushToken.findMany({
      where: { userId: params.recipientId, isActive: true },
    });

    if (tokens.length === 0) return;

    const expoTokens = tokens.filter(
      (t) =>
        t.notificationProvider === 'expo' ||
        t.platform === 'expo' ||
        t.token.startsWith('ExponentPushToken[') ||
        t.token.startsWith('ExpoPushToken[')
    );

    if (expoTokens.length > 0) {
      await this.sendExpoWithRetry(expoTokens, params);
    }

    const fcmTokens = tokens.filter(
      (t) => t.notificationProvider === 'fcm' || t.platform === 'fcm'
    );
    if (fcmTokens.length > 0) {
      if (!env.FCM_SERVICE_ACCOUNT_JSON) {
        logger.warn(
          { tokenCount: fcmTokens.length },
          'FCM push delivery skipped: FCM_SERVICE_ACCOUNT_JSON is not configured'
        );
        await prisma.notificationDeliveryLog
          .createMany({
            data: fcmTokens.map((tok) => ({
              notificationId: params.notificationId,
              pushTokenId: tok.id,
              userId: tok.userId,
              deviceId: tok.deviceId,
              provider: 'fcm',
              status: 'FAILED',
              providerResponse: { error: 'FCM_SERVICE_ACCOUNT_JSON is not configured' },
              attempts: 0,
              lastAttemptAt: new Date(),
            })),
          })
          .catch(() => {});
        return;
      }
      await this.sendFcmV1(fcmTokens, params);
    }
  }

  private async sendExpoWithRetry(
    tokens: Array<{ id: string; token: string; deviceId: string | null; userId: string }>,
    params: {
      notificationId: string | null;
      recipientId: string;
      title: string;
      body: string;
      data: Record<string, any>;
      channelId: string;
      categoryId?: string;
      priority: 'high' | 'normal';
      sound: boolean;
      vibrate: boolean;
      silent?: boolean;
    },
    attempt = 1
  ): Promise<void> {
    const maxAttempts = 3;
    try {
      const messages = tokens.map((t) =>
        params.silent
          ? {
              to: t.token,
              _contentAvailable: true,
              priority: 'high' as const,
              data: params.data,
            }
          : {
              to: t.token,
              title: params.title,
              body: params.body,
              sound: params.sound ? 'default' : undefined,
              priority: params.priority,
              channelId: params.channelId,
              categoryId: params.categoryId,
              data: params.data,
              ttl: params.channelId === 'calls_incoming' ? 60 : 86400,
            }
      );

      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}),
        },
        body: JSON.stringify(messages),
      });

      if (!res.ok) {
        throw new Error(`Expo push HTTP ${res.status}`);
      }

      const json = (await res.json()) as { data?: Array<any> };
      const tickets = Array.isArray(json?.data) ? json.data : [];

      for (let i = 0; i < tokens.length; i++) {
        const tok = tokens[i];
        const ticket = tickets[i];
        const isOk = !ticket || ticket.status === 'ok';
        const errorCode = ticket?.details?.error;

        if (!isOk && errorCode === 'DeviceNotRegistered') {
          await prisma.pushToken
            .update({ where: { id: tok.id }, data: { isActive: false } })
            .catch(() => {});
        }

        await prisma.notificationDeliveryLog
          .create({
            data: {
              notificationId: params.notificationId,
              pushTokenId: tok.id,
              userId: tok.userId,
              deviceId: tok.deviceId,
              provider: 'expo',
              status: isOk ? 'SENT' : 'FAILED',
              providerResponse: ticket || { status: 'ok' },
              attempts: attempt,
              lastAttemptAt: new Date(),
            },
          })
          .catch(() => {});
      }
    } catch (err: any) {
      if (attempt < maxAttempts) {
        const delayMs = 500 * Math.pow(2, attempt - 1);
        setTimeout(() => {
          void this.sendExpoWithRetry(tokens, params, attempt + 1);
        }, delayMs);
        return;
      }

      logger.warn({ err: err.message, attempt }, 'Expo push dispatch failed after retries');
      await prisma.notificationDeliveryLog
        .createMany({
          data: tokens.map((tok) => ({
            notificationId: params.notificationId,
            pushTokenId: tok.id,
            userId: tok.userId,
            deviceId: tok.deviceId,
            provider: 'expo',
            status: 'FAILED',
            providerResponse: { error: err.message },
            attempts: attempt,
            lastAttemptAt: new Date(),
          })),
        })
        .catch(() => {});
    }
  }

  private async getFcmAccessToken(): Promise<{ accessToken: string; projectId: string }> {
    let serviceAccount: {
      client_email?: string;
      private_key?: string;
      project_id?: string;
    };
    try {
      serviceAccount = JSON.parse(env.FCM_SERVICE_ACCOUNT_JSON || '');
    } catch {
      throw new Error('FCM_SERVICE_ACCOUNT_JSON must contain a valid service-account JSON object');
    }

    if (!serviceAccount.client_email || !serviceAccount.private_key) {
      throw new Error('FCM service account JSON is missing client_email or private_key');
    }
    const projectId = serviceAccount.project_id || env.FIREBASE_PROJECT_ID;
    if (!projectId) {
      throw new Error('FCM service account project_id is required');
    }

    if (this.fcmAccessToken && this.fcmAccessToken.expiresAt > Date.now() + 60_000) {
      return { accessToken: this.fcmAccessToken.value, projectId };
    }

    const now = Math.floor(Date.now() / 1000);
    const encode = (value: string) => Buffer.from(value).toString('base64url');
    const unsignedAssertion = [
      encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })),
      encode(
        JSON.stringify({
          iss: serviceAccount.client_email,
          scope: 'https://www.googleapis.com/auth/firebase.messaging',
          aud: 'https://oauth2.googleapis.com/token',
          iat: now,
          exp: now + 3600,
        })
      ),
    ].join('.');
    const signer = createSign('RSA-SHA256');
    signer.update(unsignedAssertion);
    const assertion = `${unsignedAssertion}.${signer.sign(serviceAccount.private_key, 'base64url')}`;
    const response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });
    const json = (await response.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
    };
    if (!response.ok || !json.access_token) {
      throw new Error(`Google OAuth token request failed with HTTP ${response.status}`);
    }
    this.fcmAccessToken = {
      value: json.access_token,
      expiresAt: Date.now() + Number(json.expires_in || 3600) * 1000,
    };
    return { accessToken: json.access_token, projectId };
  }

  private async sendFcmV1(
    tokens: Array<{ id: string; token: string; deviceId: string | null; userId: string }>,
    params: PushDispatchParams
  ): Promise<void> {
    try {
      const { accessToken, projectId } = await this.getFcmAccessToken();
      const responses = await Promise.all(
        tokens.map(async (tok) => {
          const response = await fetch(
            `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${accessToken}`,
              },
              body: JSON.stringify(buildFcmV1Message(tok.token, params)),
            }
          );
          const json = await response.json().catch(() => ({}));
          const errorStatus = (json as { error?: { status?: string } })?.error?.status;
          if (errorStatus === 'UNREGISTERED' || errorStatus === 'NOT_FOUND') {
            await prisma.pushToken.update({
              where: { id: tok.id },
              data: { isActive: false },
            });
          }
          return {
            tok,
            status: response.ok ? 'SENT' : 'FAILED',
            response: json,
            httpStatus: response.status,
          };
        })
      );
      await prisma.notificationDeliveryLog
        .createMany({
          data: responses.map(({ tok, status, response }) => ({
            notificationId: params.notificationId,
            pushTokenId: tok.id,
            userId: tok.userId,
            deviceId: tok.deviceId,
            provider: 'fcm',
            status,
            providerResponse: response,
            attempts: 1,
            lastAttemptAt: new Date(),
          })),
        })
        .catch(() => {});
      for (const result of responses) {
        if (result.status === 'FAILED') {
          logger.warn(
            { httpStatus: result.httpStatus, errorStatus: (result.response as any)?.error?.status },
            'FCM v1 push delivery failed'
          );
        }
      }
    } catch (err: any) {
      logger.warn({ err: err.message }, 'FCM v1 push dispatch failed');
      await prisma.notificationDeliveryLog
        .createMany({
          data: tokens.map((tok) => ({
            notificationId: params.notificationId,
            pushTokenId: tok.id,
            userId: tok.userId,
            deviceId: tok.deviceId,
            provider: 'fcm',
            status: 'FAILED',
            providerResponse: { error: err.message },
            attempts: 1,
            lastAttemptAt: new Date(),
          })),
        })
        .catch(() => {});
    }
  }

  // --- Domain Notification Helpers ---

  async notifyIncomingCall(params: {
    callId: string;
    callerId: string;
    recipientId: string;
    callerName: string;
    callerAvatarUrl?: string | null;
    conversationId?: string | null;
    callType?: 'AUDIO' | 'VIDEO';
  }) {
    const callType = params.callType === 'VIDEO' ? 'VIDEO' : 'AUDIO';
    return this.createAndDispatch({
      recipientId: params.recipientId,
      senderId: params.callerId,
      type: NotificationType.CALL_INCOMING,
      category: NotificationCategory.CALLS,
      title: params.callerName || 'Zookd Friend',
      body: callType === 'VIDEO' ? 'Incoming video call' : 'Incoming voice call',
      referenceId: params.callId,
      conversationId: params.conversationId || null,
      dedupeKey: `call-incoming-${params.callId}-${params.recipientId}`,
      channelId: 'calls_incoming',
      categoryId: 'CALL_INCOMING',
      pushPriority: 'high',
      data: {
        callId: params.callId,
        callerId: params.callerId,
        callerName: params.callerName,
        callerAvatarUrl: params.callerAvatarUrl || null,
        conversationId: params.conversationId || null,
        callMode: 'P2P',
        callType,
      },
    });
  }

  async notifyGroupCallInvite(params: {
    callId: string;
    callSessionId: string;
    inviterId: string;
    inviterName: string;
    recipientIds: string[];
    conversationId?: string | null;
    roomName: string;
    callType?: 'AUDIO' | 'VIDEO';
    e2eeKeySalt?: string | null;
  }) {
    const callType = params.callType === 'VIDEO' ? 'VIDEO' : 'AUDIO';
    await Promise.all(
      params.recipientIds.map((recipientId) =>
        this.createAndDispatch({
          recipientId,
          senderId: params.inviterId,
          type: NotificationType.CALL_GROUP_INVITE,
          category: NotificationCategory.CALLS,
          title:
            params.inviterName || (callType === 'VIDEO' ? 'Group Video Call' : 'Group Voice Call'),
          body: callType === 'VIDEO' ? 'Incoming group video call' : 'Incoming group voice call',
          referenceId: params.callId,
          conversationId: params.conversationId || null,
          dedupeKey: `call-group-${params.callSessionId}-${recipientId}`,
          channelId: 'calls_incoming',
          categoryId: 'CALL_INCOMING',
          pushPriority: 'high',
          data: {
            callId: params.callId,
            callSessionId: params.callSessionId,
            inviterId: params.inviterId,
            callerName: params.inviterName,
            conversationId: params.conversationId || null,
            roomName: params.roomName,
            callMode: 'SFU_GROUP',
            callType,
          },
        }).catch(() => {})
      )
    );
  }

  async notifyCallDismissSilent(recipientId: string, callId: string, reason: string) {
    await this.dispatchPushToDevices({
      notificationId: null,
      recipientId,
      title: '',
      body: '',
      data: {
        type: 'CALL_DISMISS',
        callId,
        reason,
      },
      channelId: 'calls_incoming',
      priority: 'high',
      sound: false,
      vibrate: false,
      silent: true,
    }).catch(() => {});
  }

  async notifyCallTerminal(params: {
    callId: string;
    recipientId: string;
    actorId: string;
    actorName: string;
    callType?: 'AUDIO' | 'VIDEO';
    type: NotificationType.CALL_MISSED | NotificationType.CALL_REJECTED | NotificationType.CALL_ENDED;
    conversationId?: string | null;
  }) {
    await this.notifyCallDismissSilent(params.recipientId, params.callId, params.type);

    const category =
      params.type === NotificationType.CALL_MISSED
        ? NotificationCategory.MISSED_CALLS
        : NotificationCategory.CALLS;
    const isVideo = params.callType === 'VIDEO';
    const label = isVideo ? 'video' : 'voice';

    const body =
      params.type === NotificationType.CALL_MISSED
        ? `Missed ${label} call from ${params.actorName}`
        : params.type === NotificationType.CALL_REJECTED
          ? `${params.actorName} declined the ${label} call`
          : `${isVideo ? 'Video' : 'Voice'} call with ${params.actorName} ended`;

    return this.createAndDispatch({
      recipientId: params.recipientId,
      senderId: params.actorId,
      type: params.type,
      category,
      title: params.actorName || 'Zookd Call',
      body,
      referenceId: params.callId,
      conversationId: params.conversationId || null,
      dedupeKey: `call-${params.type}-${params.callId}-${params.recipientId}`,
      channelId:
        params.type === NotificationType.CALL_MISSED ? 'calls_missed' : 'calls_incoming',
      pushPriority: params.type === NotificationType.CALL_MISSED ? 'high' : 'normal',
      data: {
        callId: params.callId,
        conversationId: params.conversationId || null,
        peerName: params.actorName,
        callType: isVideo ? 'VIDEO' : 'AUDIO',
      },
    });
  }

  async notifyNewMessage(params: {
    messageId: string;
    conversationId: string;
    conversationName?: string | null;
    isGroup: boolean;
    senderId: string;
    senderName: string;
    recipientIds: string[];
    isEncrypted: boolean;
    content: string;
    replyToSenderId?: string | null;
    participantsWithUsernames?: Array<{ userId: string; username?: string | null }>;
  }) {
    const mentionsSet = new Set<string>();
    if (!params.isEncrypted && params.content && params.isGroup && params.participantsWithUsernames) {
      const lower = params.content.toLowerCase();
      for (const p of params.participantsWithUsernames) {
        if (
          p.userId !== params.senderId &&
          p.username &&
          lower.includes(`@${p.username.toLowerCase()}`)
        ) {
          mentionsSet.add(p.userId);
        }
      }
    }

    const previewBody = params.isEncrypted
      ? 'New encrypted message'
      : params.content.trim().slice(0, 120) || 'Sent an attachment';

    await Promise.all(
      params.recipientIds.map((recipientId) => {
        const isReply = Boolean(params.replyToSenderId && params.replyToSenderId === recipientId);
        const isMention = mentionsSet.has(recipientId);

        const type = isMention
          ? NotificationType.MESSAGE_MENTION
          : isReply
            ? NotificationType.MESSAGE_REPLY
            : params.isGroup
              ? NotificationType.MESSAGE_GROUP
              : NotificationType.MESSAGE_DIRECT;

        const category = params.isGroup
          ? NotificationCategory.GROUPS
          : NotificationCategory.MESSAGES;

        const title = params.isGroup
          ? `${params.senderName} in ${params.conversationName || 'Group'}`
          : params.senderName;

        const body = isMention
          ? `Mentioned you: ${previewBody}`
          : isReply
            ? `Replied to you: ${previewBody}`
            : previewBody;

        return this.createAndDispatch({
          recipientId,
          senderId: params.senderId,
          type,
          category,
          title,
          body,
          referenceId: params.conversationId,
          conversationId: params.conversationId,
          dedupeKey: `msg-${params.messageId}-${recipientId}`,
          channelId: params.isGroup ? 'groups_friends' : 'messages',
          data: {
            messageId: params.messageId,
            conversationId: params.conversationId,
            isGroup: params.isGroup,
            senderName: params.senderName,
          },
        }).catch(() => {});
      })
    );
  }

  async notifyMessageReaction(params: {
    messageId: string;
    conversationId: string;
    actorId: string;
    actorName: string;
    messageAuthorId: string;
    emoji: string;
  }) {
    if (params.actorId === params.messageAuthorId) return null;
    return this.createAndDispatch({
      recipientId: params.messageAuthorId,
      senderId: params.actorId,
      type: NotificationType.MESSAGE_REACTION,
      category: NotificationCategory.MESSAGES,
      title: params.actorName,
      body: `Reacted ${params.emoji} to your message`,
      referenceId: params.conversationId,
      conversationId: params.conversationId,
      dedupeKey: `reaction-${params.messageId}-${params.actorId}-${params.emoji}`,
      channelId: 'messages',
      data: {
        messageId: params.messageId,
        conversationId: params.conversationId,
        emoji: params.emoji,
      },
    });
  }

  // --- Notification Center APIs ---

  async getNotifications(
    userId: string,
    opts?: { cursor?: string; limit?: number; unreadOnly?: boolean; category?: string }
  ) {
    const limit = Math.min(Math.max(opts?.limit || 30, 1), 100);
    const where: any = {
      recipientId: userId,
      ...(opts?.unreadOnly ? { isRead: false } : {}),
      ...(opts?.category && opts.category !== 'ALL' ? { category: opts.category } : {}),
    };

    const [rows, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        take: limit + 1,
        ...(opts?.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
        orderBy: { createdAt: 'desc' },
        include: {
          sender: {
            include: {
              profile: {
                select: { displayName: true, username: true, avatarUrl: true },
              },
            },
          },
        },
      }),
      prisma.notification.count({
        where: { recipientId: userId, isRead: false },
      }),
    ]);

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? sliced[sliced.length - 1]?.id || null : null;

    return {
      items: sliced.map((r) => this.formatNotification(r)),
      unreadCount,
      nextCursor,
    };
  }

  async markRead(userId: string, notificationId: string) {
    const existing = await prisma.notification.findFirst({
      where: { id: notificationId, recipientId: userId },
    });
    if (!existing) throw new Error('Notification not found');

    const updated = await prisma.notification.update({
      where: { id: notificationId },
      data: { isRead: true, readAt: existing.readAt || new Date() },
      include: {
        sender: {
          include: {
            profile: { select: { displayName: true, username: true, avatarUrl: true } },
          },
        },
      },
    });

    SocketServer.getInstance()?.emitToUser(userId, SOCKET_EVENTS.NOTIFICATION_READ, {
      id: notificationId,
      readAll: false,
    });

    return this.formatNotification(updated);
  }

  async markAllRead(userId: string) {
    const now = new Date();
    const res = await prisma.notification.updateMany({
      where: { recipientId: userId, isRead: false },
      data: { isRead: true, readAt: now },
    });

    SocketServer.getInstance()?.emitToUser(userId, SOCKET_EVENTS.NOTIFICATION_READ, {
      readAll: true,
    });

    return { updatedCount: res.count };
  }

  async deleteNotification(userId: string, notificationId: string) {
    const res = await prisma.notification.deleteMany({
      where: { id: notificationId, recipientId: userId },
    });
    if (res.count === 0) throw new Error('Notification not found');

    SocketServer.getInstance()?.emitToUser(userId, SOCKET_EVENTS.NOTIFICATION_DELETED, {
      id: notificationId,
      clearAll: false,
    });
  }

  async clearNotifications(userId: string) {
    const res = await prisma.notification.deleteMany({
      where: { recipientId: userId },
    });

    SocketServer.getInstance()?.emitToUser(userId, SOCKET_EVENTS.NOTIFICATION_DELETED, {
      clearAll: true,
    });

    return { deletedCount: res.count };
  }

  async ackDelivery(userId: string, notificationId: string, status: 'DELIVERED' | 'OPENED') {
    const notif = await prisma.notification.findFirst({
      where: { id: notificationId, recipientId: userId },
      select: { id: true, isRead: true },
    });
    if (!notif) return;

    await prisma.notificationDeliveryLog
      .create({
        data: {
          notificationId,
          userId,
          provider: 'client',
          status,
          attempts: 1,
          lastAttemptAt: new Date(),
        },
      })
      .catch(() => {});

    if (status === 'OPENED' && !notif.isRead) {
      await this.markRead(userId, notificationId).catch(() => {});
    }
  }
}

export const notificationsService = new NotificationsService();

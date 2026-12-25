import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildFcmV1Message,
  NotificationsService,
} from '../src/modules/notifications/notifications.service.js';
import { CallsService } from '../src/modules/calls/calls.service.js';
import { CallStatus, NotificationCategory, NotificationType } from '@messenger/shared';
import { prisma } from '../src/database/prisma.js';

describe('Notifications & Authoritative Call Sync Services', () => {
  let notificationsService: NotificationsService;
  let callsService: CallsService;

  beforeEach(() => {
    vi.restoreAllMocks();
    notificationsService = new NotificationsService();
    callsService = new CallsService();
  });

  it('returns default preferences for all categories and merges saved rows', async () => {
    vi.spyOn(prisma.notificationPreference, 'findMany').mockResolvedValueOnce([
      {
        id: 'pref-1',
        userId: 'u1',
        category: NotificationCategory.MESSAGES,
        enabled: false,
        soundEnabled: false,
        vibrationEnabled: true,
        showPreview: false,
        lockScreenPrivacy: 'HIDE_CONTENT',
        updatedAt: new Date(),
      } as any,
    ]);

    const prefs = await notificationsService.getPreferences('u1');
    expect(prefs.length).toBe(8);
    const msgPref = prefs.find((p) => p.category === NotificationCategory.MESSAGES);
    expect(msgPref?.enabled).toBe(false);
    expect(msgPref?.lockScreenPrivacy).toBe('HIDE_CONTENT');

    const callPref = prefs.find((p) => p.category === NotificationCategory.CALLS);
    expect(callPref?.enabled).toBe(true);
    expect(callPref?.lockScreenPrivacy).toBe('SHOW_ALL');
  });

  it('respects user category preferences and skips disabled notifications', async () => {
    vi.spyOn(prisma.blockedUser, 'findFirst').mockResolvedValueOnce(null);
    vi.spyOn(prisma.notificationPreference, 'findMany').mockResolvedValueOnce([
      {
        id: 'pref-calls',
        userId: 'u2',
        category: NotificationCategory.CALLS,
        enabled: false,
        soundEnabled: true,
        vibrationEnabled: true,
        showPreview: true,
        lockScreenPrivacy: 'SHOW_ALL',
        updatedAt: new Date(),
      } as any,
    ]);
    const createSpy = vi.spyOn(prisma.notification, 'create');

    const res = await notificationsService.createAndDispatch({
      recipientId: 'u2',
      senderId: 'u1',
      type: NotificationType.CALL_INCOMING,
      category: NotificationCategory.CALLS,
      title: 'Alice',
      body: 'Incoming voice call',
    });

    expect(res).toBeNull();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('prevents duplicate persistent notifications when dedupeKey matches', async () => {
    vi.spyOn(prisma.blockedUser, 'findFirst').mockResolvedValueOnce(null);
    vi.spyOn(prisma.notificationPreference, 'findMany').mockResolvedValueOnce([]);
    const existingRow = {
      id: 'notif-existing',
      recipientId: 'u2',
      senderId: 'u1',
      category: NotificationCategory.FRIENDS,
      type: NotificationType.FRIEND_REQUEST,
      title: 'New Friend Request',
      body: 'Alice sent you a friend request',
      data: { requestId: 'req-1' },
      referenceId: 'req-1',
      dedupeKey: 'friend-req-req-1',
      isRead: false,
      readAt: null,
      createdAt: new Date(),
      sender: null,
    };
    vi.spyOn(prisma.notification, 'findUnique').mockResolvedValueOnce(existingRow as any);
    const createSpy = vi.spyOn(prisma.notification, 'create');

    const res = await notificationsService.createAndDispatch({
      recipientId: 'u2',
      senderId: 'u1',
      type: NotificationType.FRIEND_REQUEST,
      category: NotificationCategory.FRIENDS,
      title: 'New Friend Request',
      body: 'Alice sent you a friend request',
      dedupeKey: 'friend-req-req-1',
    });

    expect(res?.id).toBe('notif-existing');
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('deactivates push token and logs FAILED delivery when Expo returns DeviceNotRegistered', async () => {
    vi.spyOn(prisma.pushToken, 'findMany').mockResolvedValueOnce([
      {
        id: 'tok-1',
        userId: 'u2',
        token: 'ExponentPushToken[dead1234]',
        platform: 'expo',
        deviceId: 'android-dev',
        notificationProvider: 'expo',
        isActive: true,
      } as any,
    ]);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        data: [{ status: 'error', details: { error: 'DeviceNotRegistered' } }],
      }),
    } as any);
    const deactivateSpy = vi.spyOn(prisma.pushToken, 'update').mockResolvedValueOnce({} as any);
    const logCreateSpy = vi.spyOn(prisma.notificationDeliveryLog, 'create').mockResolvedValueOnce({} as any);

    await notificationsService.dispatchPushToDevices({
      notificationId: 'notif-1',
      recipientId: 'u2',
      title: 'Alice',
      body: 'Hello',
      data: { type: NotificationType.MESSAGE_DIRECT },
      channelId: 'messages',
      priority: 'high',
      sound: true,
      vibrate: true,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(deactivateSpy).toHaveBeenCalledWith({
      where: { id: 'tok-1' },
      data: { isActive: false },
    });
    expect(logCreateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          notificationId: 'notif-1',
          pushTokenId: 'tok-1',
          status: 'FAILED',
        }),
      })
    );
  });

  it('sends Android incoming calls as high-priority FCM data for native CallStyle rendering', () => {
    const payload = buildFcmV1Message('fcm-token', {
      notificationId: 'notif-call',
      recipientId: 'user-b',
      title: 'Alice',
      body: 'Incoming voice call',
      data: {
        type: NotificationType.CALL_INCOMING,
        callId: 'call-1',
        callerId: 'user-a',
        callerName: 'Alice',
      },
      channelId: 'calls_incoming',
      priority: 'high',
      sound: true,
      vibrate: true,
    });

    expect(payload.message.notification).toBeUndefined();
    expect(payload.message.android).toMatchObject({
      priority: 'HIGH',
      ttl: '60s',
      collapseKey: 'zookd-call-call-1',
    });
    expect(payload.message.data).toMatchObject({
      type: NotificationType.CALL_INCOMING,
      callId: 'call-1',
      callerName: 'Alice',
      title: 'Alice',
      body: 'Incoming voice call',
    });
    expect(Object.values(payload.message.data).every((value) => typeof value === 'string')).toBe(true);
  });

  it('keeps silent call dismiss pushes data-only and notification pushes visible', () => {
    const dismiss = buildFcmV1Message('fcm-token', {
      notificationId: null,
      recipientId: 'user-b',
      title: '',
      body: '',
      data: { type: 'CALL_DISMISS', callId: 'call-1' },
      channelId: 'calls_incoming',
      priority: 'high',
      sound: false,
      vibrate: false,
      silent: true,
    });
    const message = buildFcmV1Message('fcm-token', {
      notificationId: 'notif-message',
      recipientId: 'user-b',
      title: 'Alice',
      body: 'New message',
      data: { type: NotificationType.MESSAGE_DIRECT, messageId: 'message-1' },
      channelId: 'messages',
      priority: 'high',
      sound: true,
      vibrate: true,
    });

    expect(dismiss.message.notification).toBeUndefined();
    expect(dismiss.message.android.notification).toBeUndefined();
    expect(dismiss.message.android.priority).toBe('HIGH');
    expect((message.message as any).notification).toBeUndefined();
    expect(message.message.data).toMatchObject({
      title: 'Alice',
      body: 'New message',
      channelId: 'messages',
    });
    expect(message.message.android.priority).toBe('HIGH');
  });

  it('hides caller identity in incoming call push payloads when lock-screen previews are private', async () => {
    vi.spyOn(prisma.notificationPreference, 'findMany').mockResolvedValueOnce([
      {
        id: 'pref-calls-private',
        userId: 'user-b',
        category: NotificationCategory.CALLS,
        enabled: true,
        soundEnabled: true,
        vibrationEnabled: true,
        showPreview: true,
        lockScreenPrivacy: 'HIDE_CONTENT',
        updatedAt: new Date(),
      } as any,
    ]);
    const dispatchSpy = vi
      .spyOn(notificationsService, 'dispatchPushToDevices')
      .mockResolvedValueOnce();

    await notificationsService.createAndDispatch({
      recipientId: 'user-b',
      type: NotificationType.CALL_INCOMING,
      category: NotificationCategory.CALLS,
      title: 'Alice',
      body: 'Incoming voice call',
      data: { callId: 'call-1', callerId: 'user-a', callerName: 'Alice' },
      skipPersist: true,
    });

    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Zookd Messenger',
        body: 'Incoming voice call',
        data: expect.not.objectContaining({ callerName: 'Alice', callerId: 'user-a' }),
      })
    );
  });

  it('prevents stale notification from accepting an already-ended call', async () => {
    vi.spyOn(prisma.callRecord, 'findUnique').mockResolvedValueOnce({
      id: 'call-ended-1',
      callerId: 'u1',
      recipientId: 'u2',
      status: CallStatus.ENDED,
      caller: { id: 'u1', profile: { displayName: 'Alice' } },
      recipient: { id: 'u2', profile: { displayName: 'Bob' } },
    } as any);

    await expect(callsService.respondToCall('u2', 'call-ended-1', 'ACCEPT')).rejects.toThrow(
      /already ended/i
    );
  });

  it('does not allow a busy call to be answered from a stale notification', async () => {
    vi.spyOn(prisma.callRecord, 'findUnique').mockResolvedValueOnce({
      id: 'call-busy-1',
      callerId: 'u1',
      recipientId: 'u2',
      status: CallStatus.BUSY,
      caller: { id: 'u1', profile: null },
      recipient: { id: 'u2', profile: null },
    } as any);

    await expect(callsService.respondToCall('u2', 'call-busy-1', 'ACCEPT')).rejects.toThrow(
      /already busy/i
    );
  });

  it('does not re-apply an already accepted call response', async () => {
    vi.spyOn(prisma.callRecord, 'findUnique').mockResolvedValueOnce({
      id: 'call-connected-1',
      callerId: 'u1',
      recipientId: 'u2',
      conversationId: 'conv-1',
      callSessionId: 'sess-1',
      mode: 'P2P',
      status: CallStatus.CONNECTED,
      createdAt: new Date(),
      caller: { id: 'u1', profile: null },
      recipient: { id: 'u2', profile: null },
    } as any);
    const updateSpy = vi.spyOn(callsService, 'updateCallState');

    const result = await callsService.respondToCall('u2', 'call-connected-1', 'ACCEPT');

    expect(result.status).toBe(CallStatus.CONNECTED);
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('preserves MISSED when a later socket cancel arrives', async () => {
    const missedCall = {
      id: 'call-missed-1',
      callerId: 'u1',
      recipientId: 'u2',
      conversationId: null,
      callSessionId: null,
      mode: 'P2P',
      status: CallStatus.MISSED,
      createdAt: new Date(),
      caller: { id: 'u1', profile: null },
      recipient: { id: 'u2', profile: null },
    };
    vi.spyOn(prisma.callRecord, 'findUnique')
      .mockResolvedValueOnce(missedCall as any)
      .mockResolvedValueOnce(missedCall as any);
    const updateSpy = vi.spyOn(prisma.callRecord, 'update');

    const result = await callsService.updateCallState('u1', 'call-missed-1', CallStatus.CANCELED);

    expect(result.status).toBe(CallStatus.MISSED);
    expect(updateSpy).not.toHaveBeenCalled();
  });

  it('includes rejected group call invitations in history', async () => {
    vi.spyOn(prisma.callRecord, 'findMany').mockResolvedValueOnce([] as any);
    vi.spyOn(prisma.callSession, 'findMany').mockResolvedValueOnce([
      {
        id: 'group-call-1',
        mode: 'SFU_GROUP',
        status: CallStatus.CONNECTED,
        roomName: 'room-1',
        e2eeKeySalt: 'salt',
        initiatorId: 'u1',
        conversationId: 'conv-1',
        startedAt: new Date(),
        endedAt: null,
        createdAt: new Date(),
        initiator: { id: 'u1', profile: { displayName: 'Alice' } },
        participants: [
          {
            userId: 'u2',
            status: 'REJECTED',
            user: { id: 'u2', profile: { displayName: 'Bob' } },
          },
        ],
      },
    ] as any);

    const history = await callsService.getCallHistory('u2');

    expect(history).toHaveLength(1);
    expect(history[0].mode).toBe('SFU_GROUP');
    expect(history[0].status).toBe(CallStatus.REJECTED);
  });

  it('expires stale ringing calls and returns authoritative active call in getActiveCall', async () => {
    const expireSpy = vi.spyOn(prisma.callRecord, 'updateMany').mockResolvedValueOnce({ count: 1 });
    vi.spyOn(prisma.callRecord, 'findFirst').mockResolvedValueOnce({
      id: 'call-live-1',
      callerId: 'u1',
      recipientId: 'u2',
      conversationId: 'conv-1',
      callSessionId: 'sess-1',
      mode: 'P2P',
      roomName: null,
      status: CallStatus.CONNECTED,
      startedAt: new Date(),
      endedAt: null,
      durationSeconds: 12,
      createdAt: new Date(),
      caller: { id: 'u1', profile: { displayName: 'Alice' } },
      recipient: { id: 'u2', profile: { displayName: 'Bob' } },
    } as any);

    const active = await callsService.getActiveCall('u2');
    expect(expireSpy).toHaveBeenCalled();
    expect(active?.id).toBe('call-live-1');
    expect(active?.status).toBe(CallStatus.CONNECTED);
  });

  it('recovers a pending group invitation as an incoming ringing call', async () => {
    vi.spyOn(prisma.callRecord, 'updateMany').mockResolvedValueOnce({ count: 0 });
    vi.spyOn(prisma.callRecord, 'findFirst').mockResolvedValueOnce(null);
    vi.spyOn(prisma.callSession, 'findFirst').mockResolvedValueOnce({
      id: 'group-call-invite-1',
      mode: 'SFU_GROUP',
      status: CallStatus.CONNECTED,
      roomName: 'room-2',
      e2eeKeySalt: 'invite-salt',
      initiatorId: 'u1',
      conversationId: 'conv-2',
      startedAt: new Date(),
      endedAt: null,
      createdAt: new Date(),
      initiator: { id: 'u1', profile: { displayName: 'Alice' } },
      participants: [
        {
          userId: 'u2',
          status: 'INVITED',
          user: { id: 'u2', profile: { displayName: 'Bob' } },
        },
      ],
    } as any);

    const active = await callsService.getActiveCall('u2');

    expect(active?.mode).toBe('SFU_GROUP');
    expect(active?.status).toBe(CallStatus.RINGING);
    expect(active?.e2eeKeySalt).toBe('invite-salt');
  });

  it('expires stale ringing calls before initiating a new call', async () => {
    vi.spyOn(prisma.friendship, 'findFirst').mockResolvedValueOnce({ id: 'fr-1' } as any);
    vi.spyOn(prisma.blockedUser, 'findFirst').mockResolvedValueOnce(null);
    const expireSpy = vi.spyOn(prisma.callRecord, 'updateMany').mockResolvedValueOnce({ count: 1 });
    vi.spyOn(prisma, '$transaction').mockResolvedValueOnce({
      call: {
        id: 'new-call-1',
        callerId: 'u1',
        recipientId: 'u2',
        conversationId: 'conv-1',
        callSessionId: 'sess-new',
        mode: 'P2P',
        roomName: null,
        status: CallStatus.INITIATING,
        createdAt: new Date(),
        caller: { id: 'u1', profile: { displayName: 'Alice', avatarUrl: null } },
        recipient: { id: 'u2', profile: { displayName: 'Bob', avatarUrl: null } },
      },
      callerName: 'Alice',
    } as any);
    vi.spyOn(notificationsService, 'notifyIncomingCall').mockResolvedValueOnce(undefined);

    const created = await callsService.initiateCall('u1', 'u2', 'conv-1');

    expect(expireSpy).toHaveBeenCalled();
    expect(created.id).toBe('new-call-1');
    expect(created.status).toBe(CallStatus.INITIATING);
  });
});

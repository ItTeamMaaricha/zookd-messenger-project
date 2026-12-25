import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  CallMode,
  CallStatus,
  CallType,
  NotificationType,
  buildSelfRemoteBundle,
  decryptCallKeyFromEnvelope,
  encryptCallKeyForDevice,
  generateCallMediaKey,
  generateDeviceKeyBundle,
} from '@messenger/shared';
import { CallsService } from '../src/modules/calls/calls.service.js';
import { buildFcmV1Message, notificationsService } from '../src/modules/notifications/notifications.service.js';
import { SocketServer } from '../src/sockets/socket.server.js';
import { prisma } from '../src/database/prisma.js';

describe('VoIP Calling Spec Compliance (Audio-Only, Per-Call E2EE & Atomic Lifecycle)', () => {
  const callsService = new CallsService();

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('encrypts and decrypts per-call media keys with domain separation by callId and epoch', () => {
    const aliceBundle = generateDeviceKeyBundle('dev-alice-1');
    const bobBundle = generateDeviceKeyBundle('dev-bob-1');
    const callKeyB64 = generateCallMediaKey();

    const envelope = encryptCallKeyForDevice(
      callKeyB64,
      'call-uuid-100',
      1,
      aliceBundle,
      buildSelfRemoteBundle(bobBundle, 'bob')
    );

    const envelopeItem = {
      id: 'env-1',
      callSessionId: 'sess-100',
      epoch: 1,
      senderUserId: 'alice',
      senderDeviceId: aliceBundle.deviceId,
      recipientUserId: 'bob',
      recipientDeviceId: bobBundle.deviceId,
      ciphertext: envelope.ciphertext,
      nonce: envelope.nonce,
      x3dhHeader: envelope.x3dhHeader,
      createdAt: new Date().toISOString(),
    };

    const decrypted = decryptCallKeyFromEnvelope(envelopeItem, 'call-uuid-100', bobBundle);

    expect(decrypted.callKeyB64).toBe(callKeyB64);
    expect(decrypted.epoch).toBe(1);

    // Wrong callId must fail domain-separated AEAD decryption
    expect(() =>
      decryptCallKeyFromEnvelope(envelopeItem, 'call-uuid-DIFFERENT', bobBundle)
    ).toThrow();
  });

  it('returns existing call idempotently when clientRequestId matches an active call', async () => {
    const existingRecord = {
      id: 'call-idem-1',
      callerId: 'user-a',
      recipientId: 'user-b',
      conversationId: 'conv-1',
      callSessionId: 'sess-idem-1',
      mode: CallMode.P2P,
      roomName: null,
      clientRequestId: 'req-abc-123',
      acceptedDeviceId: null,
      status: CallStatus.RINGING,
      startedAt: null,
      endedAt: null,
      expiresAt: new Date(Date.now() + 45000),
      durationSeconds: 0,
      createdAt: new Date(),
      caller: { id: 'user-a', profile: { displayName: 'Alice' } },
      recipient: { id: 'user-b', profile: { displayName: 'Bob' } },
    };

    vi.spyOn(prisma.blockedUser, 'findFirst').mockResolvedValueOnce(null);
    vi.spyOn(prisma.callSetting, 'findUnique').mockResolvedValueOnce(null);
    vi.spyOn(prisma.friendship, 'findFirst').mockResolvedValueOnce({ id: 'f-1' } as any);
    vi.spyOn(prisma.callRecord, 'findFirst').mockResolvedValueOnce(existingRecord as any);
    const createSpy = vi.spyOn(prisma.callRecord, 'create');

    const result = await callsService.initiateCall('user-a', 'user-b', 'conv-1', 'req-abc-123');
    expect(result.id).toBe('call-idem-1');
    expect(result.clientRequestId).toBe('req-abc-123');
    expect(createSpy).not.toHaveBeenCalled();
  });

  it('blocks direct calls when recipient CallSetting allowCallsFrom is NOBODY', async () => {
    vi.spyOn(prisma.callRecord, 'findFirst').mockResolvedValueOnce(null);
    vi.spyOn(prisma.friendship, 'findFirst').mockResolvedValueOnce({ id: 'f-1' } as any);
    vi.spyOn(prisma.blockedUser, 'findFirst').mockResolvedValueOnce(null);
    vi.spyOn(prisma.callSetting, 'findUnique').mockResolvedValueOnce({
      userId: 'user-b',
      allowCallsFrom: 'NOBODY',
      allowGroupInvites: true,
      lowDataMode: false,
    } as any);

    await expect(
      callsService.initiateCall('user-a', 'user-b', undefined, 'req-blocked-1')
    ).rejects.toThrow(/not accepting voice calls/i);
  });

  it('prevents dual-device accept races using atomic acceptedDeviceId claim', async () => {
    const baseCall = {
      id: 'call-race-1',
      callerId: 'user-a',
      recipientId: 'user-b',
      conversationId: 'conv-1',
      callSessionId: 'sess-race-1',
      mode: CallMode.P2P,
      roomName: null,
      status: CallStatus.RINGING,
      acceptedDeviceId: null,
      startedAt: null,
      endedAt: null,
      durationSeconds: 0,
      createdAt: new Date(),
      caller: { id: 'user-a', profile: { displayName: 'Alice' } },
      recipient: { id: 'user-b', profile: { displayName: 'Bob' } },
    };

    vi.spyOn(prisma.callRecord, 'findUnique')
      .mockResolvedValueOnce(baseCall as any)
      .mockResolvedValueOnce({
        ...baseCall,
        status: CallStatus.CONNECTED,
        acceptedDeviceId: 'dev-phone-1',
      } as any);

    vi.spyOn(prisma.callRecord, 'updateMany').mockResolvedValueOnce({ count: 0 } as any);

    await expect(
      callsService.respondToCall('user-b', 'call-race-1', 'ACCEPT', 'dev-tablet-2')
    ).rejects.toThrow(/already accepted on another device/i);
  });

  it('rotates keyEpoch on participant removal and denies removed users from reading future keys', async () => {
    vi.spyOn(prisma.callRecord, 'findUnique').mockResolvedValueOnce(null);
    vi.spyOn(prisma.callSession, 'findUnique').mockResolvedValueOnce({
      id: 'sess-group-1',
      initiatorId: 'host-1',
      roomName: null,
      keyEpoch: 1,
      participants: [
        { userId: 'host-1', status: 'JOINED' },
        { userId: 'guest-2', status: 'JOINED' },
        { userId: 'guest-3', status: 'JOINED' },
      ],
    } as any);

    vi.spyOn(prisma.callParticipant, 'update').mockResolvedValueOnce({} as any);
    vi.spyOn(prisma.callInvitation, 'updateMany').mockResolvedValueOnce({ count: 0 } as any);
    vi.spyOn(prisma.callSession, 'update').mockResolvedValueOnce({ id: 'sess-group-1', keyEpoch: 2 } as any);
    vi.spyOn(prisma.callEvent, 'create').mockResolvedValueOnce({ id: 'evt-1' } as any);
    vi.spyOn(prisma, '$transaction').mockResolvedValueOnce([{}, { count: 0 }, { id: 'sess-group-1', keyEpoch: 2 }, { id: 'evt-1' }] as any);

    const removed = await callsService.removeParticipant('host-1', 'sess-group-1', 'guest-2');
    expect(removed.removedUserId).toBe('guest-2');
    expect(removed.keyEpoch).toBe(2);
    expect(removed.remainingParticipantIds).toEqual(['host-1', 'guest-3']);

    // Now simulate removed user guest-2 requesting call keys
    vi.spyOn(prisma.callRecord, 'findUnique').mockResolvedValueOnce(null);
    vi.spyOn(prisma.callSession, 'findUnique').mockResolvedValueOnce({
      id: 'sess-group-1',
      keyEpoch: 2,
      participants: [
        { userId: 'host-1', status: 'JOINED' },
        { userId: 'guest-2', status: 'REMOVED' },
        { userId: 'guest-3', status: 'JOINED' },
      ],
    } as any);

    await expect(callsService.getCallKeyEnvelopes('guest-2', 'sess-group-1')).rejects.toThrow(
      /no longer authorized to access keys/i
    );
  });

  it('sweeps expired ringing calls into MISSED status', async () => {
    const now = new Date();
    vi.spyOn(prisma.callRecord, 'findMany').mockResolvedValueOnce([
      {
        id: 'call-expired-1',
        callerId: 'user-a',
        recipientId: 'user-b',
        callSessionId: 'sess-expired-1',
        status: CallStatus.RINGING,
        expiresAt: new Date(now.getTime() - 5000),
      } as any,
    ]);
    vi.spyOn(prisma.callRecord, 'updateMany').mockResolvedValueOnce({ count: 1 } as any);
    vi.spyOn(prisma.callSession, 'update').mockResolvedValueOnce({ id: 'sess-expired-1' } as any);

    const swept = await callsService.expireStaleRingingCalls();
    expect(swept).toBe(1);
  });

  it('initiates 1-on-1 and group VIDEO calls with CallType.VIDEO persisted', async () => {
    vi.spyOn(prisma.callRecord, 'findFirst').mockResolvedValueOnce(null);
    vi.spyOn(prisma.friendship, 'findFirst').mockResolvedValueOnce({ id: 'f-1' } as any);
    vi.spyOn(prisma.blockedUser, 'findFirst').mockResolvedValueOnce(null);
    vi.spyOn(prisma.callSetting, 'findUnique').mockResolvedValueOnce(null);
    vi.spyOn(prisma.callRecord, 'updateMany').mockResolvedValueOnce({ count: 0 } as any);
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (cb: any) => {
      const tx = {
        callSession: {
          create: vi.fn().mockResolvedValue({ id: 'sess-vid-1', callType: CallType.VIDEO }),
        },
        callRecord: {
          create: vi.fn().mockResolvedValue({
            id: 'call-vid-1',
            callerId: 'user-a',
            recipientId: 'user-b',
            conversationId: 'conv-1',
            callSessionId: 'sess-vid-1',
            mode: CallMode.P2P,
            callType: CallType.VIDEO,
            roomName: null,
            status: CallStatus.INITIATING,
            startedAt: null,
            endedAt: null,
            expiresAt: new Date(Date.now() + 45000),
            durationSeconds: 0,
            createdAt: new Date(),
            caller: { id: 'user-a', profile: { displayName: 'Alice' } },
            recipient: { id: 'user-b', profile: { displayName: 'Bob' } },
          }),
        },
      };
      return cb(tx);
    });

    const directVideo = await callsService.initiateCall(
      'user-a',
      'user-b',
      'conv-1',
      'req-vid-1',
      CallType.VIDEO
    );
    expect(directVideo.id).toBe('call-vid-1');
    expect(directVideo.callType).toBe(CallType.VIDEO);

    // Group video call
    vi.spyOn(prisma.conversationParticipant, 'findUnique').mockResolvedValueOnce({
      conversationId: 'group-1',
      userId: 'user-a',
      user: { profile: { displayName: 'Alice' } },
      conversation: {
        id: 'group-1',
        name: 'Team Video',
        participants: [{ userId: 'user-a' }, { userId: 'user-b' }, { userId: 'user-c' }],
      },
    } as any);
    vi.spyOn(prisma.callSetting, 'findMany').mockResolvedValueOnce([]);
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (cb: any) => {
      const tx = {
        callSession: {
          create: vi.fn().mockResolvedValue({
            id: 'sess-grp-vid-1',
            mode: CallMode.SFU_GROUP,
            callType: CallType.VIDEO,
            roomName: 'zookd_group_vid1',
            participants: [{ userId: 'user-a' }, { userId: 'user-b' }, { userId: 'user-c' }],
          }),
        },
      };
      return cb(tx);
    });

    const groupVideo = await callsService.initiateGroupCall('user-a', 'group-1', CallType.VIDEO);
    expect(groupVideo.callType).toBe(CallType.VIDEO);
    expect(groupVideo.callSession.callType).toBe(CallType.VIDEO);
  });

  it('upgrades an active audio call to VIDEO mid-call via upgradeToVideo', async () => {
    vi.spyOn(prisma.callRecord, 'findUnique').mockResolvedValueOnce({
      id: 'call-up-1',
      callSessionId: 'sess-up-1',
      callerId: 'user-a',
      recipientId: 'user-b',
    } as any);
    vi.spyOn(prisma.callSession, 'findUnique').mockResolvedValueOnce({
      id: 'sess-up-1',
      callType: CallType.AUDIO,
      participants: [
        { userId: 'user-a', status: 'JOINED' },
        { userId: 'user-b', status: 'JOINED' },
      ],
    } as any);
    vi.spyOn(prisma.callSession, 'update').mockResolvedValueOnce({} as any);
    vi.spyOn(prisma.callRecord, 'updateMany').mockResolvedValueOnce({ count: 1 } as any);
    vi.spyOn(prisma.callParticipant, 'updateMany').mockResolvedValueOnce({ count: 1 } as any);
    vi.spyOn(prisma.callEvent, 'create').mockResolvedValueOnce({ id: 'evt-up-1' } as any);
    vi.spyOn(prisma, '$transaction').mockResolvedValueOnce([{}, { count: 1 }, { count: 1 }, {}] as any);

    const upgraded = await callsService.upgradeToVideo('user-a', 'call-up-1');
    expect(upgraded.callType).toBe(CallType.VIDEO);
    expect(upgraded.participantIds).toEqual(['user-a', 'user-b']);
  });

  it('builds data-driven high-priority FCM v1 payloads for calls, messages, and silent dismissals', () => {
    const incomingVideoMsg = buildFcmV1Message('fcm-tok-1', {
      notificationId: 'notif-1',
      recipientId: 'user-b',
      title: 'Alice',
      body: 'Incoming video call',
      data: { type: NotificationType.CALL_INCOMING, callId: 'call-1', callType: 'VIDEO' },
      channelId: 'calls_incoming',
      priority: 'high',
      sound: true,
      vibrate: true,
    });
    expect((incomingVideoMsg.message as any).notification).toBeUndefined();
    expect(incomingVideoMsg.message.data.callType).toBe('VIDEO');
    expect(incomingVideoMsg.message.android.priority).toBe('HIGH');

    const chatMsg = buildFcmV1Message('fcm-tok-1', {
      notificationId: 'notif-2',
      recipientId: 'user-b',
      title: 'Alice',
      body: 'Hey!',
      data: { type: NotificationType.MESSAGE_DIRECT, conversationId: 'conv-1' },
      channelId: 'messages',
      priority: 'high',
      sound: true,
      vibrate: true,
    });
    expect((chatMsg.message as any).notification).toBeUndefined();
    expect(chatMsg.message.data.title).toBe('Alice');
    expect(chatMsg.message.data.body).toBe('Hey!');
  });

  it('emits CALL_END and silent FCM dismissal to both participants when ending a P2P call', async () => {
    const emitToUser = vi.fn();
    vi.spyOn(SocketServer, 'getInstance').mockReturnValue({ emitToUser } as any);
    const dismissSpy = vi
      .spyOn(notificationsService, 'notifyCallDismissSilent')
      .mockResolvedValue(undefined);

    vi.spyOn(prisma.callRecord, 'findUnique').mockResolvedValueOnce({
      id: 'call-end-1',
      callerId: 'user-a',
      recipientId: 'user-b',
      callSessionId: null,
      mode: CallMode.P2P,
      callType: CallType.VIDEO,
      status: CallStatus.CONNECTED,
      durationSeconds: 0,
      startedAt: new Date(Date.now() - 10000),
    } as any);
    vi.spyOn(prisma.callRecord, 'update').mockResolvedValueOnce({
      id: 'call-end-1',
      callerId: 'user-a',
      recipientId: 'user-b',
      conversationId: 'conv-1',
      callSessionId: null,
      mode: CallMode.P2P,
      callType: CallType.VIDEO,
      roomName: null,
      status: CallStatus.ENDED,
      startedAt: new Date(Date.now() - 10000),
      endedAt: new Date(),
      durationSeconds: 10,
      createdAt: new Date(),
      caller: { id: 'user-a', profile: { displayName: 'Alice' } },
      recipient: { id: 'user-b', profile: { displayName: 'Bob' } },
    } as any);

    const res = await callsService.updateCallState('user-a', 'call-end-1', CallStatus.ENDED, 10);
    expect(res.status).toBe(CallStatus.ENDED);
    expect(emitToUser).toHaveBeenCalledWith(
      'user-b',
      'call:end',
      expect.objectContaining({ callId: 'call-end-1', userId: 'user-a' })
    );
    expect(dismissSpy).toHaveBeenCalledWith('user-b', 'call-end-1', CallStatus.ENDED);
    expect(dismissSpy).toHaveBeenCalledWith('user-a', 'call-end-1', CallStatus.ENDED);
  });
});

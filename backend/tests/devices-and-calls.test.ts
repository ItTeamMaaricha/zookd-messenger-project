import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DevicesService } from '../src/modules/devices/devices.service.js';
import { CallsService } from '../src/modules/calls/calls.service.js';
import { MessagesService } from '../src/modules/messages/messages.service.js';
import { prisma } from '../src/database/prisma.js';

describe('Devices, Server-Blind Messages & SFU Escalation Services', () => {
  const devicesService = new DevicesService();
  const callsService = new CallsService();
  const messagesService = new MessagesService();

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('returns configured ICE servers with STUN URLs', () => {
    const res = callsService.getIceServers();
    expect(Array.isArray(res.iceServers)).toBe(true);
    expect(res.iceServers.length).toBeGreaterThan(0);
    expect(res.iceServers[0].urls.length).toBeGreaterThan(0);
  });

  it('prevents non-friends from fetching another user E2EE prekey bundles', async () => {
    vi.spyOn(prisma.friendship, 'findFirst').mockResolvedValueOnce(null);
    vi.spyOn(prisma.conversation, 'findFirst').mockResolvedValueOnce(null);
    vi.spyOn(prisma.friendRequest, 'findFirst').mockResolvedValueOnce(null);

    await expect(devicesService.getUserPreKeyBundles('user-1', 'stranger-2')).rejects.toThrow(
      /must be friends or share a group/
    );
  });

  it('rejects call escalation to SFU if actor is not a call participant', async () => {
    vi.spyOn(prisma.callRecord, 'findUnique').mockResolvedValueOnce(null);
    vi.spyOn(prisma.callSession, 'findUnique').mockResolvedValueOnce({
      id: 'sess-1',
      participants: [{ userId: 'user-a' }, { userId: 'user-b' }],
    } as any);

    await expect(callsService.escalateToGroupCall('intruder-z', 'sess-1', ['user-c'])).rejects.toThrow(
      /not a participant/
    );
  });

  it('stores opaque placeholder instead of plaintext when sending an E2EE message', async () => {
    vi.spyOn(prisma.conversationParticipant, 'findUnique').mockResolvedValueOnce({
      conversationId: 'conv-1',
      userId: 'user-a',
      user: { profile: { displayName: 'Alice' } },
      conversation: {
        id: 'conv-1',
        type: 'PRIVATE',
        participants: [{ userId: 'user-a' }, { userId: 'user-b' }],
      },
    } as any);
    vi.spyOn(prisma.friendship, 'findFirst').mockResolvedValueOnce({ id: 'f-1' } as any);
    vi.spyOn(prisma.blockedUser, 'findFirst').mockResolvedValueOnce(null);
    vi.spyOn(prisma.message, 'findFirst').mockResolvedValueOnce(null);

    let capturedContent = '';
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (cb: any) => {
      const tx = {
        message: {
          create: vi.fn().mockImplementation(async (args: any) => {
            capturedContent = args.data.content;
            return {
              id: 'msg-1',
              ...args.data,
              createdAt: new Date(),
              updatedAt: new Date(),
              attachments: [],
              receipts: [],
              reactions: [],
              starredBy: [],
              envelopes: [],
              sender: null,
              replyTo: null,
            };
          }),
        },
        conversation: { update: vi.fn() },
      };
      return cb(tx);
    });

    const result = await messagesService.sendMessage('user-a', {
      conversationId: 'conv-1',
      content: 'This plaintext MUST NOT be saved',
      clientGeneratedId: 'cid-123',
      isEncrypted: true,
      senderDeviceId: 'dev-a',
      envelopes: [
        {
          recipientUserId: 'user-b',
          recipientDeviceId: 'dev-b',
          ciphertext: 'c2VjcmV0',
          nonce: 'bm9uY2U=',
        },
      ],
    });

    expect(capturedContent).toBe('[Encrypted Message]');
    expect(result.isEncrypted).toBe(true);
    expect(result.content).toBe('[Encrypted Message]');
  });

  it('encrypts and decrypts hotspot WebSocket call media relay chunks end-to-end', async () => {
    const { encryptCallRelayChunk, decryptCallRelayChunk, toBase64 } = await import('@messenger/shared');
    const keyBytes = new Uint8Array(32).fill(7);
    const keyB64 = toBase64(keyBytes);
    const sampleChunk = 'AAECAwQFBgcICQoLDA0ODw==';

    const sealed = encryptCallRelayChunk(keyB64, 'call-hotspot-1', sampleChunk);
    expect(sealed.enc).toBe(true);
    expect(sealed.iv).toBeTruthy();
    expect(sealed.payload).not.toBe(sampleChunk);

    const opened = decryptCallRelayChunk(keyB64, 'call-hotspot-1', sealed.payload, sealed.iv, sealed.enc);
    expect(opened).toBe(sampleChunk);

    const wrongCall = decryptCallRelayChunk(keyB64, 'call-other', sealed.payload, sealed.iv, sealed.enc);
    expect(wrongCall).toBeNull();
  });
});

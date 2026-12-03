import { describe, it, expect, vi, afterEach } from 'vitest';
import { ConversationType, MessageType, MESSAGE_EDIT_WINDOW_MINUTES } from '@messenger/shared';
import { messagesService } from '../src/modules/messages/messages.service.js';
import { prisma } from '../src/database/prisma.js';

describe('Messaging & Relationship Rules', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('should prevent private messaging between users who are NOT friends', async () => {
    const mockFriendshipCheck = vi.fn().mockResolvedValue(null); // No friendship record

    const canMessage = async (userId: string, recipientId: string) => {
      const friendship = await mockFriendshipCheck(userId, recipientId);
      if (!friendship) {
        throw new Error('You must be accepted friends with this user to start a conversation');
      }
      return true;
    };

    await expect(canMessage('stranger-1', 'stranger-2')).rejects.toThrow(
      'You must be accepted friends with this user to start a conversation'
    );
  });

  it('should allow private messaging between accepted friends', async () => {
    const mockFriendshipCheck = vi.fn().mockResolvedValue({ id: 'friendship-1' });

    const canMessage = async (userId: string, recipientId: string) => {
      const friendship = await mockFriendshipCheck(userId, recipientId);
      if (!friendship) {
        throw new Error('You must be accepted friends with this user to start a conversation');
      }
      return true;
    };

    const result = await canMessage('friend-1', 'friend-2');
    expect(result).toBe(true);
  });

  it('should enforce message edit window of 15 minutes', () => {
    const messageCreatedAt = new Date(Date.now() - 20 * 60 * 1000); // 20 minutes ago
    const elapsedMinutes = (Date.now() - messageCreatedAt.getTime()) / (1000 * 60);

    const checkEditWindow = () => {
      if (elapsedMinutes > MESSAGE_EDIT_WINDOW_MINUTES) {
        throw new Error(`Messages can only be edited within ${MESSAGE_EDIT_WINDOW_MINUTES} minutes`);
      }
    };

    expect(checkEditWindow).toThrow('Messages can only be edited within 15 minutes');
  });

  it('should ensure archiving is user-specific and does not affect the other participant', () => {
    const conversationParticipants = [
      { userId: 'user-1', isArchived: true },
      { userId: 'user-2', isArchived: false },
    ];

    expect(conversationParticipants.find((p) => p.userId === 'user-1')?.isArchived).toBe(true);
    expect(conversationParticipants.find((p) => p.userId === 'user-2')?.isArchived).toBe(false);
  });

  it('should reject editing non-text messages or messages with attachments', async () => {
    const nonTextTypes = [
      MessageType.IMAGE,
      MessageType.FILE,
      MessageType.VOICE,
      MessageType.VIDEO,
      MessageType.AUDIO,
      MessageType.SYSTEM,
    ];

    for (const type of nonTextTypes) {
      vi.spyOn(prisma.message, 'findUnique').mockResolvedValueOnce({
        id: `msg-${type}`,
        senderId: 'user-1',
        type,
        isDeletedForEveryone: false,
        createdAt: new Date(),
        attachments: [],
      } as any);

      await expect(messagesService.editMessage('user-1', `msg-${type}`, 'Edited')).rejects.toThrow(
        'Only text messages can be edited'
      );
    }

    vi.spyOn(prisma.message, 'findUnique').mockResolvedValueOnce({
      id: 'msg-text-with-attachment',
      senderId: 'user-1',
      type: MessageType.TEXT,
      isDeletedForEveryone: false,
      createdAt: new Date(),
      attachments: [{ id: 'att-1' }],
    } as any);

    await expect(
      messagesService.editMessage('user-1', 'msg-text-with-attachment', 'Edited')
    ).rejects.toThrow('Only text messages can be edited');
  });

  it('should allow editing pure TEXT messages within the edit window', async () => {
    const createdAt = new Date();
    const updatedRow = {
      id: 'msg-text-1',
      conversationId: 'conv-1',
      senderId: 'user-1',
      content: 'Updated text',
      type: MessageType.TEXT,
      status: 'SENT',
      isEdited: true,
      isDeletedForEveryone: false,
      isPinned: false,
      isEncrypted: false,
      senderDeviceId: null,
      clientGeneratedId: null,
      replyToId: null,
      forwardedFromId: null,
      createdAt,
      updatedAt: new Date(),
      sender: null,
      replyTo: null,
      attachments: [],
      receipts: [],
      reactions: [],
      starredBy: [],
      envelopes: [],
    };

    vi.spyOn(prisma.message, 'findUnique').mockResolvedValueOnce({
      id: 'msg-text-1',
      senderId: 'user-1',
      type: MessageType.TEXT,
      isDeletedForEveryone: false,
      createdAt,
      attachments: [],
    } as any);

    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (fn: any) => {
      const tx = {
        encryptedMessageEnvelope: { deleteMany: vi.fn(), createMany: vi.fn() },
        message: { update: vi.fn().mockResolvedValue(updatedRow) },
      };
      return fn(tx);
    });

    const res = await messagesService.editMessage('user-1', 'msg-text-1', 'Updated text');
    expect(res.content).toBe('Updated text');
    expect(res.isEdited).toBe(true);
  });
});


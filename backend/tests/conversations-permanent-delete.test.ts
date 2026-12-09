import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConversationType, SOCKET_EVENTS } from '@messenger/shared';
import { UsersService } from '../src/modules/users/users.service.js';
import { ConversationsService } from '../src/modules/conversations/conversations.service.js';
import { prisma } from '../src/database/prisma.js';
import { storageService } from '../src/services/storage.service.js';
import { SocketServer } from '../src/sockets/socket.server.js';

describe('Contact Profile Privacy & Permanent Conversation Deletion', () => {
  const usersService = new UsersService();
  const conversationsService = new ConversationsService();

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('masks phoneNumber, online state, and lastSeen in getUserProfile according to privacy settings and block state', async () => {
    const lastSeenDate = new Date('2026-12-09T10:00:00.000Z');
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValue({
      id: 'user-target',
      phoneNumber: '+15550009999',
      profile: {
        displayName: 'Bob Smith',
        username: 'bob',
        bio: 'Privacy focused',
        avatarUrl: '/uploads/bob.jpg',
        isOnline: true,
        lastSeenAt: lastSeenDate,
        isOnlineVisible: false,
        lastSeenPrivacy: 'FRIENDS_ONLY',
        phoneNumberPrivacy: 'NOBODY',
        readReceiptsEnabled: true,
      },
    } as any);

    vi.spyOn(prisma.friendship, 'findFirst').mockResolvedValue(null);
    vi.spyOn(prisma.blockedUser, 'findUnique')
      .mockResolvedValueOnce({ id: 'blk-1' } as any)
      .mockResolvedValueOnce(null);

    const hiddenRes = await usersService.getUserProfile('user-viewer', 'user-target');
    expect(hiddenRes.phoneNumber).toBeNull();
    expect(hiddenRes.isFriend).toBe(false);
    expect(hiddenRes.isBlockedByMe).toBe(true);
    expect(hiddenRes.hasBlockedMe).toBe(false);
    expect(hiddenRes.profile?.isOnline).toBe(false);
    expect(hiddenRes.profile?.lastSeenAt).toBeNull();

    // Now test as friend with FRIENDS_ONLY phone privacy and visible online status
    vi.spyOn(prisma.user, 'findUnique').mockResolvedValueOnce({
      id: 'user-target',
      phoneNumber: '+15550009999',
      profile: {
        displayName: 'Bob Smith',
        username: 'bob',
        bio: 'Privacy focused',
        avatarUrl: '/uploads/bob.jpg',
        isOnline: true,
        lastSeenAt: lastSeenDate,
        isOnlineVisible: true,
        lastSeenPrivacy: 'FRIENDS_ONLY',
        phoneNumberPrivacy: 'FRIENDS_ONLY',
        readReceiptsEnabled: true,
      },
    } as any);
    vi.spyOn(prisma.friendship, 'findFirst').mockResolvedValueOnce({ id: 'fr-1' } as any);
    vi.spyOn(prisma.blockedUser, 'findUnique').mockResolvedValue(null);

    const visibleRes = await usersService.getUserProfile('user-viewer', 'user-target');
    expect(visibleRes.phoneNumber).toBe('+15550009999');
    expect(visibleRes.isFriend).toBe(true);
    expect(visibleRes.profile?.isOnline).toBe(true);
    expect(visibleRes.profile?.lastSeenAt).toBe(lastSeenDate.toISOString());
  });

  it('denies non-participants and non-admin group members from permanently deleting a conversation', async () => {
    vi.spyOn(prisma.conversation, 'findUnique').mockResolvedValueOnce({
      id: 'conv-1',
      type: ConversationType.PRIVATE,
      participants: [{ userId: 'u1' }, { userId: 'u2' }],
      groupMembers: [],
    } as any);

    await expect(
      conversationsService.deleteConversationPermanently('stranger', 'conv-1')
    ).rejects.toMatchObject({ statusCode: 403 });

    vi.spyOn(prisma.conversation, 'findUnique').mockResolvedValueOnce({
      id: 'group-1',
      type: ConversationType.GROUP,
      participants: [{ userId: 'u1' }, { userId: 'u2' }],
      groupMembers: [
        { userId: 'u1', role: 'ADMIN' },
        { userId: 'u2', role: 'MEMBER' },
      ],
    } as any);

    await expect(
      conversationsService.deleteConversationPermanently('u2', 'group-1')
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('permanently deletes conversation, call records, MediaObjects, physical files, and notifies all participants via Socket.IO', async () => {
    vi.spyOn(prisma.conversation, 'findUnique').mockResolvedValueOnce({
      id: 'conv-private-1',
      type: ConversationType.PRIVATE,
      participants: [{ userId: 'alice-id' }, { userId: 'bob-id' }],
      groupMembers: [],
    } as any);

    vi.spyOn(prisma.messageAttachment, 'findMany').mockResolvedValueOnce([
      { url: '/uploads/plain_photo.jpg', storageKey: 'plain_photo.jpg' },
    ] as any);

    vi.spyOn(prisma.mediaObject, 'findMany')
      .mockResolvedValueOnce([
        { id: 'mo-enc', url: '/uploads/enc_file.bin.enc', storageKey: 'enc_file.bin.enc' },
      ] as any)
      .mockResolvedValueOnce([
        { id: 'mo-plain', url: '/uploads/plain_photo.jpg', storageKey: 'plain_photo.jpg' },
        { id: 'mo-enc', url: '/uploads/enc_file.bin.enc', storageKey: 'enc_file.bin.enc' },
      ] as any);

    const txMock = {
      mediaObject: { deleteMany: vi.fn().mockResolvedValue({ count: 2 }) },
      callRecord: { deleteMany: vi.fn().mockResolvedValue({ count: 1 }) },
      conversation: { delete: vi.fn().mockResolvedValue({ id: 'conv-private-1' }) },
    };
    vi.spyOn(prisma, '$transaction').mockImplementationOnce(async (cb: any) => cb(txMock));

    const deleteFileSpy = vi.spyOn(storageService, 'deleteFile').mockResolvedValue(true);
    const emitToUserSpy = vi.fn();
    vi.spyOn(SocketServer, 'getInstance').mockReturnValue({
      emitToUser: emitToUserSpy,
    } as any);

    const result = await conversationsService.deleteConversationPermanently(
      'alice-id',
      'conv-private-1',
      ['/uploads/enc_file.bin.enc']
    );

    expect(txMock.mediaObject.deleteMany).toHaveBeenCalledTimes(1);
    expect(txMock.callRecord.deleteMany).toHaveBeenCalledWith({
      where: { conversationId: 'conv-private-1' },
    });
    expect(txMock.conversation.delete).toHaveBeenCalledWith({
      where: { id: 'conv-private-1' },
    });
    expect(deleteFileSpy).toHaveBeenCalled();
    expect(emitToUserSpy).toHaveBeenCalledTimes(2);
    expect(emitToUserSpy).toHaveBeenCalledWith('alice-id', SOCKET_EVENTS.CONVERSATION_DELETED_PERMANENTLY, {
      conversationId: 'conv-private-1',
      deletedByUserId: 'alice-id',
    });
    expect(emitToUserSpy).toHaveBeenCalledWith('bob-id', SOCKET_EVENTS.CONVERSATION_DELETED_PERMANENTLY, {
      conversationId: 'conv-private-1',
      deletedByUserId: 'alice-id',
    });
    expect(result.deletedConversationId).toBe('conv-private-1');
    expect(result.participantIds).toEqual(['alice-id', 'bob-id']);
    expect(result.deletedMediaCount).toBeGreaterThanOrEqual(2);
  });

  it('updates chat-list preferences (pin, mute, archive, mark unread/read) and notifies connected user sessions', async () => {
    vi.spyOn(prisma.conversationParticipant, 'findUnique').mockResolvedValueOnce({
      conversationId: 'conv-1',
      userId: 'alice-id',
      isPinned: false,
      isMuted: false,
      isArchived: false,
      markedUnread: false,
    } as any);

    vi.spyOn(prisma.message, 'findFirst').mockResolvedValueOnce({ id: 'msg-latest-1' } as any);

    const updateSpy = vi.spyOn(prisma.conversationParticipant, 'update').mockResolvedValueOnce({
      isPinned: true,
      isMuted: true,
      isArchived: false,
      markedUnread: false,
    } as any);

    const emitToUserSpy = vi.fn();
    vi.spyOn(SocketServer, 'getInstance').mockReturnValue({
      emitToUser: emitToUserSpy,
    } as any);

    const res = await conversationsService.updatePreferences('alice-id', 'conv-1', {
      isPinned: true,
      isMuted: true,
      markedUnread: false,
    });

    expect(updateSpy).toHaveBeenCalledWith({
      where: { conversationId_userId: { conversationId: 'conv-1', userId: 'alice-id' } },
      data: {
        isPinned: true,
        isMuted: true,
        markedUnread: false,
        lastReadMessageId: 'msg-latest-1',
      },
    });
    expect(emitToUserSpy).toHaveBeenCalledWith(
      'alice-id',
      SOCKET_EVENTS.CONVERSATION_PREFERENCES_UPDATED,
      {
        conversationId: 'conv-1',
        isPinned: true,
        isMuted: true,
        isArchived: false,
        markedUnread: false,
      }
    );
    expect(res.isPinned).toBe(true);
    expect(res.isMuted).toBe(true);
    expect(res.markedUnread).toBe(false);
  });
});

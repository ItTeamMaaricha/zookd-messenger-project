import { prisma } from '../../database/prisma.js';
import { ConversationType, SOCKET_EVENTS } from '@messenger/shared';
import { storageService } from '../../services/storage.service.js';
import { SocketServer } from '../../sockets/socket.server.js';
import { canViewerSeePhoneNumber } from '../users/users.service.js';

export class ConversationsService {
  async getConversations(userId: string, includeArchived = false) {
    const participants = await prisma.conversationParticipant.findMany({
      where: {
        userId,
        isArchived: includeArchived,
      },
      include: {
        conversation: {
          include: {
            participants: {
              include: {
                user: {
                  include: { profile: true },
                },
              },
            },
            messages: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              include: {
                sender: { include: { profile: true } },
                envelopes: { where: { recipientUserId: userId } },
              },
            },
          },
        },
      },
      orderBy: [
        { isPinned: 'desc' },
        {
          conversation: {
            updatedAt: 'desc',
          },
        },
      ],
    });

    const myFriendIds = new Set(
      (
        await prisma.friendship.findMany({
          where: { userId },
          select: { friendId: true },
        })
      ).map((f) => f.friendId)
    );

    const results: any[] = [];
    for (const p of participants) {
      const conv = p.conversation;
      const lastMsg = conv.messages[0] || null;

      let unreadCount = 0;
      if (p.lastReadMessageId) {
        const lastReadMsg = await prisma.message.findUnique({
          where: { id: p.lastReadMessageId },
          select: { createdAt: true },
        });
        if (lastReadMsg) {
          unreadCount = await prisma.message.count({
            where: {
              conversationId: conv.id,
              senderId: { not: userId },
              createdAt: { gt: lastReadMsg.createdAt },
              hiddenFor: { none: { userId } },
            },
          });
        }
      } else {
        unreadCount = await prisma.message.count({
          where: {
            conversationId: conv.id,
            senderId: { not: userId },
            hiddenFor: { none: { userId } },
          },
        });
      }

      results.push({
        id: conv.id,
        type: conv.type as ConversationType,
        name: conv.name,
        description: conv.description,
        avatarUrl: conv.avatarUrl,
        createdAt: conv.createdAt.toISOString(),
        updatedAt: conv.updatedAt.toISOString(),
        isArchived: p.isArchived,
        isPinned: p.isPinned,
        isMuted: p.isMuted,
        markedUnread: p.markedUnread,
        lastReadMessageId: p.lastReadMessageId,
        unreadCount: p.markedUnread ? Math.max(1, unreadCount) : unreadCount,
        participants: conv.participants.map((cp) => ({
          id: cp.id,
          conversationId: cp.conversationId,
          userId: cp.userId,
          isArchived: cp.isArchived,
          isPinned: cp.isPinned,
          isMuted: cp.isMuted,
          markedUnread: cp.markedUnread,
          joinedAt: cp.joinedAt.toISOString(),
          user: {
            id: cp.user.id,
            phoneNumber:
              cp.userId === userId ||
              canViewerSeePhoneNumber(cp.user.profile?.phoneNumberPrivacy, myFriendIds.has(cp.userId))
                ? cp.user.phoneNumber
                : null,
            profile: cp.user.profile
              ? {
                  ...cp.user.profile,
                  lastSeenAt: cp.user.profile.lastSeenAt?.toISOString() || null,
                  lastSeenPrivacy: cp.user.profile.lastSeenPrivacy as any,
                  phoneNumberPrivacy: ((cp.user.profile.phoneNumberPrivacy as any) || 'FRIENDS_ONLY'),
                }
              : null,
          },
        })),
        lastMessage: lastMsg
          ? {
              id: lastMsg.id,
              conversationId: lastMsg.conversationId,
              senderId: lastMsg.senderId,
              senderDeviceId: lastMsg.senderDeviceId || null,
              content: lastMsg.isDeletedForEveryone ? 'This message was deleted' : lastMsg.content,
              type: lastMsg.type as any,
              clientGeneratedId: lastMsg.clientGeneratedId,
              isEncrypted: Boolean(lastMsg.isEncrypted && !lastMsg.isDeletedForEveryone),
              envelopes: lastMsg.isDeletedForEveryone ? [] : lastMsg.envelopes,
              isEdited: lastMsg.isEdited,
              isDeletedForEveryone: lastMsg.isDeletedForEveryone,
              createdAt: lastMsg.createdAt.toISOString(),
              updatedAt: lastMsg.updatedAt.toISOString(),
              sender: lastMsg.sender
                ? {
                    id: lastMsg.sender.id,
                    profile: lastMsg.sender.profile,
                  }
                : null,
            }
          : null,
      });
    }
    return results;
  }

  async getConversation(userId: string, conversationId: string) {
    const participant = await prisma.conversationParticipant.findUnique({
      where: {
        conversationId_userId: { conversationId, userId },
      },
      include: {
        conversation: {
          include: {
            participants: {
              include: {
                user: { include: { profile: true } },
              },
            },
          },
        },
      },
    });

    if (!participant) {
      throw new Error('Conversation not found or access denied');
    }

    const conv = participant.conversation;
    const myFriendIds = new Set(
      (
        await prisma.friendship.findMany({
          where: { userId },
          select: { friendId: true },
        })
      ).map((f) => f.friendId)
    );

    return {
      id: conv.id,
      type: conv.type as ConversationType,
      name: conv.name,
      description: conv.description,
      avatarUrl: conv.avatarUrl,
      createdAt: conv.createdAt.toISOString(),
      updatedAt: conv.updatedAt.toISOString(),
      isArchived: participant.isArchived,
      isPinned: participant.isPinned,
      isMuted: participant.isMuted,
      markedUnread: participant.markedUnread,
      participants: conv.participants.map((cp) => ({
        id: cp.id,
        conversationId: cp.conversationId,
        userId: cp.userId,
        isArchived: cp.isArchived,
        isPinned: cp.isPinned,
        isMuted: cp.isMuted,
        markedUnread: cp.markedUnread,
        joinedAt: cp.joinedAt.toISOString(),
        user: {
          id: cp.user.id,
          phoneNumber:
            cp.userId === userId ||
            canViewerSeePhoneNumber(cp.user.profile?.phoneNumberPrivacy, myFriendIds.has(cp.userId))
              ? cp.user.phoneNumber
              : null,
          profile: cp.user.profile
            ? {
                ...cp.user.profile,
                lastSeenAt: cp.user.profile.lastSeenAt?.toISOString() || null,
                lastSeenPrivacy: cp.user.profile.lastSeenPrivacy as any,
                phoneNumberPrivacy: ((cp.user.profile.phoneNumberPrivacy as any) || 'FRIENDS_ONLY'),
              }
            : null,
        },
      })),
    };
  }

  /**
   * MANDATORY BUSINESS RULE:
   * Users MUST be accepted friends before starting a private conversation!
   */
  async createPrivateConversation(userId: string, recipientId: string) {
    if (userId === recipientId) {
      throw new Error('Cannot start conversation with yourself');
    }

    // 1. Verify friendship
    const isFriend = await prisma.friendship.findFirst({
      where: {
        userId,
        friendId: recipientId,
      },
    });

    if (!isFriend) {
      throw new Error('You must be accepted friends with this user to start a conversation');
    }

    // 2. Check if private conversation already exists between these 2 users
    const existing = await prisma.conversation.findFirst({
      where: {
        type: ConversationType.PRIVATE,
        AND: [
          { participants: { some: { userId } } },
          { participants: { some: { userId: recipientId } } },
        ],
      },
      include: {
        participants: {
          include: {
            user: { include: { profile: true } },
          },
        },
      },
    });

    if (existing) {
      return this.getConversation(userId, existing.id);
    }

    // 3. Create conversation with both participants
    const conversation = await prisma.conversation.create({
      data: {
        type: ConversationType.PRIVATE,
        participants: {
          create: [{ userId }, { userId: recipientId }],
        },
      },
      include: {
        participants: {
          include: {
            user: { include: { profile: true } },
          },
        },
      },
    });

    return this.getConversation(userId, conversation.id);
  }

  /**
   * Updates WhatsApp/Telegram chat-list participant preferences (Pin, Mute, Archive, Mark Unread/Read).
   */
  async updatePreferences(
    userId: string,
    conversationId: string,
    prefs: {
      isPinned?: boolean;
      isMuted?: boolean;
      isArchived?: boolean;
      markedUnread?: boolean;
    }
  ) {
    const existing = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });
    if (!existing) {
      const err: any = new Error('Conversation not found or access denied');
      err.statusCode = 404;
      throw err;
    }

    const updateData: any = {};
    if (typeof prefs.isPinned === 'boolean') updateData.isPinned = prefs.isPinned;
    if (typeof prefs.isMuted === 'boolean') updateData.isMuted = prefs.isMuted;
    if (typeof prefs.isArchived === 'boolean') updateData.isArchived = prefs.isArchived;
    if (typeof prefs.markedUnread === 'boolean') {
      updateData.markedUnread = prefs.markedUnread;
      if (prefs.markedUnread === false) {
        const latestMsg = await prisma.message.findFirst({
          where: { conversationId },
          orderBy: { createdAt: 'desc' },
          select: { id: true },
        });
        if (latestMsg) {
          updateData.lastReadMessageId = latestMsg.id;
        }
      }
    }

    const updated = await prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: updateData,
    });

    const socketServer = SocketServer.getInstance();
    if (socketServer) {
      socketServer.emitToUser(userId, SOCKET_EVENTS.CONVERSATION_PREFERENCES_UPDATED, {
        conversationId,
        isPinned: updated.isPinned,
        isMuted: updated.isMuted,
        isArchived: updated.isArchived,
        markedUnread: updated.markedUnread,
      });
    }

    return {
      conversationId,
      isPinned: updated.isPinned,
      isMuted: updated.isMuted,
      isArchived: updated.isArchived,
      markedUnread: updated.markedUnread,
    };
  }

  /**
   * Permanently deletes a conversation for ALL participants with ZERO backup or record,
   * including all messages, encrypted envelopes, attachments, MediaObjects, and physical media files.
   */
  async deleteConversationPermanently(
    userId: string,
    conversationId: string,
    extraMediaUrls: string[] = []
  ): Promise<{ deletedConversationId: string; deletedMediaCount: number; participantIds: string[] }> {
    const conv = await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: {
        participants: { select: { userId: true } },
        groupMembers: { select: { userId: true, role: true } },
      },
    });

    if (!conv) {
      const err: any = new Error('Conversation not found');
      err.statusCode = 404;
      throw err;
    }

    const participantIds = conv.participants.map((p) => p.userId);
    if (!participantIds.includes(userId)) {
      const err: any = new Error('Access denied: not a participant in this conversation');
      err.statusCode = 403;
      throw err;
    }

    if (conv.type === ConversationType.GROUP) {
      const membership = conv.groupMembers.find((gm) => gm.userId === userId);
      if (membership && membership.role !== 'ADMIN') {
        const err: any = new Error('Only a group admin can permanently delete a group for everyone');
        err.statusCode = 403;
        throw err;
      }
    }

    // 1. Gather all media attachments & storage keys tied to messages in this conversation
    const attachments = await prisma.messageAttachment.findMany({
      where: { message: { conversationId } },
      select: { url: true, storageKey: true },
    });

    const storageTargets = new Set<string>();
    const urlTargets = new Set<string>();
    for (const att of attachments) {
      if (att.storageKey) storageTargets.add(att.storageKey);
      if (att.url) urlTargets.add(att.url);
    }

    // Include any client-reported E2EE media pointers belonging to participants of this conversation
    const cleanExtraUrls = (Array.isArray(extraMediaUrls) ? extraMediaUrls : []).filter(
      (u): u is string => typeof u === 'string' && u.length > 0
    );
    if (cleanExtraUrls.length > 0) {
      const matchingMediaObjects = await prisma.mediaObject.findMany({
        where: {
          uploaderId: { in: participantIds },
          OR: [{ url: { in: cleanExtraUrls } }, { storageKey: { in: cleanExtraUrls } }],
        },
        select: { url: true, storageKey: true },
      });
      for (const mo of matchingMediaObjects) {
        if (mo.storageKey) storageTargets.add(mo.storageKey);
        if (mo.url) urlTargets.add(mo.url);
      }
    }

    if (urlTargets.size > 0 || storageTargets.size > 0) {
      const linkedMediaObjects = await prisma.mediaObject.findMany({
        where: {
          OR: [
            { conversationId },
            {
              uploaderId: { in: participantIds },
              OR: [
                ...(urlTargets.size > 0 ? [{ url: { in: Array.from(urlTargets) } }] : []),
                ...(storageTargets.size > 0 ? [{ storageKey: { in: Array.from(storageTargets) } }] : []),
              ],
            },
          ],
        },
        select: { id: true, url: true, storageKey: true },
      });
      for (const mo of linkedMediaObjects) {
        if (mo.storageKey) storageTargets.add(mo.storageKey);
        if (mo.url) urlTargets.add(mo.url);
      }
    } else {
      const convMediaObjects = await prisma.mediaObject.findMany({
        where: { conversationId },
        select: { id: true, url: true, storageKey: true },
      });
      for (const mo of convMediaObjects) {
        if (mo.storageKey) storageTargets.add(mo.storageKey);
        if (mo.url) urlTargets.add(mo.url);
      }
    }

    // 2. Hard-delete conversation, call records, and MediaObject records atomically
    await prisma.$transaction(async (tx) => {
      await tx.mediaObject.deleteMany({
        where: {
          OR: [
            { conversationId },
            ...(urlTargets.size > 0 || storageTargets.size > 0
              ? [
                  {
                    uploaderId: { in: participantIds },
                    OR: [
                      ...(urlTargets.size > 0 ? [{ url: { in: Array.from(urlTargets) } }] : []),
                      ...(storageTargets.size > 0 ? [{ storageKey: { in: Array.from(storageTargets) } }] : []),
                    ],
                  },
                ]
              : []),
          ],
        },
      });

      await tx.callRecord.deleteMany({
        where: { conversationId },
      });

      await tx.conversation.delete({
        where: { id: conversationId },
      });
    });

    // 3. Delete all physical files from local /uploads or S3/R2
    const allFilesToDelete = Array.from(new Set([...storageTargets, ...urlTargets]));
    for (const fileTarget of allFilesToDelete) {
      await storageService.deleteFile(fileTarget).catch(() => {});
    }

    // 4. Notify all participants across all connected devices to purge local caches & UI immediately
    const socketServer = SocketServer.getInstance();
    if (socketServer) {
      for (const pid of participantIds) {
        socketServer.emitToUser(pid, SOCKET_EVENTS.CONVERSATION_DELETED_PERMANENTLY, {
          conversationId,
          deletedByUserId: userId,
        });
      }
    }

    return {
      deletedConversationId: conversationId,
      deletedMediaCount: allFilesToDelete.length,
      participantIds,
    };
  }
}

export const conversationsService = new ConversationsService();


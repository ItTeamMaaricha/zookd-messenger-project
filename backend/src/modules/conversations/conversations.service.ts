import { prisma } from '../../database/prisma.js';
import { ConversationType } from '@messenger/shared';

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
      orderBy: {
        conversation: {
          updatedAt: 'desc',
        },
      },
    });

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
        lastReadMessageId: p.lastReadMessageId,
        unreadCount,
        participants: conv.participants.map((cp) => ({
          id: cp.id,
          conversationId: cp.conversationId,
          userId: cp.userId,
          isArchived: cp.isArchived,
          joinedAt: cp.joinedAt.toISOString(),
          user: {
            id: cp.user.id,
            profile: cp.user.profile
              ? {
                  ...cp.user.profile,
                  lastSeenAt: cp.user.profile.lastSeenAt?.toISOString() || null,
                  lastSeenPrivacy: cp.user.profile.lastSeenPrivacy as any,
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
    return {
      id: conv.id,
      type: conv.type as ConversationType,
      name: conv.name,
      description: conv.description,
      avatarUrl: conv.avatarUrl,
      createdAt: conv.createdAt.toISOString(),
      updatedAt: conv.updatedAt.toISOString(),
      isArchived: participant.isArchived,
      participants: conv.participants.map((cp) => ({
        id: cp.id,
        conversationId: cp.conversationId,
        userId: cp.userId,
        isArchived: cp.isArchived,
        joinedAt: cp.joinedAt.toISOString(),
        user: {
          id: cp.user.id,
          profile: cp.user.profile
            ? {
                ...cp.user.profile,
                lastSeenAt: cp.user.profile.lastSeenAt?.toISOString() || null,
                lastSeenPrivacy: cp.user.profile.lastSeenPrivacy as any,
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
}

export const conversationsService = new ConversationsService();


import { prisma } from '../../database/prisma.js';
import {
  ConversationType,
  FriendRequestStatus,
  MAX_FRIENDS_LIMIT,
  MessageStatus,
  MessageType,
  MESSAGE_EDIT_WINDOW_MINUTES,
  MESSAGE_DELETE_EVERYONE_WINDOW_HOURS,
} from '@messenger/shared';
import { messagesDispatchedTotal } from '../../services/metrics.service.js';
import { notificationsService } from '../notifications/notifications.service.js';

const slimSenderSelect = {
  id: true,
  profile: {
    select: {
      id: true,
      userId: true,
      displayName: true,
      username: true,
      avatarUrl: true,
    },
  },
} as const;

const buildMessageInclude = (recipientUserId?: string) => ({
  sender: { select: slimSenderSelect },
  replyTo: {
    select: {
      id: true,
      content: true,
      senderId: true,
      isEncrypted: true,
      isDeletedForEveryone: true,
      sender: { select: slimSenderSelect },
    },
  },
  attachments: true,
  receipts: true,
  reactions: true,
  starredBy: recipientUserId
    ? { where: { userId: recipientUserId }, select: { userId: true } }
    : { select: { userId: true } },
  envelopes: recipientUserId ? { where: { recipientUserId } } : true,
});

const messageInclude = buildMessageInclude();

export class MessagesService {
  async getMessages(userId: string, conversationId: string, cursor?: string, limit = 30) {
    const isParticipant = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });
    if (!isParticipant) {
      throw new Error('Access denied to conversation messages');
    }

    const messages = await prisma.message.findMany({
      where: {
        conversationId,
        hiddenFor: { none: { userId } },
      },
      take: limit + 1,
      cursor: cursor ? { id: cursor } : undefined,
      skip: cursor ? 1 : 0,
      orderBy: { createdAt: 'desc' },
      include: buildMessageInclude(userId),
    });

    let nextCursor: string | undefined = undefined;
    if (messages.length > limit) {
      const nextItem = messages.pop();
      nextCursor = nextItem?.id;
    }

    return {
      messages: messages.map((m) => this.formatMessage(m, userId)),
      nextCursor,
    };
  }

  async sendMessage(
    senderId: string,
    data: {
      conversationId: string;
      content: string;
      type?: MessageType;
      clientGeneratedId: string;
      replyToId?: string | null;
      forwardedFromId?: string | null;
      isEncrypted?: boolean;
      protocolVersion?: number;
      senderDeviceId?: string | null;
      envelopes?: {
        recipientUserId: string;
        recipientDeviceId: string;
        ciphertext: string;
        nonce: string;
        dhPublicKey?: string | null;
        pn?: number | null;
        n?: number | null;
        x3dhHeader?: any;
        senderKeyId?: number | null;
        senderKeyIteration?: number | null;
        senderKeySignature?: string | null;
      }[];
      mediaUrl?: string | null;
      mediaFileName?: string | null;
      mediaFileSize?: number | null;
      mediaMimeType?: string | null;
      mediaEncrypted?: boolean;
      mediaSha256?: string | null;
    }
  ) {
    const participant = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId: data.conversationId, userId: senderId } },
      select: {
        user: { select: { id: true, profile: { select: { displayName: true } } } },
        conversation: {
          select: {
            id: true,
            type: true,
            name: true,
            participants: {
              select: {
                userId: true,
                user: { select: { profile: { select: { username: true } } } },
              },
            },
          },
        },
      },
    });

    if (!participant) {
      throw new Error('You are not a participant in this conversation');
    }

    const conversation = participant.conversation;
    const otherParticipant =
      conversation.type === ConversationType.PRIVATE
        ? conversation.participants.find((p) => p.userId !== senderId)
        : undefined;

    // If private conversation, run block & friendship checks concurrently
    if (conversation.type === ConversationType.PRIVATE && otherParticipant) {
      const [isBlocked, isFriend] = await Promise.all([
        prisma.blockedUser.findFirst({
          where: {
            OR: [
              { blockerId: senderId, blockedId: otherParticipant.userId },
              { blockerId: otherParticipant.userId, blockedId: senderId },
            ],
          },
          select: { id: true },
        }),
        prisma.friendship.findFirst({
          where: { userId: senderId, friendId: otherParticipant.userId },
          select: { id: true },
        }),
      ]);

      if (isBlocked) {
        throw new Error('Cannot send messages to this user');
      }

      if (!isFriend) {
        const pendingReq = await prisma.friendRequest.findFirst({
          where: {
            status: FriendRequestStatus.PENDING,
            OR: [
              { senderId, recipientId: otherParticipant.userId },
              { senderId: otherParticipant.userId, recipientId: senderId },
            ],
          },
        });

        if (!pendingReq) {
          throw new Error('Cannot send messages to a user who is not in your friends list');
        }

        if (pendingReq.recipientId === senderId) {
          throw new Error('Accept the friend request first to reply to this user');
        }

        // Sender has an outgoing pending request: verify sender's friend limit is not full
        const [senderRecord, senderFriendCount] = await Promise.all([
          prisma.user.findUnique({ where: { id: senderId }, select: { maxFriends: true } }),
          prisma.friendship.count({ where: { userId: senderId } }),
        ]);
        const senderMaxFriends = senderRecord?.maxFriends ?? MAX_FRIENDS_LIMIT;
        if (senderFriendCount >= senderMaxFriends) {
          throw new Error(
            `You have reached your friend limit of ${senderMaxFriends} friends. You cannot message new people.`
          );
        }
      }
    }

    // Minimal idempotency check (only loads full relations on duplicate retry)
    const existingMin = await prisma.message.findFirst({
      where: {
        conversationId: data.conversationId,
        senderId,
        clientGeneratedId: data.clientGeneratedId,
      },
      select: { id: true },
    });

    if (existingMin) {
      const existingFull = await prisma.message.findUnique({
        where: { id: existingMin.id },
        include: messageInclude,
      });
      if (existingFull) {
        return this.formatMessage(existingFull, senderId);
      }
    }

    const isEncrypted = Boolean(data.isEncrypted && data.envelopes && data.envelopes.length > 0);
    // Server-blind rule: when encrypted, never store plaintext content on server
    const storedContent = isEncrypted ? '[Encrypted Message]' : data.content;

    const message = await prisma.$transaction(async (tx) => {
      const created = await tx.message.create({
        data: {
          conversationId: data.conversationId,
          senderId,
          senderDeviceId: data.senderDeviceId || null,
          content: storedContent,
          type: data.type || MessageType.TEXT,
          clientGeneratedId: data.clientGeneratedId,
          isEncrypted,
          protocolVersion: data.protocolVersion || 1,
          replyToId: data.replyToId || null,
          forwardedFromId: data.forwardedFromId || null,
          attachments: data.mediaUrl
            ? {
                create: {
                  url: data.mediaUrl,
                  fileName: data.mediaFileName || null,
                  fileSize: data.mediaFileSize || null,
                  mimeType: data.mediaMimeType || null,
                  isEncrypted: Boolean(data.mediaEncrypted),
                  ciphertextSha256: data.mediaSha256 || null,
                },
              }
            : undefined,
          envelopes:
            isEncrypted && data.envelopes
              ? {
                  create: data.envelopes.map((envItem) => ({
                    recipientUserId: envItem.recipientUserId,
                    recipientDeviceId: envItem.recipientDeviceId,
                    ciphertext: envItem.ciphertext,
                    nonce: envItem.nonce,
                    dhPublicKey: envItem.dhPublicKey || null,
                    pn: envItem.pn ?? null,
                    n: envItem.n ?? null,
                    x3dhHeader: envItem.x3dhHeader ?? undefined,
                    senderKeyId: envItem.senderKeyId ?? null,
                    senderKeyIteration: envItem.senderKeyIteration ?? null,
                    senderKeySignature: envItem.senderKeySignature || null,
                  })),
                }
              : undefined,
          receipts: {
            create: {
              userId: senderId,
              status: MessageStatus.SENT,
            },
          },
        },
        include: messageInclude,
      });

      await tx.conversation.update({
        where: { id: data.conversationId },
        data: { updatedAt: new Date() },
      });

      return created;
    });

    messagesDispatchedTotal.inc({
      type: message.type,
      encrypted: String(isEncrypted),
    });

    // Enqueue wake-up push notifications for offline recipients (never contains plaintext)
    const recipientIds = conversation.participants
      .map((p) => p.userId)
      .filter((id) => id !== senderId);

    if (recipientIds.length > 0) {
      void notificationsService
        .notifyNewMessage({
          messageId: message.id,
          conversationId: data.conversationId,
          conversationName: conversation.name || null,
          isGroup: conversation.type === ConversationType.GROUP,
          senderId,
          senderName: participant.user?.profile?.displayName || 'Zookd Contact',
          recipientIds,
          isEncrypted,
          content: isEncrypted ? '' : data.content,
          replyToSenderId: message.replyTo?.senderId || null,
          participantsWithUsernames: conversation.participants.map((p: any) => ({
            userId: p.userId,
            username: p.user?.profile?.username || null,
          })),
        })
        .catch(() => {});
    }

    return this.formatMessage(message, senderId);
  }

  async editMessage(
    userId: string,
    messageId: string,
    newContent: string,
    isEncrypted?: boolean,
    envelopes?: any[]
  ) {
    const message = await prisma.message.findUnique({
      where: { id: messageId },
      include: messageInclude,
    });

    if (!message) throw new Error('Message not found');
    if (message.senderId !== userId) throw new Error('You can only edit your own messages');
    if (message.isDeletedForEveryone) throw new Error('Cannot edit a deleted message');
    if (message.type !== MessageType.TEXT || (message.attachments && message.attachments.length > 0)) {
      throw new Error('Only text messages can be edited');
    }

    const elapsedMinutes = (Date.now() - message.createdAt.getTime()) / (1000 * 60);
    if (elapsedMinutes > MESSAGE_EDIT_WINDOW_MINUTES) {
      throw new Error(`Messages can only be edited within ${MESSAGE_EDIT_WINDOW_MINUTES} minutes`);
    }

    const useEncrypted = Boolean(isEncrypted && envelopes && envelopes.length > 0);

    const updated = await prisma.$transaction(async (tx) => {
      if (useEncrypted && envelopes) {
        await tx.encryptedMessageEnvelope.deleteMany({ where: { messageId } });
        await tx.encryptedMessageEnvelope.createMany({
          data: envelopes.map((envItem) => ({
            messageId,
            recipientUserId: envItem.recipientUserId,
            recipientDeviceId: envItem.recipientDeviceId,
            ciphertext: envItem.ciphertext,
            nonce: envItem.nonce,
            dhPublicKey: envItem.dhPublicKey || null,
            pn: envItem.pn ?? null,
            n: envItem.n ?? null,
            x3dhHeader: envItem.x3dhHeader ?? undefined,
            senderKeyId: envItem.senderKeyId ?? null,
            senderKeyIteration: envItem.senderKeyIteration ?? null,
            senderKeySignature: envItem.senderKeySignature || null,
          })),
        });
      } else if (message.isEncrypted && !useEncrypted) {
        await tx.encryptedMessageEnvelope.deleteMany({ where: { messageId } });
      }

      return tx.message.update({
        where: { id: messageId },
        data: {
          content: useEncrypted ? '[Encrypted Message]' : newContent,
          isEncrypted: useEncrypted,
          isEdited: true,
        },
        include: messageInclude,
      });
    });

    return this.formatMessage(updated, userId);
  }

  async deleteMessage(userId: string, messageId: string, deleteForEveryone = false) {
    const message = await prisma.message.findUnique({
      where: { id: messageId },
    });

    if (!message) throw new Error('Message not found');

    if (deleteForEveryone) {
      if (message.senderId !== userId) {
        throw new Error('Only the author can delete a message for everyone');
      }

      const elapsedHours = (Date.now() - message.createdAt.getTime()) / (1000 * 60 * 60);
      if (elapsedHours > MESSAGE_DELETE_EVERYONE_WINDOW_HOURS) {
        throw new Error(`Cannot delete for everyone after ${MESSAGE_DELETE_EVERYONE_WINDOW_HOURS} hours`);
      }

      await prisma.$transaction([
        prisma.encryptedMessageEnvelope.deleteMany({ where: { messageId } }),
        prisma.message.update({
          where: { id: messageId },
          data: {
            content: 'This message was deleted',
            isDeletedForEveryone: true,
            isEncrypted: false,
          },
        }),
      ]);
    } else {
      await prisma.messageDeletedForUser.upsert({
        where: { messageId_userId: { messageId, userId } },
        create: { messageId, userId },
        update: {},
      });
    }
  }

  async toggleReaction(userId: string, messageId: string, emoji: string) {
    const msg = await prisma.message.findUnique({
      where: { id: messageId },
      select: { id: true, conversationId: true, senderId: true },
    });
    if (!msg) throw new Error('Message not found');

    const participant = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId: msg.conversationId, userId } },
      include: { user: { include: { profile: { select: { displayName: true } } } } },
    });
    if (!participant) throw new Error('Access denied');

    const existing = await prisma.messageReaction.findUnique({
      where: { messageId_userId_emoji: { messageId, userId, emoji } },
    });

    if (existing) {
      await prisma.messageReaction.delete({ where: { id: existing.id } });
    } else {
      await prisma.messageReaction.create({ data: { messageId, userId, emoji } });
      if (msg.senderId && msg.senderId !== userId) {
        void notificationsService
          .notifyMessageReaction({
            messageId,
            conversationId: msg.conversationId,
            actorId: userId,
            actorName: participant.user?.profile?.displayName || 'Zookd Contact',
            messageAuthorId: msg.senderId,
            emoji,
          })
          .catch(() => {});
      }
    }

    const reactions = await prisma.messageReaction.findMany({
      where: { messageId },
      orderBy: { createdAt: 'asc' },
    });

    return {
      conversationId: msg.conversationId,
      messageId,
      reactions: reactions.map((r) => ({
        id: r.id,
        messageId: r.messageId,
        userId: r.userId,
        emoji: r.emoji,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async pinMessage(userId: string, messageId: string, pinned = true) {
    const msg = await prisma.message.findUnique({
      where: { id: messageId },
      select: { id: true, conversationId: true },
    });
    if (!msg) throw new Error('Message not found');

    const participant = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId: msg.conversationId, userId } },
    });
    if (!participant) throw new Error('Access denied');

    await prisma.message.update({
      where: { id: messageId },
      data: { isPinned: pinned },
    });

    return { conversationId: msg.conversationId, messageId, isPinned: pinned };
  }

  async starMessage(userId: string, messageId: string, starred = true) {
    const msg = await prisma.message.findUnique({
      where: { id: messageId },
      select: { id: true, conversationId: true },
    });
    if (!msg) throw new Error('Message not found');

    const participant = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId: msg.conversationId, userId } },
    });
    if (!participant) throw new Error('Access denied');

    if (starred) {
      await prisma.messageStar.upsert({
        where: { messageId_userId: { messageId, userId } },
        create: { messageId, userId },
        update: {},
      });
    } else {
      await prisma.messageStar.deleteMany({ where: { messageId, userId } });
    }
    return { messageId, isStarred: starred };
  }

  async markDelivered(userId: string, messageId: string) {
    await prisma.messageReceipt.upsert({
      where: { messageId_userId_status: { messageId, userId, status: MessageStatus.DELIVERED } },
      create: { messageId, userId, status: MessageStatus.DELIVERED },
      update: { timestamp: new Date() },
    });
  }

  async markRead(userId: string, messageId: string, conversationId: string) {
    await prisma.$transaction([
      prisma.messageReceipt.upsert({
        where: { messageId_userId_status: { messageId, userId, status: MessageStatus.READ } },
        create: { messageId, userId, status: MessageStatus.READ },
        update: { timestamp: new Date() },
      }),
      prisma.conversationParticipant.update({
        where: { conversationId_userId: { conversationId, userId } },
        data: { lastReadMessageId: messageId, markedUnread: false },
      }),
    ]);
  }

  public formatMessage(m: any, viewerUserId?: string) {
    const isDeleted = m.isDeletedForEveryone;
    const allEnvelopes = Array.isArray(m.envelopes) ? m.envelopes : [];
    const visibleEnvelopes = viewerUserId
      ? allEnvelopes.filter((e: any) => e.recipientUserId === viewerUserId)
      : allEnvelopes;

    return {
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      senderDeviceId: m.senderDeviceId || null,
      content: isDeleted ? 'This message was deleted' : m.content,
      type: isDeleted ? MessageType.TEXT : m.type,
      clientGeneratedId: m.clientGeneratedId,
      isEncrypted: Boolean(m.isEncrypted && !isDeleted),
      protocolVersion: m.protocolVersion || 1,
      replyToId: m.replyToId,
      forwardedFromId: m.forwardedFromId || null,
      replyTo: m.replyTo
        ? {
            id: m.replyTo.id,
            content: m.replyTo.isDeletedForEveryone ? 'This message was deleted' : m.replyTo.content,
            senderId: m.replyTo.senderId,
            isEncrypted: Boolean(m.replyTo.isEncrypted),
            sender: m.replyTo.sender ? { profile: m.replyTo.sender.profile } : null,
          }
        : null,
      isEdited: m.isEdited,
      isDeletedForEveryone: m.isDeletedForEveryone,
      isPinned: Boolean(m.isPinned),
      isStarred: viewerUserId
        ? Array.isArray(m.starredBy) && m.starredBy.some((s: any) => s.userId === viewerUserId)
        : false,
      attachments: isDeleted ? [] : m.attachments,
      receipts: m.receipts,
      reactions: (m.reactions || []).map((r: any) => ({
        id: r.id,
        messageId: r.messageId,
        userId: r.userId,
        emoji: r.emoji,
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt,
      })),
      envelopes: isDeleted ? [] : visibleEnvelopes,
      createdAt: m.createdAt instanceof Date ? m.createdAt.toISOString() : m.createdAt,
      updatedAt: m.updatedAt instanceof Date ? m.updatedAt.toISOString() : m.updatedAt,
      sender: m.sender
        ? {
            id: m.sender.id,
            profile: m.sender.profile,
          }
        : null,
    };
  }

  async syncEnvelopes(
    actorUserId: string,
    conversationId: string,
    envelopes: {
      messageId: string;
      recipientUserId: string;
      recipientDeviceId: string;
      ciphertext: string;
      nonce: string;
      dhPublicKey?: string | null;
      pn?: number | null;
      n?: number | null;
      x3dhHeader?: any;
      senderKeyId?: number | null;
      senderKeyIteration?: number | null;
      senderKeySignature?: string | null;
      senderDeviceId?: string | null;
    }[]
  ) {
    const participant = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId: actorUserId } },
    });
    if (!participant) {
      throw new Error('Access denied to conversation');
    }

    const messageIds = Array.from(new Set(envelopes.map((e) => e.messageId)));
    const validMessages = await prisma.message.findMany({
      where: {
        id: { in: messageIds },
        conversationId,
        isEncrypted: true,
        isDeletedForEveryone: false,
      },
      select: { id: true },
    });
    const validMsgSet = new Set(validMessages.map((m) => m.id));

    const participants = await prisma.conversationParticipant.findMany({
      where: { conversationId },
      select: { userId: true },
    });
    const participantSet = new Set(participants.map((p) => p.userId));

    const rows = envelopes
      .filter((e) => validMsgSet.has(e.messageId) && participantSet.has(e.recipientUserId))
      .map((e) => ({
        messageId: e.messageId,
        recipientUserId: e.recipientUserId,
        recipientDeviceId: e.recipientDeviceId,
        ciphertext: e.ciphertext,
        nonce: e.nonce,
        dhPublicKey: e.dhPublicKey || null,
        pn: e.pn ?? null,
        n: e.n ?? null,
        x3dhHeader:
          e.senderDeviceId && e.x3dhHeader && typeof e.x3dhHeader === 'object'
            ? { ...e.x3dhHeader, syncSenderDeviceId: e.senderDeviceId }
            : e.x3dhHeader ?? undefined,
        senderKeyId: e.senderKeyId ?? null,
        senderKeyIteration: e.senderKeyIteration ?? null,
        senderKeySignature: e.senderKeySignature || null,
      }));

    if (rows.length === 0) {
      return { syncedCount: 0, messageIds: [], targetUserIds: [], targetDeviceIds: [] };
    }

    const result = await prisma.encryptedMessageEnvelope.createMany({
      data: rows,
      skipDuplicates: true,
    });

    return {
      syncedCount: result.count,
      messageIds: Array.from(new Set(rows.map((r) => r.messageId))),
      targetUserIds: Array.from(new Set(rows.map((r) => r.recipientUserId))),
      targetDeviceIds: Array.from(new Set(rows.map((r) => r.recipientDeviceId))),
    };
  }
}

export const messagesService = new MessagesService();

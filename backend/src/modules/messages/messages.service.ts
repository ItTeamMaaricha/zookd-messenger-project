import { prisma } from '../../database/prisma.js';
import {
  env
} from '../../config/env.js';
import {
  ConversationType,
  MessageStatus,
  MessageType,
  MESSAGE_EDIT_WINDOW_MINUTES,
  MESSAGE_DELETE_EVERYONE_WINDOW_HOURS,
} from '@messenger/shared';

export class MessagesService {
  async getMessages(userId: string, conversationId: string, cursor?: string, limit = 30) {
    // 1. Verify participant
    const isParticipant = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });
    if (!isParticipant) {
      throw new Error('Access denied to conversation messages');
    }

    // 2. Fetch messages, excluding those deleted for this user
    const messages = await prisma.message.findMany({
      where: {
        conversationId,
        hiddenFor: { none: { userId } },
      },
      take: limit + 1,
      cursor: cursor ? { id: cursor } : undefined,
      skip: cursor ? 1 : 0,
      orderBy: { createdAt: 'desc' },
      include: {
        sender: { include: { profile: true } },
        replyTo: {
          include: {
            sender: { include: { profile: true } },
          },
        },
        attachments: true,
        receipts: true,
      },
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
      mediaUrl?: string | null;
      mediaFileName?: string | null;
      mediaFileSize?: number | null;
    }
  ) {
    // 1. Check membership
    const participant = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId: data.conversationId, userId: senderId } },
      include: {
        conversation: {
          include: { participants: true },
        },
      },
    });

    if (!participant) {
      throw new Error('You are not a participant in this conversation');
    }

    const conversation = participant.conversation;

    // 2. If private conversation, enforce mandatory friendship check
    if (conversation.type === ConversationType.PRIVATE) {
      const otherParticipant = conversation.participants.find((p) => p.userId !== senderId);
      if (otherParticipant) {
        const isFriend = await prisma.friendship.findFirst({
          where: { userId: senderId, friendId: otherParticipant.userId },
        });
        if (!isFriend) {
          throw new Error('Cannot send messages to a user who is not in your friends list');
        }

        // Check blocking
        const isBlocked = await prisma.blockedUser.findFirst({
          where: {
            OR: [
              { blockerId: senderId, blockedId: otherParticipant.userId },
              { blockerId: otherParticipant.userId, blockedId: senderId },
            ],
          },
        });
        if (isBlocked) {
          throw new Error('Cannot send messages to this user');
        }
      }
    }

    // 3. Idempotency check with clientGeneratedId
    const existingMessage = await prisma.message.findFirst({
      where: {
        conversationId: data.conversationId,
        senderId,
        clientGeneratedId: data.clientGeneratedId,
      },
      include: {
        sender: { include: { profile: true } },
        replyTo: { include: { sender: { include: { profile: true } } } },
        attachments: true,
        receipts: true,
      },
    });

    if (existingMessage) {
      return this.formatMessage(existingMessage, senderId);
    }

    // 4. Create message & attachments in transaction
    const message = await prisma.$transaction(async (tx) => {
      const created = await tx.message.create({
        data: {
          conversationId: data.conversationId,
          senderId,
          content: data.content,
          type: data.type || MessageType.TEXT,
          clientGeneratedId: data.clientGeneratedId,
          replyToId: data.replyToId,
          attachments: data.mediaUrl
            ? {
                create: {
                  url: data.mediaUrl,
                  fileName: data.mediaFileName,
                  fileSize: data.mediaFileSize,
                },
              }
            : undefined,
          receipts: {
            create: {
              userId: senderId,
              status: MessageStatus.SENT,
            },
          },
        },
        include: {
          sender: { include: { profile: true } },
          replyTo: { include: { sender: { include: { profile: true } } } },
          attachments: true,
          receipts: true,
        },
      });

      // Update conversation timestamp
      await tx.conversation.update({
        where: { id: data.conversationId },
        data: { updatedAt: new Date() },
      });

      return created;
    });

    return this.formatMessage(message, senderId);
  }

  async editMessage(userId: string, messageId: string, newContent: string) {
    const message = await prisma.message.findUnique({
      where: { id: messageId },
      include: {
        sender: { include: { profile: true } },
        attachments: true,
        receipts: true,
      },
    });

    if (!message) {
      throw new Error('Message not found');
    }

    if (message.senderId !== userId) {
      throw new Error('You can only edit your own messages');
    }

    if (message.isDeletedForEveryone) {
      throw new Error('Cannot edit a deleted message');
    }

    // Check time limit
    const elapsedMinutes = (Date.now() - message.createdAt.getTime()) / (1000 * 60);
    if (elapsedMinutes > MESSAGE_EDIT_WINDOW_MINUTES) {
      throw new Error(`Messages can only be edited within ${MESSAGE_EDIT_WINDOW_MINUTES} minutes`);
    }

    const updated = await prisma.message.update({
      where: { id: messageId },
      data: {
        content: newContent,
        isEdited: true,
      },
      include: {
        sender: { include: { profile: true } },
        attachments: true,
        receipts: true,
      },
    });

    return this.formatMessage(updated, userId);
  }

  async deleteMessage(userId: string, messageId: string, deleteForEveryone = false) {
    const message = await prisma.message.findUnique({
      where: { id: messageId },
    });

    if (!message) {
      throw new Error('Message not found');
    }

    if (deleteForEveryone) {
      if (message.senderId !== userId) {
        throw new Error('Only the author can delete a message for everyone');
      }

      const elapsedHours = (Date.now() - message.createdAt.getTime()) / (1000 * 60 * 60);
      if (elapsedHours > MESSAGE_DELETE_EVERYONE_WINDOW_HOURS) {
        throw new Error(`Cannot delete for everyone after ${MESSAGE_DELETE_EVERYONE_WINDOW_HOURS} hours`);
      }

      await prisma.message.update({
        where: { id: messageId },
        data: {
          content: 'This message was deleted',
          isDeletedForEveryone: true,
        },
      });
    } else {
      // Delete for me
      await prisma.messageDeletedForUser.upsert({
        where: { messageId_userId: { messageId, userId } },
        create: { messageId, userId },
        update: {},
      });
    }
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
        data: { lastReadMessageId: messageId },
      }),
    ]);
  }

  private formatMessage(m: any, viewerUserId: string) {
    const isDeleted = m.isDeletedForEveryone;
    return {
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      content: isDeleted ? 'This message was deleted' : m.content,
      type: isDeleted ? MessageType.TEXT : m.type,
      clientGeneratedId: m.clientGeneratedId,
      replyToId: m.replyToId,
      replyTo: m.replyTo
        ? {
            id: m.replyTo.id,
            content: m.replyTo.isDeletedForEveryone ? 'This message was deleted' : m.replyTo.content,
            senderId: m.replyTo.senderId,
            sender: m.replyTo.sender ? { profile: m.replyTo.sender.profile } : null,
          }
        : null,
      isEdited: m.isEdited,
      isDeletedForEveryone: m.isDeletedForEveryone,
      attachments: isDeleted ? [] : m.attachments,
      receipts: m.receipts,
      createdAt: m.createdAt.toISOString(),
      updatedAt: m.updatedAt.toISOString(),
      sender: m.sender
        ? {
            id: m.sender.id,
            profile: m.sender.profile,
          }
        : null,
    };
  }
}

export const messagesService = new MessagesService();


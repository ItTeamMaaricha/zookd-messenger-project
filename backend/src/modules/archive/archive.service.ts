import { prisma } from '../../database/prisma.js';
import { conversationsService } from '../conversations/conversations.service.js';

export class ArchiveService {
  async archiveConversation(userId: string, conversationId: string) {
    const participant = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });

    if (!participant) {
      throw new Error('Conversation not found or access denied');
    }

    await prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { isArchived: true },
    });
  }

  async unarchiveConversation(userId: string, conversationId: string) {
    const participant = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
    });

    if (!participant) {
      throw new Error('Conversation not found or access denied');
    }

    await prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId } },
      data: { isArchived: false },
    });
  }

  async getArchived(userId: string) {
    return conversationsService.getConversations(userId, true);
  }
}

export const archiveService = new ArchiveService();


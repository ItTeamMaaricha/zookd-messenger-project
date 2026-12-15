import { Request, Response, NextFunction } from 'express';
import { messagesService } from './messages.service.js';
import { SocketServer } from '../../sockets/socket.server.js';
import { SOCKET_EVENTS } from '@messenger/shared';
import { prisma } from '../../database/prisma.js';

export class MessagesController {
  private async broadcastPerUserMessage(
    messageId: string,
    conversationId: string,
    event: string,
    fallbackPayload: any
  ): Promise<void> {
    const socketServer = SocketServer.getInstance();
    if (!socketServer) return;

    if (!fallbackPayload?.isEncrypted) {
      socketServer.broadcastMessageToConversation(conversationId, event, fallbackPayload);
      return;
    }

    // Send each participant only their own envelopes for multi-device privacy
    const [rawMsg, participants] = await Promise.all([
      prisma.message.findUnique({
        where: { id: messageId },
        include: {
          sender: { include: { profile: true } },
          replyTo: { include: { sender: { include: { profile: true } } } },
          attachments: true,
          receipts: true,
          reactions: true,
          starredBy: true,
          envelopes: true,
        },
      }),
      prisma.conversationParticipant.findMany({
        where: { conversationId },
        select: { userId: true },
      }),
    ]);

    if (rawMsg && rawMsg.isEncrypted) {
      for (const p of participants) {
        const perUserPayload = messagesService.formatMessage(rawMsg, p.userId);
        socketServer.emitToUser(p.userId, event, perUserPayload);
      }
    } else {
      socketServer.broadcastMessageToConversation(conversationId, event, fallbackPayload);
    }
  }

  async getMessages(req: Request, res: Response, _next: NextFunction): Promise<void> {
    try {
      const conversationId = req.params.conversationId as string;
      const cursor = req.query.cursor as string | undefined;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 30;

      const data = await messagesService.getMessages(req.user!.id, conversationId, cursor, limit);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async sendMessage(req: Request, res: Response, _next: NextFunction): Promise<void> {
    try {
      const data = await messagesService.sendMessage(req.user!.id, req.body);
      await this.broadcastPerUserMessage(data.id, data.conversationId, SOCKET_EVENTS.MESSAGE_NEW, data);

      res.status(201).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async editMessage(req: Request, res: Response, _next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { content, isEncrypted, envelopes } = req.body;
      const data = await messagesService.editMessage(req.user!.id, id, content, isEncrypted, envelopes);
      await this.broadcastPerUserMessage(data.id, data.conversationId, SOCKET_EVENTS.MESSAGE_EDITED, data);

      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async deleteMessage(req: Request, res: Response, _next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const deleteForEveryone = req.query.deleteForEveryone === 'true';

      const message = await prisma.message.findUnique({
        where: { id },
        select: { conversationId: true },
      });

      await messagesService.deleteMessage(req.user!.id, id, deleteForEveryone);

      if (message) {
        const socketServer = SocketServer.getInstance();
        if (socketServer) {
          socketServer.broadcastMessageToConversation(
            message.conversationId,
            SOCKET_EVENTS.MESSAGE_DELETED,
            { messageId: id, deleteForEveryone }
          );
        }
      }

      res.status(200).json({ success: true, message: 'Message deleted' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async toggleReaction(req: Request, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const { emoji } = req.body;
      const result = await messagesService.toggleReaction(req.user!.id, id, emoji);

      SocketServer.getInstance()?.broadcastMessageToConversation(
        result.conversationId,
        SOCKET_EVENTS.MESSAGE_REACTION,
        result
      );

      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async pinMessage(req: Request, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const pinned = req.body?.pinned !== false;
      const result = await messagesService.pinMessage(req.user!.id, id, pinned);

      SocketServer.getInstance()?.broadcastMessageToConversation(
        result.conversationId,
        SOCKET_EVENTS.MESSAGE_PINNED,
        result
      );

      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async starMessage(req: Request, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const starred = req.body?.starred !== false;
      const result = await messagesService.starMessage(req.user!.id, id, starred);
      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async syncEnvelopes(req: Request, res: Response): Promise<void> {
    try {
      const { conversationId, envelopes } = req.body;
      const result = await messagesService.syncEnvelopes(req.user!.id, conversationId, envelopes);
      const socketServer = SocketServer.getInstance();
      if (socketServer && result.syncedCount > 0) {
        for (const uid of result.targetUserIds) {
          socketServer.emitToUser(uid, SOCKET_EVENTS.E2EE_KEY_SYNC_FULFILLED, {
            conversationId,
            messageIds: result.messageIds,
            targetDeviceIds: result.targetDeviceIds,
          });
        }
      }
      res.status(200).json({
        success: true,
        data: {
          syncedCount: result.syncedCount,
          messageIds: result.messageIds,
          targetDeviceIds: result.targetDeviceIds,
        },
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
}

export const messagesController = new MessagesController();

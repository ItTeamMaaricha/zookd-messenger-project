import { Request, Response, NextFunction } from 'express';
import { messagesService } from './messages.service.js';

export class MessagesController {
  async getMessages(req: Request, res: Response, next: NextFunction): Promise<void> {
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

  async sendMessage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await messagesService.sendMessage(req.user!.id, req.body);
      res.status(201).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async editMessage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { content } = req.body;
      const data = await messagesService.editMessage(req.user!.id, id, content);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async deleteMessage(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const deleteForEveryone = req.query.deleteForEveryone === 'true';
      await messagesService.deleteMessage(req.user!.id, id, deleteForEveryone);
      res.status(200).json({ success: true, message: 'Message deleted' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
}

export const messagesController = new MessagesController();


import { Request, Response, NextFunction } from 'express';
import { conversationsService } from './conversations.service.js';

export class ConversationsController {
  async getConversations(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const includeArchived = req.query.archived === 'true';
      const data = await conversationsService.getConversations(req.user!.id, includeArchived);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getConversation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const data = await conversationsService.getConversation(req.user!.id, id);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async createPrivateConversation(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { recipientId } = req.body;
      const data = await conversationsService.createPrivateConversation(req.user!.id, recipientId);
      res.status(201).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async updatePreferences(req: Request, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const { isPinned, isMuted, isArchived, markedUnread } = req.body || {};
      const data = await conversationsService.updatePreferences(req.user!.id, id, {
        isPinned,
        isMuted,
        isArchived,
        markedUnread,
      });
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ success: false, message: err.message });
    }
  }

  async deleteConversationPermanently(req: Request, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const extraMediaUrls = Array.isArray(req.body?.extraMediaUrls) ? req.body.extraMediaUrls : [];
      const data = await conversationsService.deleteConversationPermanently(
        req.user!.id,
        id,
        extraMediaUrls
      );
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ success: false, message: err.message });
    }
  }
}

export const conversationsController = new ConversationsController();


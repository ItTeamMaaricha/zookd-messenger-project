import { Request, Response } from 'express';
import { notificationsService } from './notifications.service.js';

export class NotificationsController {
  async list(req: Request, res: Response): Promise<void> {
    try {
      const cursor = req.query.cursor as string | undefined;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 30;
      const unreadOnly = req.query.unreadOnly === 'true';
      const category = req.query.category as string | undefined;

      const data = await notificationsService.getNotifications(req.user!.id, {
        cursor,
        limit,
        unreadOnly,
        category,
      });
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async markRead(req: Request, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const data = await notificationsService.markRead(req.user!.id, id);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(404).json({ success: false, message: err.message });
    }
  }

  async markAllRead(req: Request, res: Response): Promise<void> {
    try {
      const data = await notificationsService.markAllRead(req.user!.id);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async deleteOne(req: Request, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      await notificationsService.deleteNotification(req.user!.id, id);
      res.status(200).json({ success: true, message: 'Notification removed' });
    } catch (err: any) {
      res.status(404).json({ success: false, message: err.message });
    }
  }

  async clearAll(req: Request, res: Response): Promise<void> {
    try {
      const data = await notificationsService.clearNotifications(req.user!.id);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async ackDelivery(req: Request, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const status = req.body?.status === 'DELIVERED' ? 'DELIVERED' : 'OPENED';
      await notificationsService.ackDelivery(req.user!.id, id, status);
      res.status(200).json({ success: true });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getPreferences(req: Request, res: Response): Promise<void> {
    try {
      const data = await notificationsService.getPreferences(req.user!.id);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async updatePreferences(req: Request, res: Response): Promise<void> {
    try {
      const data = await notificationsService.updatePreferences(
        req.user!.id,
        req.body.preferences
      );
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async registerToken(req: Request, res: Response): Promise<void> {
    try {
      await notificationsService.registerPushToken(req.user!.id, req.body);
      res.status(200).json({ success: true, message: 'Push token registered' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async unregisterToken(req: Request, res: Response): Promise<void> {
    try {
      await notificationsService.unregisterPushToken(req.user!.id, req.body || {});
      res.status(200).json({ success: true, message: 'Push token unregistered' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
}

export const notificationsController = new NotificationsController();

import { Request, Response, NextFunction } from 'express';
import { DUPLICATE_USERNAME_MESSAGE, usersService } from './users.service.js';

export class UsersController {
  async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await usersService.getMe(req.user!.id);
      res.status(200).json({ success: true, data: user });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async checkUsernameAvailability(req: Request, res: Response): Promise<void> {
    try {
      const username = typeof req.query.username === 'string' ? req.query.username : '';
      const result = await usersService.checkUsernameAvailability(req.user!.id, username);
      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await usersService.updateProfile(req.user!.id, req.body);
      res.status(200).json({ success: true, data: updated });
    } catch (err: any) {
      const isUniqueViolation = err?.code === 'P2002';
      const status = isUniqueViolation ? 409 : err?.statusCode || 400;
      const message = isUniqueViolation ? DUPLICATE_USERNAME_MESSAGE : err.message;
      res.status(status).json({ success: false, message });
    }
  }

  async uploadAvatar(req: Request, res: Response): Promise<void> {
    try {
      if (!req.file) {
        res.status(400).json({ success: false, message: 'No image file provided' });
        return;
      }
      const updated = await usersService.updateAvatar(req.user!.id, req.file);
      res.status(200).json({ success: true, data: updated });
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ success: false, message: err.message });
    }
  }

  async removeAvatar(req: Request, res: Response): Promise<void> {
    try {
      const updated = await usersService.removeAvatar(req.user!.id);
      res.status(200).json({ success: true, data: updated });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async updateAppearance(req: Request, res: Response): Promise<void> {
    try {
      const updated = await usersService.updateAppearance(req.user!.id, req.body);
      res.status(200).json({ success: true, data: updated });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async searchUsers(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const query = (req.query.query as string) || '';
      const results = await usersService.searchUsers(req.user!.id, query);
      res.status(200).json({ success: true, data: results });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getUserProfile(req: Request, res: Response): Promise<void> {
    try {
      const id = req.params.id as string;
      const profile = await usersService.getUserProfile(req.user!.id, id);
      res.status(200).json({ success: true, data: profile });
    } catch (err: any) {
      res.status(err?.statusCode || 400).json({ success: false, message: err.message });
    }
  }

  async registerPushToken(req: Request, res: Response): Promise<void> {
    try {
      const { token, platform, deviceId, deviceName, notificationProvider } = req.body;
      await usersService.registerPushToken(req.user!.id, token, platform, {
        deviceId,
        deviceName,
        notificationProvider,
      });
      res.status(200).json({ success: true, message: 'Push token registered' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
}

export const usersController = new UsersController();


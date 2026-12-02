import { Request, Response, NextFunction } from 'express';
import { usersService } from './users.service.js';

export class UsersController {
  async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await usersService.getMe(req.user!.id);
      res.status(200).json({ success: true, data: user });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async updateProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updated = await usersService.updateProfile(req.user!.id, req.body);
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

  async registerPushToken(req: Request, res: Response): Promise<void> {
    try {
      const { token, platform } = req.body;
      await usersService.registerPushToken(req.user!.id, token, platform);
      res.status(200).json({ success: true, message: 'Push token registered' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
}

export const usersController = new UsersController();


import { Request, Response, NextFunction } from 'express';
import { friendsService } from './friends.service.js';

export class FriendsController {
  async getFriends(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await friendsService.getFriends(req.user!.id);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async sendFriendRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { recipientId } = req.body;
      const request = await friendsService.sendFriendRequest(req.user!.id, recipientId);
      res.status(201).json({ success: true, data: request });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async acceptFriendRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const friendship = await friendsService.acceptFriendRequest(req.user!.id, id);
      res.status(200).json({ success: true, data: friendship });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async rejectFriendRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      await friendsService.rejectFriendRequest(req.user!.id, id);
      res.status(200).json({ success: true, message: 'Friend request rejected' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async cancelFriendRequest(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      await friendsService.cancelFriendRequest(req.user!.id, id);
      res.status(200).json({ success: true, message: 'Friend request canceled' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async removeFriend(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      await friendsService.removeFriend(req.user!.id, id);
      res.status(200).json({ success: true, message: 'Friend removed' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getIncomingRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const requests = await friendsService.getIncomingRequests(req.user!.id);
      res.status(200).json({ success: true, data: requests });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getOutgoingRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const requests = await friendsService.getOutgoingRequests(req.user!.id);
      res.status(200).json({ success: true, data: requests });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async blockUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.params.userId as string;
      await friendsService.blockUser(req.user!.id, userId);
      res.status(200).json({ success: true, message: 'User blocked' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async unblockUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userId = req.params.userId as string;
      await friendsService.unblockUser(req.user!.id, userId);
      res.status(200).json({ success: true, message: 'User unblocked' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
}

export const friendsController = new FriendsController();


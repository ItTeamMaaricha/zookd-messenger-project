import { Request, Response, NextFunction } from 'express';
import { groupsService } from './groups.service.js';

export class GroupsController {
  async createGroup(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const group = await groupsService.createGroup(req.user!.id, req.body);
      res.status(201).json({ success: true, data: group });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async addMember(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { memberId } = req.body;
      await groupsService.addMember(req.user!.id, id, memberId);
      res.status(200).json({ success: true, message: 'Member added to group' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async removeMember(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const memberId = req.params.memberId as string;
      await groupsService.removeMember(req.user!.id, id, memberId);
      res.status(200).json({ success: true, message: 'Member removed from group' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async leaveGroup(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      await groupsService.leaveGroup(req.user!.id, id);
      res.status(200).json({ success: true, message: 'Left group successfully' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
}

export const groupsController = new GroupsController();


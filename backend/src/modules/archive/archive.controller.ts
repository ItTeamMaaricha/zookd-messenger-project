import { Request, Response, NextFunction } from 'express';
import { archiveService } from './archive.service.js';

export class ArchiveController {
  async archive(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      await archiveService.archiveConversation(req.user!.id, id);
      res.status(200).json({ success: true, message: 'Conversation archived' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async unarchive(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      await archiveService.unarchiveConversation(req.user!.id, id);
      res.status(200).json({ success: true, message: 'Conversation unarchived' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getArchived(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await archiveService.getArchived(req.user!.id);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
}

export const archiveController = new ArchiveController();


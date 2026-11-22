import { Request, Response, NextFunction } from 'express';
import { accountDeletionService } from './account-deletion.service.js';

export class AccountDeletionController {
  async requestOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await accountDeletionService.requestDeletionOtp(req.user!.id);
      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async confirmDeletion(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { otp, confirmationPhrase } = req.body;
      const result = await accountDeletionService.confirmAndExecuteDeletion(
        req.user!.id,
        otp,
        confirmationPhrase
      );
      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const jobId = req.params.jobId as string;
      const result = await accountDeletionService.getDeletionStatus(jobId);
      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(404).json({ success: false, message: err.message });
    }
  }
}

export const accountDeletionController = new AccountDeletionController();


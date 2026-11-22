import { Request, Response, NextFunction } from 'express';
import { callsService } from './calls.service.js';

export class CallsController {
  async initiate(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { recipientId, conversationId } = req.body;
      const data = await callsService.initiateCall(req.user!.id, recipientId, conversationId);
      res.status(201).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async updateState(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { status, durationSeconds } = req.body;
      const data = await callsService.updateCallState(req.user!.id, id, status, durationSeconds);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await callsService.getCallHistory(req.user!.id);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
}

export const callsController = new CallsController();


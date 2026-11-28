import { Request, Response, NextFunction } from 'express';
import { authService } from './auth.service.js';

export class AuthController {
  async sendOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { phoneNumber, purpose } = req.body;
      const result = await authService.sendOtp(phoneNumber, purpose);
      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async verifyOtp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { phoneNumber, otp, deviceInfo } = req.body;
      const result = await authService.verifyOtp(phoneNumber, otp, deviceInfo);
      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async loginWithPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { phoneNumber, password, deviceInfo } = req.body;
      const result = await authService.loginWithPassword(phoneNumber, password, deviceInfo);
      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(401).json({ success: false, message: err.message });
    }
  }

  async registerWithPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { phoneNumber, otp, password, displayName, deviceInfo } = req.body;
      const result = await authService.registerWithPassword(phoneNumber, otp, password, displayName, deviceInfo);
      res.status(201).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { phoneNumber, otp, newPassword } = req.body;
      const result = await authService.resetPassword(phoneNumber, otp, newPassword);
      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async verifyFirebaseToken(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { idToken, phoneNumber, password, deviceInfo } = req.body;
      const result = await authService.verifyFirebaseToken(idToken, phoneNumber, password, deviceInfo);
      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { refreshToken } = req.body;
      const result = await authService.refreshTokens(refreshToken);
      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(401).json({ success: false, message: err.message });
    }
  }

  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const sessionId = req.user?.sessionId;
      await authService.logout(sessionId);
      res.status(200).json({ success: true, message: 'Logged out successfully' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async logoutAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ success: false, message: 'Unauthorized' });
        return;
      }
      await authService.logoutAll(req.user.id);
      res.status(200).json({ success: true, message: 'All sessions terminated' });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }
}

export const authController = new AuthController();


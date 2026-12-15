import { Request, Response, NextFunction } from 'express';

// Pass-through middleware: unlimited API requests
export const generalLimiter = (_req: Request, _res: Response, next: NextFunction): void => {
  next();
};

// Pass-through middleware: unlimited OTP requests
export const otpLimiter = (_req: Request, _res: Response, next: NextFunction): void => {
  next();
};

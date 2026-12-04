import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../database/prisma.js';

export interface AuthenticatedUser {
  id: string;
  phoneNumber: string;
  sessionId?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export const requireAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        message: 'Authentication token missing or invalid',
      });
      return;
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as {
      sub: string;
      phoneNumber: string;
      sessionId?: string;
    };

    if (!decoded.sub) {
      res.status(401).json({ success: false, message: 'Invalid token claims' });
      return;
    }

    // Verify user still exists in DB (essential for immediate revocation upon Master Account Deletion)
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: { id: true, phoneNumber: true, isSuspended: true, suspendedReason: true },
    });

    if (!user) {
      res.status(401).json({
        success: false,
        message: 'User account has been permanently deleted or does not exist',
      });
      return;
    }

    if (user.isSuspended) {
      res.status(403).json({
        success: false,
        message: user.suspendedReason ? `Account suspended: ${user.suspendedReason}` : 'Account has been suspended by an administrator',
      });
      return;
    }

    req.user = {
      id: user.id,
      phoneNumber: user.phoneNumber,
      sessionId: decoded.sessionId,
    };

    next();
  } catch (err: any) {
    if (err.name === 'TokenExpiredError') {
      res.status(401).json({ success: false, message: 'Token expired', code: 'TOKEN_EXPIRED' });
      return;
    }
    res.status(401).json({ success: false, message: 'Unauthorized access', code: 'UNAUTHORIZED' });
  }
};


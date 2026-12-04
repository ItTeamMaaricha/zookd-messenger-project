import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { prisma } from '../../database/prisma.js';
import { AdminPermission, hasAdminPermission } from '@messenger/shared';

export interface AuthenticatedAdmin {
  id: string;
  email: string;
  name: string;
  role: string;
}

declare global {
  namespace Express {
    interface Request {
      admin?: AuthenticatedAdmin;
    }
  }
}

export const requireAdminAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ success: false, message: 'Admin authorization token required' });
      return;
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as {
      sub: string;
      type?: string;
    };

    if (!decoded.sub || decoded.type !== 'admin') {
      res.status(401).json({ success: false, message: 'Invalid admin token' });
      return;
    }

    const admin = await prisma.adminUser.findUnique({
      where: { id: decoded.sub },
      select: { id: true, email: true, name: true, role: true, isActive: true },
    });

    if (!admin || !admin.isActive) {
      res.status(403).json({ success: false, message: 'Admin account is inactive or does not exist' });
      return;
    }

    req.admin = {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
    };

    next();
  } catch (err: any) {
    res.status(401).json({
      success: false,
      message: err?.name === 'TokenExpiredError' ? 'Admin session expired' : 'Unauthorized admin request',
    });
  }
};

export const requireAdminPermission = (permission: AdminPermission) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.admin) {
      res.status(401).json({ success: false, message: 'Admin authentication required' });
      return;
    }

    if (!hasAdminPermission(req.admin.role, permission)) {
      res.status(403).json({
        success: false,
        message: `Insufficient permissions: role "${req.admin.role}" lacks "${permission}"`,
      });
      return;
    }

    next();
  };
};

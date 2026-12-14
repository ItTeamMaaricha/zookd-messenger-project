import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { prisma } from '../database/prisma.js';

export interface AuthenticatedUser {
  id: string;
  phoneNumber: string;
  sessionId?: string;
  subscriptionStatus?: string;
  subscriptionExpiresAt?: Date | null;
}

export interface CachedAuthUser {
  id: string;
  phoneNumber: string;
  displayName: string | null;
  isSuspended: boolean;
  suspendedReason: string | null;
  subscriptionStatus: string;
  subscriptionExpiresAt: Date | null;
  cachedAt: number;
}

const AUTH_CACHE_TTL_MS = 20_000;
const AUTH_CACHE_MAX_SIZE = 5_000;
const authUserCache = new Map<string, CachedAuthUser>();

export const invalidateAuthUserCache = (userId?: string): void => {
  if (userId) {
    authUserCache.delete(userId);
    return;
  }
  authUserCache.clear();
};

export const verifyCachedUserById = async (userId: string): Promise<CachedAuthUser | null> => {
  const nowMs = Date.now();
  let user = authUserCache.get(userId);
  if (!user || nowMs - user.cachedAt > AUTH_CACHE_TTL_MS) {
    const dbUser = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        phoneNumber: true,
        isSuspended: true,
        suspendedReason: true,
        subscriptionStatus: true,
        subscriptionExpiresAt: true,
        profile: { select: { displayName: true } },
      },
    });

    if (!dbUser) {
      authUserCache.delete(userId);
      return null;
    }

    if (authUserCache.size >= AUTH_CACHE_MAX_SIZE) {
      const oldestKey = authUserCache.keys().next().value;
      if (oldestKey) authUserCache.delete(oldestKey);
    }

    user = {
      id: dbUser.id,
      phoneNumber: dbUser.phoneNumber,
      displayName: dbUser.profile?.displayName ?? null,
      isSuspended: dbUser.isSuspended,
      suspendedReason: dbUser.suspendedReason,
      subscriptionStatus: dbUser.subscriptionStatus,
      subscriptionExpiresAt: dbUser.subscriptionExpiresAt,
      cachedAt: nowMs,
    };
    authUserCache.set(userId, user);
  }
  return user;
};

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

    const user = await verifyCachedUserById(decoded.sub);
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

    let effectiveSubStatus = user.subscriptionStatus;
    if (
      effectiveSubStatus === 'ACTIVE' &&
      user.subscriptionExpiresAt &&
      user.subscriptionExpiresAt <= new Date()
    ) {
      effectiveSubStatus = 'EXPIRED';
      user.subscriptionStatus = 'EXPIRED';
      prisma.user
        .update({ where: { id: user.id }, data: { subscriptionStatus: 'EXPIRED' } })
        .catch(() => {});
    }

    req.user = {
      id: user.id,
      phoneNumber: user.phoneNumber,
      sessionId: decoded.sessionId,
      subscriptionStatus: effectiveSubStatus,
      subscriptionExpiresAt: user.subscriptionExpiresAt,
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

export const requireSubscription = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (!req.user) {
    res.status(401).json({ success: false, message: 'Authentication required' });
    return;
  }

  const isActive =
    req.user.subscriptionStatus === 'ACTIVE' &&
    (!req.user.subscriptionExpiresAt || req.user.subscriptionExpiresAt > new Date());

  if (!isActive) {
    res.status(403).json({
      success: false,
      code: 'SUBSCRIPTION_REQUIRED',
      subscriptionStatus: req.user.subscriptionStatus || 'NONE',
      message: 'Active subscription required to use Zookd Messenger',
    });
    return;
  }

  next();
};


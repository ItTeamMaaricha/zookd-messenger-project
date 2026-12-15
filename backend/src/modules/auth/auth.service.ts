import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import argon2 from 'argon2';
import { prisma } from '../../database/prisma.js';
import { env } from '../../config/env.js';
import { smsService } from '../../services/sms.service.js';
import { SocketServer } from '../../sockets/socket.server.js';
import { AuthTokens, User, NotificationCategory, NotificationType } from '@messenger/shared';
import { notificationsService } from '../notifications/notifications.service.js';

function resolveOtpStatus(record: { status: string; expiresAt: Date }): string {
  if (record.status === 'ACTIVE' && new Date() > record.expiresAt) {
    return 'EXPIRED';
  }
  return record.status;
}

export function serializeAdminOtp(record: any) {
  return {
    id: record.id,
    phoneNumber: record.phoneNumber,
    otpCode: record.otpCode ?? null,
    purpose: record.purpose,
    status: resolveOtpStatus(record),
    attempts: record.attempts,
    userId: record.userId ?? record.user?.id ?? null,
    user: record.user
      ? {
          id: record.user.id,
          phoneNumber: record.user.phoneNumber,
          displayName: record.user.profile?.displayName ?? null,
          username: record.user.profile?.username ?? null,
        }
      : null,
    expiresAt: record.expiresAt instanceof Date ? record.expiresAt.toISOString() : record.expiresAt,
    usedAt: record.usedAt ? (record.usedAt instanceof Date ? record.usedAt.toISOString() : record.usedAt) : null,
    createdAt: record.createdAt instanceof Date ? record.createdAt.toISOString() : record.createdAt,
  };
}

export class AuthService {
  async sendOtp(phoneNumber: string, purpose = 'AUTH'): Promise<{ message: string; cooldownSeconds: number; devOtp?: string }> {
    const existingUser = await prisma.user.findUnique({
      where: { phoneNumber },
      select: {
        id: true,
        phoneNumber: true,
        profile: { select: { displayName: true, username: true } },
      },
    });

    // If requesting password reset, verify account exists
    if (purpose === 'RESET_PASSWORD' && !existingUser) {
      throw new Error('No account found for this phone number. Please check the number or sign up');
    }

    // Check cooldown
    const latestOtp = await prisma.otpVerification.findFirst({
      where: { phoneNumber, purpose },
      orderBy: { createdAt: 'desc' },
    });

    if (latestOtp) {
      const elapsedSeconds = Math.floor((Date.now() - latestOtp.createdAt.getTime()) / 1000);
      if (elapsedSeconds < env.OTP_RESEND_COOLDOWN_SECONDS) {
        const remaining = env.OTP_RESEND_COOLDOWN_SECONDS - elapsedSeconds;
        throw new Error(`Please wait ${remaining} seconds before requesting a new code`);
      }
    }

    // Supersede any previously active OTPs for the same phone + purpose
    await prisma.otpVerification.updateMany({
      where: { phoneNumber, purpose, status: 'ACTIVE' },
      data: { status: 'SUPERSEDED' },
    });

    // Generate secure 6-digit OTP
    const rawOtp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpHash = await argon2.hash(rawOtp);
    const expiresAt = new Date(Date.now() + env.OTP_EXPIRY_SECONDS * 1000);

    // Save to database (storing otpCode & userId for admin dashboard visibility)
    const createdOtp = await prisma.otpVerification.create({
      data: {
        phoneNumber,
        otpHash,
        otpCode: rawOtp,
        purpose,
        status: 'ACTIVE',
        userId: existingUser?.id || null,
        expiresAt,
      },
      include: {
        user: {
          select: {
            id: true,
            phoneNumber: true,
            profile: { select: { displayName: true, username: true } },
          },
        },
      },
    });

    // Broadcast real-time OTP event to subscribed admin consoles
    SocketServer.getInstance()?.emitAdminOtp(serializeAdminOtp(createdOtp));

    // Send via SMS
    const sendResult = await smsService.sendOtp(phoneNumber, rawOtp);
    if (!sendResult.success) {
      throw new Error(sendResult.error || 'Failed to dispatch SMS verification code');
    }

    return {
      message: 'Verification code sent successfully',
      cooldownSeconds: env.OTP_RESEND_COOLDOWN_SECONDS,
      devOtp: env.ALLOW_DEV_MOCK_OTP ? sendResult.devOtp : undefined,
    };
  }

  /**
   * Internal helper to validate OTP code
   */
  async validateOtpInternal(phoneNumber: string, otp: string, purpose = 'AUTH'): Promise<void> {
    const latestOtp = await prisma.otpVerification.findFirst({
      where: {
        phoneNumber,
        purpose: { in: [purpose, 'AUTH'] },
        status: 'ACTIVE',
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!latestOtp) {
      throw new Error('No active verification code found for this number');
    }

    if (new Date() > latestOtp.expiresAt) {
      await prisma.otpVerification
        .update({ where: { id: latestOtp.id }, data: { status: 'EXPIRED' } })
        .catch(() => {});
      throw new Error('Verification code has expired. Please request a new one');
    }

    if (latestOtp.attempts >= env.MAX_OTP_ATTEMPTS) {
      throw new Error('Maximum verification attempts exceeded. Please request a new code');
    }

    let isValid = false;
    if (env.ALLOW_DEV_MOCK_OTP && otp === '123456') {
      isValid = true;
    } else {
      isValid = await argon2.verify(latestOtp.otpHash, otp);
    }

    if (!isValid) {
      await prisma.otpVerification.update({
        where: { id: latestOtp.id },
        data: { attempts: { increment: 1 } },
      });
      throw new Error('Invalid verification code');
    }

    // Mark OTP as USED (retained for admin audit visibility until user deletion)
    const updated = await prisma.otpVerification
      .update({
        where: { id: latestOtp.id },
        data: { status: 'USED', usedAt: new Date() },
        include: {
          user: {
            select: {
              id: true,
              phoneNumber: true,
              profile: { select: { displayName: true, username: true } },
            },
          },
        },
      })
      .catch(() => null);

    if (updated) {
      SocketServer.getInstance()?.emitAdminOtp(serializeAdminOtp(updated));
    }
  }

  /**
   * Password-based Login (Phone + Password)
   */
  async loginWithPassword(
    phoneNumber: string,
    password: string,
    deviceInfo?: { deviceId?: string; deviceName?: string; platform?: string }
  ): Promise<AuthTokens> {
    const user = await prisma.user.findUnique({
      where: { phoneNumber },
      include: { profile: true },
    });

    if (!user) {
      throw new Error('Invalid phone number or password');
    }

    if (!user.passwordHash) {
      // If user was created prior to password requirement, allow Password123! or prompt reset
      if (password === 'Password123!') {
        // Automatically save hash for future logins
        const newHash = await argon2.hash(password);
        await prisma.user.update({
          where: { id: user.id },
          data: { passwordHash: newHash },
        });
      } else {
        throw new Error('No password set for this account. Please use Reset Password with OTP');
      }
    } else {
      let isValid = await argon2.verify(user.passwordHash, password);
      if (!isValid && env.ALLOW_DEV_MOCK_OTP) {
        // In development, accept both 'Password123!' and 'password123' interchangeably for seeded accounts
        if (
          (password === 'Password123!' || password === 'password123') &&
          ((await argon2.verify(user.passwordHash, 'password123')) ||
            (await argon2.verify(user.passwordHash, 'Password123!')))
        ) {
          isValid = true;
        }
      }
      if (!isValid) {
        throw new Error('Invalid phone number or password');
      }
    }

    return this.createSessionAndTokens(user, deviceInfo);
  }

  /**
   * Signup with Phone + OTP Verification + Password
   */
  async registerWithPassword(
    phoneNumber: string,
    otp: string,
    password: string,
    displayName?: string,
    deviceInfo?: { deviceId?: string; deviceName?: string; platform?: string }
  ): Promise<AuthTokens> {
    // 1. Validate OTP
    await this.validateOtpInternal(phoneNumber, otp, 'AUTH');

    // 2. Hash Password
    const passwordHash = await argon2.hash(password);

    // 3. Find or Create User
    let user = await prisma.user.findUnique({
      where: { phoneNumber },
      include: { profile: true },
    });

    if (user) {
      // Update password
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          profile: displayName
            ? {
                update: { displayName },
              }
            : undefined,
        },
        include: { profile: true },
      });
    } else {
      const randomSuffix = crypto.randomBytes(3).toString('hex');
      const defaultUsername = `user_${randomSuffix}`;

      user = await prisma.user.create({
        data: {
          phoneNumber,
          passwordHash,
          profile: {
            create: {
              displayName: displayName || `User ${randomSuffix.toUpperCase()}`,
              username: defaultUsername,
              bio: 'Hey there! I am using Zookd Messenger.',
            },
          },
        },
        include: { profile: true },
      });
    }

    return this.createSessionAndTokens(user, deviceInfo);
  }

  /**
   * Reset Password with Verified OTP
   */
  async resetPassword(
    phoneNumber: string,
    otp: string,
    newPassword: string
  ): Promise<{ message: string }> {
    // 1. Validate OTP
    await this.validateOtpInternal(phoneNumber, otp, 'RESET_PASSWORD');

    const user = await prisma.user.findUnique({
      where: { phoneNumber },
    });

    if (!user) {
      throw new Error('No account found for this phone number');
    }

    // 2. Hash New Password and Save
    const passwordHash = await argon2.hash(newPassword);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });

    return { message: 'Password has been reset successfully. You can now sign in with your new password.' };
  }

  async verifyOtp(
    phoneNumber: string,
    otp: string,
    deviceInfo?: { deviceId?: string; deviceName?: string; platform?: string },
    purpose = 'AUTH'
  ): Promise<AuthTokens> {
    await this.validateOtpInternal(phoneNumber, otp, purpose);
    return this.issueAuthTokensForUser(phoneNumber, deviceInfo);
  }

  /**
   * Firebase Phone Auth verification (for free 10,000 global SMS/month)
   */
  async verifyFirebaseToken(
    idToken: string,
    phoneNumber: string,
    password?: string,
    deviceInfo?: { deviceId?: string; deviceName?: string; platform?: string }
  ): Promise<AuthTokens> {
    if (!idToken || !phoneNumber) {
      throw new Error('Firebase ID token and phone number are required');
    }

    // Verify token with Google's public tokeninfo endpoint unless it's a dev mock token
    if (!idToken.startsWith('mock_firebase_')) {
      try {
        const verifyRes = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
        );
        if (!verifyRes.ok) {
          const errText = await verifyRes.text().catch(() => '');
          throw new Error(`Invalid or expired Firebase ID token: ${errText}`);
        }
        const tokenData = (await verifyRes.json()) as {
          aud?: string;
          phone_number?: string;
          sub?: string;
          exp?: string;
        };

        if (tokenData.phone_number && tokenData.phone_number !== phoneNumber) {
          throw new Error('Phone number in Firebase token does not match requested phone number');
        }

        if (env.FIREBASE_PROJECT_ID && tokenData.aud && tokenData.aud !== env.FIREBASE_PROJECT_ID) {
          throw new Error(`Firebase token audience mismatch: expected ${env.FIREBASE_PROJECT_ID}, got ${tokenData.aud}`);
        }
      } catch (err: any) {
        if (env.NODE_ENV === 'production' || !env.ALLOW_DEV_MOCK_OTP) {
          throw new Error(err.message || 'Firebase token verification failed');
        }
        console.warn('⚠️ Dev Firebase token check bypassed:', err.message);
      }
    }

    let user = await prisma.user.findUnique({
      where: { phoneNumber },
      include: { profile: true },
    });

    if (!user) {
      const randomSuffix = crypto.randomBytes(3).toString('hex');
      const passwordHash = password ? await argon2.hash(password) : null;

      user = await prisma.user.create({
        data: {
          phoneNumber,
          passwordHash,
          profile: {
            create: {
              displayName: `User ${randomSuffix.toUpperCase()}`,
              username: `user_${randomSuffix}`,
              bio: 'Hey there! I am using Zookd Messenger.',
            },
          },
        },
        include: { profile: true },
      });
    } else if (password) {
      const passwordHash = await argon2.hash(password);
      user = await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash },
        include: { profile: true },
      });
    }

    return this.createSessionAndTokens(user, deviceInfo);
  }

  /**
   * Internal helper to register/login user and issue JWT access & refresh tokens
   */
  private async issueAuthTokensForUser(
    phoneNumber: string,
    deviceInfo?: { deviceId?: string; deviceName?: string; platform?: string }
  ): Promise<AuthTokens> {
    let user = await prisma.user.findUnique({
      where: { phoneNumber },
      include: { profile: true },
    });

    if (!user) {
      const randomSuffix = crypto.randomBytes(3).toString('hex');
      const defaultUsername = `user_${randomSuffix}`;

      user = await prisma.user.create({
        data: {
          phoneNumber,
          profile: {
            create: {
              displayName: `User ${randomSuffix.toUpperCase()}`,
              username: defaultUsername,
              bio: 'Hey there! I am using Zookd Messenger.',
            },
          },
        },
        include: { profile: true },
      });
    }

    return this.createSessionAndTokens(user, deviceInfo);
  }

  private mapAuthUser(user: any): AuthTokens['user'] {
    return {
      id: user.id,
      phoneNumber: user.phoneNumber,
      subscriptionStatus: user.subscriptionStatus || 'NONE',
      subscriptionPlan: user.subscriptionPlan ?? null,
      subscriptionRequestedAt: user.subscriptionRequestedAt?.toISOString() || null,
      subscriptionActivatedAt: user.subscriptionActivatedAt?.toISOString() || null,
      subscriptionExpiresAt: user.subscriptionExpiresAt?.toISOString() || null,
      subscriptionDisabledReason: user.subscriptionDisabledReason ?? null,
      maxFriends: typeof user.maxFriends === 'number' ? user.maxFriends : 100,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
      profile: user.profile
        ? {
            ...user.profile,
            lastSeenAt: user.profile.lastSeenAt?.toISOString() || null,
            lastSeenPrivacy: user.profile.lastSeenPrivacy as any,
            themeMode: (user.profile.themeMode || 'DARK') as any,
            primaryColor: (user.profile.primaryColor || 'emerald') as any,
          }
        : null,
    };
  }

  /**
   * Creates UserSession record in DB and generates JWT AuthTokens
   */
  private async createSessionAndTokens(
    user: any,
    deviceInfo?: { deviceId?: string; deviceName?: string; platform?: string }
  ): Promise<AuthTokens> {
    const sessionId = crypto.randomUUID();
    const accessToken = this.generateAccessToken(user.id, user.phoneNumber, sessionId);
    const refreshToken = this.generateRefreshToken(user.id, sessionId);
    const refreshTokenHash = await argon2.hash(refreshToken);

    const refreshExpiryDays = 30;
    const expiresAt = new Date(Date.now() + refreshExpiryDays * 24 * 60 * 60 * 1000);

    await prisma.userSession.create({
      data: {
        id: sessionId,
        userId: user.id,
        refreshTokenHash,
        deviceId: deviceInfo?.deviceId,
        deviceName: deviceInfo?.deviceName,
        platform: deviceInfo?.platform,
        expiresAt,
      },
    });

    await prisma.otpVerification
      .updateMany({
        where: { phoneNumber: user.phoneNumber, userId: null },
        data: { userId: user.id },
      })
      .catch(() => {});

    const deviceLabel =
      [deviceInfo?.deviceName, deviceInfo?.platform].filter(Boolean).join(' • ') ||
      'a new session';
    void notificationsService
      .createAndDispatch({
        recipientId: user.id,
        type: NotificationType.SECURITY_NEW_LOGIN,
        category: NotificationCategory.SECURITY,
        title: 'New Sign-In Detected',
        body: `Your Zookd Messenger account signed in on ${deviceLabel}.`,
        referenceId: sessionId,
        dedupeKey: `login-${sessionId}`,
        channelId: 'security_system',
        allowSelf: true,
        data: {
          sessionId,
          deviceName: deviceInfo?.deviceName || null,
          platform: deviceInfo?.platform || null,
        },
      })
      .catch(() => {});

    return {
      accessToken,
      refreshToken,
      expiresIn: 900, // 15 minutes
      user: this.mapAuthUser(user),
    };
  }

  async refreshTokens(refreshToken: string): Promise<AuthTokens> {
    try {
      const decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as {
        sub: string;
        sessionId: string;
      };

      const session = await prisma.userSession.findUnique({
        where: { id: decoded.sessionId },
        include: {
          user: {
            include: { profile: true },
          },
        },
      });

      if (!session || new Date() > session.expiresAt) {
        throw new Error('Session expired or revoked');
      }

      const isValid = await argon2.verify(session.refreshTokenHash, refreshToken);
      if (!isValid) {
        await prisma.userSession.delete({ where: { id: session.id } });
        throw new Error('Invalid refresh token');
      }

      // Rotate tokens
      const newAccessToken = this.generateAccessToken(session.userId, session.user.phoneNumber, session.id);
      const newRefreshToken = this.generateRefreshToken(session.userId, session.id);
      const newRefreshTokenHash = await argon2.hash(newRefreshToken);

      await prisma.userSession.update({
        where: { id: session.id },
        data: {
          refreshTokenHash: newRefreshTokenHash,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
      });

      return {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        expiresIn: 900,
        user: this.mapAuthUser(session.user),
      };
    } catch (err: any) {
      throw new Error('Invalid or expired refresh token');
    }
  }

  async logout(sessionId?: string): Promise<void> {
    if (sessionId) {
      await prisma.userSession.delete({ where: { id: sessionId } }).catch(() => {});
    }
  }

  async logoutAll(userId: string): Promise<void> {
    await prisma.userSession.deleteMany({ where: { userId } });
  }

  private generateAccessToken(userId: string, phoneNumber: string, sessionId: string): string {
    return jwt.sign(
      { sub: userId, phoneNumber, sessionId },
      env.JWT_ACCESS_SECRET,
      { expiresIn: env.JWT_ACCESS_EXPIRY as any }
    );
  }

  private generateRefreshToken(userId: string, sessionId: string): string {
    return jwt.sign(
      { sub: userId, sessionId },
      env.JWT_REFRESH_SECRET,
      { expiresIn: env.JWT_REFRESH_EXPIRY as any }
    );
  }
}

export const authService = new AuthService();


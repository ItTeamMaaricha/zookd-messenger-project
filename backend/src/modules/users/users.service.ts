import { prisma } from '../../database/prisma.js';
import { storageService } from '../../services/storage.service.js';
import {
  DEFAULT_PRIMARY_COLOR,
  DEFAULT_THEME_MODE,
  MAX_FRIENDS_LIMIT,
  PrimaryColorId,
  SubscriptionStatus,
  ThemeMode,
  User,
  UserProfile,
} from '@messenger/shared';

const USERNAME_PATTERN = /^[a-z0-9_]{3,30}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DUPLICATE_USERNAME_MESSAGE = 'This username is already taken. Please choose another one.';

export function canViewerSeePhoneNumber(
  privacy: string | undefined | null,
  isFriend: boolean
): boolean {
  if (privacy === 'EVERYONE') return true;
  if (privacy === 'NOBODY') return false;
  // FRIENDS_ONLY (default)
  return isFriend;
}

export class UsersService {
  private mapProfile(profile: any): UserProfile {
    return {
      ...profile,
      lastSeenAt: profile.lastSeenAt?.toISOString() || null,
      lastSeenPrivacy: profile.lastSeenPrivacy as any,
      phoneNumberPrivacy: ((profile.phoneNumberPrivacy as any) || 'FRIENDS_ONLY'),
      themeMode: ((profile.themeMode as ThemeMode) || DEFAULT_THEME_MODE),
      primaryColor: ((profile.primaryColor as PrimaryColorId) || DEFAULT_PRIMARY_COLOR),
    };
  }

  async getMe(userId: string): Promise<User> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        _count: {
          select: { friendships: true },
        },
      },
    });

    if (!user) {
      throw new Error('User not found');
    }

    let effectiveStatus = user.subscriptionStatus as SubscriptionStatus;
    if (
      effectiveStatus === SubscriptionStatus.ACTIVE &&
      user.subscriptionExpiresAt &&
      user.subscriptionExpiresAt <= new Date()
    ) {
      effectiveStatus = SubscriptionStatus.EXPIRED;
      await prisma.user.update({
        where: { id: user.id },
        data: { subscriptionStatus: SubscriptionStatus.EXPIRED },
      });
    }

    return {
      id: user.id,
      phoneNumber: user.phoneNumber,
      subscriptionStatus: effectiveStatus,
      subscriptionPlan: user.subscriptionPlan,
      subscriptionRequestedAt: user.subscriptionRequestedAt?.toISOString() || null,
      subscriptionActivatedAt: user.subscriptionActivatedAt?.toISOString() || null,
      subscriptionExpiresAt: user.subscriptionExpiresAt?.toISOString() || null,
      subscriptionDisabledReason: user.subscriptionDisabledReason,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
      friendCount: user._count.friendships,
      maxFriends: user.maxFriends ?? MAX_FRIENDS_LIMIT,
      profile: user.profile ? this.mapProfile(user.profile) : null,
    };
  }

  async checkUsernameAvailability(
    userId: string,
    rawUsername: string
  ): Promise<{ available: boolean; username: string; message?: string }> {
    const normalized = rawUsername.trim().toLowerCase();
    if (!USERNAME_PATTERN.test(normalized)) {
      return {
        available: false,
        username: normalized,
        message: 'Username must be 3-30 lowercase letters, numbers, or underscores.',
      };
    }

    const existing = await prisma.userProfile.findFirst({
      where: {
        username: { equals: normalized, mode: 'insensitive' },
        NOT: { userId },
      },
      select: { id: true },
    });

    if (existing) {
      return {
        available: false,
        username: normalized,
        message: DUPLICATE_USERNAME_MESSAGE,
      };
    }

    return { available: true, username: normalized };
  }

  async updateProfile(userId: string, data: Partial<UserProfile>): Promise<UserProfile> {
    const normalizedUsername =
      typeof data.username === 'string' ? data.username.trim().toLowerCase() : undefined;

    // If updating username, enforce format & case-insensitive uniqueness
    if (normalizedUsername !== undefined) {
      if (!USERNAME_PATTERN.test(normalizedUsername)) {
        const err: any = new Error('Username must be 3-30 lowercase letters, numbers, or underscores.');
        err.statusCode = 400;
        throw err;
      }
      const existing = await prisma.userProfile.findFirst({
        where: {
          username: { equals: normalizedUsername, mode: 'insensitive' },
          NOT: { userId },
        },
      });
      if (existing) {
        const err: any = new Error(DUPLICATE_USERNAME_MESSAGE);
        err.statusCode = 409;
        throw err;
      }
    }

    const existingProfile = await prisma.userProfile.findUnique({ where: { userId } });

    const updated = await prisma.userProfile.upsert({
      where: { userId },
      create: {
        userId,
        displayName: data.displayName || 'User',
        username: normalizedUsername || `user_${Date.now()}`,
        bio: data.bio,
        avatarUrl: data.avatarUrl,
        isOnlineVisible: data.isOnlineVisible ?? true,
        lastSeenPrivacy: data.lastSeenPrivacy ?? 'EVERYONE',
        phoneNumberPrivacy: data.phoneNumberPrivacy ?? 'FRIENDS_ONLY',
        readReceiptsEnabled: data.readReceiptsEnabled ?? true,
        themeMode: data.themeMode ?? DEFAULT_THEME_MODE,
        primaryColor: data.primaryColor ?? DEFAULT_PRIMARY_COLOR,
      },
      update: {
        displayName: data.displayName,
        username: normalizedUsername,
        bio: data.bio,
        avatarUrl: data.avatarUrl,
        isOnlineVisible: data.isOnlineVisible,
        lastSeenPrivacy: data.lastSeenPrivacy,
        phoneNumberPrivacy: data.phoneNumberPrivacy,
        readReceiptsEnabled: data.readReceiptsEnabled,
        themeMode: data.themeMode,
        primaryColor: data.primaryColor,
      },
    });

    if (
      data.avatarUrl === null &&
      existingProfile?.avatarUrl &&
      existingProfile.avatarUrl.startsWith('/uploads/')
    ) {
      storageService.deleteFile(existingProfile.avatarUrl).catch(() => {});
    }

    return this.mapProfile(updated);
  }

  async updateAvatar(
    userId: string,
    file: { originalname: string; buffer: Buffer; mimetype: string }
  ): Promise<UserProfile> {
    if (!file.mimetype.startsWith('image/')) {
      const err: any = new Error('Only image files are allowed for profile photos.');
      err.statusCode = 400;
      throw err;
    }

    const existingProfile = await prisma.userProfile.findUnique({ where: { userId } });
    const saved = await storageService.saveFile(file.originalname || 'avatar.jpg', file.buffer, file.mimetype, {
      uploaderId: userId,
      isEncrypted: false,
    });

    const updated = await prisma.userProfile.upsert({
      where: { userId },
      create: {
        userId,
        displayName: 'User',
        username: `user_${Date.now()}`,
        avatarUrl: saved.url,
        themeMode: DEFAULT_THEME_MODE,
        primaryColor: DEFAULT_PRIMARY_COLOR,
      },
      update: {
        avatarUrl: saved.url,
      },
    });

    if (existingProfile?.avatarUrl && existingProfile.avatarUrl !== saved.url) {
      storageService.deleteFile(existingProfile.avatarUrl).catch(() => {});
    }

    return this.mapProfile(updated);
  }

  async removeAvatar(userId: string): Promise<UserProfile> {
    const existingProfile = await prisma.userProfile.findUnique({ where: { userId } });
    if (existingProfile?.avatarUrl) {
      storageService.deleteFile(existingProfile.avatarUrl).catch(() => {});
    }
    const updated = await prisma.userProfile.update({
      where: { userId },
      data: { avatarUrl: null },
    });
    return this.mapProfile(updated);
  }

  async updateAppearance(
    userId: string,
    data: { themeMode?: ThemeMode; primaryColor?: PrimaryColorId }
  ): Promise<UserProfile> {
    const existing = await prisma.userProfile.findUnique({ where: { userId } });
    if (!existing) {
      const created = await prisma.userProfile.create({
        data: {
          userId,
          displayName: 'User',
          username: `user_${Date.now()}`,
          themeMode: data.themeMode ?? DEFAULT_THEME_MODE,
          primaryColor: data.primaryColor ?? DEFAULT_PRIMARY_COLOR,
        },
      });
      return this.mapProfile(created);
    }

    const updated = await prisma.userProfile.update({
      where: { userId },
      data: {
        ...(data.themeMode !== undefined ? { themeMode: data.themeMode } : {}),
        ...(data.primaryColor !== undefined ? { primaryColor: data.primaryColor } : {}),
      },
    });

    return this.mapProfile(updated);
  }

  async searchUsers(currentUserId: string, query: string): Promise<any[]> {
    if (!query || query.trim().length === 0) {
      return [];
    }

    const trimmed = query.trim();
    const sanitized = trimmed.toLowerCase();
    const isUuid = UUID_PATTERN.test(trimmed);
    const digitsOnly = trimmed.replace(/[^0-9]/g, '');
    const isPhoneQuery = digitsOnly.length >= 4 || (trimmed.startsWith('+') && digitsOnly.length >= 2);
    const compactPhone = trimmed.replace(/[\s()-]/g, '');

    const orConditions: any[] = [
      {
        profile: {
          OR: [
            { username: { contains: sanitized, mode: 'insensitive' } },
            { displayName: { contains: sanitized, mode: 'insensitive' } },
          ],
        },
      },
    ];

    if (isUuid) {
      orConditions.push({ id: trimmed });
    }

    if (isPhoneQuery) {
      orConditions.push({ phoneNumber: { contains: digitsOnly } });
      if (compactPhone && compactPhone !== digitsOnly) {
        orConditions.push({ phoneNumber: { contains: compactPhone } });
      }
    }

    // Find users by username, display name, userId (UUID), or phone number, excluding self and blocked
    const users = await prisma.user.findMany({
      where: {
        id: { not: currentUserId },
        AND: [
          { OR: orConditions },
          // Exclude users who blocked me or I blocked
          {
            blockedByMe: { none: { blockedId: currentUserId } },
            blockedMe: { none: { blockerId: currentUserId } },
          },
        ],
      },
      include: {
        profile: true,
        friendships: {
          where: { friendId: currentUserId },
        },
        recvFriendRequests: {
          where: { senderId: currentUserId, status: 'PENDING' },
        },
        sentFriendRequests: {
          where: { recipientId: currentUserId, status: 'PENDING' },
        },
      },
      take: 25,
    });

    // Enforce phoneNumberPrivacy for discovery & profile phone visibility
    const results: any[] = [];
    for (const u of users) {
      const isFriend = u.friendships.length > 0;
      const canSeePhone = canViewerSeePhoneNumber(u.profile?.phoneNumberPrivacy, isFriend);

      const matchedByNameOrId =
        (isUuid && u.id.toLowerCase() === sanitized) ||
        Boolean(u.profile?.username?.toLowerCase().includes(sanitized)) ||
        Boolean(u.profile?.displayName?.toLowerCase().includes(sanitized));

      const matchedByPhone =
        isPhoneQuery &&
        (u.phoneNumber.includes(digitsOnly) ||
          (Boolean(compactPhone) && u.phoneNumber.includes(compactPhone)));

      // If only matched via phone number and viewer is not allowed by phoneNumberPrivacy, do not expose
      if (matchedByPhone && !matchedByNameOrId && !canSeePhone) {
        continue;
      }

      let relationshipStatus: 'NONE' | 'FRIENDS' | 'REQUEST_SENT' | 'REQUEST_RECEIVED' = 'NONE';
      let friendRequestId: string | null = null;
      if (isFriend) {
        relationshipStatus = 'FRIENDS';
      } else if (u.recvFriendRequests.length > 0) {
        relationshipStatus = 'REQUEST_SENT';
        friendRequestId = u.recvFriendRequests[0].id;
      } else if (u.sentFriendRequests.length > 0) {
        relationshipStatus = 'REQUEST_RECEIVED';
        friendRequestId = u.sentFriendRequests[0].id;
      }

      results.push({
        id: u.id,
        phoneNumber: canSeePhone ? u.phoneNumber : null,
        createdAt: u.createdAt.toISOString(),
        relationshipStatus,
        friendRequestId,
        profile: u.profile
          ? {
              displayName: u.profile.displayName,
              username: u.profile.username,
              bio: u.profile.bio,
              avatarUrl: u.profile.avatarUrl,
              isOnline: u.profile.isOnlineVisible ? u.profile.isOnline : false,
              phoneNumberPrivacy: ((u.profile.phoneNumberPrivacy as any) || 'FRIENDS_ONLY'),
            }
          : null,
      });
    }

    return results;
  }

  async getUserProfile(viewerId: string, targetUserId: string) {
    const [target, friendship, blockByMe, blockByTarget] = await Promise.all([
      prisma.user.findUnique({
        where: { id: targetUserId },
        include: { profile: true },
      }),
      prisma.friendship.findFirst({
        where: { userId: viewerId, friendId: targetUserId },
        select: { id: true },
      }),
      prisma.blockedUser.findUnique({
        where: { blockerId_blockedId: { blockerId: viewerId, blockedId: targetUserId } },
        select: { id: true },
      }),
      prisma.blockedUser.findUnique({
        where: { blockerId_blockedId: { blockerId: targetUserId, blockedId: viewerId } },
        select: { id: true },
      }),
    ]);

    if (!target) {
      const err: any = new Error('User not found');
      err.statusCode = 404;
      throw err;
    }

    const isSelf = viewerId === targetUserId;
    const isFriend = Boolean(friendship);
    const canSeePhone = isSelf || canViewerSeePhoneNumber(target.profile?.phoneNumberPrivacy, isFriend);

    const lastSeenPrivacy = target.profile?.lastSeenPrivacy || 'EVERYONE';
    const canSeeLastSeen =
      isSelf ||
      lastSeenPrivacy === 'EVERYONE' ||
      (lastSeenPrivacy === 'FRIENDS_ONLY' && isFriend);
    const canSeeOnline = isSelf || (target.profile?.isOnlineVisible ?? true);

    return {
      id: target.id,
      phoneNumber: canSeePhone ? target.phoneNumber : null,
      isFriend,
      isBlockedByMe: Boolean(blockByMe),
      hasBlockedMe: Boolean(blockByTarget),
      profile: target.profile
        ? {
            displayName: target.profile.displayName,
            username: target.profile.username,
            bio: target.profile.bio,
            avatarUrl: target.profile.avatarUrl,
            isOnline: canSeeOnline ? target.profile.isOnline : false,
            lastSeenAt: canSeeLastSeen ? target.profile.lastSeenAt?.toISOString() || null : null,
            isOnlineVisible: target.profile.isOnlineVisible,
            lastSeenPrivacy: target.profile.lastSeenPrivacy as any,
            phoneNumberPrivacy: ((target.profile.phoneNumberPrivacy as any) || 'FRIENDS_ONLY'),
            readReceiptsEnabled: target.profile.readReceiptsEnabled,
          }
        : null,
    };
  }

  async registerPushToken(
    userId: string,
    token: string,
    platform: string,
    meta?: { deviceId?: string | null; deviceName?: string | null; notificationProvider?: string }
  ): Promise<void> {
    const { notificationsService } = await import('../notifications/notifications.service.js');
    await notificationsService.registerPushToken(userId, {
      token,
      platform,
      deviceId: meta?.deviceId,
      deviceName: meta?.deviceName,
      notificationProvider: meta?.notificationProvider,
    });
  }
}

export const usersService = new UsersService();


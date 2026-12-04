import { prisma } from '../../database/prisma.js';
import {
  DEFAULT_PRIMARY_COLOR,
  DEFAULT_THEME_MODE,
  PrimaryColorId,
  SubscriptionStatus,
  ThemeMode,
  User,
  UserProfile,
} from '@messenger/shared';

export class UsersService {
  private mapProfile(profile: any): UserProfile {
    return {
      ...profile,
      lastSeenAt: profile.lastSeenAt?.toISOString() || null,
      lastSeenPrivacy: profile.lastSeenPrivacy as any,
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
      profile: user.profile ? this.mapProfile(user.profile) : null,
    };
  }

  async updateProfile(userId: string, data: Partial<UserProfile>): Promise<UserProfile> {
    // If updating username, ensure uniqueness
    if (data.username) {
      const existing = await prisma.userProfile.findFirst({
        where: {
          username: data.username,
          NOT: { userId },
        },
      });
      if (existing) {
        throw new Error('Username is already taken');
      }
    }

    const updated = await prisma.userProfile.upsert({
      where: { userId },
      create: {
        userId,
        displayName: data.displayName || 'User',
        username: data.username || `user_${Date.now()}`,
        bio: data.bio,
        avatarUrl: data.avatarUrl,
        isOnlineVisible: data.isOnlineVisible ?? true,
        lastSeenPrivacy: data.lastSeenPrivacy ?? 'EVERYONE',
        readReceiptsEnabled: data.readReceiptsEnabled ?? true,
        themeMode: data.themeMode ?? DEFAULT_THEME_MODE,
        primaryColor: data.primaryColor ?? DEFAULT_PRIMARY_COLOR,
      },
      update: {
        displayName: data.displayName,
        username: data.username,
        bio: data.bio,
        avatarUrl: data.avatarUrl,
        isOnlineVisible: data.isOnlineVisible,
        lastSeenPrivacy: data.lastSeenPrivacy,
        readReceiptsEnabled: data.readReceiptsEnabled,
        themeMode: data.themeMode,
        primaryColor: data.primaryColor,
      },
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

    const sanitized = query.trim().toLowerCase();

    // Find users by username or display name, excluding self and blocked
    const users = await prisma.user.findMany({
      where: {
        id: { not: currentUserId },
        AND: [
          {
            profile: {
              OR: [
                { username: { contains: sanitized, mode: 'insensitive' } },
                { displayName: { contains: sanitized, mode: 'insensitive' } },
              ],
            },
          },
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
      take: 20,
    });

    // Strip private phone numbers and return friendship status
    return users.map((u) => {
      let relationshipStatus: 'NONE' | 'FRIENDS' | 'REQUEST_SENT' | 'REQUEST_RECEIVED' = 'NONE';
      if (u.friendships.length > 0) {
        relationshipStatus = 'FRIENDS';
      } else if (u.recvFriendRequests.length > 0) {
        relationshipStatus = 'REQUEST_SENT';
      } else if (u.sentFriendRequests.length > 0) {
        relationshipStatus = 'REQUEST_RECEIVED';
      }

      return {
        id: u.id,
        createdAt: u.createdAt.toISOString(),
        relationshipStatus,
        profile: u.profile
          ? {
              displayName: u.profile.displayName,
              username: u.profile.username,
              bio: u.profile.bio,
              avatarUrl: u.profile.avatarUrl,
              isOnline: u.profile.isOnlineVisible ? u.profile.isOnline : false,
            }
          : null,
      };
    });
  }

  async registerPushToken(userId: string, token: string, platform: string): Promise<void> {
    await prisma.pushToken.upsert({
      where: { token },
      create: { userId, token, platform },
      update: { userId, platform },
    });
  }
}

export const usersService = new UsersService();


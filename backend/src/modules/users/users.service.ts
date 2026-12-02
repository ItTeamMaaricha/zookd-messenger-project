import { prisma } from '../../database/prisma.js';
import { User, UserProfile } from '@messenger/shared';

export class UsersService {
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

    return {
      id: user.id,
      phoneNumber: user.phoneNumber,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
      friendCount: user._count.friendships,
      profile: user.profile
        ? {
            ...user.profile,
            lastSeenAt: user.profile.lastSeenAt?.toISOString() || null,
            lastSeenPrivacy: user.profile.lastSeenPrivacy as any,
          }
        : null,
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
      },
      update: {
        displayName: data.displayName,
        username: data.username,
        bio: data.bio,
        avatarUrl: data.avatarUrl,
        isOnlineVisible: data.isOnlineVisible,
        lastSeenPrivacy: data.lastSeenPrivacy,
        readReceiptsEnabled: data.readReceiptsEnabled,
      },
    });

    return {
      ...updated,
      lastSeenAt: updated.lastSeenAt?.toISOString() || null,
      lastSeenPrivacy: updated.lastSeenPrivacy as any,
    };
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


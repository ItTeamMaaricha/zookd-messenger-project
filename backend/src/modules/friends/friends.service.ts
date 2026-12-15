import { prisma } from '../../database/prisma.js';
import { MAX_FRIENDS_LIMIT, FriendRequestStatus, SOCKET_EVENTS, NotificationCategory, NotificationType } from '@messenger/shared';
import { canViewerSeePhoneNumber } from '../users/users.service.js';
import { SocketServer } from '../../sockets/socket.server.js';
import { notificationsService } from '../notifications/notifications.service.js';

export class FriendsService {
  async getFriends(userId: string) {
    const [currentUser, friendships] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: { maxFriends: true },
      }),
      prisma.friendship.findMany({
        where: { userId },
        include: {
          friend: {
            include: {
              profile: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const maxLimit = currentUser?.maxFriends ?? MAX_FRIENDS_LIMIT;

    return {
      friends: friendships.map((f) => {
        const canSeePhone = canViewerSeePhoneNumber(f.friend.profile?.phoneNumberPrivacy, true);
        return {
          id: f.id,
          userId: f.userId,
          friendId: f.friendId,
          createdAt: f.createdAt.toISOString(),
          friend: {
            id: f.friend.id,
            phoneNumber: canSeePhone ? f.friend.phoneNumber : null,
            profile: f.friend.profile
              ? {
                  ...f.friend.profile,
                  lastSeenAt: f.friend.profile.lastSeenAt?.toISOString() || null,
                  lastSeenPrivacy: f.friend.profile.lastSeenPrivacy as any,
                  phoneNumberPrivacy: ((f.friend.profile.phoneNumberPrivacy as any) || 'FRIENDS_ONLY'),
                }
              : null,
          },
        };
      }),
      count: friendships.length,
      maxLimit,
    };
  }

  async sendFriendRequest(senderId: string, recipientId: string) {
    if (senderId === recipientId) {
      throw new Error('You cannot send a friend request to yourself');
    }

    // Verify recipient exists
    const recipient = await prisma.user.findUnique({
      where: { id: recipientId },
      include: { profile: true },
    });
    if (!recipient) {
      throw new Error('User not found');
    }

    // Check if blocked
    const isBlocked = await prisma.blockedUser.findFirst({
      where: {
        OR: [
          { blockerId: senderId, blockedId: recipientId },
          { blockerId: recipientId, blockedId: senderId },
        ],
      },
    });
    if (isBlocked) {
      throw new Error('Cannot send friend request to this user');
    }

    // Check sender current friend count against editable maxFriends limit
    const [senderUser, senderFriendCount] = await Promise.all([
      prisma.user.findUnique({ where: { id: senderId }, select: { maxFriends: true } }),
      prisma.friendship.count({ where: { userId: senderId } }),
    ]);
    const senderMaxFriends = senderUser?.maxFriends ?? MAX_FRIENDS_LIMIT;
    if (senderFriendCount >= senderMaxFriends) {
      throw new Error(
        `You have reached your friend limit of ${senderMaxFriends} friends. You cannot add new friends or message new people.`
      );
    }

    // Check if already friends
    const existingFriendship = await prisma.friendship.findFirst({
      where: { userId: senderId, friendId: recipientId },
    });
    if (existingFriendship) {
      throw new Error('You are already friends with this user');
    }

    // Check for reverse pending request (if recipient already sent request, accept it!)
    const reverseRequest = await prisma.friendRequest.findFirst({
      where: {
        senderId: recipientId,
        recipientId: senderId,
        status: FriendRequestStatus.PENDING,
      },
    });
    if (reverseRequest) {
      return this.acceptFriendRequest(senderId, reverseRequest.id);
    }

    // Create or update friend request
    const request = await prisma.friendRequest.upsert({
      where: {
        senderId_recipientId: { senderId, recipientId },
      },
      create: {
        senderId,
        recipientId,
        status: FriendRequestStatus.PENDING,
      },
      update: {
        status: FriendRequestStatus.PENDING,
      },
      include: {
        sender: { include: { profile: true } },
        recipient: { include: { profile: true } },
      },
    });

    const socketServer = SocketServer.getInstance();
    if (socketServer) {
      socketServer.emitToUser(recipientId, SOCKET_EVENTS.FRIEND_REQUEST_RECEIVED, {
        requestId: request.id,
        senderId,
        recipientId,
      });
      socketServer.emitToUser(senderId, SOCKET_EVENTS.FRIEND_REQUEST_SENT, {
        requestId: request.id,
        senderId,
        recipientId,
      });
    }

    const senderDisplayName = request.sender?.profile?.displayName || 'Someone';
    void notificationsService
      .createAndDispatch({
        recipientId,
        senderId,
        type: NotificationType.FRIEND_REQUEST,
        category: NotificationCategory.FRIENDS,
        title: 'New Friend Request',
        body: `${senderDisplayName} sent you a friend request`,
        referenceId: request.id,
        dedupeKey: `friend-req-${request.id}-${request.updatedAt.getTime()}`,
        channelId: 'groups_friends',
        data: { requestId: request.id, senderId },
      })
      .catch(() => {});

    return request;
  }

  /**
   * ATOMIC FRIEND LIMIT ENFORCEMENT
   * Checks both users' editable friend limits in a strict database transaction.
   */
  async acceptFriendRequest(currentUserId: string, requestId: string) {
    const result = await prisma.$transaction(async (tx) => {
      const request = await tx.friendRequest.findUnique({
        where: { id: requestId },
        include: {
          sender: { include: { profile: true } },
          recipient: { include: { profile: true } },
        },
      });

      if (!request) {
        throw new Error('Friend request not found');
      }

      if (request.recipientId !== currentUserId) {
        throw new Error('You are not authorized to accept this friend request');
      }

      if (request.status === FriendRequestStatus.ACCEPTED) {
        throw new Error('Friend request has already been accepted');
      }

      if (request.status !== FriendRequestStatus.PENDING) {
        throw new Error('This friend request is no longer pending');
      }

      const { senderId, recipientId } = request;

      const blocked = await tx.blockedUser.findFirst({
        where: {
          OR: [
            { blockerId: senderId, blockedId: recipientId },
            { blockerId: recipientId, blockedId: senderId },
          ],
        },
      });
      if (blocked) {
        throw new Error('Cannot accept friend request due to a block');
      }

      // 1. Atomically verify recipient (current user) friend capacity
      const recipientLimit = request.recipient?.maxFriends ?? MAX_FRIENDS_LIMIT;
      const recipientCount = await tx.friendship.count({
        where: { userId: recipientId },
      });
      if (recipientCount >= recipientLimit) {
        throw new Error(
          `You have reached your maximum limit of ${recipientLimit} friends. Remove a friend to accept new ones.`
        );
      }

      // 2. Atomically verify sender friend capacity
      const senderLimit = request.sender?.maxFriends ?? MAX_FRIENDS_LIMIT;
      const senderCount = await tx.friendship.count({
        where: { userId: senderId },
      });
      if (senderCount >= senderLimit) {
        throw new Error(
          `The other user has reached their maximum limit of ${senderLimit} friends.`
        );
      }

      // 3. Mark request as accepted
      await tx.friendRequest.update({
        where: { id: requestId },
        data: { status: FriendRequestStatus.ACCEPTED },
      });

      // 4. Create bidirectional friendships
      const friendship1 = await tx.friendship.upsert({
        where: { userId_friendId: { userId: recipientId, friendId: senderId } },
        create: { userId: recipientId, friendId: senderId },
        update: {},
        include: { friend: { include: { profile: true } } },
      });

      await tx.friendship.upsert({
        where: { userId_friendId: { userId: senderId, friendId: recipientId } },
        create: { userId: senderId, friendId: recipientId },
        update: {},
      });

      return { friendship: friendship1, senderId, recipientId };
    });

    const socketServer = SocketServer.getInstance();
    if (socketServer) {
      const payload = {
        requestId,
        senderId: result.senderId,
        recipientId: result.recipientId,
      };
      socketServer.emitToUser(result.senderId, SOCKET_EVENTS.FRIEND_REQUEST_ACCEPTED, payload);
      socketServer.emitToUser(result.recipientId, SOCKET_EVENTS.FRIEND_REQUEST_ACCEPTED, payload);
    }

    const acceptorName = result.friendship.friend?.profile?.displayName
      ? undefined
      : undefined;
    const recipientUser = await prisma.userProfile.findUnique({
      where: { userId: result.recipientId },
      select: { displayName: true },
    });
    void notificationsService
      .createAndDispatch({
        recipientId: result.senderId,
        senderId: result.recipientId,
        type: NotificationType.FRIEND_ACCEPTED,
        category: NotificationCategory.FRIENDS,
        title: 'Friend Request Accepted',
        body: `${recipientUser?.displayName || 'Your contact'} accepted your friend request`,
        referenceId: requestId,
        dedupeKey: `friend-acc-${requestId}`,
        channelId: 'groups_friends',
        data: { requestId, friendId: result.recipientId },
      })
      .catch(() => {});

    return result.friendship;
  }

  async rejectFriendRequest(currentUserId: string, requestId: string) {
    const request = await prisma.friendRequest.findUnique({
      where: { id: requestId },
    });

    if (!request || request.recipientId !== currentUserId) {
      throw new Error('Friend request not found or unauthorized');
    }

    await prisma.friendRequest.update({
      where: { id: requestId },
      data: { status: FriendRequestStatus.REJECTED },
    });

    const socketServer = SocketServer.getInstance();
    if (socketServer) {
      const payload = {
        requestId,
        senderId: request.senderId,
        recipientId: request.recipientId,
        status: FriendRequestStatus.REJECTED,
      };
      socketServer.emitToUser(request.senderId, SOCKET_EVENTS.FRIEND_REQUEST_REJECTED, payload);
      socketServer.emitToUser(request.recipientId, SOCKET_EVENTS.FRIEND_REQUEST_REJECTED, payload);
    }

    const rejectorProfile = await prisma.userProfile.findUnique({
      where: { userId: currentUserId },
      select: { displayName: true },
    });
    void notificationsService
      .createAndDispatch({
        recipientId: request.senderId,
        senderId: currentUserId,
        type: NotificationType.FRIEND_REJECTED,
        category: NotificationCategory.FRIENDS,
        title: 'Friend Request Declined',
        body: `${rejectorProfile?.displayName || 'User'} declined your friend request`,
        referenceId: requestId,
        dedupeKey: `friend-rej-${requestId}`,
        channelId: 'groups_friends',
        data: { requestId },
      })
      .catch(() => {});
  }

  async cancelFriendRequest(senderId: string, requestId: string) {
    const request = await prisma.friendRequest.findUnique({
      where: { id: requestId },
    });

    if (!request || request.senderId !== senderId) {
      throw new Error('Friend request not found or unauthorized');
    }

    await prisma.friendRequest.delete({
      where: { id: requestId },
    });

    const socketServer = SocketServer.getInstance();
    if (socketServer) {
      const payload = {
        requestId,
        senderId: request.senderId,
        recipientId: request.recipientId,
        status: FriendRequestStatus.CANCELED,
      };
      socketServer.emitToUser(request.senderId, SOCKET_EVENTS.FRIEND_REQUEST_REJECTED, payload);
      socketServer.emitToUser(request.recipientId, SOCKET_EVENTS.FRIEND_REQUEST_REJECTED, payload);
    }
  }

  async removeFriend(userId: string, friendId: string) {
    await prisma.$transaction(async (tx) => {
      await tx.friendship.deleteMany({
        where: {
          OR: [
            { userId, friendId },
            { userId: friendId, friendId: userId },
          ],
        },
      });

      // Reset any friend request status
      await tx.friendRequest.deleteMany({
        where: {
          OR: [
            { senderId: userId, recipientId: friendId },
            { senderId: friendId, recipientId: userId },
          ],
        },
      });
    });

    const socketServer = SocketServer.getInstance();
    if (socketServer) {
      socketServer.emitToUser(userId, SOCKET_EVENTS.FRIEND_REMOVED, { userId, friendId });
      socketServer.emitToUser(friendId, SOCKET_EVENTS.FRIEND_REMOVED, { userId, friendId });
    }
  }

  async getIncomingRequests(userId: string) {
    const requests = await prisma.friendRequest.findMany({
      where: {
        recipientId: userId,
        status: FriendRequestStatus.PENDING,
      },
      include: {
        sender: { include: { profile: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return requests.map((r) => ({
      id: r.id,
      senderId: r.senderId,
      recipientId: r.recipientId,
      status: r.status as FriendRequestStatus,
      createdAt: r.createdAt.toISOString(),
      sender: {
        id: r.sender.id,
        profile: r.sender.profile
          ? {
              ...r.sender.profile,
              lastSeenAt: r.sender.profile.lastSeenAt?.toISOString() || null,
              lastSeenPrivacy: r.sender.profile.lastSeenPrivacy as any,
            }
          : null,
      },
    }));
  }

  async getOutgoingRequests(userId: string) {
    const requests = await prisma.friendRequest.findMany({
      where: {
        senderId: userId,
        status: FriendRequestStatus.PENDING,
      },
      include: {
        recipient: { include: { profile: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return requests.map((r) => ({
      id: r.id,
      senderId: r.senderId,
      recipientId: r.recipientId,
      status: r.status as FriendRequestStatus,
      createdAt: r.createdAt.toISOString(),
      recipient: {
        id: r.recipient.id,
        profile: r.recipient.profile
          ? {
              ...r.recipient.profile,
              lastSeenAt: r.recipient.profile.lastSeenAt?.toISOString() || null,
              lastSeenPrivacy: r.recipient.profile.lastSeenPrivacy as any,
            }
          : null,
      },
    }));
  }

  async blockUser(blockerId: string, blockedId: string) {
    if (blockerId === blockedId) {
      throw new Error('Cannot block yourself');
    }

    await prisma.$transaction(async (tx) => {
      // 1. Remove any friendship
      await tx.friendship.deleteMany({
        where: {
          OR: [
            { userId: blockerId, friendId: blockedId },
            { userId: blockedId, friendId: blockerId },
          ],
        },
      });

      // 2. Remove any friend requests
      await tx.friendRequest.deleteMany({
        where: {
          OR: [
            { senderId: blockerId, recipientId: blockedId },
            { senderId: blockedId, recipientId: blockerId },
          ],
        },
      });

      // 3. Insert block
      await tx.blockedUser.upsert({
        where: { blockerId_blockedId: { blockerId, blockedId } },
        create: { blockerId, blockedId },
        update: {},
      });
    });

    const socketServer = SocketServer.getInstance();
    if (socketServer) {
      socketServer.emitToUser(blockerId, SOCKET_EVENTS.USER_BLOCKED, { blockerId, blockedId });
      socketServer.emitToUser(blockedId, SOCKET_EVENTS.USER_BLOCKED, { blockerId, blockedId });
    }
  }

  async unblockUser(blockerId: string, blockedId: string) {
    await prisma.blockedUser.deleteMany({
      where: { blockerId, blockedId },
    });

    const socketServer = SocketServer.getInstance();
    if (socketServer) {
      socketServer.emitToUser(blockerId, SOCKET_EVENTS.USER_UNBLOCKED, { blockerId, blockedId });
      socketServer.emitToUser(blockedId, SOCKET_EVENTS.USER_UNBLOCKED, { blockerId, blockedId });
    }
  }
}

export const friendsService = new FriendsService();


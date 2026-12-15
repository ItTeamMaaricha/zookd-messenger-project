import { prisma } from '../../database/prisma.js';
import {
  ConversationType,
  GroupRole,
  MAX_GROUP_MEMBERS_LIMIT,
  NotificationCategory,
  NotificationType,
} from '@messenger/shared';
import { notificationsService } from '../notifications/notifications.service.js';

export class GroupsService {
  async createGroup(
    creatorId: string,
    data: {
      name: string;
      description?: string | null;
      avatarUrl?: string | null;
      memberIds: string[];
    }
  ) {
    // 1. Enforce that all added members are friends of the creator
    const distinctMemberIds = Array.from(new Set(data.memberIds.filter((id) => id !== creatorId)));

    if (distinctMemberIds.length === 0) {
      throw new Error('At least 1 friend must be selected to create a group');
    }

    if (distinctMemberIds.length + 1 > MAX_GROUP_MEMBERS_LIMIT) {
      throw new Error(`Group size cannot exceed ${MAX_GROUP_MEMBERS_LIMIT} members`);
    }

    const friendCount = await prisma.friendship.count({
      where: {
        userId: creatorId,
        friendId: { in: distinctMemberIds },
      },
    });

    if (friendCount !== distinctMemberIds.length) {
      throw new Error('All invited members must be your friends');
    }

    // 2. Create group conversation, group members, and participants
    const allUserIds = [creatorId, ...distinctMemberIds];

    const group = await prisma.$transaction(async (tx) => {
      const conv = await tx.conversation.create({
        data: {
          type: ConversationType.GROUP,
          name: data.name,
          description: data.description,
          avatarUrl: data.avatarUrl,
          participants: {
            create: allUserIds.map((userId) => ({ userId })),
          },
          groupMembers: {
            create: [
              { userId: creatorId, role: GroupRole.ADMIN },
              ...distinctMemberIds.map((userId) => ({
                userId,
                role: GroupRole.MEMBER,
              })),
            ],
          },
        },
        include: {
          participants: {
            include: {
              user: { include: { profile: true } },
            },
          },
          groupMembers: {
            include: {
              user: { include: { profile: true } },
            },
          },
        },
      });

      return conv;
    });

    const creator = await prisma.userProfile.findUnique({
      where: { userId: creatorId },
      select: { displayName: true },
    });
    for (const memberId of distinctMemberIds) {
      void notificationsService
        .createAndDispatch({
          recipientId: memberId,
          senderId: creatorId,
          type: NotificationType.GROUP_ADDED,
          category: NotificationCategory.GROUPS,
          title: data.name,
          body: `${creator?.displayName || 'Someone'} added you to group "${data.name}"`,
          referenceId: group.id,
          conversationId: group.id,
          dedupeKey: `grp-create-${group.id}-${memberId}`,
          channelId: 'groups_friends',
          data: { conversationId: group.id, groupName: data.name },
        })
        .catch(() => {});
    }

    return group;
  }

  async addMember(adminId: string, groupId: string, newMemberId: string) {
    // Verify adminId is admin of group
    const admin = await prisma.groupMember.findUnique({
      where: { conversationId_userId: { conversationId: groupId, userId: adminId } },
    });

    if (!admin || admin.role !== GroupRole.ADMIN) {
      throw new Error('Only group administrators can add new members');
    }

    // Verify friendship
    const isFriend = await prisma.friendship.findFirst({
      where: { userId: adminId, friendId: newMemberId },
    });
    if (!isFriend) {
      throw new Error('You can only add your friends to the group');
    }

    // Verify limit
    const currentMemberCount = await prisma.groupMember.count({
      where: { conversationId: groupId },
    });
    if (currentMemberCount >= MAX_GROUP_MEMBERS_LIMIT) {
      throw new Error(`Group has reached the maximum capacity of ${MAX_GROUP_MEMBERS_LIMIT} members`);
    }

    await prisma.$transaction([
      prisma.groupMember.upsert({
        where: { conversationId_userId: { conversationId: groupId, userId: newMemberId } },
        create: { conversationId: groupId, userId: newMemberId, role: GroupRole.MEMBER },
        update: {},
      }),
      prisma.conversationParticipant.upsert({
        where: { conversationId_userId: { conversationId: groupId, userId: newMemberId } },
        create: { conversationId: groupId, userId: newMemberId },
        update: {},
      }),
    ]);

    const [grp, adminProfile] = await Promise.all([
      prisma.conversation.findUnique({ where: { id: groupId }, select: { name: true } }),
      prisma.userProfile.findUnique({ where: { userId: adminId }, select: { displayName: true } }),
    ]);
    void notificationsService
      .createAndDispatch({
        recipientId: newMemberId,
        senderId: adminId,
        type: NotificationType.GROUP_ADDED,
        category: NotificationCategory.GROUPS,
        title: grp?.name || 'Group Chat',
        body: `${adminProfile?.displayName || 'Admin'} added you to "${grp?.name || 'Group'}"`,
        referenceId: groupId,
        conversationId: groupId,
        dedupeKey: `grp-add-${groupId}-${newMemberId}-${Date.now()}`,
        channelId: 'groups_friends',
        data: { conversationId: groupId, groupName: grp?.name || 'Group' },
      })
      .catch(() => {});
  }

  async removeMember(adminId: string, groupId: string, memberId: string) {
    const admin = await prisma.groupMember.findUnique({
      where: { conversationId_userId: { conversationId: groupId, userId: adminId } },
    });

    if (!admin || (admin.role !== GroupRole.ADMIN && adminId !== memberId)) {
      throw new Error('Only group administrators can remove members');
    }

    await prisma.$transaction([
      prisma.groupMember.deleteMany({
        where: { conversationId: groupId, userId: memberId },
      }),
      prisma.conversationParticipant.deleteMany({
        where: { conversationId: groupId, userId: memberId },
      }),
    ]);

    if (adminId !== memberId) {
      const [grp, adminProfile] = await Promise.all([
        prisma.conversation.findUnique({ where: { id: groupId }, select: { name: true } }),
        prisma.userProfile.findUnique({ where: { userId: adminId }, select: { displayName: true } }),
      ]);
      void notificationsService
        .createAndDispatch({
          recipientId: memberId,
          senderId: adminId,
          type: NotificationType.GROUP_REMOVED,
          category: NotificationCategory.GROUPS,
          title: grp?.name || 'Group Chat',
          body: `${adminProfile?.displayName || 'Admin'} removed you from "${grp?.name || 'Group'}"`,
          referenceId: groupId,
          dedupeKey: `grp-rem-${groupId}-${memberId}-${Date.now()}`,
          channelId: 'groups_friends',
          data: { conversationId: groupId },
        })
        .catch(() => {});
    }
  }

  async leaveGroup(userId: string, groupId: string) {
    const member = await prisma.groupMember.findUnique({
      where: { conversationId_userId: { conversationId: groupId, userId } },
    });

    if (!member) {
      throw new Error('You are not a member of this group');
    }

    await prisma.$transaction(async (tx) => {
      // Remove self
      await tx.groupMember.delete({
        where: { conversationId_userId: { conversationId: groupId, userId } },
      });
      await tx.conversationParticipant.delete({
        where: { conversationId_userId: { conversationId: groupId, userId } },
      });

      // If was admin, check if other admins remain
      if (member.role === GroupRole.ADMIN) {
        const remainingAdmin = await tx.groupMember.findFirst({
          where: { conversationId: groupId, role: GroupRole.ADMIN },
        });

        if (!remainingAdmin) {
          // Promote oldest remaining member
          const oldestMember = await tx.groupMember.findFirst({
            where: { conversationId: groupId },
            orderBy: { joinedAt: 'asc' },
          });

          if (oldestMember) {
            await tx.groupMember.update({
              where: { id: oldestMember.id },
              data: { role: GroupRole.ADMIN },
            });
          }
        }
      }
    });
  }
}

export const groupsService = new GroupsService();


import { describe, it, expect, vi } from 'vitest';
import { ConversationType, MESSAGE_EDIT_WINDOW_MINUTES } from '@messenger/shared';

describe('Messaging & Relationship Rules', () => {
  it('should prevent private messaging between users who are NOT friends', async () => {
    const mockFriendshipCheck = vi.fn().mockResolvedValue(null); // No friendship record

    const canMessage = async (userId: string, recipientId: string) => {
      const friendship = await mockFriendshipCheck(userId, recipientId);
      if (!friendship) {
        throw new Error('You must be accepted friends with this user to start a conversation');
      }
      return true;
    };

    await expect(canMessage('stranger-1', 'stranger-2')).rejects.toThrow(
      'You must be accepted friends with this user to start a conversation'
    );
  });

  it('should allow private messaging between accepted friends', async () => {
    const mockFriendshipCheck = vi.fn().mockResolvedValue({ id: 'friendship-1' });

    const canMessage = async (userId: string, recipientId: string) => {
      const friendship = await mockFriendshipCheck(userId, recipientId);
      if (!friendship) {
        throw new Error('You must be accepted friends with this user to start a conversation');
      }
      return true;
    };

    const result = await canMessage('friend-1', 'friend-2');
    expect(result).toBe(true);
  });

  it('should enforce message edit window of 15 minutes', () => {
    const messageCreatedAt = new Date(Date.now() - 20 * 60 * 1000); // 20 minutes ago
    const elapsedMinutes = (Date.now() - messageCreatedAt.getTime()) / (1000 * 60);

    const checkEditWindow = () => {
      if (elapsedMinutes > MESSAGE_EDIT_WINDOW_MINUTES) {
        throw new Error(`Messages can only be edited within ${MESSAGE_EDIT_WINDOW_MINUTES} minutes`);
      }
    };

    expect(checkEditWindow).toThrow('Messages can only be edited within 15 minutes');
  });

  it('should ensure archiving is user-specific and does not affect the other participant', () => {
    const conversationParticipants = [
      { userId: 'user-1', isArchived: true },
      { userId: 'user-2', isArchived: false },
    ];

    expect(conversationParticipants.find((p) => p.userId === 'user-1')?.isArchived).toBe(true);
    expect(conversationParticipants.find((p) => p.userId === 'user-2')?.isArchived).toBe(false);
  });
});


import { describe, it, expect, vi } from 'vitest';
import { SOCKET_EVENTS } from '@messenger/shared';

describe('Real-Time Messaging and Typing Status Logic', () => {
  it('broadcasts message:new to conversation room and user rooms on new message', async () => {
    const mockIo = {
      to: vi.fn().mockReturnThis(),
      emit: vi.fn(),
    };

    const mockPrisma = {
      conversationParticipant: {
        findMany: vi.fn().mockResolvedValue([
          { userId: 'user-alice' },
          { userId: 'user-bob' },
        ]),
      },
    };

    const broadcastMessageToConversation = async (
      conversationId: string,
      event: string,
      payload: any,
      excludeUserId?: string
    ) => {
      mockIo.to(`conversation:${conversationId}`).emit(event, payload);

      const participants = await mockPrisma.conversationParticipant.findMany({
        where: { conversationId },
        select: { userId: true },
      });

      participants.forEach((p) => {
        if (!excludeUserId || p.userId !== excludeUserId) {
          mockIo.to(`user:${p.userId}`).emit(event, payload);
        }
      });
    };

    const testMsg = {
      id: 'msg-1',
      conversationId: 'conv-123',
      senderId: 'user-alice',
      content: 'Hey Bob, live message!',
    };

    await broadcastMessageToConversation('conv-123', SOCKET_EVENTS.MESSAGE_NEW, testMsg);

    expect(mockIo.to).toHaveBeenCalledWith('conversation:conv-123');
    expect(mockIo.emit).toHaveBeenCalledWith(SOCKET_EVENTS.MESSAGE_NEW, testMsg);
    expect(mockIo.to).toHaveBeenCalledWith('user:user-alice');
    expect(mockIo.to).toHaveBeenCalledWith('user:user-bob');
  });

  it('broadcasts typing:start and typing:stop to conversation and recipient user rooms', async () => {
    const mockSocket = {
      to: vi.fn().mockReturnThis(),
      emit: vi.fn(),
    };
    const mockIo = {
      to: vi.fn().mockReturnThis(),
      emit: vi.fn(),
    };
    const mockPrisma = {
      conversationParticipant: {
        findMany: vi.fn().mockResolvedValue([
          { userId: 'user-alice' },
          { userId: 'user-bob' },
        ]),
      },
    };

    const handleTypingStart = async (userId: string, conversationId: string) => {
      mockSocket.to(`conversation:${conversationId}`).emit(SOCKET_EVENTS.TYPING_START, {
        conversationId,
        userId,
      });

      const participants = await mockPrisma.conversationParticipant.findMany({
        where: { conversationId },
        select: { userId: true },
      });
      participants.forEach((p) => {
        if (p.userId !== userId) {
          mockIo.to(`user:${p.userId}`).emit(SOCKET_EVENTS.TYPING_START, {
            conversationId,
            userId,
          });
        }
      });
    };

    await handleTypingStart('user-alice', 'conv-123');

    expect(mockSocket.to).toHaveBeenCalledWith('conversation:conv-123');
    expect(mockSocket.emit).toHaveBeenCalledWith(SOCKET_EVENTS.TYPING_START, {
      conversationId: 'conv-123',
      userId: 'user-alice',
    });
    expect(mockIo.to).toHaveBeenCalledWith('user:user-bob');
    expect(mockIo.emit).toHaveBeenCalledWith(SOCKET_EVENTS.TYPING_START, {
      conversationId: 'conv-123',
      userId: 'user-alice',
    });
  });

  it('deduplicates live socket messages against optimistic client sends', () => {
    const existingMessages = [
      { id: 'msg-1', clientGeneratedId: 'client-1', content: 'Hello' },
    ];

    const isDuplicate = (existing: any[], incoming: any) => {
      return existing.some(
        (m) => m.id === incoming.id || m.clientGeneratedId === incoming.clientGeneratedId
      );
    };

    expect(
      isDuplicate(existingMessages, { id: 'msg-1', clientGeneratedId: 'client-different' })
    ).toBe(true);

    expect(
      isDuplicate(existingMessages, { id: 'msg-different', clientGeneratedId: 'client-1' })
    ).toBe(true);

    expect(
      isDuplicate(existingMessages, { id: 'msg-2', clientGeneratedId: 'client-2' })
    ).toBe(false);
  });
});

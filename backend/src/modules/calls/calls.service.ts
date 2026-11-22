import { prisma } from '../../database/prisma.js';
import { CallStatus } from '@messenger/shared';

export class CallsService {
  async initiateCall(callerId: string, recipientId: string, conversationId?: string) {
    if (callerId === recipientId) {
      throw new Error('Cannot start a call with yourself');
    }

    // Check blocking
    const isBlocked = await prisma.blockedUser.findFirst({
      where: {
        OR: [
          { blockerId: callerId, blockedId: recipientId },
          { blockerId: recipientId, blockedId: callerId },
        ],
      },
    });
    if (isBlocked) {
      throw new Error('Cannot call this user');
    }

    const call = await prisma.callRecord.create({
      data: {
        callerId,
        recipientId,
        conversationId,
        status: CallStatus.INITIATING,
      },
      include: {
        caller: { include: { profile: true } },
        recipient: { include: { profile: true } },
      },
    });

    return {
      id: call.id,
      callerId: call.callerId,
      recipientId: call.recipientId,
      conversationId: call.conversationId,
      status: call.status as CallStatus,
      createdAt: call.createdAt.toISOString(),
      caller: {
        id: call.caller.id,
        profile: call.caller.profile,
      },
      recipient: {
        id: call.recipient.id,
        profile: call.recipient.profile,
      },
    };
  }

  async updateCallState(userId: string, callId: string, status: string, durationSeconds?: number) {
    const call = await prisma.callRecord.findUnique({
      where: { id: callId },
    });

    if (!call || (call.callerId !== userId && call.recipientId !== userId)) {
      throw new Error('Call record not found or access denied');
    }

    const updated = await prisma.callRecord.update({
      where: { id: callId },
      data: {
        status,
        durationSeconds: durationSeconds ?? call.durationSeconds,
        ...(status === CallStatus.CONNECTED && !call.startedAt && { startedAt: new Date() }),
        ...(status === CallStatus.ENDED && { endedAt: new Date() }),
      },
      include: {
        caller: { include: { profile: true } },
        recipient: { include: { profile: true } },
      },
    });

    return {
      id: updated.id,
      callerId: updated.callerId,
      recipientId: updated.recipientId,
      conversationId: updated.conversationId,
      status: updated.status as CallStatus,
      startedAt: updated.startedAt?.toISOString() || null,
      endedAt: updated.endedAt?.toISOString() || null,
      durationSeconds: updated.durationSeconds,
      createdAt: updated.createdAt.toISOString(),
      caller: { id: updated.caller.id, profile: updated.caller.profile },
      recipient: { id: updated.recipient.id, profile: updated.recipient.profile },
    };
  }

  async getCallHistory(userId: string) {
    const calls = await prisma.callRecord.findMany({
      where: {
        OR: [{ callerId: userId }, { recipientId: userId }],
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        caller: { include: { profile: true } },
        recipient: { include: { profile: true } },
      },
    });

    return calls.map((c) => ({
      id: c.id,
      callerId: c.callerId,
      recipientId: c.recipientId,
      conversationId: c.conversationId,
      status: c.status as CallStatus,
      startedAt: c.startedAt?.toISOString() || null,
      endedAt: c.endedAt?.toISOString() || null,
      durationSeconds: c.durationSeconds,
      createdAt: c.createdAt.toISOString(),
      caller: { id: c.caller.id, profile: c.caller.profile },
      recipient: { id: c.recipient.id, profile: c.recipient.profile },
    }));
  }
}

export const callsService = new CallsService();


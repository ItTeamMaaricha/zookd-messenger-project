import { prisma } from '../../database/prisma.js';
import { RemotePreKeyBundle } from '@messenger/shared';
import { preKeysConsumedTotal } from '../../services/metrics.service.js';

export class DevicesService {
  async registerDevice(
    userId: string,
    data: {
      deviceId: string;
      deviceName: string;
      platform: string;
      registrationId: number;
      identityDhPublicKey: string;
      identitySigningPublicKey: string;
      signedPreKeyId: number;
      signedPreKeyPublic: string;
      signedPreKeySignature: string;
      oneTimePreKeys: { keyId: number; publicKey: string }[];
    }
  ) {
    return prisma.$transaction(async (tx) => {
      const device = await tx.userDevice.upsert({
        where: { userId_deviceId: { userId, deviceId: data.deviceId } },
        create: {
          userId,
          deviceId: data.deviceId,
          deviceName: data.deviceName,
          platform: data.platform,
          registrationId: data.registrationId,
          identityDhPublicKey: data.identityDhPublicKey,
          identitySigningPublicKey: data.identitySigningPublicKey,
          signedPreKeyId: data.signedPreKeyId,
          signedPreKeyPublic: data.signedPreKeyPublic,
          signedPreKeySignature: data.signedPreKeySignature,
          isRevoked: false,
          lastSeenAt: new Date(),
        },
        update: {
          deviceName: data.deviceName,
          platform: data.platform,
          registrationId: data.registrationId,
          identityDhPublicKey: data.identityDhPublicKey,
          identitySigningPublicKey: data.identitySigningPublicKey,
          signedPreKeyId: data.signedPreKeyId,
          signedPreKeyPublic: data.signedPreKeyPublic,
          signedPreKeySignature: data.signedPreKeySignature,
          isRevoked: false,
          lastSeenAt: new Date(),
        },
      });

      if (data.oneTimePreKeys.length > 0) {
        const currentCount = await tx.oneTimePreKey.count({
          where: { deviceId: device.id, isUsed: false },
        });
        if (currentCount === 0) {
          // Only seed missing keys if pool is empty; avoid deleting active unused OTKs
          await tx.oneTimePreKey.createMany({
            data: data.oneTimePreKeys.map((k) => ({
              deviceId: device.id,
              keyId: k.keyId,
              publicKey: k.publicKey,
            })),
            skipDuplicates: true,
          });
        }
      }

      const availablePreKeysCount = await tx.oneTimePreKey.count({
        where: { deviceId: device.id, isUsed: false },
      });

      return {
        ...device,
        lastSeenAt: device.lastSeenAt.toISOString(),
        createdAt: device.createdAt.toISOString(),
        availablePreKeysCount,
      };
    });
  }

  async replenishPreKeys(
    userId: string,
    deviceId: string,
    data: {
      signedPreKeyId?: number;
      signedPreKeyPublic?: string;
      signedPreKeySignature?: string;
      oneTimePreKeys: { keyId: number; publicKey: string }[];
    }
  ) {
    const device = await prisma.userDevice.findUnique({
      where: { userId_deviceId: { userId, deviceId } },
    });

    if (!device || device.isRevoked) {
      throw new Error('Active device not found');
    }

    return prisma.$transaction(async (tx) => {
      if (data.signedPreKeyId && data.signedPreKeyPublic && data.signedPreKeySignature) {
        await tx.userDevice.update({
          where: { id: device.id },
          data: {
            signedPreKeyId: data.signedPreKeyId,
            signedPreKeyPublic: data.signedPreKeyPublic,
            signedPreKeySignature: data.signedPreKeySignature,
            lastSeenAt: new Date(),
          },
        });
      }

      await tx.oneTimePreKey.createMany({
        data: data.oneTimePreKeys.map((k) => ({
          deviceId: device.id,
          keyId: k.keyId,
          publicKey: k.publicKey,
        })),
        skipDuplicates: true,
      });

      const availablePreKeysCount = await tx.oneTimePreKey.count({
        where: { deviceId: device.id, isUsed: false },
      });

      return { availablePreKeysCount };
    });
  }

  async getMyDevices(userId: string) {
    const devices = await prisma.userDevice.findMany({
      where: { userId },
      include: {
        _count: {
          select: {
            oneTimePreKeys: { where: { isUsed: false } },
          },
        },
      },
      orderBy: { lastSeenAt: 'desc' },
    });

    return devices.map((d) => ({
      id: d.id,
      userId: d.userId,
      deviceId: d.deviceId,
      deviceName: d.deviceName,
      platform: d.platform,
      registrationId: d.registrationId,
      identityDhPublicKey: d.identityDhPublicKey,
      identitySigningPublicKey: d.identitySigningPublicKey,
      signedPreKeyId: d.signedPreKeyId,
      signedPreKeyPublic: d.signedPreKeyPublic,
      signedPreKeySignature: d.signedPreKeySignature,
      availablePreKeysCount: d._count.oneTimePreKeys,
      isRevoked: d.isRevoked,
      lastSeenAt: d.lastSeenAt.toISOString(),
      createdAt: d.createdAt.toISOString(),
    }));
  }

  async revokeDevice(userId: string, deviceId: string) {
    const device = await prisma.userDevice.findUnique({
      where: { userId_deviceId: { userId, deviceId } },
    });
    if (!device) {
      throw new Error('Device not found');
    }
    await prisma.$transaction([
      prisma.userDevice.update({
        where: { id: device.id },
        data: { isRevoked: true },
      }),
      prisma.oneTimePreKey.deleteMany({
        where: { deviceId: device.id },
      }),
    ]);
  }

  /**
   * Fetches non-revoked prekey bundles for a target user's devices,
   * atomically consuming 1 one-time prekey per device when available.
   */
  async getUserPreKeyBundles(requesterId: string, targetUserId: string): Promise<RemotePreKeyBundle[]> {
    if (requesterId !== targetUserId) {
      // Allow if friends, sharing a group/private conversation, or having a pending friend request
      const isFriend = await prisma.friendship.findFirst({
        where: { userId: requesterId, friendId: targetUserId },
      });
      if (!isFriend) {
        const sharedConvOrRequest = await prisma.conversation.findFirst({
          where: {
            AND: [
              { participants: { some: { userId: requesterId } } },
              { participants: { some: { userId: targetUserId } } },
            ],
          },
        });
        if (!sharedConvOrRequest) {
          const pendingReq = await prisma.friendRequest.findFirst({
            where: {
              status: 'PENDING',
              OR: [
                { senderId: requesterId, recipientId: targetUserId },
                { senderId: targetUserId, recipientId: requesterId },
              ],
            },
          });
          if (!pendingReq) {
            throw new Error('You must be friends or share a group to fetch encryption keys for this user');
          }
        }
      }
    }

    return prisma.$transaction(async (tx) => {
      const devices = await tx.userDevice.findMany({
        where: { userId: targetUserId, isRevoked: false },
        orderBy: { lastSeenAt: 'desc' },
      });

      const bundles: RemotePreKeyBundle[] = [];

      for (const dev of devices) {
        const otk = await tx.oneTimePreKey.findFirst({
          where: { deviceId: dev.id, isUsed: false },
          orderBy: { keyId: 'asc' },
        });

        if (otk) {
          await tx.oneTimePreKey.update({
            where: { id: otk.id },
            data: { isUsed: true },
          });
          preKeysConsumedTotal.inc();
        }

        bundles.push({
          deviceId: dev.deviceId,
          userId: dev.userId,
          registrationId: dev.registrationId,
          identityDhPublicKeyB64: dev.identityDhPublicKey,
          identitySigningPublicKeyB64: dev.identitySigningPublicKey,
          signedPreKeyId: dev.signedPreKeyId,
          signedPreKeyPublicB64: dev.signedPreKeyPublic,
          signedPreKeySignatureB64: dev.signedPreKeySignature,
          oneTimePreKey: otk
            ? {
                keyId: otk.keyId,
                publicKeyB64: otk.publicKey,
              }
            : null,
        });
      }

      return bundles;
    });
  }

  async getConversationPreKeyBundles(requesterId: string, conversationId: string): Promise<RemotePreKeyBundle[]> {
    const participant = await prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId: requesterId } },
    });
    if (!participant) {
      throw new Error('Access denied to conversation encryption keys');
    }

    const participants = await prisma.conversationParticipant.findMany({
      where: { conversationId },
      select: { userId: true },
    });

    const allBundles: RemotePreKeyBundle[] = [];
    for (const p of participants) {
      const userBundles = await this.getUserPreKeyBundles(requesterId, p.userId);
      allBundles.push(...userBundles);
    }
    return allBundles;
  }

  async getSingleDevicePreKeyBundle(userId: string, deviceId: string): Promise<RemotePreKeyBundle | null> {
    const dev = await prisma.userDevice.findUnique({
      where: { userId_deviceId: { userId, deviceId } },
    });
    if (!dev || dev.isRevoked) return null;
    return {
      deviceId: dev.deviceId,
      userId: dev.userId,
      registrationId: dev.registrationId,
      identityDhPublicKeyB64: dev.identityDhPublicKey,
      identitySigningPublicKeyB64: dev.identitySigningPublicKey,
      signedPreKeyId: dev.signedPreKeyId,
      signedPreKeyPublicB64: dev.signedPreKeyPublic,
      signedPreKeySignatureB64: dev.signedPreKeySignature,
      oneTimePreKey: null,
    };
  }

  async getKeyBackup(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        encryptedKeyBackup: true,
        keyBackupSalt: true,
        keyBackupNonce: true,
        keyBackupUpdatedAt: true,
      },
    });
    if (!user || !user.encryptedKeyBackup || !user.keyBackupSalt || !user.keyBackupNonce) {
      return null;
    }
    return {
      encryptedKeyBackup: user.encryptedKeyBackup,
      keyBackupSalt: user.keyBackupSalt,
      keyBackupNonce: user.keyBackupNonce,
      keyBackupUpdatedAt: user.keyBackupUpdatedAt?.toISOString() ?? null,
    };
  }

  async upsertKeyBackup(
    userId: string,
    data: { encryptedKeyBackup: string; keyBackupSalt: string; keyBackupNonce: string }
  ) {
    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        encryptedKeyBackup: data.encryptedKeyBackup,
        keyBackupSalt: data.keyBackupSalt,
        keyBackupNonce: data.keyBackupNonce,
        keyBackupUpdatedAt: new Date(),
      },
      select: { keyBackupUpdatedAt: true },
    });
    return { keyBackupUpdatedAt: updated.keyBackupUpdatedAt?.toISOString() ?? new Date().toISOString() };
  }
}

export const devicesService = new DevicesService();

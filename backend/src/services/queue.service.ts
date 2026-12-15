import { Queue, Worker, Job } from 'bullmq';
import { env } from '../config/env.js';
import { prisma } from '../database/prisma.js';
import { logger } from './metrics.service.js';

export interface PushNotifyJobData {
  recipientUserIds: string[];
  eventType: 'MESSAGE' | 'CALL_INCOMING' | 'CALL_INVITE';
  conversationId?: string;
  callId?: string;
  // Privacy guarantee: NEVER include message plaintext or attachment contents in push payloads
  senderDisplayName?: string;
}

export class QueueService {
  private queue: Queue | null = null;
  private worker: Worker | null = null;
  private processedIdempotency = new Set<string>();

  constructor() {
    if (env.REDIS_ENABLED) {
      try {
        const connection = { url: env.REDIS_URL };
        this.queue = new Queue('zookd-jobs', { connection });
        this.worker = new Worker(
          'zookd-jobs',
          async (job: Job) => {
            await this.processJob(job.name, job.data);
          },
          { connection, concurrency: 5 }
        );
        this.worker.on('failed', (job, err) => {
          logger.error({ jobId: job?.id, name: job?.name, err: err.message }, 'Background job failed');
        });
        logger.info('BullMQ background queue initialized with Redis');
      } catch (err: any) {
        logger.warn({ err: err.message }, 'BullMQ Redis initialization failed; using in-process async queue');
      }
    }
  }

  async enqueue(name: string, data: any, jobId?: string): Promise<void> {
    if (jobId && this.processedIdempotency.has(jobId)) {
      return;
    }

    if (this.queue) {
      await this.queue.add(name, data, {
        jobId,
        attempts: 3,
        backoff: { type: 'exponential', delay: 1000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      });
      return;
    }

    // Resilient non-blocking in-process fallback when REDIS_ENABLED=false
    if (jobId) this.processedIdempotency.add(jobId);
    setImmediate(() => {
      this.processJob(name, data).catch((err) => {
        logger.error({ name, err: err.message }, 'In-process background job failed');
      });
    });
  }

  private async processJob(name: string, data: any): Promise<void> {
    switch (name) {
      case 'push:notify':
        await this.dispatchPushNotifications(data as PushNotifyJobData);
        break;
      case 'calls:cleanup-stale':
        await this.cleanupStaleCalls();
        break;
      default:
        logger.debug({ name }, 'Unhandled background job type');
    }
  }

  /**
   * Dispatches wake-up notifications via Expo Push API / FCM without plaintext content.
   */
  private async dispatchPushNotifications(payload: PushNotifyJobData): Promise<void> {
    if (!payload.recipientUserIds || payload.recipientUserIds.length === 0) return;

    const tokens = await prisma.pushToken.findMany({
      where: { userId: { in: payload.recipientUserIds } },
    });

    if (tokens.length === 0) return;

    const title =
      payload.eventType === 'CALL_INCOMING' || payload.eventType === 'CALL_INVITE'
        ? `Incoming call from ${payload.senderDisplayName || 'Zookd Contact'}`
        : payload.senderDisplayName || 'Zookd Messenger';

    const body =
      payload.eventType === 'CALL_INCOMING' || payload.eventType === 'CALL_INVITE'
        ? 'Tap to answer Zookd voice call'
        : 'New encrypted message';

    const expoTokens = tokens.filter((t) => t.platform === 'expo').map((t) => t.token);
    if (expoTokens.length > 0) {
      try {
        await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}),
          },
          body: JSON.stringify(
            expoTokens.map((to) => ({
              to,
              sound: 'default',
              title,
              body,
              data: {
                eventType: payload.eventType,
                conversationId: payload.conversationId,
                callId: payload.callId,
              },
              priority: 'high',
            }))
          ),
        });
      } catch (err: any) {
        logger.warn({ err: err.message }, 'Expo push dispatch warning');
      }
    }

    const fcmTokens = tokens.filter((t) => t.platform === 'fcm').map((t) => t.token);
    if (fcmTokens.length > 0 && env.FCM_SERVER_KEY) {
      try {
        await fetch('https://fcm.googleapis.com/fcm/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `key=${env.FCM_SERVER_KEY}`,
          },
          body: JSON.stringify({
            registration_ids: fcmTokens,
            priority: 'high',
            data: {
              eventType: payload.eventType,
              conversationId: payload.conversationId,
              callId: payload.callId,
              senderDisplayName: payload.senderDisplayName,
            },
          }),
        });
      } catch (err: any) {
        logger.warn({ err: err.message }, 'FCM push dispatch warning');
      }
    }
  }

  private async cleanupStaleCalls(): Promise<void> {
    const cutoff = new Date(Date.now() - 90 * 1000);
    const staleCalls = await prisma.callRecord.findMany({
      where: {
        status: { in: ['INITIATING', 'RINGING'] },
        createdAt: { lt: cutoff },
      },
      include: {
        caller: { include: { profile: true } },
      },
    });
    if (staleCalls.length === 0) return;

    await prisma.callRecord.updateMany({
      where: { id: { in: staleCalls.map((c) => c.id) } },
      data: { status: 'MISSED', endedAt: new Date() },
    });

    const { notificationsService } = await import('../modules/notifications/notifications.service.js');
    const { NotificationType } = await import('@messenger/shared');
    for (const c of staleCalls) {
      await notificationsService
        .notifyCallTerminal({
          callId: c.id,
          recipientId: c.recipientId,
          actorId: c.callerId,
          actorName: c.caller.profile?.displayName || 'Zookd Friend',
          type: NotificationType.CALL_MISSED,
          conversationId: c.conversationId,
        })
        .catch(() => {});
    }
  }

  async close(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}

export const queueService = new QueueService();

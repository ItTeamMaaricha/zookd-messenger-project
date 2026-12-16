import crypto from 'crypto';
import fs from 'fs';
import {
  AppReleaseInfo,
  AppUpdateCheckResult,
  NotificationCategory,
  NotificationType,
  SOCKET_EVENTS,
} from '@messenger/shared';
import { prisma } from '../../database/prisma.js';
import { env } from '../../config/env.js';
import { logger } from '../../services/metrics.service.js';
import { storageService } from '../../services/storage.service.js';
import { notificationsService } from '../notifications/notifications.service.js';
import { SocketServer } from '../../sockets/socket.server.js';

export const LEGACY_APK_STORAGE_KEY = 'releases/zookd-messenger-latest.apk';

function normalizeStringArray(input: unknown): string[] {
  if (Array.isArray(input)) {
    return input.map((v) => String(v || '').trim()).filter(Boolean);
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((v) => String(v || '').trim()).filter(Boolean);
        }
      } catch {
        // Fallback to line splitting below
      }
    }
    return trimmed
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-•*]\s*/, '').trim())
      .filter(Boolean);
  }
  return [];
}

export async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

export class ReleasesService {
  private formatSizeMb(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0.0 MB';
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  private async resolveDownloadUrl(row: {
    id: string;
    storageKey: string;
    fileName: string;
  }): Promise<string> {
    if (storageService.isRemoteEnabled()) {
      return storageService.getDownloadUrl(row.storageKey, {
        downloadFilename: row.fileName || 'zookd-messenger.apk',
        expiresInSeconds: 3600,
      });
    }
    return `/api/v1/releases/apk/download?releaseId=${encodeURIComponent(row.id)}`;
  }

  async formatRelease(row: any, includeDownloadUrl = true): Promise<AppReleaseInfo> {
    const fileSize = Number(row.fileSize || 0);
    const downloadUrl = includeDownloadUrl
      ? await this.resolveDownloadUrl({
          id: row.id,
          storageKey: row.storageKey,
          fileName: row.fileName,
        })
      : null;

    const platform =
      String(row.platform || 'ANDROID').toUpperCase() === 'IOS' ? 'IOS' : 'ANDROID';

    return {
      id: row.id,
      available: Boolean(row.isPublished),
      platform,
      storageDriver: storageService.isRemoteEnabled() ? env.STORAGE_DRIVER : 'local',
      storageKey: row.storageKey,
      version: row.versionName,
      versionName: row.versionName,
      versionCode: Number(row.versionCode),
      fileName: row.fileName,
      fileSize,
      fileSizeLabel: this.formatSizeMb(fileSize),
      sha256: row.sha256 || null,
      releaseTitle: row.releaseTitle || `Zookd Messenger v${row.versionName}`,
      features: Array.isArray(row.features) ? row.features : [],
      fixes: Array.isArray(row.fixes) ? row.fixes : [],
      releaseNotes: row.releaseNotes || null,
      isMandatory: Boolean(row.isMandatory),
      isPublished: Boolean(row.isPublished),
      publishedAt: (row.publishedAt || row.createdAt || new Date()).toISOString(),
      updatedAt: (row.updatedAt || row.publishedAt || new Date()).toISOString(),
      downloadUrl,
    };
  }

  async getLatestAndroidRelease(): Promise<AppReleaseInfo | null> {
    const row = await prisma.appRelease.findFirst({
      where: { platform: 'ANDROID', isPublished: true },
      orderBy: [{ versionCode: 'desc' }, { publishedAt: 'desc' }],
    });

    if (row) {
      return this.formatRelease(row, true);
    }

    // Legacy fallback: check single static APK in Neon Object Storage if no DB row exists yet
    const meta = await storageService.headRemoteObject(LEGACY_APK_STORAGE_KEY);
    if (!meta) return null;

    const version = meta.metadata?.version || '1.0.0';
    const downloadUrl = await storageService.getDownloadUrl(LEGACY_APK_STORAGE_KEY, {
      downloadFilename: `zookd-messenger-v${version}.apk`,
      expiresInSeconds: 3600,
    });

    return {
      id: 'legacy-latest',
      available: true,
      platform: 'ANDROID',
      storageDriver: storageService.isRemoteEnabled() ? env.STORAGE_DRIVER : 'local',
      storageKey: LEGACY_APK_STORAGE_KEY,
      version,
      versionName: version,
      versionCode: 1,
      fileName: `zookd-messenger-v${version}.apk`,
      fileSize: meta.contentLength,
      fileSizeLabel: this.formatSizeMb(meta.contentLength),
      sha256: meta.metadata?.sha256 || null,
      releaseTitle: `Zookd Messenger v${version}`,
      features: [],
      fixes: [],
      releaseNotes: null,
      isMandatory: false,
      isPublished: true,
      publishedAt: meta.lastModified || new Date().toISOString(),
      updatedAt: meta.lastModified || new Date().toISOString(),
      downloadUrl,
    };
  }

  async checkForAndroidUpdate(currentVersionCode: number): Promise<AppUpdateCheckResult> {
    const latest = await this.getLatestAndroidRelease();
    const safeCurrent =
      Number.isFinite(currentVersionCode) && currentVersionCode > 0
        ? Math.floor(currentVersionCode)
        : 1;
    const updateAvailable = Boolean(latest && latest.versionCode > safeCurrent);

    return {
      updateAvailable,
      isMandatory: Boolean(updateAvailable && latest?.isMandatory),
      currentVersionCode: safeCurrent,
      latestRelease: latest,
    };
  }

  async listReleases(options?: {
    platform?: string;
    includeUnpublished?: boolean;
    limit?: number;
  }): Promise<AppReleaseInfo[]> {
    const limit = Math.min(Math.max(options?.limit || 25, 1), 100);
    const platformFilter = options?.platform ? options.platform.toUpperCase() : undefined;
    const rows = await prisma.appRelease.findMany({
      where: {
        ...(platformFilter ? { platform: platformFilter } : {}),
        ...(options?.includeUnpublished ? {} : { isPublished: true }),
      },
      orderBy: [{ versionCode: 'desc' }, { publishedAt: 'desc' }],
      take: limit,
    });

    return Promise.all(rows.map((row) => this.formatRelease(row, true)));
  }

  async getReleaseDownloadTarget(params?: {
    releaseId?: string;
    versionCode?: number;
  }): Promise<{
    storageKey: string;
    fileName: string;
    fileSize: number;
    sha256: string | null;
    versionName: string;
  } | null> {
    let row: any = null;
    if (params?.releaseId && params.releaseId !== 'legacy-latest') {
      row = await prisma.appRelease.findFirst({
        where: { id: params.releaseId, isPublished: true },
      });
    } else if (params?.versionCode && Number.isFinite(params.versionCode)) {
      row = await prisma.appRelease.findFirst({
        where: {
          platform: 'ANDROID',
          versionCode: Math.floor(params.versionCode),
          isPublished: true,
        },
      });
    } else {
      row = await prisma.appRelease.findFirst({
        where: { platform: 'ANDROID', isPublished: true },
        orderBy: [{ versionCode: 'desc' }, { publishedAt: 'desc' }],
      });
    }

    if (row) {
      return {
        storageKey: row.storageKey,
        fileName: row.fileName,
        fileSize: Number(row.fileSize),
        sha256: row.sha256 || null,
        versionName: row.versionName,
      };
    }

    const meta = await storageService.headRemoteObject(LEGACY_APK_STORAGE_KEY);
    if (!meta) return null;
    const version = meta.metadata?.version || '1.0.0';
    return {
      storageKey: LEGACY_APK_STORAGE_KEY,
      fileName: `zookd-messenger-v${version}.apk`,
      fileSize: meta.contentLength,
      sha256: meta.metadata?.sha256 || null,
      versionName: version,
    };
  }

  async publishRelease(input: {
    platform?: 'ANDROID' | 'IOS' | 'android' | 'ios';
    versionName: string;
    versionCode: number;
    releaseTitle?: string | null;
    features?: unknown;
    fixes?: unknown;
    releaseNotes?: string | null;
    isMandatory?: boolean;
    isPublished?: boolean;
    storageKey: string;
    fileName?: string;
    fileSize: number;
    sha256?: string | null;
    publishedById?: string | null;
    notifyUsers?: boolean;
  }): Promise<{ release: AppReleaseInfo; notifiedUsersCount: number }> {
    const platform = String(input.platform || 'ANDROID').toUpperCase() === 'IOS' ? 'IOS' : 'ANDROID';
    const versionName = String(input.versionName || '').trim();
    const versionCode = Math.floor(Number(input.versionCode));
    if (!versionName) throw new Error('versionName is required');
    if (!Number.isFinite(versionCode) || versionCode < 1) {
      throw new Error('versionCode must be a positive integer');
    }
    if (!input.storageKey) {
      throw new Error('storageKey is required');
    }

    const features = normalizeStringArray(input.features);
    const fixes = normalizeStringArray(input.fixes);
    const isPublished = input.isPublished !== false;
    const fileName =
      input.fileName?.trim() || `zookd-messenger-v${versionName}-b${versionCode}.apk`;
    const safeFileSize = Math.max(0, Math.floor(Number(input.fileSize || 0)));
    const safeSha256 = (input.sha256 || '').trim();
    const safeTitle = input.releaseTitle?.trim() || `Zookd Messenger v${versionName}`;

    const existing = await prisma.appRelease.findUnique({
      where: { platform_versionCode: { platform, versionCode } },
    });

    const row = existing
      ? await prisma.appRelease.update({
          where: { id: existing.id },
          data: {
            versionName,
            storageKey: input.storageKey,
            fileName,
            fileSize: safeFileSize,
            sha256: safeSha256 || existing.sha256,
            releaseTitle: safeTitle,
            features,
            fixes,
            releaseNotes: input.releaseNotes?.trim() || null,
            isMandatory: Boolean(input.isMandatory),
            isPublished,
            publishedById: input.publishedById || existing.publishedById,
            publishedAt: isPublished ? new Date() : existing.publishedAt,
          },
        })
      : await prisma.appRelease.create({
          data: {
            platform,
            versionName,
            versionCode,
            storageKey: input.storageKey,
            fileName,
            fileSize: safeFileSize,
            sha256: safeSha256,
            releaseTitle: safeTitle,
            features,
            fixes,
            releaseNotes: input.releaseNotes?.trim() || null,
            isMandatory: Boolean(input.isMandatory),
            isPublished,
            publishedById: input.publishedById || null,
            publishedAt: new Date(),
          },
        });

    const formatted = await this.formatRelease(row, true);
    let notifiedUsersCount = 0;

    if (isPublished && input.notifyUsers !== false) {
      SocketServer.getInstance()
        ?.getIo()
        .emit(SOCKET_EVENTS.APP_UPDATE_AVAILABLE, {
          release: formatted,
        });

      notifiedUsersCount = await this.notifyUsersAboutRelease(formatted);
    }

    return { release: formatted, notifiedUsersCount };
  }

  async notifyUsersAboutRelease(release: AppReleaseInfo): Promise<number> {
    const users = await prisma.user.findMany({
      where: { isSuspended: false },
      select: { id: true },
    });

    if (users.length === 0) return 0;

    const releaseId = release.id || `v${release.versionCode}`;
    const summaryPart =
      release.features[0] ||
      release.fixes[0] ||
      release.releaseNotes ||
      'Tap to download and install the latest update.';

    const title = `Update Available: Zookd v${release.versionName}`;
    const body = `${release.releaseTitle || `Build ${release.versionCode}`} — ${summaryPart}`.slice(
      0,
      200
    );

    const batchSize = 40;
    const dispatchBatches = async () => {
      for (let i = 0; i < users.length; i += batchSize) {
        const chunk = users.slice(i, i + batchSize);
        await Promise.all(
          chunk.map((u) =>
            notificationsService
              .createAndDispatch({
                recipientId: u.id,
                type: NotificationType.APP_UPDATE,
                category: NotificationCategory.SYSTEM,
                title,
                body,
                referenceId: releaseId,
                dedupeKey: `app-update-${releaseId}-v${release.versionCode}-${u.id}`,
                channelId: 'app_updates',
                pushPriority: 'high',
                allowSelf: true,
                data: {
                  type: NotificationType.APP_UPDATE,
                  releaseId,
                  versionName: release.versionName,
                  versionCode: release.versionCode,
                  isMandatory: release.isMandatory,
                  url: '/(tabs)/settings?page=updates',
                },
              })
              .catch((err) => {
                logger.warn({ err: err?.message, userId: u.id }, 'Failed app update notification');
              })
          )
        );
      }
    };

    if (users.length <= 50) {
      await dispatchBatches();
    } else {
      void dispatchBatches();
    }

    return users.length;
  }

  async deleteRelease(id: string): Promise<void> {
    const existing = await prisma.appRelease.findUnique({ where: { id } });
    if (!existing) throw new Error('Release not found');

    await prisma.appRelease.delete({ where: { id } });

    const stillReferenced = await prisma.appRelease.count({
      where: { storageKey: existing.storageKey },
    });
    if (stillReferenced === 0 && existing.storageKey !== LEGACY_APK_STORAGE_KEY) {
      await storageService.deleteFile(existing.storageKey).catch(() => {});
    }
  }
}

export const releasesService = new ReleasesService();

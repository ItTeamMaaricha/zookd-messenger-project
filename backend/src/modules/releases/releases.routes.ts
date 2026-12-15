import fs from 'fs';
import path from 'path';
import { Router, Request, Response } from 'express';
import { storageService } from '../../services/storage.service.js';
import { env } from '../../config/env.js';

const router = Router();

export const APK_STORAGE_KEY = 'releases/zookd-messenger-latest.apk';
const APK_DOWNLOAD_FILENAME = 'zookd-messenger-latest.apk';

/**
 * GET /api/v1/releases/apk
 * Returns live metadata (availability, size, sha256, updatedAt) for the latest Android APK
 * stored in Neon Object Storage (or local fallback in dev).
 */
router.get('/apk', async (_req: Request, res: Response) => {
  try {
    if (storageService.isRemoteEnabled()) {
      const meta = await storageService.headRemoteObject(APK_STORAGE_KEY);
      if (meta && meta.contentLength > 0) {
        const version = meta.metadata?.version || '1.0.0';
        const fileName = `zookd-messenger-v${version}.apk`;
        return res.status(200).json({
          success: true,
          data: {
            available: true,
            storageDriver: env.STORAGE_DRIVER,
            version,
            fileName,
            fileSize: meta.contentLength,
            fileSizeLabel: `${(meta.contentLength / (1024 * 1024)).toFixed(1)} MB`,
            sha256: meta.metadata?.sha256 || null,
            updatedAt: meta.lastModified || null,
            downloadUrl: `${env.API_PREFIX}/releases/apk/download`,
          },
        });
      }
    }

    const localApkPath = path.resolve(process.cwd(), env.STORAGE_LOCAL_DIR, APK_STORAGE_KEY);
    if (fs.existsSync(localApkPath)) {
      const stat = fs.statSync(localApkPath);
      if (stat.size > 0) {
        return res.status(200).json({
          success: true,
          data: {
            available: true,
            storageDriver: 'local',
            version: '1.0.0',
            fileName: 'zookd-messenger-v1.0.0.apk',
            fileSize: stat.size,
            fileSizeLabel: `${(stat.size / (1024 * 1024)).toFixed(1)} MB`,
            sha256: null,
            updatedAt: stat.mtime.toISOString(),
            downloadUrl: `${env.API_PREFIX}/releases/apk/download`,
          },
        });
      }
    }

    return res.status(200).json({
      success: true,
      data: {
        available: false,
        storageDriver: storageService.isRemoteEnabled() ? env.STORAGE_DRIVER : 'local',
        version: '1.0.0',
        fileName: 'zookd-messenger-v1.0.0.apk',
        fileSize: 0,
        fileSizeLabel: 'Unavailable',
        sha256: null,
        updatedAt: null,
        downloadUrl: null,
      },
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err?.message || 'Failed to inspect APK release metadata',
    });
  }
});

/**
 * GET /api/v1/releases/apk/download
 * Issues a short-lived presigned Neon Object Storage download URL (302 redirect) so visitors
 * download the APK directly from object storage without overloading backend memory.
 */
router.get('/apk/download', async (_req: Request, res: Response) => {
  try {
    if (storageService.isRemoteEnabled()) {
      const meta = await storageService.headRemoteObject(APK_STORAGE_KEY);
      if (meta && meta.contentLength > 0) {
        const version = meta.metadata?.version || '1.0.0';
        const signedUrl = await storageService.getDownloadUrl(APK_STORAGE_KEY, {
          downloadFilename: `zookd-messenger-v${version}.apk`,
          expiresInSeconds: 900,
        });
        res.setHeader('Cache-Control', 'no-store');
        return res.redirect(302, signedUrl);
      }
    }

    const localApkPath = path.resolve(process.cwd(), env.STORAGE_LOCAL_DIR, APK_STORAGE_KEY);
    if (fs.existsSync(localApkPath)) {
      return res.download(localApkPath, APK_DOWNLOAD_FILENAME);
    }

    return res.status(404).json({
      success: false,
      message: 'Android APK is not yet uploaded to storage. Run `pnpm apk:upload` to publish it.',
    });
  } catch (err: any) {
    return res.status(500).json({
      success: false,
      message: err?.message || 'Unable to generate APK download link',
    });
  }
});

export default router;

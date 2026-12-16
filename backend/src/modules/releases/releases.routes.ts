import fs from 'fs';
import path from 'path';
import { Router, Request, Response } from 'express';
import { env } from '../../config/env.js';
import { storageService } from '../../services/storage.service.js';
import { releasesService } from './releases.service.js';

const router = Router();

/**
 * GET /api/v1/releases/apk
 * Returns latest published Android APK release metadata from Neon DB / Neon Object Storage.
 */
router.get('/apk', async (req: Request, res: Response) => {
  try {
    const release = await releasesService.getLatestAndroidRelease();
    if (!release) {
      res.status(404).json({
        success: false,
        message: 'No Android APK release is currently published',
      });
      return;
    }

    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const downloadEndpoint = `${baseUrl}/api/v1/releases/apk/download?versionCode=${release.versionCode}`;

    res.status(200).json({
      success: true,
      data: {
        ...release,
        available: true,
        // Backward-compatible aliases consumed by website
        version: release.versionName,
        sizeBytes: release.fileSize,
        sizeMb: release.fileSizeLabel.replace(/\s*MB$/i, ''),
        updatedAt: release.publishedAt || release.updatedAt,
        downloadUrl: downloadEndpoint,
        directSignedUrl: release.downloadUrl,
        driver: storageService.isRemoteEnabled() ? env.STORAGE_DRIVER : 'local',
      },
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: err?.message || 'Failed to inspect APK release metadata',
    });
  }
});

/**
 * GET /api/v1/releases/apk/check?versionCode=1
 * Compares installed Android versionCode against the latest published release in Neon DB.
 */
router.get('/apk/check', async (req: Request, res: Response) => {
  try {
    const rawCode = req.query.versionCode;
    const currentVersionCode = rawCode ? Number(rawCode) : 1;
    const result = await releasesService.checkForAndroidUpdate(currentVersionCode);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: err?.message || 'Failed to check for Android updates',
    });
  }
});

/**
 * GET /api/v1/releases/apk/history
 * Returns published Android releases ordered newest first (for in-app changelog & history).
 */
router.get('/apk/history', async (req: Request, res: Response) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : 15;
    const releases = await releasesService.listReleases({
      platform: 'android',
      includeUnpublished: false,
      limit,
    });

    res.status(200).json({
      success: true,
      data: releases,
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: err?.message || 'Failed to load release history',
    });
  }
});

/**
 * GET /api/v1/releases/apk/download
 * Issues a fresh signed Neon Object Storage download URL (302 redirect) or serves local file fallback.
 */
router.get('/apk/download', async (req: Request, res: Response) => {
  try {
    const releaseId = typeof req.query.releaseId === 'string' ? req.query.releaseId : undefined;
    const versionCode =
      typeof req.query.versionCode === 'string' && req.query.versionCode.trim()
        ? Number(req.query.versionCode)
        : undefined;

    const target = await releasesService.getReleaseDownloadTarget({
      releaseId,
      versionCode,
    });

    if (!target) {
      res.status(404).json({
        success: false,
        message: 'APK file is not available in Neon Object Storage yet.',
      });
      return;
    }

    const downloadFilename = target.fileName || `zookd-messenger-v${target.versionName}.apk`;

    if (storageService.isRemoteEnabled()) {
      const signedUrl = await storageService.getDownloadUrl(target.storageKey, {
        downloadFilename,
        expiresInSeconds: 3600,
      });

      if (req.query.format === 'json') {
        res.status(200).json({
          success: true,
          data: {
            downloadUrl: signedUrl,
            version: target.versionName,
            fileName: downloadFilename,
            sizeBytes: target.fileSize,
            sha256: target.sha256,
          },
        });
        return;
      }

      res.redirect(302, signedUrl);
      return;
    }

    const localPath = path.resolve(process.cwd(), env.STORAGE_LOCAL_DIR, path.basename(target.storageKey));
    if (fs.existsSync(localPath)) {
      res.download(localPath, downloadFilename);
      return;
    }

    res.status(404).json({
      success: false,
      message: 'APK file is not available on local storage.',
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: err?.message || 'Failed to generate APK download link',
    });
  }
});

export { router as releasesRoutes };
export default router;

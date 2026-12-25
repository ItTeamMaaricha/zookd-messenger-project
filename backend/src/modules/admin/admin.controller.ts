import fs from 'fs';
import { Request, Response } from 'express';
import { adminService } from './admin.service.js';
import { logBufferService } from '../../services/log-buffer.service.js';

export class AdminController {
  async login(req: Request, res: Response): Promise<void> {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        res.status(400).json({ success: false, message: 'Email and password are required' });
        return;
      }
      const data = await adminService.login(email, password);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(401).json({ success: false, message: err.message });
    }
  }

  async me(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.getMe(req.admin!.id);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(404).json({ success: false, message: err.message });
    }
  }

  async overview(_req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.getOverview();
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async listUsers(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.listUsers({
        search: req.query.search as string,
        status: req.query.status as string,
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 25,
      });
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async getUser(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.getUserDetails(String(req.params.id));
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(404).json({ success: false, message: err.message });
    }
  }

  async suspendUser(req: Request, res: Response): Promise<void> {
    try {
      const { isSuspended, reason } = req.body;
      const data = await adminService.setUserSuspended(req.admin!, String(req.params.id), Boolean(isSuspended), reason, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async revokeUserSessions(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.revokeUserSessions(req.admin!, String(req.params.id), req.ip);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async updateUserFriendLimit(req: Request, res: Response): Promise<void> {
    try {
      const maxFriends = Number(req.body?.maxFriends);
      const data = await adminService.updateUserFriendLimit(req.admin!, String(req.params.id), maxFriends, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async deleteUser(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.deleteUserPermanently(req.admin!, String(req.params.id), req.ip);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async listConversations(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.listConversations({
        search: req.query.search as string,
        type: req.query.type as string,
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 25,
      });
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async deleteConversation(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.deleteConversation(req.admin!, String(req.params.id), req.ip);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async removeGroupMember(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.removeGroupMember(req.admin!, String(req.params.id), String(req.params.userId), req.ip);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async listCalls(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.listCalls({
        mode: req.query.mode as string,
        callType: req.query.callType as string,
        status: req.query.status as string,
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 25,
      });
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async listNotificationDeliveries(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.listNotificationDeliveries(Number(req.query.limit) || 100);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async forceEndCall(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.forceEndCall(req.admin!, String(req.params.id), req.ip);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async listMedia(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.listMedia({
        search: req.query.search as string,
        driver: req.query.driver as string,
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 25,
      });
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async deleteMedia(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.deleteMedia(req.admin!, String(req.params.id), req.ip);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async listDevices(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.listDevices({
        search: req.query.search as string,
        platform: req.query.platform as string,
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 25,
      });
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async revokeDevice(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.revokeDevice(req.admin!, String(req.params.id), req.ip);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async listLogs(req: Request, res: Response): Promise<void> {
    const data = logBufferService.query({
      level: req.query.level as string,
      category: req.query.category as string,
      search: req.query.search as string,
      limit: Number(req.query.limit) || 250,
    });
    res.status(200).json({ success: true, data });
  }

  async clearLogs(_req: Request, res: Response): Promise<void> {
    const removed = logBufferService.clear();
    res.status(200).json({ success: true, data: { removed } });
  }

  async listDeletionAudits(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.listDeletionAudits(Number(req.query.page) || 1, Number(req.query.limit) || 25);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async listAuditLogs(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.listAuditLogs({
        action: req.query.action as string,
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 40,
      });
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async listAdmins(_req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.listAdmins();
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async createAdmin(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.createAdmin(req.admin!, req.body, req.ip);
      res.status(201).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async updateAdmin(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.updateAdmin(req.admin!, String(req.params.id), req.body, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async deleteAdmin(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.deleteAdmin(req.admin!, String(req.params.id), req.ip);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getSystemConfig(_req: Request, res: Response): Promise<void> {
    res.status(200).json({ success: true, data: adminService.getSystemConfig() });
  }

  async seedDemo(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.triggerDemoSeed(req.admin!, req.ip);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async listSubscriptions(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.listSubscriptions({
        status: req.query.status as string,
        search: req.query.search as string,
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 30,
      });
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async getSubscriptionHistory(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.getSubscriptionHistory(String(req.params.userId));
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async activateSubscription(req: Request, res: Response): Promise<void> {
    try {
      const durationType = (req.body?.durationType || 'MONTH') as 'MONTH' | 'YEAR' | 'CUSTOM';
      const data = await adminService.activateSubscription(
        req.admin!,
        String(req.params.userId),
        {
          durationType,
          customExpiresAt: req.body?.customExpiresAt,
          planName: req.body?.planName,
          notes: req.body?.notes,
          proofFile: req.file
            ? {
                originalname: req.file.originalname,
                buffer: req.file.buffer,
                mimetype: req.file.mimetype,
              }
            : undefined,
        },
        req.ip
      );
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async disableSubscription(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.disableSubscription(
        req.admin!,
        String(req.params.userId),
        req.body?.reason,
        req.ip
      );
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async listOtps(req: Request, res: Response): Promise<void> {
    try {
      const data = await adminService.listOtps({
        search: req.query.search as string,
        purpose: req.query.purpose as string,
        status: req.query.status as string,
        page: Number(req.query.page) || 1,
        limit: Number(req.query.limit) || 50,
      });
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async broadcastAnnouncement(req: Request, res: Response): Promise<void> {
    try {
      const { title, body, userIds } = req.body || {};
      if (!title || !body) {
        res.status(400).json({ success: false, message: 'Title and body are required' });
        return;
      }
      const { prisma } = await import('../../database/prisma.js');
      const { notificationsService } = await import('../notifications/notifications.service.js');
      const { NotificationCategory, NotificationType } = await import('@messenger/shared');
      const targets: Array<{ id: string }> = Array.isArray(userIds) && userIds.length > 0
        ? userIds.map((id: string) => ({ id }))
        : await prisma.user.findMany({ where: { isSuspended: false }, select: { id: true } });

      const batchKey = `sys-${Date.now()}`;
      await Promise.all(
        targets.map((u) =>
          notificationsService
            .createAndDispatch({
              recipientId: u.id,
              type: NotificationType.SYSTEM_ANNOUNCEMENT,
              category: NotificationCategory.SYSTEM,
              title: String(title).trim(),
              body: String(body).trim(),
              referenceId: batchKey,
              dedupeKey: `${batchKey}-${u.id}`,
              channelId: 'security_system',
              allowSelf: true,
            })
            .catch(() => {})
        )
      );
      res.status(200).json({ success: true, data: { sentCount: targets.length } });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async listReleases(_req: Request, res: Response): Promise<void> {
    try {
      const { releasesService } = await import('../releases/releases.service.js');
      const releases = await releasesService.listReleases({
        platform: 'android',
        includeUnpublished: true,
        limit: 50,
      });
      res.status(200).json({ success: true, data: releases });
    } catch (err: any) {
      res.status(500).json({ success: false, message: err.message });
    }
  }

  async presignReleaseUpload(req: Request, res: Response): Promise<void> {
    try {
      const { versionName, versionCode, fileName } = req.body || {};
      const safeVer = String(versionName || '1.0.0').replace(/[^a-zA-Z0-9._-]/g, '');
      const safeCode = Math.max(1, Math.floor(Number(versionCode) || 1));
      const cleanName =
        String(fileName || `zookd-messenger-v${safeVer}-b${safeCode}.apk`).replace(
          /[^a-zA-Z0-9._-]/g,
          '_'
        );
      const storageKey = `releases/android/v${safeVer}-b${safeCode}-${cleanName}`;

      const { storageService } = await import('../../services/storage.service.js');
      const presigned = await storageService.createPresignedPutUrlForKey(
        storageKey,
        'application/vnd.android.package-archive',
        1800
      );

      res.status(200).json({
        success: true,
        data: presigned || { uploadUrl: null, storageKey, driver: 'local' },
      });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async publishRelease(req: Request, res: Response): Promise<void> {
    const tempFilePath = req.file?.path;
    try {
      const body = req.body || {};
      const versionName = String(body.versionName || '').trim();
      const versionCode = Number(body.versionCode);
      if (!versionName || !Number.isFinite(versionCode) || versionCode < 1) {
        res.status(400).json({
          success: false,
          message: 'versionName and positive integer versionCode are required',
        });
        return;
      }

      const { releasesService, computeFileSha256 } = await import(
        '../releases/releases.service.js'
      );
      const { storageService } = await import('../../services/storage.service.js');
      const { prisma } = await import('../../database/prisma.js');

      let storageKey = String(body.storageKey || '').trim();
      let fileName =
        String(body.fileName || req.file?.originalname || '').trim() ||
        `zookd-messenger-v${versionName}-b${Math.floor(versionCode)}.apk`;
      let fileSize = Number(body.fileSize || 0);
      let sha256: string | null = body.sha256 ? String(body.sha256).trim() : null;

      if (tempFilePath) {
        if (!storageKey) {
          storageKey = `releases/android/v${versionName.replace(/[^a-zA-Z0-9._-]/g, '')}-b${Math.floor(
            versionCode
          )}.apk`;
        }
        sha256 = sha256 || (await computeFileSha256(tempFilePath));
        const uploaded = await storageService.putFileFromPath(
          storageKey,
          tempFilePath,
          'application/vnd.android.package-archive',
          {
            version: versionName,
            versionCode: String(Math.floor(versionCode)),
            sha256,
          }
        );
        fileSize = uploaded.fileSize;
      } else {
        if (!storageKey) {
          res.status(400).json({
            success: false,
            message: 'Either upload an APK file or provide a Neon Object Storage storageKey',
          });
          return;
        }
        const meta = await storageService.headRemoteObject(storageKey);
        if (meta) {
          if (!fileSize) fileSize = meta.contentLength;
          if (!sha256 && meta.metadata?.sha256) sha256 = meta.metadata.sha256;
        }
      }

      const result = await releasesService.publishRelease({
        platform: 'android',
        versionName,
        versionCode,
        releaseTitle: body.releaseTitle,
        features: body.features,
        fixes: body.fixes,
        releaseNotes: body.releaseNotes,
        isMandatory: body.isMandatory === true || body.isMandatory === 'true',
        isPublished: body.isPublished !== false && body.isPublished !== 'false',
        storageKey,
        fileName,
        fileSize,
        sha256,
        publishedById: req.admin?.id || null,
        notifyUsers: body.notifyUsers !== false && body.notifyUsers !== 'false',
      });

      await prisma.adminAuditLog
        .create({
          data: {
            adminId: req.admin!.id,
            adminEmail: req.admin!.email,
            adminRole: req.admin!.role,
            action: 'RELEASE_PUBLISHED',
            targetType: 'AppRelease',
            targetId: result.release.id || null,
            details: {
              versionName: result.release.versionName,
              versionCode: result.release.versionCode,
              notifiedUsersCount: result.notifiedUsersCount,
            },
            ipAddress: req.ip || null,
          },
        })
        .catch(() => {});

      res.status(201).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    } finally {
      if (tempFilePath && fs.existsSync(tempFilePath)) {
        fs.promises.unlink(tempFilePath).catch(() => {});
      }
    }
  }

  async deleteRelease(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id);
      const { releasesService } = await import('../releases/releases.service.js');
      const { prisma } = await import('../../database/prisma.js');
      await releasesService.deleteRelease(id);

      await prisma.adminAuditLog
        .create({
          data: {
            adminId: req.admin!.id,
            adminEmail: req.admin!.email,
            adminRole: req.admin!.role,
            action: 'RELEASE_DELETED',
            targetType: 'AppRelease',
            targetId: id,
            ipAddress: req.ip || null,
          },
        })
        .catch(() => {});

      res.status(200).json({ success: true, data: { deleted: true } });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
}

export const adminController = new AdminController();

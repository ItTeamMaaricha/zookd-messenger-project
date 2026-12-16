import fs from 'fs';
import os from 'os';
import multer from 'multer';
import { Router } from 'express';
import { adminController } from './admin.controller.js';
import { requireAdminAuth, requireAdminPermission } from './admin.middleware.js';

const proofUpload = multer({
  limits: { fileSize: 20 * 1024 * 1024 }, // 20 MB max payment proof doc/image
});

const apkDiskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, os.tmpdir()),
  filename: (_req, file, cb) => {
    const safeName = (file.originalname || 'app-release.apk').replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `zookd-apk-${Date.now()}-${safeName}`);
  },
});

const apkUpload = multer({
  storage: apkDiskStorage,
  limits: { fileSize: 250 * 1024 * 1024 }, // 250 MB max Android APK
});

const router = Router();

// Public Admin Auth
router.post('/auth/login', adminController.login.bind(adminController));

// Protected Admin Routes
router.use(requireAdminAuth);

router.get('/auth/me', adminController.me.bind(adminController));
router.get('/overview', requireAdminPermission('overview:read'), adminController.overview.bind(adminController));

// Messenger Users
router.get('/users', requireAdminPermission('users:read'), adminController.listUsers.bind(adminController));
router.get('/users/:id', requireAdminPermission('users:read'), adminController.getUser.bind(adminController));
router.patch('/users/:id/suspend', requireAdminPermission('users:suspend'), adminController.suspendUser.bind(adminController));
router.patch('/users/:id/friend-limit', requireAdminPermission('users:limit'), adminController.updateUserFriendLimit.bind(adminController));
router.post('/users/:id/revoke-sessions', requireAdminPermission('users:sessions'), adminController.revokeUserSessions.bind(adminController));
router.delete('/users/:id', requireAdminPermission('users:delete'), adminController.deleteUser.bind(adminController));

// Conversations & Groups
router.get('/conversations', requireAdminPermission('conversations:read'), adminController.listConversations.bind(adminController));
router.delete('/conversations/:id', requireAdminPermission('conversations:moderate'), adminController.deleteConversation.bind(adminController));
router.delete('/conversations/:id/members/:userId', requireAdminPermission('conversations:moderate'), adminController.removeGroupMember.bind(adminController));

// Calls
router.get('/calls', requireAdminPermission('calls:read'), adminController.listCalls.bind(adminController));
router.post('/calls/:id/force-end', requireAdminPermission('calls:control'), adminController.forceEndCall.bind(adminController));
router.get('/notifications/deliveries', requireAdminPermission('system:read'), adminController.listNotificationDeliveries.bind(adminController));

// Media Storage
router.get('/media', requireAdminPermission('media:read'), adminController.listMedia.bind(adminController));
router.delete('/media/:id', requireAdminPermission('media:delete'), adminController.deleteMedia.bind(adminController));

// E2EE Devices
router.get('/devices', requireAdminPermission('devices:read'), adminController.listDevices.bind(adminController));
router.post('/devices/:id/revoke', requireAdminPermission('devices:revoke'), adminController.revokeDevice.bind(adminController));

// Live Debugging Logs & OTPs
router.get('/logs', requireAdminPermission('logs:read'), adminController.listLogs.bind(adminController));
router.delete('/logs', requireAdminPermission('logs:clear'), adminController.clearLogs.bind(adminController));
router.get('/otps', requireAdminPermission('otps:read'), adminController.listOtps.bind(adminController));

// Audits
router.get('/audit-logs', requireAdminPermission('audit:read'), adminController.listAuditLogs.bind(adminController));
router.get('/deletion-audits', requireAdminPermission('audit:read'), adminController.listDeletionAudits.bind(adminController));

// Multi-User & Multi-Role Admin Management
router.get('/admins', requireAdminPermission('admins:read'), adminController.listAdmins.bind(adminController));
router.post('/admins', requireAdminPermission('admins:manage'), adminController.createAdmin.bind(adminController));
router.patch('/admins/:id', requireAdminPermission('admins:manage'), adminController.updateAdmin.bind(adminController));
router.delete('/admins/:id', requireAdminPermission('admins:manage'), adminController.deleteAdmin.bind(adminController));

// Subscriptions Management
router.get('/subscriptions', requireAdminPermission('subscriptions:read'), adminController.listSubscriptions.bind(adminController));
router.get('/subscriptions/:userId/history', requireAdminPermission('subscriptions:read'), adminController.getSubscriptionHistory.bind(adminController));
router.post('/subscriptions/:userId/activate', requireAdminPermission('subscriptions:manage'), proofUpload.single('proof'), adminController.activateSubscription.bind(adminController));
router.post('/subscriptions/:userId/disable', requireAdminPermission('subscriptions:manage'), adminController.disableSubscription.bind(adminController));

// System Config, App Releases & Demo Seed
router.get('/system', requireAdminPermission('system:read'), adminController.getSystemConfig.bind(adminController));
router.post('/system/seed-demo', requireAdminPermission('system:seed'), adminController.seedDemo.bind(adminController));
router.post('/notifications/broadcast', requireAdminPermission('system:read'), adminController.broadcastAnnouncement.bind(adminController));

router.get('/releases', requireAdminPermission('system:read'), adminController.listReleases.bind(adminController));
router.post('/releases/presign', requireAdminPermission('releases:manage'), adminController.presignReleaseUpload.bind(adminController));
router.post('/releases', requireAdminPermission('releases:manage'), apkUpload.single('apk'), adminController.publishRelease.bind(adminController));
router.delete('/releases/:id', requireAdminPermission('releases:manage'), adminController.deleteRelease.bind(adminController));

export { router as adminRoutes };

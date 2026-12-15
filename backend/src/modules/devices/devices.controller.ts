import { Request, Response } from 'express';
import { devicesService } from './devices.service.js';
import { SocketServer } from '../../sockets/socket.server.js';
import { SOCKET_EVENTS } from '@messenger/shared';

export class DevicesController {
  async registerDevice(req: Request, res: Response): Promise<void> {
    try {
      const device = await devicesService.registerDevice(req.user!.id, req.body);
      SocketServer.getInstance()?.emitToUser(req.user!.id, SOCKET_EVENTS.DEVICE_REGISTERED, {
        deviceId: device.deviceId,
        deviceName: device.deviceName,
        platform: device.platform,
      });
      res.status(201).json({ success: true, data: device });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async replenishPreKeys(req: Request, res: Response): Promise<void> {
    try {
      const deviceId = req.params.deviceId as string;
      const data = await devicesService.replenishPreKeys(req.user!.id, deviceId, req.body);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getMyDevices(req: Request, res: Response): Promise<void> {
    try {
      const devices = await devicesService.getMyDevices(req.user!.id);
      res.status(200).json({ success: true, data: devices });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async revokeDevice(req: Request, res: Response): Promise<void> {
    try {
      const deviceId = req.params.deviceId as string;
      await devicesService.revokeDevice(req.user!.id, deviceId);
      SocketServer.getInstance()?.emitToUser(req.user!.id, SOCKET_EVENTS.DEVICE_REVOKED, { deviceId });
      res.status(200).json({ success: true, message: 'Device revoked successfully' });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getUserBundles(req: Request, res: Response): Promise<void> {
    try {
      const userId = req.params.userId as string;
      const bundles = await devicesService.getUserPreKeyBundles(req.user!.id, userId);
      res.status(200).json({ success: true, data: bundles });
    } catch (err: any) {
      res.status(403).json({ success: false, message: err.message });
    }
  }

  async getConversationBundles(req: Request, res: Response): Promise<void> {
    try {
      const conversationId = req.params.conversationId as string;
      const bundles = await devicesService.getConversationPreKeyBundles(req.user!.id, conversationId);
      res.status(200).json({ success: true, data: bundles });
    } catch (err: any) {
      res.status(403).json({ success: false, message: err.message });
    }
  }

  async getKeyBackup(req: Request, res: Response): Promise<void> {
    try {
      const backup = await devicesService.getKeyBackup(req.user!.id);
      res.status(200).json({ success: true, data: backup });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async upsertKeyBackup(req: Request, res: Response): Promise<void> {
    try {
      const data = await devicesService.upsertKeyBackup(req.user!.id, req.body);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
}

export const devicesController = new DevicesController();

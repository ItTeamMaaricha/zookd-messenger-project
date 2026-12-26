import { Request, Response, NextFunction } from 'express';
import { callsService } from './calls.service.js';
import { SocketServer } from '../../sockets/socket.server.js';
import { CallStatus, CallType, SOCKET_EVENTS } from '@messenger/shared';

export class CallsController {
  async getIceServers(_req: Request, res: Response): Promise<void> {
    const data = await callsService.resolveIceServers();
    res.status(200).json({ success: true, data });
  }

  async getSettings(req: Request, res: Response): Promise<void> {
    try {
      const data = await callsService.getCallSettings(req.user!.id);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async updateSettings(req: Request, res: Response): Promise<void> {
    try {
      const data = await callsService.updateCallSettings(req.user!.id, req.body || {});
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async translateSubtitle(req: Request, res: Response): Promise<void> {
    try {
      const { text, targetLang, sourceLang } = req.body || {};
      if (!text || !targetLang) {
        res.status(400).json({ success: false, message: 'text and targetLang are required' });
        return;
      }
      const data = await callsService.translateSubtitleText(
        String(text),
        String(targetLang),
        sourceLang ? String(sourceLang) : 'auto'
      );
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async initiate(req: Request, res: Response, _next: NextFunction): Promise<void> {
    try {
      const { recipientId, conversationId, clientRequestId, callType } = req.body;
      const resolvedCallType = callType === CallType.VIDEO ? CallType.VIDEO : CallType.AUDIO;
      const data = await callsService.initiateCall(
        req.user!.id,
        recipientId,
        conversationId,
        clientRequestId,
        resolvedCallType
      );
      SocketServer.getInstance()?.emitToUser(recipientId, SOCKET_EVENTS.CALL_INCOMING, {
        ...data,
        callId: data.id,
        callType: resolvedCallType,
        callerName: data.caller?.profile?.displayName || 'Zookd Friend',
      });
      res.status(201).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async initiateGroup(req: Request, res: Response): Promise<void> {
    try {
      const { conversationId, callType } = req.body;
      const resolvedCallType = callType === CallType.VIDEO ? CallType.VIDEO : CallType.AUDIO;
      const result = await callsService.initiateGroupCall(
        req.user!.id,
        conversationId,
        resolvedCallType
      );
      const socketServer = SocketServer.getInstance();
      if (socketServer) {
        for (const inviteeId of result.invitedUserIds) {
          socketServer.emitToUser(inviteeId, SOCKET_EVENTS.CALL_PARTICIPANT_INVITED, {
            callId: result.callSession.id,
            callSessionId: result.callSession.id,
            roomName: result.roomName,
            callType: resolvedCallType,
            keyEpoch: result.keyEpoch,
            inviterId: req.user!.id,
            conversationId,
          });
        }
      }
      res.status(201).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async upgradeVideo(req: Request, res: Response): Promise<void> {
    try {
      const callId = String(req.params.id);
      const data = await callsService.upgradeToVideo(req.user!.id, callId);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getById(req: Request, res: Response): Promise<void> {
    try {
      const data = await callsService.getCallById(req.user!.id, String(req.params.id));
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(404).json({ success: false, message: err.message });
    }
  }

  async escalate(req: Request, res: Response): Promise<void> {
    try {
      const callId = req.params.id as string;
      const { inviteeUserIds } = req.body;
      const result = await callsService.escalateToGroupCall(req.user!.id, callId, inviteeUserIds);

      const socketServer = SocketServer.getInstance();
      if (socketServer) {
        for (const uid of result.existingParticipantIds) {
          socketServer.emitToUser(uid, SOCKET_EVENTS.CALL_ESCALATED, {
            callId: result.callId,
            callSessionId: result.callSession?.id,
            roomName: result.roomName,
            callType: result.callType,
            keyEpoch: result.keyEpoch,
            participants: result.callSession?.participants || [],
          });
        }

        for (const inviteeId of result.invitedUserIds) {
          socketServer.emitToUser(inviteeId, SOCKET_EVENTS.CALL_PARTICIPANT_INVITED, {
            callId: result.callId,
            callSessionId: result.callSession?.id,
            roomName: result.roomName,
            callType: result.callType,
            keyEpoch: result.keyEpoch,
            inviterId: req.user!.id,
          });
        }
      }

      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async invite(req: Request, res: Response): Promise<void> {
    try {
      const callId = req.params.id as string;
      const { userId } = req.body;
      const result = await callsService.escalateToGroupCall(req.user!.id, callId, [userId]);

      const socketServer = SocketServer.getInstance();
      if (socketServer) {
        for (const uid of result.existingParticipantIds) {
          socketServer.emitToUser(uid, SOCKET_EVENTS.CALL_ESCALATED, {
            callId: result.callId,
            callSessionId: result.callSession?.id,
            roomName: result.roomName,
            callType: result.callType,
            keyEpoch: result.keyEpoch,
            participants: result.callSession?.participants || [],
          });
        }
        for (const inviteeId of result.invitedUserIds) {
          socketServer.emitToUser(inviteeId, SOCKET_EVENTS.CALL_PARTICIPANT_INVITED, {
            callId: result.callId,
            callSessionId: result.callSession?.id,
            roomName: result.roomName,
            callType: result.callType,
            keyEpoch: result.keyEpoch,
            inviterId: req.user!.id,
          });
        }
      }

      res.status(200).json({ success: true, data: result });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getToken(req: Request, res: Response): Promise<void> {
    try {
      const callId = req.params.id as string;
      const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId : undefined;
      const data = await callsService.mintLiveKitToken(req.user!.id, callId, deviceId);
      if (data.transport === 'WEBRTC_MESH' && Array.isArray(data.participants)) {
        const socketServer = SocketServer.getInstance();
        if (socketServer) {
          for (const p of data.participants) {
            if (p.userId !== req.user!.id) {
              socketServer.emitToUser(p.userId, SOCKET_EVENTS.CALL_PARTICIPANT_JOINED, {
                callId: data.callId,
                callSessionId: data.callSessionId,
                userId: req.user!.id,
                transport: 'WEBRTC_MESH',
                participants: data.participants,
              });
            }
          }
        }
      }
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async accept(req: Request, res: Response): Promise<void> {
    try {
      const callId = String(req.params.id);
      const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId : undefined;
      const data = await callsService.respondToCall(req.user!.id, callId, 'ACCEPT', deviceId);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async reject(req: Request, res: Response): Promise<void> {
    try {
      const callId = String(req.params.id);
      const data = await callsService.respondToCall(req.user!.id, callId, 'REJECT');
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async cancel(req: Request, res: Response): Promise<void> {
    try {
      const callId = String(req.params.id);
      const data = await callsService.cancelCall(req.user!.id, callId);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async end(req: Request, res: Response): Promise<void> {
    try {
      const callId = String(req.params.id);
      const durationSeconds =
        typeof req.body?.durationSeconds === 'number' ? req.body.durationSeconds : undefined;
      const data = await callsService.updateCallState(
        req.user!.id,
        callId,
        CallStatus.ENDED,
        durationSeconds
      );
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async removeParticipant(req: Request, res: Response): Promise<void> {
    try {
      const callId = String(req.params.id);
      const targetUserId = String(req.params.userId);
      const data = await callsService.removeParticipant(req.user!.id, callId, targetUserId);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async publishKeys(req: Request, res: Response): Promise<void> {
    try {
      const callId = String(req.params.id);
      const data = await callsService.publishCallKeyEnvelopes(req.user!.id, callId, req.body);
      res.status(201).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getKeys(req: Request, res: Response): Promise<void> {
    try {
      const callId = String(req.params.id);
      const deviceId =
        typeof req.query.deviceId === 'string' && req.query.deviceId.trim()
          ? req.query.deviceId.trim()
          : undefined;
      const epoch =
        typeof req.query.epoch === 'string' && req.query.epoch.trim()
          ? Number(req.query.epoch)
          : undefined;
      const data = await callsService.getCallKeyEnvelopes(req.user!.id, callId, deviceId, epoch);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(403).json({ success: false, message: err.message });
    }
  }

  async updateState(req: Request, res: Response, _next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const { status, durationSeconds } = req.body;
      const data = await callsService.updateCallState(req.user!.id, id, status, durationSeconds);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getHistory(req: Request, res: Response, _next: NextFunction): Promise<void> {
    try {
      const data = await callsService.getCallHistory(req.user!.id);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async getActive(req: Request, res: Response): Promise<void> {
    try {
      const data = await callsService.getActiveCall(req.user!.id);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async respond(req: Request, res: Response): Promise<void> {
    try {
      const callId = req.params.id as string;
      const action = req.body?.action === 'REJECT' ? 'REJECT' : 'ACCEPT';
      const deviceId = typeof req.body?.deviceId === 'string' ? req.body.deviceId : undefined;
      const data = await callsService.respondToCall(req.user!.id, callId, action, deviceId);
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async respondToGroupInvitation(req: Request, res: Response): Promise<void> {
    try {
      const callSessionId = String(req.params.id);
      const action = req.body?.action === 'ACCEPT' ? 'ACCEPT' : 'REJECT';
      const data = await callsService.respondToGroupInvitation(
        req.user!.id,
        callSessionId,
        action
      );
      res.status(200).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }
}

export const callsController = new CallsController();

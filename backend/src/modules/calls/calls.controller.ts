import { Request, Response, NextFunction } from 'express';
import { callsService } from './calls.service.js';
import { SocketServer } from '../../sockets/socket.server.js';
import { SOCKET_EVENTS } from '@messenger/shared';

export class CallsController {
  async getIceServers(_req: Request, res: Response): Promise<void> {
    res.status(200).json({ success: true, data: callsService.getIceServers() });
  }

  async initiate(req: Request, res: Response, _next: NextFunction): Promise<void> {
    try {
      const { recipientId, conversationId } = req.body;
      const data = await callsService.initiateCall(req.user!.id, recipientId, conversationId);
      SocketServer.getInstance()?.emitToUser(recipientId, SOCKET_EVENTS.CALL_INCOMING, {
        ...data,
        callId: data.id,
        callerName: data.caller?.profile?.displayName || 'Zookd Friend',
      });
      res.status(201).json({ success: true, data });
    } catch (err: any) {
      res.status(400).json({ success: false, message: err.message });
    }
  }

  async initiateGroup(req: Request, res: Response): Promise<void> {
    try {
      const { conversationId } = req.body;
      const result = await callsService.initiateGroupCall(req.user!.id, conversationId);
      const socketServer = SocketServer.getInstance();
      if (socketServer) {
        for (const inviteeId of result.invitedUserIds) {
          socketServer.emitToUser(inviteeId, SOCKET_EVENTS.CALL_PARTICIPANT_INVITED, {
            callId: result.callSession.id,
            callSessionId: result.callSession.id,
            roomName: result.roomName,
            e2eeKeySalt: result.e2eeKeySalt,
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

  async escalate(req: Request, res: Response): Promise<void> {
    try {
      const callId = req.params.id as string;
      const { inviteeUserIds } = req.body;
      const result = await callsService.escalateToGroupCall(req.user!.id, callId, inviteeUserIds);

      const socketServer = SocketServer.getInstance();
      if (socketServer) {
        // Notify existing P2P participants to transition seamlessly to the LiveKit SFU room
        for (const uid of result.existingParticipantIds) {
          socketServer.emitToUser(uid, SOCKET_EVENTS.CALL_ESCALATED, {
            callId: result.callId,
            callSessionId: result.callSession?.id,
            roomName: result.roomName,
            e2eeKeySalt: result.e2eeKeySalt,
            participants: result.callSession?.participants || [],
          });
        }

        // Notify newly invited participants
        for (const inviteeId of result.invitedUserIds) {
          socketServer.emitToUser(inviteeId, SOCKET_EVENTS.CALL_PARTICIPANT_INVITED, {
            callId: result.callId,
            callSessionId: result.callSession?.id,
            roomName: result.roomName,
            e2eeKeySalt: result.e2eeKeySalt,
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
            e2eeKeySalt: result.e2eeKeySalt,
            participants: result.callSession?.participants || [],
          });
        }
        for (const inviteeId of result.invitedUserIds) {
          socketServer.emitToUser(inviteeId, SOCKET_EVENTS.CALL_PARTICIPANT_INVITED, {
            callId: result.callId,
            callSessionId: result.callSession?.id,
            roomName: result.roomName,
            e2eeKeySalt: result.e2eeKeySalt,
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
      const data = await callsService.mintLiveKitToken(req.user!.id, callId);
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
      const data = await callsService.respondToCall(req.user!.id, callId, action);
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

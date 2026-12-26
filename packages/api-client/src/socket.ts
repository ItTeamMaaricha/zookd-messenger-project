import { io, Socket } from 'socket.io-client';
import { SOCKET_EVENTS, SocketEventName } from '@messenger/shared';

export interface SocketManagerOptions {
  url: string;
  getAccessToken: () => Promise<string | null> | string | null;
}

export type SocketEventHandler<T = any> = (data: T) => void;

export class MessengerSocketManager {
  private socket: Socket | null = null;
  private connectingPromise: Promise<Socket> | null = null;
  private url: string;
  private getAccessToken: () => Promise<string | null> | string | null;
  private eventListeners = new Map<string, Set<SocketEventHandler>>();

  constructor(options: SocketManagerOptions) {
    this.url = options.url;
    this.getAccessToken = options.getAccessToken;
  }

  async connect(): Promise<Socket> {
    if (this.socket?.connected) {
      return this.socket;
    }
    if (this.socket && !this.socket.connected) {
      this.socket.connect();
      return this.socket;
    }
    if (this.connectingPromise) {
      return this.connectingPromise;
    }

    this.connectingPromise = (async () => {
      try {
        this.socket = io(this.url, {
          auth: (cb) => {
            Promise.resolve(this.getAccessToken())
              .then((token) => cb({ token }))
              .catch(() => cb({ token: null }));
          },
          transports: ['websocket', 'polling'],
          autoConnect: true,
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelay: 1000,
          reconnectionDelayMax: 10000,
        });

        this.socket.on('connect', () => {
          this.eventListeners.forEach((handlers, event) => {
            handlers.forEach((handler) => {
              this.socket?.off(event, handler);
              this.socket?.on(event, handler);
            });
          });
        });

        return this.socket;
      } finally {
        this.connectingPromise = null;
      }
    })();

    return this.connectingPromise;
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }

  isConnected(): boolean {
    return this.socket?.connected ?? false;
  }

  on<T = any>(event: SocketEventName | string, handler: SocketEventHandler<T>): () => void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set());
    }
    this.eventListeners.get(event)!.add(handler);

    if (this.socket) {
      this.socket.on(event, handler);
    }

    return () => {
      this.off(event, handler);
    };
  }

  off<T = any>(event: SocketEventName | string, handler: SocketEventHandler<T>): void {
    const handlers = this.eventListeners.get(event);
    if (handlers) {
      handlers.delete(handler);
      if (handlers.size === 0) {
        this.eventListeners.delete(event);
      }
    }
    if (this.socket) {
      this.socket.off(event, handler);
    }
  }

  emit(event: SocketEventName | string, data: any): void {
    if (this.socket) {
      this.socket.emit(event, data);
    }
  }

  // Helper convenience methods
  joinConversation(conversationId: string): void {
    this.emit('conversation:join', { conversationId });
  }

  leaveConversation(conversationId: string): void {
    this.emit('conversation:leave', { conversationId });
  }

  startTyping(conversationId: string, activity?: string): void {
    this.emit(SOCKET_EVENTS.TYPING_START, activity ? { conversationId, activity } : { conversationId });
  }

  stopTyping(conversationId: string): void {
    this.emit(SOCKET_EVENTS.TYPING_STOP, { conversationId });
  }

  markDelivered(messageId: string, conversationId: string): void {
    this.emit(SOCKET_EVENTS.MESSAGE_DELIVERED, { messageId, conversationId });
  }

  markRead(messageId: string, conversationId: string): void {
    this.emit(SOCKET_EVENTS.MESSAGE_READ, { messageId, conversationId });
  }

  // WebRTC Audio call signaling helpers
  sendCallRinging(callId: string, callerId: string): void {
    this.emit(SOCKET_EVENTS.CALL_RINGING, { callId, targetUserId: callerId });
  }

  sendCallAccept(callId: string, callerId: string, deviceId?: string): void {
    this.emit(SOCKET_EVENTS.CALL_ACCEPT, { callId, targetUserId: callerId, ...(deviceId ? { deviceId } : {}) });
  }

  sendCallOffer(callId: string, recipientId: string, sdp: any): void {
    const payload = sdp && typeof sdp === 'object' ? { type: sdp.type, sdp: sdp.sdp } : sdp;
    this.emit(SOCKET_EVENTS.CALL_OFFER, { callId, targetUserId: recipientId, payload });
  }

  sendCallAnswer(callId: string, callerId: string, sdp: any): void {
    const payload = sdp && typeof sdp === 'object' ? { type: sdp.type, sdp: sdp.sdp } : sdp;
    this.emit(SOCKET_EVENTS.CALL_ANSWER, { callId, targetUserId: callerId, payload });
  }

  sendIceCandidate(callId: string, targetUserId: string, candidate: any): void {
    const payload =
      candidate && typeof candidate === 'object'
        ? {
            candidate: candidate.candidate,
            sdpMid: candidate.sdpMid ?? null,
            sdpMLineIndex: candidate.sdpMLineIndex ?? null,
            ...(candidate.usernameFragment ? { usernameFragment: candidate.usernameFragment } : {}),
          }
        : candidate;
    this.emit(SOCKET_EVENTS.CALL_ICE_CANDIDATE, { callId, targetUserId, payload });
  }

  rejectCall(callId: string, targetUserId: string): void {
    this.emit(SOCKET_EVENTS.CALL_REJECT, { callId, targetUserId });
  }

  cancelCall(callId: string, targetUserId: string): void {
    this.emit(SOCKET_EVENTS.CALL_CANCEL, { callId, targetUserId });
  }

  reportBusy(callId: string, targetUserId: string): void {
    this.emit(SOCKET_EVENTS.CALL_BUSY, { callId, targetUserId });
  }

  toggleMute(callId: string, targetUserId: string, isMuted: boolean): void {
    this.emit(SOCKET_EVENTS.CALL_MUTE, { callId, targetUserId, isMuted });
  }

  sendCallMediaState(
    callId: string,
    state: {
      targetUserId?: string;
      callSessionId?: string;
      isMuted?: boolean;
      isVideoEnabled?: boolean;
      isScreenSharing?: boolean;
      callType?: 'AUDIO' | 'VIDEO';
    }
  ): void {
    this.emit(SOCKET_EVENTS.CALL_MEDIA_STATE, { callId, ...state });
  }

  sendCallUpgradeVideo(callId: string, targetUserId?: string): void {
    this.emit(SOCKET_EVENTS.CALL_UPGRADE_VIDEO, { callId, targetUserId });
  }

  sendCallMediaRelay(data: {
    callId: string;
    targetUserId: string;
    kind: 'audio' | 'video' | 'control';
    seq: number;
    ts: number;
    payload: string;
    iv?: string;
    enc?: boolean;
  }): void {
    this.emit(SOCKET_EVENTS.CALL_MEDIA_RELAY, data);
  }

  sendCallSubtitle(data: {
    callId: string;
    targetUserId?: string;
    callSessionId?: string;
    speakerName?: string;
    kind: 'caption' | 'control';
    sourceLang?: string;
    isFinal?: boolean;
    seq: number;
    ts: number;
    payload: string;
    iv?: string;
    enc?: boolean;
  }): void {
    this.emit(SOCKET_EVENTS.CALL_SUBTITLE, data);
  }

  endCall(callId: string, targetUserId: string, durationSeconds?: number): void {
    this.emit(SOCKET_EVENTS.CALL_END, { callId, targetUserId, durationSeconds });
  }
}


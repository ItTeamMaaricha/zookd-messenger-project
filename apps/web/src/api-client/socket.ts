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
      const token = await this.getAccessToken();
      this.socket.auth = { token };
      this.socket.connect();
      return this.socket;
    }
    if (this.connectingPromise) {
      return this.connectingPromise;
    }

    this.connectingPromise = (async () => {
      try {
        const token = await this.getAccessToken();

        this.socket = io(this.url, {
          auth: { token },
          transports: ['websocket', 'polling'],
          autoConnect: true,
          reconnection: true,
          reconnectionAttempts: 10,
          reconnectionDelay: 1000,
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
  sendCallOffer(callId: string, recipientId: string, sdp: any): void {
    this.emit(SOCKET_EVENTS.CALL_OFFER, { callId, targetUserId: recipientId, payload: sdp });
  }

  sendCallAnswer(callId: string, callerId: string, sdp: any): void {
    this.emit(SOCKET_EVENTS.CALL_ANSWER, { callId, targetUserId: callerId, payload: sdp });
  }

  sendIceCandidate(callId: string, targetUserId: string, candidate: any): void {
    this.emit(SOCKET_EVENTS.CALL_ICE_CANDIDATE, { callId, targetUserId, payload: candidate });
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

  endCall(callId: string, targetUserId: string, durationSeconds?: number): void {
    this.emit(SOCKET_EVENTS.CALL_END, { callId, targetUserId, durationSeconds });
  }
}


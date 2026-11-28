import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { MessengerSocketManager } from '@messenger/api-client';
import { SOCKET_EVENTS, CallRecord, Message } from '@messenger/shared';
import { useAuth } from './AuthContext';

interface SocketContextType {
  socket: MessengerSocketManager | null;
  isConnected: boolean;
  activeCall: CallRecord | null;
  incomingCall: CallRecord | null;
  initiateAudioCall: (recipientId: string, conversationId?: string) => Promise<void>;
  acceptCall: () => void;
  rejectCall: () => void;
  endCall: () => void;
}

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'https://zookd-messenger-project.onrender.com';

const SocketContext = createContext<SocketContextType | null>(null);

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, api, logout } = useAuth();
  const [socket, setSocket] = useState<MessengerSocketManager | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [activeCall, setActiveCall] = useState<CallRecord | null>(null);
  const [incomingCall, setIncomingCall] = useState<CallRecord | null>(null);
  const socketRef = useRef<MessengerSocketManager | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (!user) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocket(null);
      setIsConnected(false);
      return;
    }

    const socketManager = new MessengerSocketManager({
      url: SOCKET_URL,
      getAccessToken: () => api.getAccessToken(),
    });

    socketRef.current = socketManager;
    setSocket(socketManager);

    socketManager.connect().then((s) => {
      setIsConnected(s.connected);
      s.on('connect', () => setIsConnected(true));
      s.on('disconnect', () => setIsConnected(false));
    });

    // Handle account eviction (if user was permanently deleted)
    socketManager.on(SOCKET_EVENTS.ACCOUNT_DELETED, async () => {
      alert('Your account has been permanently deleted.');
      await logout();
    });

    // Handle incoming audio call
    socketManager.on(SOCKET_EVENTS.CALL_INCOMING, (call: CallRecord) => {
      setIncomingCall(call);
    });

    socketManager.on(SOCKET_EVENTS.CALL_ACCEPT, async () => {
      if (activeCall) {
        setActiveCall((prev) => (prev ? { ...prev, status: 'CONNECTED' as any } : null));
      }
    });

    socketManager.on(SOCKET_EVENTS.CALL_REJECT, () => {
      cleanupCall();
    });

    socketManager.on(SOCKET_EVENTS.CALL_END, () => {
      cleanupCall();
    });

    return () => {
      socketManager.disconnect();
    };
  }, [user]);

  const cleanupCall = () => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    setActiveCall(null);
    setIncomingCall(null);
  };

  const initiateAudioCall = async (recipientId: string, conversationId?: string) => {
    if (!socketRef.current) return;
    try {
      const res = await api.initiateCall(recipientId, conversationId);
      if (res.success && res.data) {
        setActiveCall(res.data);

        // Get microphone stream
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          localStreamRef.current = stream;
        } catch (mediaErr) {
          console.warn('Microphone permission not granted or available in this context:', mediaErr);
        }

        socketRef.current.emit(SOCKET_EVENTS.CALL_INITIATE, {
          recipientId,
          conversationId,
        });
      }
    } catch (err: any) {
      alert(err.message || 'Failed to start call');
    }
  };

  const acceptCall = () => {
    if (!incomingCall || !socketRef.current) return;
    socketRef.current.emit(SOCKET_EVENTS.CALL_ACCEPT, {
      callId: incomingCall.id,
      targetUserId: incomingCall.callerId,
    });
    setActiveCall({ ...incomingCall, status: 'CONNECTED' as any });
    setIncomingCall(null);
  };

  const rejectCall = () => {
    if (!incomingCall || !socketRef.current) return;
    socketRef.current.rejectCall(incomingCall.id, incomingCall.callerId);
    setIncomingCall(null);
  };

  const endCall = () => {
    if (!activeCall || !socketRef.current) return;
    const targetUserId = activeCall.callerId === user?.id ? activeCall.recipientId : activeCall.callerId;
    socketRef.current.endCall(activeCall.id, targetUserId);
    cleanupCall();
  };

  return (
    <SocketContext.Provider
      value={{
        socket,
        isConnected,
        activeCall,
        incomingCall,
        initiateAudioCall,
        acceptCall,
        rejectCall,
        endCall,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) throw new Error('useSocket must be used within SocketProvider');
  return context;
};


import React, { createContext, useContext, useEffect, useState, useRef, useMemo } from 'react';
import { Room, RoomEvent, Track, ExternalE2EEKeyProvider } from 'livekit-client';
import { MessengerSocketManager } from '@messenger/api-client';
import {
  CALL_QUALITY_THRESHOLDS,
  CallKeyExchangeState,
  CallMode,
  CallQualityLevel,
  CallRecord,
  CallStatus,
  CallTelemetryMetrics,
  DEFAULT_CALL_RING_TIMEOUT_SECONDS,
  SOCKET_EVENTS,
} from '@messenger/shared';
import { useAuth } from './AuthContext';
import { webE2ee } from '../lib/e2eeClient';

export interface ActiveCallParticipant {
  userId: string;
  name: string;
  isMuted: boolean;
  isSpeaking: boolean;
}

export interface IncomingInvitePayload {
  callId: string;
  callSessionId?: string;
  roomName?: string;
  e2eeKeySalt?: string;
  inviterId: string;
  conversationId?: string;
  isGroupInvite: boolean;
  callRecord?: CallRecord;
}

interface SocketContextType {
  socket: MessengerSocketManager | null;
  isConnected: boolean;
  activeCall: CallRecord | null;
  incomingCall: IncomingInvitePayload | null;
  callMode: CallMode;
  isMuted: boolean;
  networkQuality: 'GOOD' | 'FAIR' | 'POOR';
  callTelemetry: CallTelemetryMetrics | null;
  keyState: CallKeyExchangeState;
  sfuParticipants: ActiveCallParticipant[];
  audioDevices: MediaDeviceInfo[];
  selectedSinkId: string;
  callNotice: string | null;
  isCallMinimized: boolean;
  initiateAudioCall: (recipientId: string, conversationId?: string) => Promise<void>;
  initiateGroupAudioCall: (conversationId: string) => Promise<void>;
  escalateCallToGroup: (inviteeUserIds: string[]) => Promise<void>;
  removeCallParticipant: (targetUserId: string) => Promise<void>;
  acceptCall: () => Promise<void>;
  rejectCall: () => Promise<void>;
  endCall: () => void;
  minimizeCall: () => void;
  restoreCall: () => void;
  toggleMute: () => void;
  selectAudioOutput: (deviceId: string) => Promise<void>;
  clearCallNotice: () => void;
}

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'https://zookd-messenger-api.onrender.com';

const SocketContext = createContext<SocketContextType | null>(null);

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, api, logout } = useAuth();
  const [socket, setSocket] = useState<MessengerSocketManager | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [activeCall, setActiveCall] = useState<CallRecord | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingInvitePayload | null>(null);
  const [callMode, setCallMode] = useState<CallMode>(CallMode.P2P);
  const [isMuted, setIsMuted] = useState(false);
  const [networkQuality, setNetworkQuality] = useState<'GOOD' | 'FAIR' | 'POOR'>('GOOD');
  const [callTelemetry, setCallTelemetry] = useState<CallTelemetryMetrics | null>(null);
  const [keyState, setKeyState] = useState<CallKeyExchangeState>('pending');
  const [lowDataMode, setLowDataMode] = useState(false);
  const [sfuParticipants, setSfuParticipants] = useState<ActiveCallParticipant[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedSinkId, setSelectedSinkId] = useState<string>('default');
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const [isCallMinimized, setIsCallMinimized] = useState(false);

  const socketRef = useRef<MessengerSocketManager | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const meshPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const meshPendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const livekitRoomRef = useRef<Room | null>(null);
  const livekitKeyProviderRef = useRef<ExternalE2EEKeyProvider | null>(null);
  const currentCallKeyRef = useRef<string | null>(null);
  const currentKeyEpochRef = useRef<number>(1);
  const statsHistoryRef = useRef<Array<{ rttMs: number; jitterMs: number; packetLossPct: number }>>([]);
  const lowDataModeRef = useRef(false);
  lowDataModeRef.current = lowDataMode;
  const sfuAudioElementsRef = useRef<Map<string, HTMLMediaElement>>(new Map());
  const activeCallRef = useRef<CallRecord | null>(null);
  const incomingCallRef = useRef<IncomingInvitePayload | null>(null);
  const missedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const statsIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const callStartedAtRef = useRef<number | null>(null);
  const userRef = useRef(user);
  userRef.current = user;
  const creatingOfferForCallRef = useRef<string | null>(null);
  const pendingOfferRef = useRef<{ callId: string; callerId: string; payload: any } | null>(null);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    incomingCallRef.current = incomingCall;
  }, [incomingCall]);

  // Create hidden remote audio sink element once
  useEffect(() => {
    const audio = new Audio();
    audio.autoplay = true;
    remoteAudioRef.current = audio;
    return () => {
      audio.pause();
      audio.srcObject = null;
    };
  }, []);

  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);

  const showIncomingOsCallNotification = async (
    callId: string,
    callerName: string,
    isGroupInvite = false
  ) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (window.Notification.permission !== 'granted') return;
    const title = isGroupInvite
      ? `Incoming Group Call • ${callerName}`
      : `Incoming Voice Call • ${callerName}`;
    const body = 'Accept or Hang up directly from this notification';
    const tag = `call-${callId}`;

    try {
      const reg = swRegRef.current || (await navigator.serviceWorker?.getRegistration?.('/sw-notifications.js'));
      if (reg) {
        swRegRef.current = reg;
        await reg.showNotification(title, {
          body,
          tag,
          requireInteraction: true,
          data: { callId, isGroupInvite },
          actions: [
            { action: 'ACCEPT', title: 'Accept' },
            { action: 'DECLINE', title: 'Hang up' },
          ],
        } as any);
        return;
      }
    } catch {}

    try {
      const browserNotif = new window.Notification(title, {
        body: 'Click to open Zookd Messenger',
        tag,
        requireInteraction: true,
      });
      browserNotif.onclick = () => {
        window.focus();
        browserNotif.close();
      };
    } catch {}
  };

  const closeIncomingOsCallNotification = async (callId?: string) => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    try {
      const reg = swRegRef.current || (await navigator.serviceWorker.getRegistration('/sw-notifications.js'));
      if (!reg) return;
      const list = await reg.getNotifications(callId ? { tag: `call-${callId}` } : undefined);
      list.forEach((n) => n.close());
    } catch {}
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw-notifications.js')
        .then((reg) => {
          swRegRef.current = reg;
        })
        .catch(() => {});
    }
    if (user?.id && 'Notification' in window && window.Notification.permission === 'default') {
      window.Notification.requestPermission().catch(() => {});
    }
  }, [user?.id]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg || msg.type !== 'CALL_NOTIFICATION_ACTION') return;
      const curInvite = incomingCallRef.current;
      const targetCallId = msg.data?.callId || curInvite?.callId;
      if (!targetCallId) return;
      if (msg.action === 'DECLINE') {
        if (curInvite && curInvite.callId === targetCallId) {
          void rejectCall();
        } else {
          void api.respondToCall(targetCallId, 'REJECT').catch(() => {});
        }
      } else if (msg.action === 'ACCEPT') {
        if (curInvite && curInvite.callId === targetCallId) {
          void acceptCall();
        }
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, []);

  const refreshAudioDevices = async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      setAudioDevices(devs.filter((d) => d.kind === 'audiooutput'));
    } catch {}
  };

  const cleanupP2POnly = () => {
    if (statsIntervalRef.current) {
      clearInterval(statsIntervalRef.current);
      statsIntervalRef.current = null;
    }
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }
    pendingIceRef.current = [];
    pendingOfferRef.current = null;
    creatingOfferForCallRef.current = null;
  };

  const cleanupCall = () => {
    if (missedTimerRef.current) {
      clearTimeout(missedTimerRef.current);
      missedTimerRef.current = null;
    }
    cleanupP2POnly();
    meshPeersRef.current.forEach((pc) => {
      try {
        pc.close();
      } catch {}
    });
    meshPeersRef.current.clear();
    meshPendingIceRef.current.clear();
    if (livekitRoomRef.current) {
      livekitRoomRef.current.disconnect().catch(() => {});
      livekitRoomRef.current = null;
    }
    sfuAudioElementsRef.current.forEach((el) => {
      el.pause();
      el.remove();
    });
    sfuAudioElementsRef.current.clear();
    setSfuParticipants([]);
    setActiveCall(null);
    setIncomingCall(null);
    void closeIncomingOsCallNotification();
    setCallMode(CallMode.P2P);
    setIsMuted(false);
    setIsCallMinimized(false);
    setNetworkQuality('GOOD');
    setCallTelemetry(null);
    setKeyState('pending');
    currentCallKeyRef.current = null;
    currentKeyEpochRef.current = 1;
    livekitKeyProviderRef.current = null;
    statsHistoryRef.current = [];
    callStartedAtRef.current = null;
  };

  useEffect(() => {
    if (!user?.id) return;
    api
      .getCallSettings()
      .then((res) => {
        if (res.success && res.data) {
          setLowDataMode(Boolean(res.data.lowDataMode));
        }
      })
      .catch(() => {});
  }, [user?.id, api]);

  const prepareWebCallMediaKey = async (
    callId: string,
    epoch: number,
    participantUserIds: string[],
    publishIfInitiator: boolean,
    reason = 'CALL_KEY_EXCHANGE'
  ): Promise<string | null> => {
    const myId = userRef.current?.id;
    if (!myId) return null;
    setKeyState('exchanging');
    try {
      if (publishIfInitiator) {
        const published = await webE2ee.createAndPublishCallKey(
          api,
          myId,
          callId,
          epoch,
          participantUserIds,
          reason
        );
        currentCallKeyRef.current = published.callKeyB64;
        currentKeyEpochRef.current = epoch;
        setKeyState('ready');
        return published.callKeyB64;
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        const res = await webE2ee.retrieveCallMediaKey(api, myId, callId, epoch).catch(() => null);
        if (res?.callKeyB64) {
          currentCallKeyRef.current = res.callKeyB64;
          currentKeyEpochRef.current = res.epoch;
          setKeyState('ready');
          return res.callKeyB64;
        }
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 400));
        }
      }
      setKeyState('failed');
      return null;
    } catch {
      setKeyState('failed');
      return null;
    }
  };

  const createPeerConnection = async (callId: string, targetUserId: string) => {
    if (peerConnectionRef.current && peerConnectionRef.current.signalingState !== 'closed') {
      return peerConnectionRef.current;
    }

    let iceServers: RTCIceServer[] = [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    ];
    try {
      const iceRes = await api.getIceServers();
      if (iceRes.success && iceRes.data?.iceServers?.length) {
        iceServers = iceRes.data.iceServers;
      }
    } catch {}

    const pc = new RTCPeerConnection({ iceServers });
    peerConnectionRef.current = pc;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      localStreamRef.current = stream;
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      refreshAudioDevices();
    } catch (mediaErr: any) {
      setCallNotice('Microphone access unavailable; listen-only audio mode enabled.');
      try {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      } catch {}
      console.warn('Microphone capture warning:', mediaErr);
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && socketRef.current) {
        socketRef.current.sendIceCandidate(callId, targetUserId, event.candidate.toJSON());
      }
    };

    pc.ontrack = (event) => {
      const remoteStream =
        event.streams && event.streams[0]
          ? event.streams[0]
          : new MediaStream([event.track]);
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStream;
        remoteAudioRef.current.play().catch(() => {});
      }
      if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
      setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setNetworkQuality('GOOD');
        if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
        setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
      } else if (pc.connectionState === 'failed') {
        setNetworkQuality('POOR');
      }
    };

    pc.oniceconnectionstatechange = async () => {
      const state = pc.iceConnectionState;
      if (state === 'connected' || state === 'completed') {
        setNetworkQuality('GOOD');
        if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
        setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
      } else if (state === 'disconnected') {
        setNetworkQuality('POOR');
        // Attempt ICE restart
        try {
          const offer = await pc.createOffer({ iceRestart: true });
          await pc.setLocalDescription(offer);
          socketRef.current?.sendCallOffer(callId, targetUserId, offer);
        } catch {}
      } else if (state === 'failed') {
        setNetworkQuality('POOR');
      }
    };

    // Network quality telemetry via WebRTC getStats()
    statsIntervalRef.current = setInterval(async () => {
      if (!peerConnectionRef.current) return;
      try {
        const stats = await peerConnectionRef.current.getStats();
        stats.forEach((report) => {
          if (report.type === 'candidate-pair' && report.state === 'succeeded') {
            const rtt = report.currentRoundTripTime ?? 0;
            if (rtt > 0.35) setNetworkQuality('POOR');
            else if (rtt > 0.15) setNetworkQuality('FAIR');
            else setNetworkQuality('GOOD');
          }
        });
      } catch {}
    }, 2500);

    return pc;
  };

  const createMeshPeerConnection = async (callId: string, peerUserId: string) => {
    const existing = meshPeersRef.current.get(peerUserId);
    if (existing && existing.signalingState !== 'closed') {
      return existing;
    }

    let iceServers: RTCIceServer[] = [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    ];
    try {
      const iceRes = await api.getIceServers();
      if (iceRes.success && iceRes.data?.iceServers?.length) {
        iceServers = iceRes.data.iceServers;
      }
    } catch {}

    const pc = new RTCPeerConnection({ iceServers });
    meshPeersRef.current.set(peerUserId, pc);

    if (!localStreamRef.current && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        localStreamRef.current = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      } catch {}
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        track.enabled = !isMuted;
        pc.addTrack(track, localStreamRef.current!);
      });
    } else {
      try {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      } catch {}
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && socketRef.current) {
        socketRef.current.sendIceCandidate(callId, peerUserId, event.candidate.toJSON());
      }
    };

    pc.ontrack = (event) => {
      const remoteStream =
        event.streams && event.streams[0] ? event.streams[0] : new MediaStream([event.track]);
      const existingEl = sfuAudioElementsRef.current.get(peerUserId);
      const audio = (existingEl as HTMLAudioElement | undefined) || new Audio();
      audio.autoplay = true;
      audio.srcObject = remoteStream;
      if (!existingEl) {
        sfuAudioElementsRef.current.set(peerUserId, audio);
        document.body.appendChild(audio);
      }
      audio.play().catch(() => {});
      if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
      setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setNetworkQuality('GOOD');
        if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
        setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
      }
    };

    return pc;
  };

  const connectToLiveKitRoom = async (callId: string) => {
    const myId = userRef.current?.id;
    const localDeviceId = myId ? await webE2ee.getLocalDeviceId(myId) : undefined;
    const tokenRes = await api.getCallToken(callId, localDeviceId);
    if (!tokenRes.success || !tokenRes.data) {
      throw new Error(tokenRes.message || 'Unable to obtain group call session');
    }

    const tokenData: any = tokenRes.data;
    const epoch: number = tokenData.keyEpoch || 1;
    const participantsList = Array.isArray(tokenData.participants) ? tokenData.participants : [];
    const participantIds = participantsList.map((p: any) => p.userId).filter(Boolean);
    const isInitiator = activeCallRef.current?.callerId === myId;

    let callKeyB64 = currentCallKeyRef.current;
    if (!callKeyB64 || currentKeyEpochRef.current < epoch) {
      callKeyB64 = await prepareWebCallMediaKey(
        callId,
        epoch,
        participantIds,
        Boolean(isInitiator),
        'SFU_ROOM_JOIN'
      );
    }

    if (tokenData.transport === 'WEBRTC_MESH' || !tokenData.token || !tokenData.livekitUrl) {
      const curPeerId =
        activeCallRef.current?.callerId === myId
          ? activeCallRef.current?.recipientId
          : activeCallRef.current?.callerId;
      if (peerConnectionRef.current && curPeerId && !meshPeersRef.current.has(curPeerId)) {
        meshPeersRef.current.set(curPeerId, peerConnectionRef.current);
        peerConnectionRef.current = null;
      }

      if (participantsList.length > 0) {
        setSfuParticipants(
          participantsList.map((p: any) => ({
            userId: p.userId,
            name: p.user?.profile?.displayName || (p.userId === myId ? 'You' : 'Participant'),
            isMuted: false,
            isSpeaking: false,
          }))
        );
      }

      setCallMode(CallMode.SFU_GROUP);

      for (const p of participantsList) {
        if (p.userId && p.userId !== myId && p.status === 'JOINED' && !meshPeersRef.current.has(p.userId)) {
          const pc = await createMeshPeerConnection(callId, p.userId);
          if (!pc.localDescription) {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            socketRef.current?.sendCallOffer(callId, p.userId, offer);
          }
        }
      }

      if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
      setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
      return;
    }

    if (!callKeyB64) {
      setKeyState('failed');
      throw new Error('End-to-end call encryption key could not be verified. Call aborted.');
    }

    const { token, livekitUrl, roomName } = tokenData;

    const roomOptions: any = {
      adaptiveStream: false,
      dynacast: true,
    };

    // Enable client-side SFU E2EE via WebRTC Encoded Transforms when supported by browser
    if (typeof (window as any).RTCRtpScriptTransform !== 'undefined') {
      try {
        const keyProvider = new ExternalE2EEKeyProvider();
        livekitKeyProviderRef.current = keyProvider;
        await keyProvider.setKey(callKeyB64);
        roomOptions.e2ee = {
          keyProvider,
          worker: new Worker(new URL('livekit-client/e2ee-worker', import.meta.url), { type: 'module' }),
        };
      } catch {
        setKeyState('failed');
        throw new Error('Failed to initialize browser media frame encryption worker');
      }
    }

    const room = new Room(roomOptions);
    livekitRoomRef.current = room;

    const syncParticipants = () => {
      const list: ActiveCallParticipant[] = [
        {
          userId: room.localParticipant.identity,
          name: room.localParticipant.name || 'You',
          isMuted: !room.localParticipant.isMicrophoneEnabled,
          isSpeaking: room.localParticipant.isSpeaking,
        },
      ];
      room.remoteParticipants.forEach((p) => {
        list.push({
          userId: p.identity,
          name: p.name || 'Participant',
          isMuted: !p.isMicrophoneEnabled,
          isSpeaking: p.isSpeaking,
        });
      });
      setSfuParticipants(list);
    };

    room
      .on(RoomEvent.ParticipantConnected, syncParticipants)
      .on(RoomEvent.ParticipantDisconnected, syncParticipants)
      .on(RoomEvent.ActiveSpeakersChanged, syncParticipants)
      .on(RoomEvent.TrackMuted, syncParticipants)
      .on(RoomEvent.TrackUnmuted, syncParticipants)
      .on(RoomEvent.TrackSubscribed, (track, _pub, participant) => {
        if (track.kind === Track.Kind.Audio) {
          const el = track.attach();
          el.autoplay = true;
          sfuAudioElementsRef.current.set(participant.identity, el);
          document.body.appendChild(el);
        }
      })
      .on(RoomEvent.TrackUnsubscribed, (track, _pub, participant) => {
        track.detach();
        const el = sfuAudioElementsRef.current.get(participant.identity);
        if (el) {
          el.remove();
          sfuAudioElementsRef.current.delete(participant.identity);
        }
      })
      .on(RoomEvent.Disconnected, () => {
        cleanupCall();
      });

    await room.connect(livekitUrl, token);
    await room.localParticipant.setMicrophoneEnabled(true);
    setCallMode(CallMode.SFU_GROUP);
    setActiveCall((prev) =>
      prev
        ? { ...prev, mode: CallMode.SFU_GROUP, roomName, status: CallStatus.CONNECTED }
        : ({
            id: callId,
            callerId: user?.id || '',
            recipientId: '',
            mode: CallMode.SFU_GROUP,
            roomName,
            status: CallStatus.CONNECTED,
            createdAt: new Date().toISOString(),
          } as CallRecord)
    );
    if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
    syncParticipants();

    // Seamlessly close legacy P2P connection ONLY AFTER SFU audio room is active
    cleanupP2POnly();
  };

  const startOfferAsCaller = async (callId: string, responderId: string) => {
    if (creatingOfferForCallRef.current === callId || peerConnectionRef.current?.localDescription) {
      return;
    }
    creatingOfferForCallRef.current = callId;
    try {
      const pc = await createPeerConnection(callId, responderId);
      if (!pc.localDescription) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socketRef.current?.sendCallOffer(callId, responderId, offer);
      }
    } catch (err: any) {
      creatingOfferForCallRef.current = null;
      setCallNotice(err?.message || 'Failed to establish WebRTC audio offer');
    }
  };

  useEffect(() => {
    const userId = user?.id;
    if (!userId) {
      cleanupCall();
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

    const handleIncomingOffer = async (callId: string, callerId: string, payload: any) => {
      const cur = activeCallRef.current;
      if (!cur || cur.id !== callId) {
        // Queue offer if user is still completing acceptCall UI transition
        pendingOfferRef.current = { callId, callerId, payload };
        return;
      }
      const isMesh =
        callMode === CallMode.SFU_GROUP ||
        meshPeersRef.current.size > 0 ||
        (callerId && meshPeersRef.current.has(callerId));

      if (isMesh && callerId) {
        const pc = await createMeshPeerConnection(callId, callerId);
        await pc.setRemoteDescription(new RTCSessionDescription(payload));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socketManager.sendCallAnswer(callId, callerId, answer);

        const queued = meshPendingIceRef.current.get(callerId) || [];
        for (const cand of queued) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
        meshPendingIceRef.current.delete(callerId);
        if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
        setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
        return;
      }

      const pc = peerConnectionRef.current || (await createPeerConnection(callId, callerId));
      await pc.setRemoteDescription(new RTCSessionDescription(payload));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socketManager.sendCallAnswer(callId, callerId, answer);

      for (const cand of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
      pendingIceRef.current = [];
      if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
      setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
    };

    const syncActiveCall = () => {
      api
        .getActiveCall()
        .then((res) => {
          const serverCall = res.data;
          if (activeCallRef.current && (!serverCall || serverCall.id !== activeCallRef.current.id)) {
            cleanupCall();
            return;
          }
          if (
            activeCallRef.current &&
            serverCall &&
            serverCall.id === activeCallRef.current.id &&
            serverCall.status === CallStatus.CONNECTED &&
            serverCall.callerId === userId &&
            !peerConnectionRef.current?.localDescription
          ) {
            if (missedTimerRef.current) {
              clearTimeout(missedTimerRef.current);
              missedTimerRef.current = null;
            }
            setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTING } : null));
            void startOfferAsCaller(serverCall.id, serverCall.recipientId);
          }
          if (
            !activeCallRef.current &&
            serverCall &&
            (serverCall.status === CallStatus.RINGING || serverCall.status === CallStatus.INITIATING) &&
            serverCall.recipientId === userId
          ) {
            setIncomingCall({
              callId: serverCall.id,
              callSessionId: serverCall.callSessionId || undefined,
              roomName: serverCall.roomName || undefined,
              e2eeKeySalt: serverCall.e2eeKeySalt || undefined,
              inviterId: serverCall.callerId,
              conversationId: serverCall.conversationId || undefined,
              isGroupInvite: serverCall.mode === CallMode.SFU_GROUP,
              callRecord: serverCall.mode === CallMode.SFU_GROUP ? undefined : serverCall,
            });
          }
        })
        .catch(() => {});
    };

    socketManager.connect().then((s) => {
      setIsConnected(s.connected);
      s.on('connect', syncActiveCall);
      s.on('disconnect', () => setIsConnected(false));
      syncActiveCall();
    });

    socketManager.on(SOCKET_EVENTS.ACCOUNT_DELETED, async () => {
      alert('Your account has been permanently deleted.');
      await logout();
    });

    socketManager.on(SOCKET_EVENTS.E2EE_KEY_SYNC_REQUEST, (req: any) => {
      if (!req?.conversationId || !req?.targetBundle || !Array.isArray(req?.messageIds)) return;
      webE2ee.fulfillKeySyncRequest(api, userId, req).catch(() => {});
    });

    // 1-on-1 incoming call
    socketManager.on(SOCKET_EVENTS.CALL_INCOMING, (call: CallRecord) => {
      if (activeCallRef.current) {
        if (activeCallRef.current.id !== call.id) {
          socketManager.reportBusy(call.id, call.callerId);
        }
        return;
      }
      if (incomingCallRef.current?.callId === call.id) {
        return;
      }
      setIncomingCall({
        callId: call.id,
        callSessionId: call.callSessionId || undefined,
        inviterId: call.callerId,
        conversationId: call.conversationId || undefined,
        isGroupInvite: false,
        callRecord: call,
      });
      void showIncomingOsCallNotification(
        call.id,
        call.caller?.profile?.displayName || 'Zookd Friend',
        false
      );
      socketManager.emit(SOCKET_EVENTS.CALL_RINGING, {
        callId: call.id,
        targetUserId: call.callerId,
      });
    });

    // Group SFU or escalated active-call invitation
    socketManager.on(SOCKET_EVENTS.CALL_PARTICIPANT_INVITED, (payload: any) => {
      if (activeCallRef.current) return;
      setIncomingCall({
        callId: payload.callId,
        callSessionId: payload.callSessionId,
        roomName: payload.roomName,
        e2eeKeySalt: payload.e2eeKeySalt,
        inviterId: payload.inviterId,
        conversationId: payload.conversationId,
        isGroupInvite: true,
      });
      void showIncomingOsCallNotification(payload.callId, 'Group Audio Call', true);
    });

    // Seamless transition from 1-on-1 P2P -> LiveKit SFU when another participant is added
    socketManager.on(SOCKET_EVENTS.CALL_ESCALATED, async (payload: any) => {
      if (!activeCallRef.current) return;
      try {
        await connectToLiveKitRoom(payload.callId);
        setCallNotice('Call upgraded to encrypted SFU group room.');
      } catch (err: any) {
        setCallNotice(err.message || 'Could not transition to SFU group room');
      }
    });

    socketManager.on(SOCKET_EVENTS.CALL_ACCEPT, async ({ callId, userId: responderId }: any) => {
      if (missedTimerRef.current) {
        clearTimeout(missedTimerRef.current);
        missedTimerRef.current = null;
      }
      const cur = activeCallRef.current;
      if (!cur || cur.id !== callId) return;

      setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTING } : null));
      const targetId = responderId || cur.recipientId;
      if (targetId) {
        await startOfferAsCaller(callId, targetId);
      }
    });

    socketManager.on(SOCKET_EVENTS.CALL_OFFER, async ({ callId, callerId, payload }: any) => {
      try {
        await handleIncomingOffer(callId, callerId, payload);
      } catch (err) {
        console.warn('Error handling WebRTC offer:', err);
      }
    });

    socketManager.on(SOCKET_EVENTS.CALL_ANSWER, async ({ responderId, payload }: any) => {
      try {
        const meshPc = responderId ? meshPeersRef.current.get(responderId) : undefined;
        if (meshPc) {
          await meshPc.setRemoteDescription(new RTCSessionDescription(payload));
          const queued = meshPendingIceRef.current.get(responderId) || [];
          for (const cand of queued) {
            await meshPc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
          meshPendingIceRef.current.delete(responderId);
          if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
          setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
          return;
        }
        if (peerConnectionRef.current) {
          await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(payload));
          for (const cand of pendingIceRef.current) {
            await peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
          pendingIceRef.current = [];
          if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
          setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
        }
      } catch (err) {
        console.warn('Error handling WebRTC answer:', err);
      }
    });

    socketManager.on(SOCKET_EVENTS.CALL_ICE_CANDIDATE, async ({ senderId, payload }: any) => {
      try {
        if (senderId && (callMode === CallMode.SFU_GROUP || meshPeersRef.current.has(senderId))) {
          const meshPc = meshPeersRef.current.get(senderId);
          if (meshPc && meshPc.remoteDescription) {
            await meshPc.addIceCandidate(new RTCIceCandidate(payload));
          } else {
            const list = meshPendingIceRef.current.get(senderId) || [];
            list.push(payload);
            meshPendingIceRef.current.set(senderId, list);
          }
          return;
        }
        if (peerConnectionRef.current && peerConnectionRef.current.remoteDescription) {
          await peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(payload));
        } else {
          pendingIceRef.current.push(payload);
        }
      } catch {}
    });

    socketManager.on(SOCKET_EVENTS.CALL_PARTICIPANT_JOINED, (payload: any) => {
      const cur = activeCallRef.current;
      if (!cur || (payload?.callId !== cur.id && payload?.callSessionId !== cur.id)) return;
      if (Array.isArray(payload?.participants)) {
        const myId = userRef.current?.id;
        setSfuParticipants(
          payload.participants.map((p: any) => ({
            userId: p.userId,
            name: p.user?.profile?.displayName || (p.userId === myId ? 'You' : 'Participant'),
            isMuted: false,
            isSpeaking: false,
          }))
        );
      }
    });

    socketManager.on(SOCKET_EVENTS.CALL_PARTICIPANT_LEFT, (payload: any) => {
      const cur = activeCallRef.current;
      if (!cur || (payload?.callId !== cur.id && payload?.callSessionId !== cur.id)) return;
      const leftId = payload?.userId;
      if (leftId) {
        const peerPc = meshPeersRef.current.get(leftId);
        if (peerPc) {
          try {
            peerPc.close();
          } catch {}
          meshPeersRef.current.delete(leftId);
        }
        meshPendingIceRef.current.delete(leftId);
        const audioEl = sfuAudioElementsRef.current.get(leftId);
        if (audioEl) {
          audioEl.remove();
          sfuAudioElementsRef.current.delete(leftId);
        }
        setSfuParticipants((prev) => prev.filter((p) => p.userId !== leftId));
      }
    });

    socketManager.on(SOCKET_EVENTS.CALL_REJECT, () => {
      setCallNotice('Call declined');
      cleanupCall();
    });

    socketManager.on(SOCKET_EVENTS.CALL_CANCEL, () => {
      cleanupCall();
    });

    socketManager.on(SOCKET_EVENTS.CALL_BUSY, () => {
      setCallNotice('User is busy on another call');
      cleanupCall();
    });

    socketManager.on(SOCKET_EVENTS.CALL_END, () => {
      cleanupCall();
    });

    socketManager.on(SOCKET_EVENTS.CALL_PARTICIPANT_REMOVED, (payload: any) => {
      const cur = activeCallRef.current;
      if (!cur || (payload?.callId !== cur.id && payload?.callSessionId !== cur.id)) return;
      const removedId = payload?.removedUserId;
      if (removedId && removedId === userRef.current?.id) {
        setCallNotice('You were removed from the call by the host');
        cleanupCall();
        return;
      }
      if (removedId) {
        const peerPc = meshPeersRef.current.get(removedId);
        if (peerPc) {
          try {
            peerPc.close();
          } catch {}
          meshPeersRef.current.delete(removedId);
        }
        const audioEl = sfuAudioElementsRef.current.get(removedId);
        if (audioEl) {
          audioEl.remove();
          sfuAudioElementsRef.current.delete(removedId);
        }
        setSfuParticipants((prev) => prev.filter((p) => p.userId !== removedId));
      }
    });

    socketManager.on(SOCKET_EVENTS.CALL_KEY_ROTATED, async (payload: any) => {
      const cur = activeCallRef.current;
      if (!cur || (payload?.callId !== cur.id && payload?.callSessionId !== cur.id)) return;
      const nextEpoch = Number(payload?.keyEpoch || currentKeyEpochRef.current + 1);
      const updatedKey = await prepareWebCallMediaKey(
        cur.id,
        nextEpoch,
        [],
        false,
        payload?.reason || 'EPOCH_ROTATION'
      );
      if (updatedKey && livekitKeyProviderRef.current) {
        await livekitKeyProviderRef.current.setKey(updatedKey).catch(() => {});
      }
    });

    return () => {
      cleanupCall();
      socketManager.disconnect();
    };
  }, [user?.id]);

  // Adaptive WebRTC telemetry & rolling 2.5s quality indicator
  useEffect(() => {
    if (!activeCall || activeCall.status !== CallStatus.CONNECTED) return;
    let prevBytes = 0;
    let prevTs = 0;

    const poll = async () => {
      const pc = peerConnectionRef.current || meshPeersRef.current.values().next().value;
      if (!pc || typeof pc.getStats !== 'function') return;
      try {
        const stats = await pc.getStats();
        let rttMs = 0;
        let jitterMs = 0;
        let packetsLost = 0;
        let packetsReceived = 0;
        let bytesSent = 0;

        stats.forEach((report: any) => {
          if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.currentRoundTripTime) {
            rttMs = Math.round(report.currentRoundTripTime * 1000);
          }
          if (report.type === 'inbound-rtp' && report.kind === 'audio') {
            if (typeof report.jitter === 'number') {
              jitterMs = Math.round(report.jitter * 1000);
            }
            packetsLost += Number(report.packetsLost || 0);
            packetsReceived += Number(report.packetsReceived || 0);
          }
          if (report.type === 'outbound-rtp' && report.kind === 'audio') {
            bytesSent += Number(report.bytesSent || 0);
          }
        });

        const total = packetsLost + packetsReceived;
        const packetLossPct = total > 0 ? Number(((packetsLost / total) * 100).toFixed(2)) : 0;
        const now = Date.now();
        let bitrateKbps = lowDataModeRef.current ? 24 : 48;
        if (prevTs > 0 && bytesSent >= prevBytes) {
          const dtSec = (now - prevTs) / 1000;
          if (dtSec > 0) {
            bitrateKbps = Math.max(8, Math.round(((bytesSent - prevBytes) * 8) / dtSec / 1000));
          }
        }
        prevBytes = bytesSent;
        prevTs = now;

        statsHistoryRef.current.push({ rttMs, jitterMs, packetLossPct });
        if (statsHistoryRef.current.length > 4) statsHistoryRef.current.shift();
        const samples = statsHistoryRef.current;
        const avgRtt = Math.round(samples.reduce((a, b) => a + b.rttMs, 0) / samples.length);
        const avgJitter = Math.round(samples.reduce((a, b) => a + b.jitterMs, 0) / samples.length);
        const avgLoss = Number(
          (samples.reduce((a, b) => a + b.packetLossPct, 0) / samples.length).toFixed(2)
        );

        let quality: CallQualityLevel = 'GOOD';
        if (
          avgRtt > CALL_QUALITY_THRESHOLDS.DEGRADED_RTT_MS ||
          avgJitter > CALL_QUALITY_THRESHOLDS.DEGRADED_JITTER_MS ||
          avgLoss > CALL_QUALITY_THRESHOLDS.DEGRADED_LOSS_PCT
        ) {
          quality = 'CRITICAL';
          setNetworkQuality('POOR');
        } else if (
          avgRtt > CALL_QUALITY_THRESHOLDS.GOOD_RTT_MS ||
          avgJitter > CALL_QUALITY_THRESHOLDS.GOOD_JITTER_MS ||
          avgLoss > CALL_QUALITY_THRESHOLDS.GOOD_LOSS_PCT
        ) {
          quality = 'DEGRADED';
          setNetworkQuality('FAIR');
        } else {
          setNetworkQuality('GOOD');
        }

        setCallTelemetry({
          rttMs: avgRtt,
          jitterMs: avgJitter,
          packetLossPct: avgLoss,
          bitrateKbps,
          quality,
          updatedAt: now,
        });

        const targetBitrate = lowDataModeRef.current ? 24000 : quality === 'CRITICAL' ? 20000 : 48000;
        for (const sender of pc.getSenders()) {
          if (sender.track?.kind === 'audio' && typeof sender.getParameters === 'function') {
            try {
              const params = sender.getParameters();
              if (params.encodings?.[0] && params.encodings[0].maxBitrate !== targetBitrate) {
                params.encodings[0].maxBitrate = targetBitrate;
                void sender.setParameters(params).catch(() => {});
              }
            } catch {}
          }
        }
      } catch {}
    };

    const timer = setInterval(() => void poll(), 2500);
    return () => clearInterval(timer);
  }, [activeCall?.id, activeCall?.status]);

  // Periodic handshake & state reconciliation while P2P call is negotiating
  const pendingWebCallId = activeCall?.id;
  const pendingWebCallStatus = activeCall?.status;
  useEffect(() => {
    if (
      !user?.id ||
      !pendingWebCallId ||
      callMode !== CallMode.P2P ||
      (pendingWebCallStatus !== CallStatus.INITIATING &&
        pendingWebCallStatus !== CallStatus.RINGING &&
        pendingWebCallStatus !== CallStatus.CONNECTING)
    ) {
      return;
    }
    const startedAt = Date.now();
    const interval = setInterval(() => {
      const cur = activeCallRef.current;
      if (!cur || cur.id !== pendingWebCallId) return;
      api
        .getActiveCall()
        .then((res) => {
          const serverCall = res.data;
          if (!serverCall || serverCall.id !== cur.id) {
            cleanupCall();
            return;
          }
          if (
            serverCall.status === CallStatus.CONNECTED &&
            serverCall.callerId === user.id &&
            !peerConnectionRef.current?.localDescription
          ) {
            if (missedTimerRef.current) {
              clearTimeout(missedTimerRef.current);
              missedTimerRef.current = null;
            }
            setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTING } : null));
            void startOfferAsCaller(serverCall.id, serverCall.recipientId);
          }
        })
        .catch(() => {});

      if (
        cur.callerId === user.id &&
        cur.status === CallStatus.CONNECTING &&
        peerConnectionRef.current?.localDescription &&
        !peerConnectionRef.current?.remoteDescription &&
        cur.recipientId
      ) {
        socketRef.current?.sendCallOffer(cur.id, cur.recipientId, peerConnectionRef.current.localDescription);
      }

      if (
        cur.callerId !== user.id &&
        cur.status === CallStatus.CONNECTING &&
        !peerConnectionRef.current?.remoteDescription
      ) {
        socketRef.current?.sendCallAccept(cur.id, cur.callerId);
      }

      if (
        cur.callerId !== user.id &&
        cur.status === CallStatus.CONNECTING &&
        peerConnectionRef.current?.localDescription
      ) {
        socketRef.current?.sendCallAnswer(cur.id, cur.callerId, peerConnectionRef.current.localDescription);
      }

      const pc = peerConnectionRef.current;
      if (
        pc &&
        (pc.connectionState === 'connected' ||
          pc.iceConnectionState === 'connected' ||
          pc.iceConnectionState === 'completed')
      ) {
        if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
        setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
        return;
      }

      if (cur.status === CallStatus.CONNECTING && Date.now() - startedAt > 20000) {
        setCallNotice(
          'Unable to connect audio over current network (symmetric NAT). Configure TURN relay on Render or switch to same Wi-Fi.'
        );
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [user?.id, pendingWebCallId, pendingWebCallStatus, callMode]);

  const initiateAudioCall = async (recipientId: string, conversationId?: string) => {
    if (!socketRef.current) return;
    try {
      const clientRequestId = `web_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const res = await api.initiateCall(recipientId, conversationId, clientRequestId);
      if (res.success && res.data) {
        setCallMode(CallMode.P2P);
        setActiveCall(res.data);
        void prepareWebCallMediaKey(res.data.id, 1, [recipientId], true, 'P2P_INITIATE');

        // 45s missed-call timeout
        missedTimerRef.current = setTimeout(() => {
          const cur = activeCallRef.current;
          if (cur && (cur.status === CallStatus.INITIATING || cur.status === CallStatus.RINGING)) {
            api.updateCallState(cur.id, CallStatus.MISSED).catch(() => {});
            socketRef.current?.cancelCall(cur.id, recipientId);
            setCallNotice('No answer');
            cleanupCall();
          }
        }, DEFAULT_CALL_RING_TIMEOUT_SECONDS * 1000);
      }
    } catch (err: any) {
      setCallNotice(err.message || 'Failed to start call');
    }
  };

  const initiateGroupAudioCall = async (conversationId: string) => {
    try {
      const res = await api.initiateGroupCall(conversationId);
      if (res.success && res.data) {
        const sessionId = res.data.callSession.id;
        const participantIds = (res.data.callSession?.participants || [])
          .map((p: any) => p.userId)
          .filter(Boolean);
        setCallMode(CallMode.SFU_GROUP);
        setActiveCall({
          id: sessionId,
          callerId: user?.id || '',
          recipientId: '',
          conversationId,
          callSessionId: sessionId,
          mode: CallMode.SFU_GROUP,
          roomName: res.data.roomName,
          status: CallStatus.CONNECTING,
          createdAt: new Date().toISOString(),
        });
        await prepareWebCallMediaKey(sessionId, 1, participantIds, true, 'GROUP_CALL_INITIATE');
        await connectToLiveKitRoom(sessionId);
      }
    } catch (err: any) {
      setCallNotice(err.message || 'Failed to start SFU group call');
      cleanupCall();
    }
  };

  const escalateCallToGroup = async (inviteeUserIds: string[]) => {
    if (!activeCall) return;
    try {
      const res = await api.escalateCallToGroup(activeCall.id, inviteeUserIds);
      if (!res.success) {
        throw new Error(res.message || 'Failed to add participant');
      }
      const nextEpoch = res.data?.keyEpoch || currentKeyEpochRef.current + 1;
      const allParticipants = [
        ...(res.data?.existingParticipantIds || []),
        ...(res.data?.invitedUserIds || inviteeUserIds),
      ];
      const rotatedKey = await prepareWebCallMediaKey(
        activeCall.id,
        nextEpoch,
        allParticipants,
        true,
        'CALL_ESCALATED_TO_SFU'
      );
      if (rotatedKey && livekitKeyProviderRef.current) {
        await livekitKeyProviderRef.current.setKey(rotatedKey).catch(() => {});
      }
      setCallNotice('Invitation sent. Rotating encrypted call key...');
    } catch (err: any) {
      setCallNotice(err.message || 'Could not add participant to call');
    }
  };

  const removeCallParticipant = async (targetUserId: string) => {
    if (!activeCall) return;
    try {
      const res = await api.removeCallParticipant(activeCall.id, targetUserId);
      if (!res.success || !res.data) {
        throw new Error(res.message || 'Failed to remove participant');
      }
      const nextEpoch = res.data.keyEpoch || currentKeyEpochRef.current + 1;
      const remainingIds = (res.data.remainingParticipantIds || []).filter(Boolean);
      const rotatedKey = await prepareWebCallMediaKey(
        activeCall.id,
        nextEpoch,
        remainingIds,
        true,
        'PARTICIPANT_REMOVED'
      );
      if (rotatedKey && livekitKeyProviderRef.current) {
        await livekitKeyProviderRef.current.setKey(rotatedKey).catch(() => {});
      }
      setSfuParticipants((prev) => prev.filter((p) => p.userId !== targetUserId));
      setCallNotice('Participant removed and call encryption key rotated.');
    } catch (err: any) {
      setCallNotice(err.message || 'Could not remove participant');
    }
  };

  const acceptCall = async () => {
    const invite = incomingCallRef.current || incomingCall;
    if (!invite) return;
    setIncomingCall(null);

    if (invite.isGroupInvite) {
      try {
        setCallMode(CallMode.SFU_GROUP);
        const groupCall: CallRecord = {
          id: invite.callId,
          callerId: invite.inviterId,
          recipientId: userRef.current?.id || '',
          conversationId: invite.conversationId,
          callSessionId: invite.callSessionId,
          mode: CallMode.SFU_GROUP,
          roomName: invite.roomName,
          status: CallStatus.CONNECTING,
          createdAt: new Date().toISOString(),
        };
        activeCallRef.current = groupCall;
        setActiveCall(groupCall);
        await connectToLiveKitRoom(invite.callId);
      } catch (err: any) {
        setCallNotice(err.message || 'Unable to join SFU group call');
        cleanupCall();
      }
      return;
    }

    const record: CallRecord = invite.callRecord || {
      id: invite.callId,
      callerId: invite.inviterId,
      recipientId: userRef.current?.id || '',
      conversationId: invite.conversationId || null,
      callSessionId: invite.callSessionId || null,
      mode: CallMode.P2P,
      status: CallStatus.CONNECTING,
      createdAt: new Date().toISOString(),
    };
    const nextActive: CallRecord = { ...record, status: CallStatus.CONNECTING };
    setCallMode(CallMode.P2P);
    activeCallRef.current = nextActive;
    setActiveCall(nextActive);

    try {
      const pc = await createPeerConnection(record.id, record.callerId);
      const myId = userRef.current?.id;
      const deviceId = myId ? await webE2ee.getLocalDeviceId(myId) : undefined;
      const response = await api.respondToCall(record.id, 'ACCEPT', deviceId);
      if (!response.success) {
        cleanupCall();
        setCallNotice(response.message || 'This call is no longer available');
        return;
      }
      void prepareWebCallMediaKey(record.id, 1, [record.callerId], false, 'P2P_ACCEPT');
      // Redundant socket accept in case caller missed or reconnected during REST accept
      socketRef.current?.sendCallAccept(record.id, record.callerId, deviceId);
      // Process any offer that arrived while microphone / response was initializing
      const queuedOffer = pendingOfferRef.current;
      if (queuedOffer && queuedOffer.callId === record.id) {
        pendingOfferRef.current = null;
        await pc.setRemoteDescription(new RTCSessionDescription(queuedOffer.payload));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socketRef.current?.sendCallAnswer(record.id, queuedOffer.callerId, answer);
        for (const cand of pendingIceRef.current) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
        pendingIceRef.current = [];
        if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
        setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
      }
    } catch (err: any) {
      cleanupCall();
      setCallNotice(err?.message || 'Unable to accept this call');
    }
  };

  const rejectCall = async () => {
    if (!incomingCall) return;
    if (!incomingCall.isGroupInvite) {
      try {
        const response = await api.respondToCall(incomingCall.callId, 'REJECT');
        if (!response.success) {
          setCallNotice(response.message || 'Unable to decline this call');
        }
      } catch (err: any) {
        setCallNotice(err?.message || 'Unable to decline this call');
      }
    } else {
      void api
        .respondToGroupCallInvite(incomingCall.callSessionId || incomingCall.callId, 'REJECT')
        .catch((err: any) => setCallNotice(err?.message || 'Unable to decline this group call'));
    }
    setIncomingCall(null);
  };

  const endCall = () => {
    if (!activeCall || !socketRef.current) {
      cleanupCall();
      return;
    }
    const durationSeconds = callStartedAtRef.current
      ? Math.max(0, Math.round((Date.now() - callStartedAtRef.current) / 1000))
      : 0;
    const targetUserId = activeCall.callerId === user?.id ? activeCall.recipientId : activeCall.callerId;
    if (callMode === CallMode.P2P && targetUserId) {
      if (activeCall.status === CallStatus.INITIATING || activeCall.status === CallStatus.RINGING) {
        socketRef.current.cancelCall(activeCall.id, targetUserId);
      } else {
        socketRef.current.endCall(activeCall.id, targetUserId, durationSeconds);
      }
    } else if (callMode === CallMode.SFU_GROUP) {
      api.updateCallState(activeCall.id, CallStatus.ENDED, durationSeconds).catch((err: any) => {
        setCallNotice(err?.message || 'Unable to end the group call');
      });
    }
    cleanupCall();
  };

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
    if (livekitRoomRef.current) {
      livekitRoomRef.current.localParticipant.setMicrophoneEnabled(!next).catch(() => {});
    }
    if (activeCall && socketRef.current && callMode === CallMode.P2P) {
      const targetUserId = activeCall.callerId === user?.id ? activeCall.recipientId : activeCall.callerId;
      if (targetUserId) socketRef.current.toggleMute(activeCall.id, targetUserId, next);
    }
  };

  const selectAudioOutput = async (deviceId: string) => {
    setSelectedSinkId(deviceId);
    const el = remoteAudioRef.current as any;
    if (el && typeof el.setSinkId === 'function') {
      await el.setSinkId(deviceId).catch(() => {});
    }
    sfuAudioElementsRef.current.forEach((mediaEl: any) => {
      if (typeof mediaEl.setSinkId === 'function') {
        mediaEl.setSinkId(deviceId).catch(() => {});
      }
    });
  };

  const contextValue = useMemo(
    () => ({
      socket,
      isConnected,
      activeCall,
      incomingCall,
      callMode,
      isMuted,
      networkQuality,
      callTelemetry,
      keyState,
      sfuParticipants,
      audioDevices,
      selectedSinkId,
      callNotice,
      isCallMinimized,
      initiateAudioCall,
      initiateGroupAudioCall,
      escalateCallToGroup,
      removeCallParticipant,
      acceptCall,
      rejectCall,
      endCall,
      minimizeCall: () => setIsCallMinimized(true),
      restoreCall: () => setIsCallMinimized(false),
      toggleMute,
      selectAudioOutput,
      clearCallNotice: () => setCallNotice(null),
    }),
    [
      socket,
      isConnected,
      activeCall,
      incomingCall,
      callMode,
      isMuted,
      networkQuality,
      sfuParticipants,
      audioDevices,
      selectedSinkId,
      callNotice,
      isCallMinimized,
    ]
  );

  return (
    <SocketContext.Provider value={contextValue}>
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) throw new Error('useSocket must be used within SocketProvider');
  return context;
};

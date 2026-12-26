import React, { createContext, useContext, useEffect, useState, useRef, useMemo } from 'react';
import { Room, RoomEvent, Track, ExternalE2EEKeyProvider, VideoPresets } from 'livekit-client';
import { MessengerSocketManager } from '@messenger/api-client';
import {
  CALL_QUALITY_THRESHOLDS,
  CallKeyExchangeState,
  CallMode,
  CallQualityLevel,
  CallRecord,
  CallStatus,
  CallSubtitleItem,
  CallTelemetryMetrics,
  CallType,
  DEFAULT_CALL_RING_TIMEOUT_SECONDS,
  SOCKET_EVENTS,
  SubtitleTextSize,
  decryptCallRelayChunk,
  encryptCallRelayChunk,
} from '@messenger/shared';
import { useAuth } from './AuthContext';
import { webE2ee } from '../lib/e2eeClient';
import { WebRelayMediaSession, unlockSharedWebAudioContext } from '../lib/relayMedia';
import {
  WebOnDeviceSpeechSession,
  normalizeIsoLang,
  translateWebSubtitle,
} from '../lib/liveSubtitles';

export interface ActiveCallParticipant {
  userId: string;
  name: string;
  isMuted: boolean;
  isSpeaking: boolean;
  isVideoEnabled?: boolean;
  isScreenSharing?: boolean;
}

export interface IncomingInvitePayload {
  callId: string;
  callSessionId?: string;
  roomName?: string;
  e2eeKeySalt?: string;
  callType?: 'AUDIO' | 'VIDEO';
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
  callType: CallType;
  isMuted: boolean;
  isVideoEnabled: boolean;
  isScreenSharing: boolean;
  localVideoStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  remoteScreenStreams: Record<string, MediaStream>;
  relayVideoFrames: Record<string, string>;
  isRelayActive: boolean;
  remoteMediaState: Record<
    string,
    { isMuted?: boolean; isVideoEnabled?: boolean; isScreenSharing?: boolean }
  >;
  networkQuality: 'GOOD' | 'FAIR' | 'POOR';
  callTelemetry: CallTelemetryMetrics | null;
  keyState: CallKeyExchangeState;
  sfuParticipants: ActiveCallParticipant[];
  audioDevices: MediaDeviceInfo[];
  videoDevices: MediaDeviceInfo[];
  selectedSinkId: string;
  selectedVideoDeviceId: string;
  callNotice: string | null;
  isCallMinimized: boolean;
  audioPlaybackBlocked: boolean;
  subtitlesEnabled: boolean;
  subtitleStatus: string | null;
  activeSubtitles: CallSubtitleItem[];
  spokenLanguage: string;
  subtitleLanguage: string;
  showOriginalSubtitles: boolean;
  subtitleTextSize: SubtitleTextSize;
  initiateAudioCall: (recipientId: string, conversationId?: string) => Promise<void>;
  initiateVideoCall: (recipientId: string, conversationId?: string) => Promise<void>;
  initiateGroupAudioCall: (conversationId: string) => Promise<void>;
  initiateGroupVideoCall: (conversationId: string) => Promise<void>;
  escalateCallToGroup: (inviteeUserIds: string[]) => Promise<void>;
  removeCallParticipant: (targetUserId: string) => Promise<void>;
  acceptCall: () => Promise<void>;
  rejectCall: () => Promise<void>;
  endCall: () => void;
  minimizeCall: () => void;
  restoreCall: () => void;
  toggleMute: () => void;
  toggleVideo: () => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  toggleSubtitles: () => void;
  unlockCallAudio: () => void;
  refreshCallSettings: () => void;
  selectAudioOutput: (deviceId: string) => Promise<void>;
  selectVideoInput: (deviceId: string) => Promise<void>;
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
  const [callType, setCallType] = useState<CallType>(CallType.AUDIO);
  const [isMuted, setIsMuted] = useState(false);
  const [isVideoEnabled, setIsVideoEnabled] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [localVideoStream, setLocalVideoStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [remoteScreenStreams, setRemoteScreenStreams] = useState<Record<string, MediaStream>>({});
  const [relayVideoFrames, setRelayVideoFrames] = useState<Record<string, string>>({});
  const [isRelayActive, setIsRelayActive] = useState(false);
  const [remoteMediaState, setRemoteMediaState] = useState<
    Record<string, { isMuted?: boolean; isVideoEnabled?: boolean; isScreenSharing?: boolean }>
  >({});
  const [networkQuality, setNetworkQuality] = useState<'GOOD' | 'FAIR' | 'POOR'>('GOOD');
  const [callTelemetry, setCallTelemetry] = useState<CallTelemetryMetrics | null>(null);
  const [keyState, setKeyState] = useState<CallKeyExchangeState>('pending');
  const [lowDataMode, setLowDataMode] = useState(false);
  const [sfuParticipants, setSfuParticipants] = useState<ActiveCallParticipant[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedSinkId, setSelectedSinkId] = useState<string>('default');
  const [selectedVideoDeviceId, setSelectedVideoDeviceId] = useState<string>('');
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const [isCallMinimized, setIsCallMinimized] = useState(false);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = useState(false);
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(false);
  const [defaultSubtitlesEnabled, setDefaultSubtitlesEnabled] = useState(false);
  const [spokenLanguage, setSpokenLanguage] = useState('en-US');
  const [subtitleLanguage, setSubtitleLanguage] = useState('en');
  const [showOriginalSubtitles, setShowOriginalSubtitles] = useState(true);
  const [subtitleTextSize, setSubtitleTextSize] = useState<SubtitleTextSize>('MEDIUM');
  const [activeSubtitles, setActiveSubtitles] = useState<CallSubtitleItem[]>([]);
  const [subtitleStatus, setSubtitleStatus] = useState<string | null>(null);
  const [peerSubtitleSubscribers, setPeerSubtitleSubscribers] = useState<string[]>([]);

  const socketRef = useRef<MessengerSocketManager | null>(null);
  const speechSessionRef = useRef<WebOnDeviceSpeechSession | null>(null);
  const subtitleIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subtitleSeqRef = useRef<number>(0);
  const prevActiveCallIdRef = useRef<string | null>(null);
  const subtitlesEnabledRef = useRef(false);
  subtitlesEnabledRef.current = subtitlesEnabled;
  const defaultSubtitlesEnabledRef = useRef(false);
  defaultSubtitlesEnabledRef.current = defaultSubtitlesEnabled;
  const spokenLanguageRef = useRef('en-US');
  spokenLanguageRef.current = spokenLanguage;
  const subtitleLanguageRef = useRef('en');
  subtitleLanguageRef.current = subtitleLanguage;
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const callTypeRef = useRef<CallType>(CallType.AUDIO);
  callTypeRef.current = callType;
  const isVideoEnabledRef = useRef(false);
  isVideoEnabledRef.current = isVideoEnabled;
  const isScreenSharingRef = useRef(false);
  isScreenSharingRef.current = isScreenSharing;
  const isMutedRef = useRef(false);
  isMutedRef.current = isMuted;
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
  const hasTurnRelayRef = useRef<boolean>(false);
  const relaySessionRef = useRef<WebRelayMediaSession | null>(null);
  const relayActiveRef = useRef<boolean>(false);
  const relaySeqRef = useRef<number>(0);
  const creatingPcPromiseRef = useRef<Promise<RTCPeerConnection> | null>(null);
  const lastRelayKeyRecoveryAtRef = useRef<number>(0);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    incomingCallRef.current = incomingCall;
  }, [incomingCall]);

  // Create DOM-attached hidden remote audio sink element once so browsers never GC or suspend playback
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const audio = document.createElement('audio');
    audio.autoplay = true;
    (audio as any).playsInline = true;
    audio.muted = false;
    audio.volume = 1.0;
    audio.style.display = 'none';
    document.body.appendChild(audio);
    remoteAudioRef.current = audio;
    return () => {
      audio.pause();
      audio.srcObject = null;
      audio.remove();
      if (remoteAudioRef.current === audio) {
        remoteAudioRef.current = null;
      }
    };
  }, []);

  const unlockCallAudio = () => {
    void unlockSharedWebAudioContext().then((running) => {
      if (running) setAudioPlaybackBlocked(false);
    });
    const el = remoteAudioRef.current;
    if (el) {
      el.muted = false;
      el.volume = 1.0;
      if (el.srcObject) {
        void el
          .play()
          .then(() => setAudioPlaybackBlocked(false))
          .catch(() => {});
      }
    }
    sfuAudioElementsRef.current.forEach((mediaEl) => {
      mediaEl.muted = false;
      mediaEl.volume = 1.0;
      void mediaEl.play().catch(() => {});
    });
  };

  useEffect(() => {
    if (!audioPlaybackBlocked || typeof window === 'undefined') return;
    const onGesture = () => unlockCallAudio();
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, [audioPlaybackBlocked]);

  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);

  const showIncomingOsCallNotification = async (
    callId: string,
    callerName: string,
    isGroupInvite = false,
    incomingCallType: 'AUDIO' | 'VIDEO' = 'AUDIO'
  ) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (window.Notification.permission !== 'granted') return;
    const isVid = incomingCallType === 'VIDEO';
    const title = isGroupInvite
      ? `Incoming Group ${isVid ? 'Video' : 'Voice'} Call • ${callerName}`
      : `Incoming ${isVid ? 'Video' : 'Voice'} Call • ${callerName}`;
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
      const vids = devs.filter((d) => d.kind === 'videoinput');
      setVideoDevices(vids);
      if (!selectedVideoDeviceId && vids[0]?.deviceId) {
        setSelectedVideoDeviceId(vids[0].deviceId);
      }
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
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    setLocalVideoStream(null);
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
    if (speechSessionRef.current) {
      speechSessionRef.current.stop();
      speechSessionRef.current = null;
    }
    if (subtitleIdleTimerRef.current) {
      clearTimeout(subtitleIdleTimerRef.current);
      subtitleIdleTimerRef.current = null;
    }
    setActiveSubtitles([]);
    setPeerSubtitleSubscribers([]);
    setSubtitleStatus(null);
    setSubtitlesEnabled(defaultSubtitlesEnabledRef.current);
    if (relaySessionRef.current) {
      relaySessionRef.current.stop();
      relaySessionRef.current = null;
    }
    creatingPcPromiseRef.current = null;
    lastRelayKeyRecoveryAtRef.current = 0;
    setAudioPlaybackBlocked(false);
    relayActiveRef.current = false;
    setIsRelayActive(false);
    setRelayVideoFrames({});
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
    setRemoteStreams({});
    setRemoteScreenStreams({});
    setRemoteMediaState({});
    setActiveCall(null);
    setIncomingCall(null);
    void closeIncomingOsCallNotification();
    setCallMode(CallMode.P2P);
    setCallType(CallType.AUDIO);
    setIsMuted(false);
    setIsVideoEnabled(false);
    setIsScreenSharing(false);
    setLocalVideoStream(null);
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

  const acquireLocalMedia = async (wantVideo: boolean, preferredCameraId?: string) => {
    const audioConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    };
    const videoConstraints = wantVideo
      ? {
          ...(preferredCameraId ? { deviceId: { exact: preferredCameraId } } : { facingMode: 'user' }),
          width: { ideal: lowDataModeRef.current ? 480 : 1280 },
          height: { ideal: lowDataModeRef.current ? 360 : 720 },
          frameRate: { ideal: lowDataModeRef.current ? 15 : 30 },
        }
      : false;

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: videoConstraints,
      });
    } catch (err) {
      if (wantVideo) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: audioConstraints,
            video: false,
          });
          setCallNotice('Camera unavailable or permission denied — joined with audio only.');
        } catch (audioErr) {
          throw audioErr;
        }
      } else {
        throw err;
      }
    }

    localStreamRef.current = stream;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = !isMutedRef.current;
    });
    const vidTrack = stream.getVideoTracks()[0] || null;
    if (vidTrack) {
      setIsVideoEnabled(true);
      setLocalVideoStream(new MediaStream([vidTrack]));
    } else {
      setIsVideoEnabled(false);
      setLocalVideoStream(null);
    }
    void refreshAudioDevices();
    return stream;
  };

  const loadCallSettings = () => {
    if (!user?.id) return;
    api
      .getCallSettings()
      .then((res) => {
        if (res.success && res.data) {
          setLowDataMode(Boolean(res.data.lowDataMode));
          const autoSubs = Boolean(res.data.subtitlesEnabled);
          setDefaultSubtitlesEnabled(autoSubs);
          defaultSubtitlesEnabledRef.current = autoSubs;
          if (!activeCallRef.current) {
            setSubtitlesEnabled(autoSubs);
          }
          if (res.data.spokenLanguage) setSpokenLanguage(res.data.spokenLanguage);
          if (res.data.subtitleLanguage) setSubtitleLanguage(res.data.subtitleLanguage);
          if (typeof res.data.showOriginalSubtitles === 'boolean') {
            setShowOriginalSubtitles(res.data.showOriginalSubtitles);
          }
          if (res.data.subtitleTextSize) setSubtitleTextSize(res.data.subtitleTextSize);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadCallSettings();
  }, [user?.id, api]);

  useEffect(() => {
    const nextId = activeCall?.id || null;
    if (nextId && prevActiveCallIdRef.current !== nextId) {
      prevActiveCallIdRef.current = nextId;
      setActiveSubtitles([]);
      setPeerSubtitleSubscribers([]);
      setSubtitleStatus(null);
      setSubtitlesEnabled(defaultSubtitlesEnabledRef.current);
    } else if (!nextId) {
      prevActiveCallIdRef.current = null;
    }
  }, [activeCall?.id]);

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
      for (let attempt = 0; attempt < 5; attempt++) {
        const res = await webE2ee.retrieveCallMediaKey(api, myId, callId, epoch).catch(() => null);
        if (res?.callKeyB64) {
          currentCallKeyRef.current = res.callKeyB64;
          currentKeyEpochRef.current = res.epoch;
          setKeyState('ready');
          return res.callKeyB64;
        }
        if (attempt < 4) {
          await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
        }
      }
      setKeyState('failed');
      return null;
    } catch {
      setKeyState('failed');
      return null;
    }
  };

  const createPeerConnection = async (callId: string, targetUserId: string): Promise<RTCPeerConnection> => {
    if (peerConnectionRef.current && peerConnectionRef.current.signalingState !== 'closed') {
      return peerConnectionRef.current;
    }
    if (creatingPcPromiseRef.current) {
      return creatingPcPromiseRef.current;
    }

    const promise = (async () => {
      let iceServers: RTCIceServer[] = [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
      ];
      let hasTurn = false;
      try {
        const iceRes = await api.getIceServers();
        if (iceRes.success && iceRes.data?.iceServers?.length) {
          iceServers = iceRes.data.iceServers;
          hasTurn =
            Boolean(iceRes.data.hasTurnRelay) ||
            iceServers.some((s) =>
              (Array.isArray(s.urls) ? s.urls : [s.urls]).some(
                (u) => typeof u === 'string' && /^turns?:/i.test(u.trim())
              )
            );
        }
      } catch {}
      hasTurnRelayRef.current = hasTurn;

      const pc = new RTCPeerConnection({
        iceServers,
        iceCandidatePoolSize: 4,
        bundlePolicy: 'max-bundle',
        rtcpMuxPolicy: 'require',
      });
      peerConnectionRef.current = pc;
      let lastIceRestartAt = 0;
      const triggerIceRestart = async () => {
        const now = Date.now();
        if (now - lastIceRestartAt < 5000) return;
        if (activeCallRef.current?.callerId !== userRef.current?.id) return;
        lastIceRestartAt = now;
        try {
          const offer = await pc.createOffer({ iceRestart: true });
          await pc.setLocalDescription(offer);
          socketRef.current?.sendCallOffer(callId, targetUserId, offer);
        } catch {}
      };

      const wantVideo = callTypeRef.current === CallType.VIDEO || isVideoEnabledRef.current;
      try {
        const stream = await acquireLocalMedia(wantVideo, selectedVideoDeviceId || undefined);
        stream.getAudioTracks().forEach((t) => {
          t.enabled = !isMutedRef.current;
        });
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      } catch (mediaErr: any) {
        setCallNotice('Microphone access unavailable; listen-only audio mode enabled.');
        try {
          pc.addTransceiver('audio', { direction: 'recvonly' });
          if (wantVideo) {
            pc.addTransceiver('video', { direction: 'recvonly' });
          }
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
        event.track.enabled = true;
        remoteStream.getAudioTracks().forEach((t) => {
          t.enabled = true;
        });
        if (
          remoteAudioRef.current &&
          (event.track.kind === 'audio' || remoteStream.getAudioTracks().length > 0)
        ) {
          const audioEl = remoteAudioRef.current;
          audioEl.muted = false;
          audioEl.volume = 1.0;
          if (audioEl.srcObject !== remoteStream) {
            audioEl.srcObject = remoteStream;
          }
          audioEl
            .play()
            .then(() => setAudioPlaybackBlocked(false))
            .catch(() => setAudioPlaybackBlocked(true));
        }
        if (event.track.kind === 'video' || remoteStream.getVideoTracks().length > 0) {
          setRemoteStreams((prev) => ({
            ...prev,
            [targetUserId]: new MediaStream(remoteStream.getTracks()),
          }));
          setRemoteMediaState((prev) => ({
            ...prev,
            [targetUserId]: { ...prev[targetUserId], isVideoEnabled: true },
          }));
        }
        // Do NOT force CallStatus.CONNECTED on SDP track creation — wait for actual ICE connectionState === 'connected'
        const curIce = pc.iceConnectionState;
        if (pc.connectionState === 'connected' || curIce === 'connected' || curIce === 'completed') {
          if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
          setCallNotice(null);
          setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          if (relaySessionRef.current) {
            relaySessionRef.current.stop();
            relaySessionRef.current = null;
            relayActiveRef.current = false;
            setIsRelayActive(false);
          }
          setNetworkQuality('GOOD');
          setCallNotice(null);
          if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
          setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
        } else if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
          setNetworkQuality('POOR');
          setCallNotice(
            hasTurnRelayRef.current
              ? 'Connection interrupted — retrying media path...'
              : 'Direct P2P blocked on this network — switching to encrypted relay...'
          );
          void triggerIceRestart();
        }
      };

      pc.oniceconnectionstatechange = async () => {
        const state = pc.iceConnectionState;
        if (state === 'connected' || state === 'completed') {
          setNetworkQuality('GOOD');
          setCallNotice(null);
          if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
          setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
        } else if (state === 'disconnected' || state === 'failed') {
          setNetworkQuality('POOR');
          if (state === 'failed' && !hasTurnRelayRef.current) {
            setCallNotice('Direct P2P blocked on this network — switching to encrypted relay...');
          }
          await triggerIceRestart();
        }
      };

      // Network quality telemetry via WebRTC getStats() — only when a live candidate-pair is succeeded
      statsIntervalRef.current = setInterval(async () => {
        if (!peerConnectionRef.current) return;
        if (
          peerConnectionRef.current.connectionState !== 'connected' &&
          peerConnectionRef.current.iceConnectionState !== 'connected' &&
          peerConnectionRef.current.iceConnectionState !== 'completed'
        ) {
          return;
        }
        try {
          const stats = await peerConnectionRef.current.getStats();
          let hasSucceededPair = false;
          let rttMs = 0;
          stats.forEach((report) => {
            if (report.type === 'candidate-pair' && report.state === 'succeeded') {
              hasSucceededPair = true;
              rttMs = report.currentRoundTripTime ?? 0;
            }
          });
          if (hasSucceededPair) {
            if (rttMs > 0.35) setNetworkQuality('POOR');
            else if (rttMs > 0.15) setNetworkQuality('FAIR');
            else setNetworkQuality('GOOD');
          }
        } catch {}
      }, 2500);

      return pc;
    })().finally(() => {
      creatingPcPromiseRef.current = null;
    });

    creatingPcPromiseRef.current = promise;
    return promise;
  };

  const createMeshPeerConnection = async (callId: string, peerUserId: string) => {
    const existing = meshPeersRef.current.get(peerUserId);
    if (existing && existing.signalingState !== 'closed') {
      return existing;
    }

    let iceServers: RTCIceServer[] = [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    ];
    let hasTurn = false;
    try {
      const iceRes = await api.getIceServers();
      if (iceRes.success && iceRes.data?.iceServers?.length) {
        iceServers = iceRes.data.iceServers;
        hasTurn =
          Boolean(iceRes.data.hasTurnRelay) ||
          iceServers.some((s) =>
            (Array.isArray(s.urls) ? s.urls : [s.urls]).some(
              (u) => typeof u === 'string' && /^turns?:/i.test(u.trim())
            )
          );
      }
    } catch {}
    hasTurnRelayRef.current = hasTurn;

    const pc = new RTCPeerConnection({
      iceServers,
      iceCandidatePoolSize: 4,
      bundlePolicy: 'max-bundle',
      rtcpMuxPolicy: 'require',
    });
    meshPeersRef.current.set(peerUserId, pc);

    const wantVideo = callTypeRef.current === CallType.VIDEO || isVideoEnabledRef.current;
    if (
      !localStreamRef.current &&
      typeof navigator !== 'undefined' &&
      typeof navigator.mediaDevices?.getUserMedia === 'function'
    ) {
      try {
        await acquireLocalMedia(wantVideo, selectedVideoDeviceId || undefined);
      } catch {}
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        if (track.kind === 'audio') track.enabled = !isMutedRef.current;
        pc.addTrack(track, localStreamRef.current!);
      });
    } else {
      try {
        pc.addTransceiver('audio', { direction: 'recvonly' });
        if (wantVideo) pc.addTransceiver('video', { direction: 'recvonly' });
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
      if (event.track.kind === 'video' || remoteStream.getVideoTracks().length > 0) {
        setRemoteStreams((prev) => ({
          ...prev,
          [peerUserId]: new MediaStream(remoteStream.getTracks()),
        }));
        setRemoteMediaState((prev) => ({
          ...prev,
          [peerUserId]: { ...prev[peerUserId], isVideoEnabled: true },
        }));
      }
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
    if (tokenData.callType === CallType.VIDEO) {
      setCallType(CallType.VIDEO);
    }
    const wantVideo =
      tokenData.callType === CallType.VIDEO ||
      callTypeRef.current === CallType.VIDEO ||
      isVideoEnabledRef.current;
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
            isVideoEnabled: Boolean(p.isVideoEnabled),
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
      adaptiveStream: true,
      dynacast: true,
      videoCaptureDefaults: {
        resolution: lowDataModeRef.current ? VideoPresets.h360.resolution : VideoPresets.h720.resolution,
      },
      publishDefaults: {
        simulcast: true,
        videoEncoding: {
          maxBitrate: lowDataModeRef.current ? 450_000 : 1_500_000,
          maxFramerate: lowDataModeRef.current ? 15 : 30,
        },
      },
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

    const normalizeIdentity = (identity: string) => identity.split(':')[0] || identity;

    const syncParticipants = () => {
      const list: ActiveCallParticipant[] = [
        {
          userId: normalizeIdentity(room.localParticipant.identity),
          name: room.localParticipant.name || 'You',
          isMuted: !room.localParticipant.isMicrophoneEnabled,
          isSpeaking: room.localParticipant.isSpeaking,
          isVideoEnabled: room.localParticipant.isCameraEnabled,
          isScreenSharing: room.localParticipant.isScreenShareEnabled,
        },
      ];
      room.remoteParticipants.forEach((p) => {
        list.push({
          userId: normalizeIdentity(p.identity),
          name: p.name || 'Participant',
          isMuted: !p.isMicrophoneEnabled,
          isSpeaking: p.isSpeaking,
          isVideoEnabled: p.isCameraEnabled,
          isScreenSharing: p.isScreenShareEnabled,
        });
      });
      setSfuParticipants(list);
    };

    room
      .on(RoomEvent.ParticipantConnected, syncParticipants)
      .on(RoomEvent.ParticipantDisconnected, (p) => {
        const uid = normalizeIdentity(p.identity);
        setRemoteStreams((prev) => {
          const next = { ...prev };
          delete next[uid];
          return next;
        });
        setRemoteScreenStreams((prev) => {
          const next = { ...prev };
          delete next[uid];
          return next;
        });
        syncParticipants();
      })
      .on(RoomEvent.ActiveSpeakersChanged, syncParticipants)
      .on(RoomEvent.TrackMuted, syncParticipants)
      .on(RoomEvent.TrackUnmuted, syncParticipants)
      .on(RoomEvent.LocalTrackPublished, (pub) => {
        if (pub.kind === Track.Kind.Video && pub.source === Track.Source.Camera && pub.track?.mediaStreamTrack) {
          setIsVideoEnabled(true);
          setLocalVideoStream(new MediaStream([pub.track.mediaStreamTrack]));
        } else if (pub.source === Track.Source.ScreenShare) {
          setIsScreenSharing(true);
        }
        syncParticipants();
      })
      .on(RoomEvent.LocalTrackUnpublished, (pub) => {
        if (pub.kind === Track.Kind.Video && pub.source === Track.Source.Camera) {
          setIsVideoEnabled(false);
          setLocalVideoStream(null);
        } else if (pub.source === Track.Source.ScreenShare) {
          setIsScreenSharing(false);
        }
        syncParticipants();
      })
      .on(RoomEvent.TrackSubscribed, (track, pub, participant) => {
        const uid = normalizeIdentity(participant.identity);
        if (track.kind === Track.Kind.Audio) {
          const el = track.attach();
          el.autoplay = true;
          el.muted = false;
          el.volume = 1.0;
          sfuAudioElementsRef.current.set(uid, el);
          document.body.appendChild(el);
          el.play()
            .then(() => setAudioPlaybackBlocked(false))
            .catch(() => setAudioPlaybackBlocked(true));
        } else if (track.kind === Track.Kind.Video && track.mediaStreamTrack) {
          const ms = new MediaStream([track.mediaStreamTrack]);
          if (pub.source === Track.Source.ScreenShare) {
            setRemoteScreenStreams((prev) => ({ ...prev, [uid]: ms }));
          } else {
            setRemoteStreams((prev) => ({ ...prev, [uid]: ms }));
          }
        }
        syncParticipants();
      })
      .on(RoomEvent.TrackUnsubscribed, (track, pub, participant) => {
        const uid = normalizeIdentity(participant.identity);
        track.detach();
        if (track.kind === Track.Kind.Audio) {
          const el = sfuAudioElementsRef.current.get(uid);
          if (el) {
            el.remove();
            sfuAudioElementsRef.current.delete(uid);
          }
        } else if (track.kind === Track.Kind.Video) {
          if (pub.source === Track.Source.ScreenShare) {
            setRemoteScreenStreams((prev) => {
              const next = { ...prev };
              delete next[uid];
              return next;
            });
          } else {
            setRemoteStreams((prev) => {
              const next = { ...prev };
              delete next[uid];
              return next;
            });
          }
        }
        syncParticipants();
      })
      .on(RoomEvent.Disconnected, () => {
        cleanupCall();
      });

    await room.connect(livekitUrl, token);
    await room.localParticipant.setMicrophoneEnabled(!isMutedRef.current);
    if (wantVideo) {
      try {
        await room.localParticipant.setCameraEnabled(true);
        setIsVideoEnabled(true);
      } catch {
        setCallNotice('Camera unavailable — joined group call with audio only.');
      }
    }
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
      setActiveCall((prev) =>
        prev && prev.status !== CallStatus.CONNECTED
          ? { ...prev, status: CallStatus.CONNECTING }
          : prev
      );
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
              callType: serverCall.callType === CallType.VIDEO ? CallType.VIDEO : CallType.AUDIO,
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
      const incomingType = call.callType === CallType.VIDEO ? CallType.VIDEO : CallType.AUDIO;
      setIncomingCall({
        callId: call.id,
        callSessionId: call.callSessionId || undefined,
        callType: incomingType,
        inviterId: call.callerId,
        conversationId: call.conversationId || undefined,
        isGroupInvite: false,
        callRecord: call,
      });
      void showIncomingOsCallNotification(
        call.id,
        call.caller?.profile?.displayName || 'Zookd Friend',
        false,
        incomingType
      );
      socketManager.emit(SOCKET_EVENTS.CALL_RINGING, {
        callId: call.id,
        targetUserId: call.callerId,
      });
    });

    // Group SFU or escalated active-call invitation
    socketManager.on(SOCKET_EVENTS.CALL_PARTICIPANT_INVITED, (payload: any) => {
      if (activeCallRef.current) return;
      const incomingType = payload.callType === CallType.VIDEO ? CallType.VIDEO : CallType.AUDIO;
      setIncomingCall({
        callId: payload.callId,
        callSessionId: payload.callSessionId,
        roomName: payload.roomName,
        callType: incomingType,
        e2eeKeySalt: payload.e2eeKeySalt,
        inviterId: payload.inviterId,
        conversationId: payload.conversationId,
        isGroupInvite: true,
      });
      void showIncomingOsCallNotification(
        payload.callId,
        incomingType === CallType.VIDEO ? 'Group Video Call' : 'Group Audio Call',
        true,
        incomingType
      );
    });

    socketManager.on(SOCKET_EVENTS.CALL_MEDIA_STATE, (payload: any) => {
      const cur = activeCallRef.current;
      if (!cur || (payload?.callId !== cur.id && payload?.callSessionId !== cur.id)) return;
      if (!payload?.userId) return;
      setRemoteMediaState((prev) => ({
        ...prev,
        [payload.userId]: {
          ...prev[payload.userId],
          ...(typeof payload.isMuted === 'boolean' ? { isMuted: payload.isMuted } : {}),
          ...(typeof payload.isVideoEnabled === 'boolean'
            ? { isVideoEnabled: payload.isVideoEnabled }
            : {}),
          ...(typeof payload.isScreenSharing === 'boolean'
            ? { isScreenSharing: payload.isScreenSharing }
            : {}),
        },
      }));
      if (payload.callType === CallType.VIDEO) {
        setCallType(CallType.VIDEO);
      }
      setSfuParticipants((prev) =>
        prev.map((p) =>
          p.userId === payload.userId
            ? {
                ...p,
                ...(typeof payload.isMuted === 'boolean' ? { isMuted: payload.isMuted } : {}),
                ...(typeof payload.isVideoEnabled === 'boolean'
                  ? { isVideoEnabled: payload.isVideoEnabled }
                  : {}),
                ...(typeof payload.isScreenSharing === 'boolean'
                  ? { isScreenSharing: payload.isScreenSharing }
                  : {}),
              }
            : p
        )
      );
    });

    socketManager.on(SOCKET_EVENTS.CALL_UPGRADE_VIDEO, (payload: any) => {
      const cur = activeCallRef.current;
      if (!cur || (payload?.callId !== cur.id && payload?.callSessionId !== cur.id)) return;
      setCallType(CallType.VIDEO);
      setActiveCall((prev) => (prev ? { ...prev, callType: CallType.VIDEO } : null));
      setCallNotice('Peer switched to video calling');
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

    socketManager.on(SOCKET_EVENTS.CALL_ACCEPT, async ({ callId, userId: responderId, deviceId }: any) => {
      if (missedTimerRef.current) {
        clearTimeout(missedTimerRef.current);
        missedTimerRef.current = null;
      }
      const cur = activeCallRef.current;
      if (!cur || cur.id !== callId) return;

      setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTING } : null));
      const targetId = responderId || cur.recipientId;
      if (targetId && (deviceId || !currentCallKeyRef.current)) {
        void prepareWebCallMediaKey(
          callId,
          currentKeyEpochRef.current || 1,
          [targetId],
          true,
          'CALL_ACCEPT_SYNC'
        );
      }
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
          const curMeshIce = meshPc.iceConnectionState;
          if (
            meshPc.connectionState === 'connected' ||
            curMeshIce === 'connected' ||
            curMeshIce === 'completed'
          ) {
            if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
            setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
          }
          return;
        }
        const pc = peerConnectionRef.current;
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(payload));
          for (const cand of pendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
          pendingIceRef.current = [];
          const curIce = pc.iceConnectionState;
          if (pc.connectionState === 'connected' || curIce === 'connected' || curIce === 'completed') {
            if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
            setCallNotice(null);
            setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
          } else {
            setActiveCall((prev) =>
              prev && prev.status !== CallStatus.CONNECTED
                ? { ...prev, status: CallStatus.CONNECTING }
                : prev
            );
          }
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
      const nextEpoch = Number(payload?.epoch ?? payload?.keyEpoch ?? currentKeyEpochRef.current ?? 1);
      if (currentCallKeyRef.current && nextEpoch < currentKeyEpochRef.current) return;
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

    socketManager.on(SOCKET_EVENTS.CALL_MEDIA_RELAY, (msg: any) => {
      const cur = activeCallRef.current;
      if (!cur || msg?.callId !== cur.id || !msg?.payload) return;
      const peerId = msg.senderId || (cur.callerId === userId ? cur.recipientId : cur.callerId);
      if (!relayActiveRef.current && peerId) {
        void activateWebMediaRelayRef.current(cur.id, peerId, false);
      }
      if (msg.kind === 'control') return;
      const decrypted = decryptCallRelayChunk(
        currentCallKeyRef.current,
        cur.id,
        msg.payload,
        msg.iv,
        msg.enc
      );
      if (!decrypted) {
        const now = Date.now();
        if (now - lastRelayKeyRecoveryAtRef.current > 2000) {
          lastRelayKeyRecoveryAtRef.current = now;
          void prepareWebCallMediaKey(
            cur.id,
            currentKeyEpochRef.current || 1,
            [],
            false,
            'RELAY_KEY_RECOVERY'
          );
        }
        return;
      }
      if (msg.kind === 'audio') {
        relaySessionRef.current?.feedAudioChunk(decrypted);
      } else if (msg.kind === 'video' && peerId) {
        setRelayVideoFrames((prev) =>
          prev[peerId] === decrypted ? prev : { ...prev, [peerId]: decrypted }
        );
      }
    });

    socketManager.on(SOCKET_EVENTS.CALL_SUBTITLE, async (msg: any) => {
      const cur = activeCallRef.current;
      if (!cur || (msg?.callId !== cur.id && msg?.callSessionId !== cur.id)) return;
      if (!msg?.senderId || msg.senderId === userId) return;

      if (msg.kind === 'control') {
        if (msg.payload === 'SUBTITLE_SUBSCRIBE') {
          setPeerSubtitleSubscribers((prev) =>
            prev.includes(msg.senderId) ? prev : [...prev, msg.senderId]
          );
        } else if (msg.payload === 'SUBTITLE_UNSUBSCRIBE') {
          setPeerSubtitleSubscribers((prev) => prev.filter((id) => id !== msg.senderId));
        }
        return;
      }

      if (!subtitlesEnabledRef.current || msg.kind !== 'caption' || !msg.payload) return;

      let parsedText = '';
      let sourceLang = normalizeIsoLang(msg.sourceLang || 'auto');
      let speakerName = msg.speakerName || 'Participant';
      let isFinal = Boolean(msg.isFinal);

      if (msg.enc && msg.iv) {
        const decrypted = decryptCallRelayChunk(
          currentCallKeyRef.current,
          cur.id,
          msg.payload,
          msg.iv,
          msg.enc
        );
        if (!decrypted) return;
        try {
          const obj = JSON.parse(decrypted);
          parsedText = String(obj.text || '').trim();
          sourceLang = normalizeIsoLang(obj.sourceLang || sourceLang);
          if (obj.speakerName) speakerName = String(obj.speakerName);
          if (typeof obj.isFinal === 'boolean') isFinal = obj.isFinal;
        } catch {
          parsedText = decrypted.trim();
        }
      } else {
        try {
          const obj = JSON.parse(msg.payload);
          parsedText = String(obj.text || '').trim();
          sourceLang = normalizeIsoLang(obj.sourceLang || sourceLang);
          if (obj.speakerName) speakerName = String(obj.speakerName);
          if (typeof obj.isFinal === 'boolean') isFinal = obj.isFinal;
        } catch {
          parsedText = String(msg.payload || '').trim();
        }
      }

      if (!parsedText) return;
      const targetLang = normalizeIsoLang(subtitleLanguageRef.current || 'en');
      const translatedText = await translateWebSubtitle(
        api,
        parsedText,
        sourceLang,
        targetLang
      );

      if (!subtitlesEnabledRef.current || activeCallRef.current?.id !== cur.id) return;

      const nextItem: CallSubtitleItem = {
        id: `${msg.senderId}-${isFinal ? msg.seq || Date.now() : 'live'}`,
        callId: cur.id,
        speakerId: msg.senderId,
        speakerName,
        originalText: parsedText,
        translatedText,
        sourceLang,
        targetLang,
        isFinal,
        timestamp: msg.ts || Date.now(),
      };

      setActiveSubtitles((prev) => {
        const filtered = prev.filter(
          (item) => !(item.speakerId === msg.senderId && !item.isFinal)
        );
        return [...filtered, nextItem].slice(-2);
      });

      if (subtitleIdleTimerRef.current) clearTimeout(subtitleIdleTimerRef.current);
      subtitleIdleTimerRef.current = setTimeout(() => {
        setActiveSubtitles([]);
      }, 7000);
    });

    return () => {
      cleanupCall();
      socketManager.disconnect();
    };
  }, [user?.id]);

  // Notify peer(s) of subtitle subscription state & manage local on-device speech recognition
  useEffect(() => {
    const cur = activeCall;
    const sock = socketRef.current;
    if (!cur || !sock || cur.status !== CallStatus.CONNECTED) return;
    const targetUserId =
      cur.mode === CallMode.P2P
        ? cur.callerId === user?.id
          ? cur.recipientId
          : cur.callerId
        : undefined;
    sock.sendCallSubtitle({
      callId: cur.id,
      ...(targetUserId ? { targetUserId } : {}),
      ...(cur.callSessionId ? { callSessionId: cur.callSessionId } : {}),
      kind: 'control',
      seq: ++subtitleSeqRef.current,
      ts: Date.now(),
      payload: subtitlesEnabled ? 'SUBTITLE_SUBSCRIBE' : 'SUBTITLE_UNSUBSCRIBE',
      enc: false,
    });
  }, [
    activeCall?.id,
    activeCall?.status,
    activeCall?.mode,
    subtitlesEnabled,
    sfuParticipants.length,
    user?.id,
  ]);

  useEffect(() => {
    const cur = activeCall;
    const shouldTranscribe = Boolean(
      cur &&
        cur.status === CallStatus.CONNECTED &&
        !isMuted &&
        (subtitlesEnabled || peerSubtitleSubscribers.length > 0)
    );

    if (!shouldTranscribe || !cur) {
      if (speechSessionRef.current) {
        speechSessionRef.current.stop();
        speechSessionRef.current = null;
      }
      if (!subtitlesEnabled) setSubtitleStatus(null);
      return;
    }

    if (!WebOnDeviceSpeechSession.isSupported()) {
      setSubtitleStatus(
        'Voice capture needs Chrome/Edge on this device (you can still read remote captions).'
      );
      return;
    }

    let lastInterimAt = 0;
    const session = new WebOnDeviceSpeechSession();
    speechSessionRef.current = session;
    session.start(
      spokenLanguage,
      (text, isFinal) => {
        const currentCall = activeCallRef.current;
        const sock = socketRef.current;
        const trimmed = text.trim();
        if (!currentCall || !sock || !trimmed) return;
        const now = Date.now();
        if (!isFinal && now - lastInterimAt < 320) return;
        lastInterimAt = now;

        const targetUserId =
          currentCall.mode === CallMode.P2P
            ? currentCall.callerId === userRef.current?.id
              ? currentCall.recipientId
              : currentCall.callerId
            : undefined;
        const speakerName =
          userRef.current?.profile?.displayName ||
          userRef.current?.profile?.username ||
          'Speaker';
        const body = JSON.stringify({
          text: trimmed,
          sourceLang: normalizeIsoLang(spokenLanguageRef.current),
          isFinal,
          speakerName,
        });
        const wrapped = encryptCallRelayChunk(
          currentCallKeyRef.current,
          currentCall.id,
          body
        );
        sock.sendCallSubtitle({
          callId: currentCall.id,
          ...(targetUserId ? { targetUserId } : {}),
          ...(currentCall.callSessionId
            ? { callSessionId: currentCall.callSessionId }
            : {}),
          speakerName,
          kind: 'caption',
          sourceLang: normalizeIsoLang(spokenLanguageRef.current),
          isFinal,
          seq: ++subtitleSeqRef.current,
          ts: now,
          ...wrapped,
        });
      },
      (active, reason) => {
        if (!active && reason && reason !== 'active') {
          setSubtitleStatus(
            reason === 'unsupported_browser'
              ? 'Voice capture requires Chrome or Edge on desktop.'
              : `Speech capture unavailable (${reason})`
          );
        } else if (active) {
          setSubtitleStatus(null);
        }
      }
    );

    return () => {
      session.stop();
      if (speechSessionRef.current === session) {
        speechSessionRef.current = null;
      }
    };
  }, [
    activeCall?.id,
    activeCall?.status,
    isMuted,
    subtitlesEnabled,
    peerSubtitleSubscribers.length,
    spokenLanguage,
  ]);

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

        let hasSucceededPair = false;
        stats.forEach((report: any) => {
          if (report.type === 'candidate-pair' && report.state === 'succeeded') {
            hasSucceededPair = true;
            if (report.currentRoundTripTime) {
              rttMs = Math.round(report.currentRoundTripTime * 1000);
            }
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
        if (!hasSucceededPair && pc.iceConnectionState !== 'connected' && pc.iceConnectionState !== 'completed') {
          return;
        }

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

  const activateWebMediaRelay = async (callId: string, peerId: string, notifyPeer = true) => {
    if (relayActiveRef.current) return;
    relayActiveRef.current = true;
    setIsRelayActive(true);
    setCallNotice(null);

    if (statsIntervalRef.current) {
      clearInterval(statsIntervalRef.current);
      statsIntervalRef.current = null;
    }
    if (peerConnectionRef.current) {
      try {
        peerConnectionRef.current.close();
      } catch {}
      peerConnectionRef.current = null;
    }

    const sendAudioChunk = (base64Mulaw: string) => {
      const wrapped = encryptCallRelayChunk(currentCallKeyRef.current, callId, base64Mulaw);
      socketRef.current?.sendCallMediaRelay({
        callId,
        targetUserId: peerId,
        kind: 'audio',
        seq: ++relaySeqRef.current,
        ts: Date.now(),
        ...wrapped,
      });
    };

    // Instantiate relay session immediately so incoming audio chunks arriving while mic opens are never dropped
    const session = new WebRelayMediaSession();
    relaySessionRef.current = session;
    session.startAudio(
      localStreamRef.current,
      isMutedRef.current,
      sendAudioChunk,
      selectedSinkId,
      (blocked) => setAudioPlaybackBlocked(blocked)
    );

    setNetworkQuality('GOOD');
    if (!callStartedAtRef.current) callStartedAtRef.current = Date.now();
    setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));

    if (
      (!localStreamRef.current || localStreamRef.current.getAudioTracks().length === 0) &&
      typeof navigator !== 'undefined' &&
      typeof navigator.mediaDevices?.getUserMedia === 'function'
    ) {
      try {
        const freshStream = await acquireLocalMedia(
          isVideoEnabledRef.current,
          selectedVideoDeviceId || undefined
        );
        if (freshStream && relaySessionRef.current === session && relayActiveRef.current) {
          session.attachMicStream(freshStream, sendAudioChunk);
        }
      } catch {}
    }

    if (
      relaySessionRef.current === session &&
      isVideoEnabledRef.current &&
      localStreamRef.current?.getVideoTracks().length
    ) {
      session.startVideoCapture(localStreamRef.current, (dataUrl) => {
        const wrapped = encryptCallRelayChunk(currentCallKeyRef.current, callId, dataUrl);
        socketRef.current?.sendCallMediaRelay({
          callId,
          targetUserId: peerId,
          kind: 'video',
          seq: ++relaySeqRef.current,
          ts: Date.now(),
          ...wrapped,
        });
      });
    }

    if (notifyPeer) {
      socketRef.current?.sendCallMediaRelay({
        callId,
        targetUserId: peerId,
        kind: 'control',
        seq: ++relaySeqRef.current,
        ts: Date.now(),
        payload: 'RELAY_START',
      });
    }
  };

  const activateWebMediaRelayRef = useRef(activateWebMediaRelay);
  activateWebMediaRelayRef.current = activateWebMediaRelay;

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
        setCallNotice(null);
        setActiveCall((prev) => (prev ? { ...prev, status: CallStatus.CONNECTED } : null));
        return;
      }

      if (
        cur.callerId === user.id &&
        cur.status === CallStatus.CONNECTING &&
        pc?.remoteDescription &&
        Date.now() - startedAt > 8000 &&
        Date.now() - startedAt < 11000 &&
        cur.recipientId
      ) {
        void (async () => {
          try {
            const offer = await pc.createOffer({ iceRestart: true });
            await pc.setLocalDescription(offer);
            socketRef.current?.sendCallOffer(cur.id, cur.recipientId, offer);
          } catch {}
        })();
      }

      const relayAfterMs = hasTurnRelayRef.current ? 16000 : 10000;
      if (
        cur.status === CallStatus.CONNECTING &&
        !relayActiveRef.current &&
        Date.now() - startedAt > relayAfterMs
      ) {
        const peerId = cur.callerId === user.id ? cur.recipientId : cur.callerId;
        if (peerId) {
          void activateWebMediaRelay(cur.id, peerId, true);
        }
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [user?.id, pendingWebCallId, pendingWebCallStatus, callMode]);

  const startCallWithType = async (
    recipientId: string,
    requestedType: CallType,
    conversationId?: string
  ) => {
    if (!socketRef.current) return;
    unlockCallAudio();
    try {
      callTypeRef.current = requestedType;
      setCallType(requestedType);
      const clientRequestId = `web_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const res = await api.initiateCall(
        recipientId,
        conversationId,
        clientRequestId,
        requestedType
      );
      if (res.success && res.data) {
        setCallMode(CallMode.P2P);
        setCallType(requestedType);
        setActiveCall({ ...res.data, callType: requestedType });
        void prepareWebCallMediaKey(res.data.id, 1, [recipientId], true, 'P2P_INITIATE');

        // Start local preview immediately for outgoing video calls
        if (requestedType === CallType.VIDEO) {
          void createPeerConnection(res.data.id, recipientId).catch(() => {});
        }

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

  const initiateAudioCall = async (recipientId: string, conversationId?: string) => {
    await startCallWithType(recipientId, CallType.AUDIO, conversationId);
  };

  const initiateVideoCall = async (recipientId: string, conversationId?: string) => {
    await startCallWithType(recipientId, CallType.VIDEO, conversationId);
  };

  const startGroupCallWithType = async (conversationId: string, requestedType: CallType) => {
    unlockCallAudio();
    try {
      callTypeRef.current = requestedType;
      setCallType(requestedType);
      const res = await api.initiateGroupCall(conversationId, requestedType);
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
          callType: requestedType,
          roomName: res.data.roomName,
          status: CallStatus.CONNECTING,
          createdAt: new Date().toISOString(),
        });
        await prepareWebCallMediaKey(sessionId, 1, participantIds, true, 'GROUP_CALL_INITIATE');
        await connectToLiveKitRoom(sessionId);
      }
    } catch (err: any) {
      setCallNotice(err.message || 'Failed to start group call');
      cleanupCall();
    }
  };

  const initiateGroupAudioCall = async (conversationId: string) => {
    await startGroupCallWithType(conversationId, CallType.AUDIO);
  };

  const initiateGroupVideoCall = async (conversationId: string) => {
    await startGroupCallWithType(conversationId, CallType.VIDEO);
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
    unlockCallAudio();
    const invite = incomingCallRef.current || incomingCall;
    if (!invite) return;
    setIncomingCall(null);

    const resolvedType =
      invite.callType === CallType.VIDEO || invite.callRecord?.callType === CallType.VIDEO
        ? CallType.VIDEO
        : CallType.AUDIO;
    callTypeRef.current = resolvedType;
    setCallType(resolvedType);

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
          callType: resolvedType,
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
      callType: resolvedType,
      status: CallStatus.CONNECTING,
      createdAt: new Date().toISOString(),
    };
    const nextActive: CallRecord = { ...record, callType: resolvedType, status: CallStatus.CONNECTING };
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
        setActiveCall((prev) =>
          prev && prev.status !== CallStatus.CONNECTED
            ? { ...prev, status: CallStatus.CONNECTING }
            : prev
        );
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
    const cur = activeCallRef.current || activeCall;
    if (!cur) {
      cleanupCall();
      return;
    }
    const durationSeconds = callStartedAtRef.current
      ? Math.max(0, Math.round((Date.now() - callStartedAtRef.current) / 1000))
      : 0;
    const targetUserId = cur.callerId === user?.id ? cur.recipientId : cur.callerId;
    if (callMode === CallMode.P2P && targetUserId) {
      if (cur.status === CallStatus.INITIATING || cur.status === CallStatus.RINGING) {
        socketRef.current?.cancelCall(cur.id, targetUserId);
        api.cancelCall(cur.id).catch(() => {
          api.updateCallState(cur.id, CallStatus.CANCELED).catch(() => {});
        });
      } else {
        socketRef.current?.endCall(cur.id, targetUserId, durationSeconds);
        api.endCall(cur.id, durationSeconds).catch(() => {
          api.updateCallState(cur.id, CallStatus.ENDED, durationSeconds).catch(() => {});
        });
      }
    } else if (callMode === CallMode.SFU_GROUP) {
      api.endCall(cur.id, durationSeconds).catch(() => {
        api.updateCallState(cur.id, CallStatus.ENDED, durationSeconds).catch((err: any) => {
          setCallNotice(err?.message || 'Unable to end the group call');
        });
      });
    }
    cleanupCall();
  };

  const broadcastMediaState = (patch: {
    isMuted?: boolean;
    isVideoEnabled?: boolean;
    isScreenSharing?: boolean;
    callType?: 'AUDIO' | 'VIDEO';
  }) => {
    const cur = activeCallRef.current;
    if (!cur || !socketRef.current) return;
    const targetUserId = cur.callerId === user?.id ? cur.recipientId : cur.callerId;
    socketRef.current.sendCallMediaState(cur.id, {
      ...(callMode === CallMode.P2P && targetUserId ? { targetUserId } : {}),
      ...(cur.callSessionId ? { callSessionId: cur.callSessionId } : {}),
      ...patch,
    });
  };

  const replaceOutboundVideoTrack = async (nextTrack: MediaStreamTrack | null) => {
    const cur = activeCallRef.current;
    const pcs: Array<{ peerId: string; pc: RTCPeerConnection }> = [];
    if (peerConnectionRef.current && cur) {
      const peerId = cur.callerId === user?.id ? cur.recipientId : cur.callerId;
      if (peerId) pcs.push({ peerId, pc: peerConnectionRef.current });
    }
    meshPeersRef.current.forEach((pc, peerId) => pcs.push({ peerId, pc }));

    for (const { peerId, pc } of pcs) {
      const videoSender = pc.getSenders().find((s) => s.track?.kind === 'video' || (!s.track && pc.getTransceivers().some((t) => t.sender === s && t.receiver?.track?.kind === 'video')));
      if (videoSender) {
        await videoSender.replaceTrack(nextTrack).catch(() => {});
      } else if (nextTrack) {
        const stream = localStreamRef.current || new MediaStream([nextTrack]);
        pc.addTrack(nextTrack, stream);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          if (cur) socketRef.current?.sendCallOffer(cur.id, peerId, offer);
        } catch {}
      }
    }
  };

  const toggleMute = () => {
    unlockCallAudio();
    const next = !isMuted;
    setIsMuted(next);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
    relaySessionRef.current?.setMuted(next);
    if (livekitRoomRef.current) {
      livekitRoomRef.current.localParticipant.setMicrophoneEnabled(!next).catch(() => {});
    }
    if (activeCall && socketRef.current && callMode === CallMode.P2P) {
      const targetUserId = activeCall.callerId === user?.id ? activeCall.recipientId : activeCall.callerId;
      if (targetUserId) socketRef.current.toggleMute(activeCall.id, targetUserId, next);
    }
    broadcastMediaState({ isMuted: next });
  };

  const toggleVideo = async () => {
    const cur = activeCallRef.current;
    if (!cur) return;
    const next = !isVideoEnabledRef.current;

    if (livekitRoomRef.current) {
      try {
        await livekitRoomRef.current.localParticipant.setCameraEnabled(next);
        setIsVideoEnabled(next);
        if (next && callTypeRef.current !== CallType.VIDEO) {
          setCallType(CallType.VIDEO);
          void api.upgradeCallToVideo(cur.id).catch(() => {});
        }
        broadcastMediaState({
          isVideoEnabled: next,
          ...(next ? { callType: CallType.VIDEO } : {}),
        });
      } catch (err: any) {
        setCallNotice(err?.message || 'Unable to access camera');
      }
      return;
    }

    if (!next) {
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((t) => {
          t.stop();
          localStreamRef.current?.removeTrack(t);
        });
      }
      await replaceOutboundVideoTrack(null);
      relaySessionRef.current?.stopVideoCapture();
      setIsVideoEnabled(false);
      setLocalVideoStream(null);
      broadcastMediaState({ isVideoEnabled: false });
      return;
    }

    try {
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: {
          ...(selectedVideoDeviceId
            ? { deviceId: { exact: selectedVideoDeviceId } }
            : { facingMode: 'user' }),
          width: { ideal: lowDataModeRef.current ? 480 : 1280 },
          height: { ideal: lowDataModeRef.current ? 360 : 720 },
        },
        audio: false,
      });
      const vidTrack = camStream.getVideoTracks()[0];
      if (!vidTrack) throw new Error('No camera track returned');
      if (!localStreamRef.current) {
        localStreamRef.current = new MediaStream([vidTrack]);
      } else {
        localStreamRef.current.getVideoTracks().forEach((t) => t.stop());
        localStreamRef.current.addTrack(vidTrack);
      }
      setLocalVideoStream(new MediaStream([vidTrack]));
      setIsVideoEnabled(true);
      if (callTypeRef.current !== CallType.VIDEO) {
        callTypeRef.current = CallType.VIDEO;
        setCallType(CallType.VIDEO);
        setActiveCall((prev) => (prev ? { ...prev, callType: CallType.VIDEO } : null));
        void api.upgradeCallToVideo(cur.id).catch(() => {});
      }
      await replaceOutboundVideoTrack(vidTrack);
      const activeRelayCall = activeCallRef.current;
      if (activeRelayCall && relayActiveRef.current && relaySessionRef.current && localStreamRef.current) {
        const peerId = activeRelayCall.callerId === user?.id ? activeRelayCall.recipientId : activeRelayCall.callerId;
        if (peerId) {
          relaySessionRef.current.startVideoCapture(localStreamRef.current, (dataUrl) => {
            const wrapped = encryptCallRelayChunk(currentCallKeyRef.current, activeRelayCall.id, dataUrl);
            socketRef.current?.sendCallMediaRelay({
              callId: activeRelayCall.id,
              targetUserId: peerId,
              kind: 'video',
              seq: ++relaySeqRef.current,
              ts: Date.now(),
              ...wrapped,
            });
          });
        }
      }
      broadcastMediaState({ isVideoEnabled: true, callType: CallType.VIDEO });
      void refreshAudioDevices();
    } catch (err: any) {
      setCallNotice(err?.message || 'Unable to enable camera');
    }
  };

  const toggleScreenShare = async () => {
    const cur = activeCallRef.current;
    if (!cur) return;
    const next = !isScreenSharingRef.current;

    if (livekitRoomRef.current) {
      try {
        await livekitRoomRef.current.localParticipant.setScreenShareEnabled(next);
        setIsScreenSharing(next);
        if (next && callTypeRef.current !== CallType.VIDEO) {
          setCallType(CallType.VIDEO);
          void api.upgradeCallToVideo(cur.id).catch(() => {});
        }
        broadcastMediaState({
          isScreenSharing: next,
          ...(next ? { callType: CallType.VIDEO } : {}),
        });
      } catch (err: any) {
        setCallNotice(err?.message || 'Screen sharing canceled or unavailable');
      }
      return;
    }

    if (!next) {
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      const camTrack = localStreamRef.current?.getVideoTracks()[0] || null;
      await replaceOutboundVideoTrack(camTrack);
      setIsScreenSharing(false);
      setLocalVideoStream(camTrack ? new MediaStream([camTrack]) : null);
      broadcastMediaState({ isScreenSharing: false });
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      screenStreamRef.current = displayStream;
      setIsScreenSharing(true);
      setLocalVideoStream(new MediaStream([screenTrack]));
      if (callTypeRef.current !== CallType.VIDEO) {
        callTypeRef.current = CallType.VIDEO;
        setCallType(CallType.VIDEO);
        setActiveCall((prev) => (prev ? { ...prev, callType: CallType.VIDEO } : null));
        void api.upgradeCallToVideo(cur.id).catch(() => {});
      }
      await replaceOutboundVideoTrack(screenTrack);
      broadcastMediaState({ isScreenSharing: true, isVideoEnabled: true, callType: CallType.VIDEO });

      screenTrack.onended = () => {
        screenStreamRef.current = null;
        setIsScreenSharing(false);
        const camTrack = localStreamRef.current?.getVideoTracks()[0] || null;
        void replaceOutboundVideoTrack(camTrack);
        setLocalVideoStream(camTrack ? new MediaStream([camTrack]) : null);
        broadcastMediaState({ isScreenSharing: false });
      };
    } catch (err: any) {
      setCallNotice(err?.message || 'Screen sharing canceled or unavailable');
    }
  };

  const selectVideoInput = async (deviceId: string) => {
    setSelectedVideoDeviceId(deviceId);
    if (!activeCallRef.current || !isVideoEnabledRef.current) return;
    if (livekitRoomRef.current) {
      await livekitRoomRef.current.switchActiveDevice('videoinput', deviceId).catch(() => {});
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: deviceId } },
        audio: false,
      });
      const vidTrack = stream.getVideoTracks()[0];
      if (!vidTrack) return;
      localStreamRef.current?.getVideoTracks().forEach((t) => t.stop());
      localStreamRef.current?.addTrack(vidTrack);
      setLocalVideoStream(new MediaStream([vidTrack]));
      await replaceOutboundVideoTrack(vidTrack);
      const activeRelayCall = activeCallRef.current;
      if (activeRelayCall && relayActiveRef.current && relaySessionRef.current && localStreamRef.current) {
        const peerId = activeRelayCall.callerId === user?.id ? activeRelayCall.recipientId : activeRelayCall.callerId;
        if (peerId) {
          relaySessionRef.current.startVideoCapture(localStreamRef.current, (dataUrl) => {
            const wrapped = encryptCallRelayChunk(currentCallKeyRef.current, activeRelayCall.id, dataUrl);
            socketRef.current?.sendCallMediaRelay({
              callId: activeRelayCall.id,
              targetUserId: peerId,
              kind: 'video',
              seq: ++relaySeqRef.current,
              ts: Date.now(),
              ...wrapped,
            });
          });
        }
      }
    } catch {}
  };

  const selectAudioOutput = async (deviceId: string) => {
    setSelectedSinkId(deviceId);
    relaySessionRef.current?.setSinkId(deviceId);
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
      callType,
      isMuted,
      isVideoEnabled,
      isScreenSharing,
      localVideoStream,
      remoteStreams,
      remoteScreenStreams,
      relayVideoFrames,
      isRelayActive,
      remoteMediaState,
      networkQuality,
      callTelemetry,
      keyState,
      sfuParticipants,
      audioDevices,
      videoDevices,
      selectedSinkId,
      selectedVideoDeviceId,
      callNotice,
      isCallMinimized,
      audioPlaybackBlocked,
      subtitlesEnabled,
      subtitleStatus,
      activeSubtitles,
      spokenLanguage,
      subtitleLanguage,
      showOriginalSubtitles,
      subtitleTextSize,
      initiateAudioCall,
      initiateVideoCall,
      initiateGroupAudioCall,
      initiateGroupVideoCall,
      escalateCallToGroup,
      removeCallParticipant,
      acceptCall,
      rejectCall,
      endCall,
      minimizeCall: () => setIsCallMinimized(true),
      restoreCall: () => {
        unlockCallAudio();
        setIsCallMinimized(false);
      },
      toggleMute,
      toggleVideo,
      toggleScreenShare,
      toggleSubtitles: () => setSubtitlesEnabled((prev) => !prev),
      unlockCallAudio,
      refreshCallSettings: loadCallSettings,
      selectAudioOutput,
      selectVideoInput,
      clearCallNotice: () => setCallNotice(null),
    }),
    [
      socket,
      isConnected,
      activeCall,
      incomingCall,
      callMode,
      callType,
      isMuted,
      isVideoEnabled,
      isScreenSharing,
      localVideoStream,
      remoteStreams,
      remoteScreenStreams,
      relayVideoFrames,
      isRelayActive,
      remoteMediaState,
      networkQuality,
      callTelemetry,
      keyState,
      sfuParticipants,
      audioDevices,
      videoDevices,
      selectedSinkId,
      selectedVideoDeviceId,
      callNotice,
      isCallMinimized,
      audioPlaybackBlocked,
      subtitlesEnabled,
      subtitleStatus,
      activeSubtitles,
      spokenLanguage,
      subtitleLanguage,
      showOriginalSubtitles,
      subtitleTextSize,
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

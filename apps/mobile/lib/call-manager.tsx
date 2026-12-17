import React, { createContext, useContext, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { AppState, NativeModules, PermissionsAndroid, Platform, Vibration } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import type { Room } from 'livekit-client';
import { CallMode, CallStatus, SOCKET_EVENTS, User } from '@messenger/shared';
import { apiClient, socketManager } from './app-services';

export interface SfuParticipantItem {
  userId: string;
  name: string;
  isMuted: boolean;
  isSpeaking: boolean;
}

export interface IncomingCallInvite {
  callId: string;
  callSessionId?: string;
  callerId: string;
  callerName: string;
  callerAvatarUrl?: string | null;
  conversationId?: string | null;
  isGroupInvite?: boolean;
  e2eeKeySalt?: string;
}

export type ManagedCallStateStatus =
  | 'IDLE'
  | 'INCOMING'
  | 'OUTGOING'
  | 'RINGING'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'RECONNECTING'
  | 'ENDED'
  | 'REJECTED'
  | 'MISSED'
  | 'FAILED';

export interface ActiveManagedCall {
  callId: string;
  callerId: string;
  recipientId: string;
  conversationId?: string | null;
  displayName: string;
  avatarUrl?: string | null;
  direction: 'incoming' | 'outgoing';
  callMode: CallMode;
  status: ManagedCallStateStatus;
  startTimestamp: number;
  connectedTimestamp: number | null;
  e2eeKeySalt?: string | null;
}

export interface EnsureCallParams {
  callId: string;
  callSessionId?: string;
  recipientId?: string;
  name?: string;
  avatarUrl?: string | null;
  conversationId?: string | null;
  isGroup?: boolean;
  direction?: 'incoming' | 'outgoing';
  e2eeKeySalt?: string | null;
}

interface MobileCallContextValue {
  activeCall: ActiveManagedCall | null;
  incomingCall: IncomingCallInvite | null;
  isMinimized: boolean;
  isCallScreenVisible: boolean;
  muted: boolean;
  peerMuted: boolean;
  speaker: boolean;
  callDuration: number;
  webrtcState: string;
  networkStatus: 'online' | 'reconnecting';
  sfuParticipants: SfuParticipantItem[];
  callNotice: string | null;
  clearCallNotice: () => void;
  setCallScreenVisible: (visible: boolean) => void;
  startGroupCall: (conversationId: string, displayName: string) => Promise<void>;
  startOutgoingCall: (params: {
    recipientId: string;
    conversationId?: string;
    displayName: string;
    avatarUrl?: string | null;
  }) => Promise<void>;
  ensureCallFromScreen: (params: EnsureCallParams) => Promise<void>;
  acceptIncomingCall: (inviteOverride?: IncomingCallInvite | null) => Promise<void>;
  rejectIncomingCall: (inviteOverride?: IncomingCallInvite | null) => Promise<void>;
  minimizeCall: () => void;
  restoreCall: () => void;
  endCall: () => void;
  toggleMute: () => Promise<void>;
  toggleSpeaker: () => Promise<void>;
  escalateToGroup: (friendUserIds: string[]) => Promise<void>;
  reconcileWithServer: () => Promise<void>;
  setIncomingFromExternal: (invite: IncomingCallInvite | null) => void;
}

const MobileCallContext = createContext<MobileCallContextValue | undefined>(undefined);

let livekitGlobalsRegistered = false;

const hasNativeWebRtc = (): boolean => {
  if (Platform.OS === 'web') return true;
  return Boolean(NativeModules?.LKRNWebRTCModule || NativeModules?.WebRTCModule);
};

const getLiveKitNative = () => {
  if (Platform.OS === 'web' || !hasNativeWebRtc()) return null;
  try {
    return require('@livekit/react-native') as typeof import('@livekit/react-native');
  } catch {
    return null;
  }
};

export const MobileCallProvider: React.FC<{ user: User | null; children: React.ReactNode }> = ({
  user,
  children,
}) => {
  const router = useRouter();
  const [activeCall, setActiveCall] = useState<ActiveManagedCall | null>(null);
  const [incomingCall, setIncomingCall] = useState<IncomingCallInvite | null>(null);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isCallScreenVisible, setIsCallScreenVisible] = useState(false);
  const [muted, setMuted] = useState(false);
  const [peerMuted, setPeerMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [webrtcState, setWebrtcState] = useState('new');
  const [networkStatus, setNetworkStatus] = useState<'online' | 'reconnecting'>('online');
  const [sfuParticipants, setSfuParticipants] = useState<SfuParticipantItem[]>([]);
  const [callNotice, setCallNotice] = useState<string | null>(null);

  const activeCallRef = useRef<ActiveManagedCall | null>(null);
  const incomingCallRef = useRef<IncomingCallInvite | null>(null);
  incomingCallRef.current = incomingCall;
  const userRef = useRef<User | null>(user);
  userRef.current = user;
  const routerRef = useRef(router);
  routerRef.current = router;
  const mutedRef = useRef(false);
  const callDurationRef = useRef(0);
  callDurationRef.current = callDuration;
  const speakerRef = useRef(false);
  speakerRef.current = speaker;
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const meshPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const meshPendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const livekitRoomRef = useRef<Room | null>(null);
  const sfuWebAudioMapRef = useRef<Map<string, HTMLMediaElement>>(new Map());
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingOfferRef = useRef<{ callId: string; callerId: string; payload: any } | null>(null);
  const creatingOfferForCallRef = useRef<string | null>(null);
  const initiatingCallRef = useRef(false);
  const audioSessionStartedRef = useRef(false);
  const missedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const endedCallsRef = useRef<Set<string>>(new Set());
  const incomingNotifIdRef = useRef<string | null>(null);

  const dismissIncomingOsAlert = useCallback(() => {
    Vibration.cancel();
    const nid = incomingNotifIdRef.current;
    if (nid && Platform.OS !== 'web') {
      incomingNotifIdRef.current = null;
      Notifications.dismissNotificationAsync(nid).catch(() => {});
    }
  }, []);

  const presentIncomingOsAlert = useCallback(
    async (invite: IncomingCallInvite) => {
      try {
        Vibration.vibrate([0, 450, 300, 450], true);
      } catch {}
      if (Platform.OS === 'web') return;
      if (Platform.OS === 'android') return;
      if (AppState.currentState === 'active') return;
      try {
        const perm = await Notifications.getPermissionsAsync();
        if (!perm.granted) return;
        const notifId = await Notifications.scheduleNotificationAsync({
          content: {
            title: invite.isGroupInvite
              ? `Incoming Group Call • ${invite.callerName}`
              : invite.callerName || 'Zookd Messenger',
            body: invite.isGroupInvite ? 'Tap to join Zookd group voice call' : 'Incoming voice call',
            sound: 'default',
            categoryIdentifier: 'CALL_INCOMING',
            priority: Notifications.AndroidNotificationPriority.MAX,
            data: {
              type: invite.isGroupInvite ? 'CALL_GROUP_INVITE' : 'CALL_INCOMING',
              callId: invite.callId,
              callSessionId: invite.callSessionId,
              callerId: invite.callerId,
              callerName: invite.callerName,
              callerAvatarUrl: invite.callerAvatarUrl || null,
              conversationId: invite.conversationId || null,
              e2eeKeySalt: invite.e2eeKeySalt || null,
            },
          },
          trigger: null,
        });
        incomingNotifIdRef.current = notifId;
      } catch {}
    },
    []
  );

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const ensureNativeGlobalsAndPermission = useCallback(async (): Promise<boolean> => {
    if (!hasNativeWebRtc()) {
      setCallNotice(
        'Native WebRTC audio calling is unavailable in Expo Go. Open the Zookd Messenger Android/iOS build for live voice calls.'
      );
      return false;
    }

    const lkNative = getLiveKitNative();
    if (lkNative && !livekitGlobalsRegistered) {
      try {
        lkNative.registerGlobals();
        livekitGlobalsRegistered = true;
      } catch {}
    }

    if (Platform.OS === 'android') {
      try {
        const already = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
        );
        if (!already) {
          const granted = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
            {
              title: 'Microphone Permission',
              message: 'Zookd Messenger needs access to your microphone for audio calls.',
              buttonPositive: 'Allow',
              buttonNegative: 'Deny',
            }
          );
          if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
            setCallNotice('Microphone permission denied. Enable it in Settings to speak.');
            return false;
          }
        }
      } catch {}
    }

    if (lkNative && !audioSessionStartedRef.current) {
      try {
        await lkNative.AudioSession.configureAudio({
          android: {
            preferredOutputList: ['bluetooth', 'headset', 'earpiece', 'speaker'],
            audioTypeOptions: lkNative.AndroidAudioTypePresets.communication,
          },
          ios: {
            defaultOutput: 'earpiece',
          },
        });
        await lkNative.AudioSession.startAudioSession();
        audioSessionStartedRef.current = true;
      } catch {}
    }

    return true;
  }, []);

  const cleanupP2POnly = useCallback(() => {
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {}
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (remoteAudioRef.current) {
      try {
        remoteAudioRef.current.pause();
        remoteAudioRef.current.srcObject = null;
      } catch {}
      remoteAudioRef.current = null;
    }
    pendingIceRef.current = [];
    pendingOfferRef.current = null;
    creatingOfferForCallRef.current = null;
  }, []);

  const cleanupAllMedia = useCallback(() => {
    if (missedTimerRef.current) {
      clearTimeout(missedTimerRef.current);
      missedTimerRef.current = null;
    }
    cleanupP2POnly();
    meshPeersRef.current.forEach((peerPc) => {
      try {
        peerPc.close();
      } catch {}
    });
    meshPeersRef.current.clear();
    meshPendingIceRef.current.clear();
    if (livekitRoomRef.current) {
      livekitRoomRef.current.disconnect().catch(() => {});
      livekitRoomRef.current = null;
    }
    sfuWebAudioMapRef.current.forEach((el) => {
      try {
        el.remove();
      } catch {}
    });
    sfuWebAudioMapRef.current.clear();

    const lkNative = getLiveKitNative();
    if (lkNative && audioSessionStartedRef.current) {
      lkNative.AudioSession.stopAudioSession().catch(() => {});
      audioSessionStartedRef.current = false;
    }
  }, [cleanupP2POnly]);

  const terminateCallState = useCallback(
    (closedCallId?: string) => {
      if (closedCallId) endedCallsRef.current.add(closedCallId);
      cleanupAllMedia();
      activeCallRef.current = null;
      setActiveCall(null);
      setIsMinimized(false);
      setMuted(false);
      setPeerMuted(false);
      setSpeaker(false);
      setCallDuration(0);
      setWebrtcState('closed');
      setSfuParticipants([]);
    },
    [cleanupAllMedia]
  );

  const markConnected = useCallback(() => {
    if (missedTimerRef.current) {
      clearTimeout(missedTimerRef.current);
      missedTimerRef.current = null;
    }
    setNetworkStatus('online');
    setActiveCall((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        status: 'CONNECTED',
        connectedTimestamp: prev.connectedTimestamp ?? Date.now(),
      };
    });
  }, []);

  const createPeerConnection = useCallback(
    async (callId: string, targetUserId: string): Promise<RTCPeerConnection | null> => {
      await ensureNativeGlobalsAndPermission();
      if (typeof RTCPeerConnection === 'undefined') {
        throw new Error('WebRTC is unavailable on this runtime.');
      }
      if (pcRef.current && (pcRef.current as any).signalingState !== 'closed') {
        return pcRef.current;
      }

      let iceServers: RTCIceServer[] = [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
      ];
      try {
        const res = await apiClient.getIceServers();
        if (res.success && res.data?.iceServers?.length) iceServers = res.data.iceServers;
      } catch {}

      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;

      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          localStreamRef.current = stream;
          stream.getTracks().forEach((track) => {
            track.enabled = !mutedRef.current;
            pc.addTrack(track, stream);
          });
        } catch (err: any) {
          setCallNotice(err?.message || 'Microphone access unavailable; listen-only mode enabled.');
          try {
            (pc as any).addTransceiver?.('audio', { direction: 'recvonly' });
          } catch {}
        }
      } else {
        setCallNotice('Microphone audio is unavailable; listen-only mode enabled.');
        try {
          (pc as any).addTransceiver?.('audio', { direction: 'recvonly' });
        } catch {}
      }

      pc.onicecandidate = (evt) => {
        if (evt.candidate && targetUserId) {
          const payload =
            typeof evt.candidate.toJSON === 'function' ? evt.candidate.toJSON() : evt.candidate;
          socketManager.sendIceCandidate(callId, targetUserId, payload);
        }
      };

      pc.ontrack = (evt) => {
        const remoteStream =
          evt.streams && evt.streams[0]
            ? evt.streams[0]
            : typeof MediaStream !== 'undefined' && evt.track
              ? new MediaStream([evt.track])
              : null;
        if (remoteStream && Platform.OS === 'web' && typeof Audio !== 'undefined') {
          const audio = remoteAudioRef.current || new Audio();
          audio.autoplay = true;
          audio.srcObject = remoteStream;
          remoteAudioRef.current = audio;
          audio.play().catch(() => {});
        }
        markConnected();
      };

      pc.onconnectionstatechange = () => {
        const state = pc.connectionState || 'unknown';
        setWebrtcState(state);
        if (state === 'connected') {
          markConnected();
        } else if (state === 'disconnected') {
          setNetworkStatus('reconnecting');
          setActiveCall((prev) => (prev ? { ...prev, status: 'RECONNECTING' } : prev));
        } else if (state === 'failed') {
          setNetworkStatus('reconnecting');
          setActiveCall((prev) => (prev ? { ...prev, status: 'RECONNECTING' } : prev));
          setCallNotice('Audio connection failed — retrying network path...');
          if (activeCallRef.current?.direction === 'outgoing' && targetUserId) {
            void (async () => {
              try {
                const offer = await pc.createOffer({ iceRestart: true });
                await pc.setLocalDescription(offer);
                socketManager.sendCallOffer(callId, targetUserId, offer);
              } catch {}
            })();
          }
        }
      };

      (pc as any).oniceconnectionstatechange = () => {
        const iceState = (pc as any).iceConnectionState || 'unknown';
        if (iceState === 'connected' || iceState === 'completed') {
          markConnected();
        } else if (iceState === 'failed') {
          setNetworkStatus('reconnecting');
          setCallNotice('NAT/Firewall blocked direct audio — retrying...');
        }
      };

      return pc;
    },
    [ensureNativeGlobalsAndPermission, markConnected]
  );

  const createMeshPeerConnection = useCallback(
    async (callId: string, peerUserId: string): Promise<RTCPeerConnection | null> => {
      const existing = meshPeersRef.current.get(peerUserId);
      if (existing && (existing as any).signalingState !== 'closed') {
        return existing;
      }

      const ready = await ensureNativeGlobalsAndPermission();
      if (!ready || typeof RTCPeerConnection === 'undefined') {
        return null;
      }

      let iceServers: RTCIceServer[] = [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
      ];
      try {
        const res = await apiClient.getIceServers();
        if (res.success && res.data?.iceServers?.length) iceServers = res.data.iceServers;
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
          track.enabled = !mutedRef.current;
          pc.addTrack(track, localStreamRef.current!);
        });
      } else {
        try {
          (pc as any).addTransceiver?.('audio', { direction: 'recvonly' });
        } catch {}
      }

      pc.onicecandidate = (evt) => {
        if (evt.candidate && peerUserId) {
          const payload =
            typeof evt.candidate.toJSON === 'function' ? evt.candidate.toJSON() : evt.candidate;
          socketManager.sendIceCandidate(callId, peerUserId, payload);
        }
      };

      pc.ontrack = (evt) => {
        const remoteStream =
          evt.streams && evt.streams[0]
            ? evt.streams[0]
            : typeof MediaStream !== 'undefined' && evt.track
              ? new MediaStream([evt.track])
              : null;
        if (remoteStream && Platform.OS === 'web' && typeof Audio !== 'undefined') {
          const existingEl = sfuWebAudioMapRef.current.get(peerUserId);
          const audio = existingEl || new Audio();
          audio.autoplay = true;
          audio.srcObject = remoteStream;
          sfuWebAudioMapRef.current.set(peerUserId, audio);
          audio.play().catch(() => {});
        }
        markConnected();
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          markConnected();
        }
      };

      return pc;
    },
    [ensureNativeGlobalsAndPermission, markConnected]
  );

  const connectToLiveKitRoom = useCallback(
    async (callId: string) => {
      if (livekitRoomRef.current) return;
      const ready = await ensureNativeGlobalsAndPermission();
      if (!ready) {
        throw new Error('Native WebRTC is unavailable on this runtime.');
      }

      const tokenRes = await apiClient.getCallToken(callId);
      if (!tokenRes.success || !tokenRes.data) {
        throw new Error(tokenRes.message || 'Unable to obtain group call session');
      }

      const tokenData: any = tokenRes.data;
      if (tokenData.transport === 'WEBRTC_MESH' || !tokenData.token || !tokenData.livekitUrl) {
        // WebRTC Mesh fallback when LiveKit SFU is not configured
        const myId = userRef.current?.id;
        const currentPeerId = activeCallRef.current?.recipientId;
        if (pcRef.current && currentPeerId && !meshPeersRef.current.has(currentPeerId)) {
          meshPeersRef.current.set(currentPeerId, pcRef.current);
          pcRef.current = null;
        }

        const participantsList = Array.isArray(tokenData.participants) ? tokenData.participants : [];
        const mappedParticipants: SfuParticipantItem[] = participantsList.map((p: any) => ({
          userId: p.userId,
          name: p.user?.profile?.displayName || (p.userId === myId ? 'You' : 'Participant'),
          isMuted: false,
          isSpeaking: false,
        }));
        if (mappedParticipants.length > 0) {
          setSfuParticipants(mappedParticipants);
        }

        setActiveCall((prev) => (prev ? { ...prev, callMode: CallMode.SFU_GROUP } : prev));

        for (const p of participantsList) {
          if (p.userId && p.userId !== myId && p.status === 'JOINED' && !meshPeersRef.current.has(p.userId)) {
            const pc = await createMeshPeerConnection(callId, p.userId);
            if (pc && !pc.localDescription) {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              socketManager.sendCallOffer(callId, p.userId, offer);
            }
          }
        }
        markConnected();
        return;
      }

      const { token, livekitUrl } = tokenData;
      const { Room: LiveKitRoom, RoomEvent, Track } =
        require('livekit-client') as typeof import('livekit-client');

      const room = new LiveKitRoom({
        adaptiveStream: false,
        dynacast: true,
      });
      livekitRoomRef.current = room;

      const syncParticipants = () => {
        const list: SfuParticipantItem[] = [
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
        .on(RoomEvent.Reconnecting, () => {
          setNetworkStatus('reconnecting');
          setActiveCall((prev) => (prev ? { ...prev, status: 'RECONNECTING' } : prev));
        })
        .on(RoomEvent.Reconnected, () => {
          setNetworkStatus('online');
          markConnected();
        })
        .on(RoomEvent.TrackSubscribed, (track, _pub, participant) => {
          if (
            Platform.OS === 'web' &&
            track.kind === Track.Kind.Audio &&
            typeof document !== 'undefined'
          ) {
            const el = track.attach();
            el.autoplay = true;
            sfuWebAudioMapRef.current.set(participant.identity, el);
            document.body.appendChild(el);
          }
        })
        .on(RoomEvent.TrackUnsubscribed, (track, _pub, participant) => {
          if (Platform.OS === 'web') {
            track.detach();
            const el = sfuWebAudioMapRef.current.get(participant.identity);
            if (el) {
              el.remove();
              sfuWebAudioMapRef.current.delete(participant.identity);
            }
          }
        })
        .on(RoomEvent.Disconnected, () => {
          terminateCallState(callId);
        });

      await room.connect(livekitUrl, token);
      await room.localParticipant.setMicrophoneEnabled(!mutedRef.current);
      setActiveCall((prev) => (prev ? { ...prev, callMode: CallMode.SFU_GROUP } : prev));
      markConnected();
      syncParticipants();
      cleanupP2POnly();
    },
    [cleanupP2POnly, ensureNativeGlobalsAndPermission, markConnected, terminateCallState]
  );

  // Duration ticker whenever call has connected
  const isCallConnected =
    activeCall?.status === 'CONNECTED' || activeCall?.status === 'RECONNECTING';
  useEffect(() => {
    if (!isCallConnected || !activeCall?.connectedTimestamp) return;
    const updateTick = () => {
      setCallDuration(
        Math.max(0, Math.floor((Date.now() - (activeCall.connectedTimestamp || Date.now())) / 1000))
      );
    };
    updateTick();
    const timer = setInterval(updateTick, 1000);
    return () => clearInterval(timer);
  }, [isCallConnected, activeCall?.connectedTimestamp]);

  const startOfferAsCaller = useCallback(
    async (callId: string, responderId: string) => {
      if (creatingOfferForCallRef.current === callId || pcRef.current?.localDescription) {
        return;
      }
      creatingOfferForCallRef.current = callId;
      try {
        const pc = await createPeerConnection(callId, responderId);
        if (pc && !pc.localDescription) {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socketManager.sendCallOffer(callId, responderId, offer);
        }
      } catch (err: any) {
        creatingOfferForCallRef.current = null;
        setCallNotice(err?.message || 'Failed to establish audio offer');
      }
    },
    [createPeerConnection]
  );

  const reconcileWithServer = useCallback(async () => {
    const curUser = userRef.current;
    if (!curUser) return;
    try {
      const res = await apiClient.getActiveCall();
      const serverCall = res.data;
      const cur = activeCallRef.current;
      if (cur && (!serverCall || serverCall.id !== cur.callId)) {
        // Call ended on server while offline or in background
        terminateCallState(cur.callId);
        return;
      }
      if (
        cur &&
        serverCall &&
        serverCall.id === cur.callId &&
        serverCall.status === CallStatus.CONNECTED &&
        cur.direction === 'outgoing' &&
        !pcRef.current?.localDescription
      ) {
        const targetId = serverCall.recipientId || cur.recipientId;
        if (targetId) {
          setActiveCall((prev) => (prev ? { ...prev, status: 'CONNECTING' } : prev));
          await startOfferAsCaller(cur.callId, targetId);
        }
      }
      if (!cur && serverCall && (serverCall.status === CallStatus.RINGING || serverCall.status === CallStatus.INITIATING) && serverCall.recipientId === curUser.id) {
        if (!endedCallsRef.current.has(serverCall.id)) {
          setIncomingCall({
            callId: serverCall.id,
            callSessionId: serverCall.callSessionId || undefined,
            callerId: serverCall.callerId,
            callerName: serverCall.caller?.profile?.displayName || 'Zookd Friend',
            callerAvatarUrl: serverCall.caller?.profile?.avatarUrl || null,
            conversationId: serverCall.conversationId,
            isGroupInvite: serverCall.mode === CallMode.SFU_GROUP,
            e2eeKeySalt: serverCall.e2eeKeySalt || undefined,
          });
        }
      }
    } catch {}
  }, [startOfferAsCaller, terminateCallState]);

  // AppState listener to reconcile active call state & network status
  useEffect(() => {
    if (!user?.id) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        socketManager.connect().catch(() => {});
        void reconcileWithServer();
      }
    });
    return () => sub.remove();
  }, [user?.id, reconcileWithServer]);

  // Periodic handshake & state reconciliation while P2P call is negotiating (OUTGOING/RINGING/CONNECTING)
  const pendingCallStatus = activeCall?.status;
  const pendingCallId = activeCall?.callId;
  const pendingCallMode = activeCall?.callMode;
  useEffect(() => {
    if (
      !user?.id ||
      !pendingCallId ||
      pendingCallMode !== CallMode.P2P ||
      (pendingCallStatus !== 'OUTGOING' &&
        pendingCallStatus !== 'RINGING' &&
        pendingCallStatus !== 'CONNECTING')
    ) {
      return;
    }
    const startedAt = Date.now();
    const interval = setInterval(() => {
      const cur = activeCallRef.current;
      if (!cur || cur.callId !== pendingCallId) return;
      void reconcileWithServer();
      if (
        cur.direction === 'outgoing' &&
        cur.status === 'CONNECTING' &&
        pcRef.current?.localDescription &&
        !pcRef.current?.remoteDescription &&
        cur.recipientId
      ) {
        socketManager.sendCallOffer(cur.callId, cur.recipientId, pcRef.current.localDescription);
      }
      if (
        cur.direction === 'incoming' &&
        cur.status === 'CONNECTING' &&
        !pcRef.current?.remoteDescription &&
        cur.recipientId
      ) {
        socketManager.sendCallAccept(cur.callId, cur.recipientId);
      }
      if (
        cur.direction === 'incoming' &&
        cur.status === 'CONNECTING' &&
        pcRef.current?.localDescription &&
        cur.recipientId
      ) {
        socketManager.sendCallAnswer(cur.callId, cur.recipientId, pcRef.current.localDescription);
      }
      const connState = pcRef.current?.connectionState;
      const iceState = (pcRef.current as any)?.iceConnectionState;
      if (connState === 'connected' || iceState === 'connected' || iceState === 'completed') {
        markConnected();
        return;
      }
      if (cur.status === 'CONNECTING' && Date.now() - startedAt > 20000) {
        setCallNotice(
          'Unable to connect audio over current network (symmetric NAT). Configure TURN relay on Render or switch to same Wi-Fi.'
        );
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [user?.id, pendingCallId, pendingCallMode, pendingCallStatus, reconcileWithServer]);

  // Global singleton socket listeners for calling (persisted across screen changes & minimization)
  useEffect(() => {
    if (!user?.id) {
      terminateCallState();
      setIncomingCall(null);
      return;
    }

    const unConnect = socketManager.on('connect', () => {
      setNetworkStatus('online');
      void reconcileWithServer();
    });

    const unDisconnect = socketManager.on('disconnect', () => {
      if (activeCallRef.current) {
        setNetworkStatus('reconnecting');
      }
    });

    const unIncoming = socketManager.on(SOCKET_EVENTS.CALL_INCOMING, (call: any) => {
      const callId = call.id || call.callId;
      if (!callId || endedCallsRef.current.has(callId)) return;
      if (activeCallRef.current) {
        // Already in an active call: inform caller busy
        if (activeCallRef.current.callId !== callId) {
          socketManager.emit(SOCKET_EVENTS.CALL_BUSY, {
            callId,
            targetUserId: call.callerId,
          });
        }
        return;
      }
      const nextInvite: IncomingCallInvite = {
        callId,
        callSessionId: call.callSessionId,
        callerId: call.callerId,
        callerName: call.caller?.profile?.displayName || call.callerName || 'Friend',
        callerAvatarUrl: call.caller?.profile?.avatarUrl || null,
        conversationId: call.conversationId || null,
      };
      setIncomingCall((prev) => {
        if (prev?.callId === callId) return prev;
        void presentIncomingOsAlert(nextInvite);
        return nextInvite;
      });
      socketManager.emit(SOCKET_EVENTS.CALL_RINGING, {
        callId,
        targetUserId: call.callerId,
      });
    });

    const unGroupInvite = socketManager.on(
      SOCKET_EVENTS.CALL_PARTICIPANT_INVITED,
      (payload: any) => {
        if (!payload?.callId || endedCallsRef.current.has(payload.callId)) return;
        if (activeCallRef.current?.callId === payload.callId) return;
        const nextInvite: IncomingCallInvite = {
          callId: payload.callId,
          callSessionId: payload.callSessionId,
          callerId: payload.inviterId,
          callerName: 'Group Audio Call',
          conversationId: payload.conversationId || null,
          isGroupInvite: true,
          e2eeKeySalt: payload.e2eeKeySalt,
        };
        setIncomingCall((prev) => {
          if (prev?.callId === payload.callId) return prev;
          void presentIncomingOsAlert(nextInvite);
          return nextInvite;
        });
      }
    );

    const unRinging = socketManager.on(SOCKET_EVENTS.CALL_RINGING, ({ callId }: any) => {
      const cur = activeCallRef.current;
      if (cur && cur.callId === callId && cur.status !== 'CONNECTED') {
        setActiveCall((prev) => (prev ? { ...prev, status: 'RINGING' } : prev));
      }
    });

    const unAccept = socketManager.on(
      SOCKET_EVENTS.CALL_ACCEPT,
      async ({ callId, userId: responderId }: any) => {
        const cur = activeCallRef.current;
        if (!cur || cur.callId !== callId) return;
        setActiveCall((prev) => (prev ? { ...prev, status: 'CONNECTING' } : prev));
        const targetId = responderId || cur.recipientId;
        if (!targetId) return;
        await startOfferAsCaller(callId, targetId);
      }
    );

    const unOffer = socketManager.on(
      SOCKET_EVENTS.CALL_OFFER,
      async ({ callId, callerId, payload }: any) => {
        const cur = activeCallRef.current;
        if (!cur || cur.callId !== callId) {
          // Buffer offer arriving during CallScreen navigation transition
          pendingOfferRef.current = { callId, callerId, payload };
          return;
        }
        try {
          const targetId = callerId || cur.recipientId;
          const isMesh =
            cur.callMode === CallMode.SFU_GROUP ||
            meshPeersRef.current.size > 0 ||
            (callerId && meshPeersRef.current.has(callerId));

          if (isMesh && targetId) {
            const pc = await createMeshPeerConnection(callId, targetId);
            if (pc) {
              await pc.setRemoteDescription(new RTCSessionDescription(payload));
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              socketManager.sendCallAnswer(callId, targetId, answer);
              const queued = meshPendingIceRef.current.get(targetId) || [];
              for (const cand of queued) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
              }
              meshPendingIceRef.current.delete(targetId);
            }
            return;
          }

          const pc = await createPeerConnection(callId, targetId);
          if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(payload));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socketManager.sendCallAnswer(callId, targetId, answer);
            for (const cand of pendingIceRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            pendingIceRef.current = [];
          }
        } catch (err: any) {
          setCallNotice(err?.message || 'Failed to answer audio offer');
        }
      }
    );

    const unAnswer = socketManager.on(
      SOCKET_EVENTS.CALL_ANSWER,
      async ({ callId, responderId, payload }: any) => {
        const cur = activeCallRef.current;
        if (!cur || cur.callId !== callId) return;
        try {
          const meshPc = responderId ? meshPeersRef.current.get(responderId) : undefined;
          if (meshPc) {
            await meshPc.setRemoteDescription(new RTCSessionDescription(payload));
            const queued = meshPendingIceRef.current.get(responderId) || [];
            for (const cand of queued) {
              await meshPc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            meshPendingIceRef.current.delete(responderId);
            markConnected();
            return;
          }
          if (pcRef.current) {
            await pcRef.current.setRemoteDescription(new RTCSessionDescription(payload));
            for (const cand of pendingIceRef.current) {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
            }
            pendingIceRef.current = [];
          }
          markConnected();
        } catch {}
      }
    );

    const unIce = socketManager.on(
      SOCKET_EVENTS.CALL_ICE_CANDIDATE,
      async ({ callId, senderId, payload }: any) => {
        const cur = activeCallRef.current;
        if (cur && cur.callId !== callId) return;
        try {
          if (senderId && (cur?.callMode === CallMode.SFU_GROUP || meshPeersRef.current.has(senderId))) {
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
          if (pcRef.current && pcRef.current.remoteDescription) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(payload));
          } else {
            pendingIceRef.current.push(payload);
          }
        } catch {}
      }
    );

    const unEscalated = socketManager.on(SOCKET_EVENTS.CALL_ESCALATED, async (payload: any) => {
      const cur = activeCallRef.current;
      if (!cur || payload?.callId !== cur.callId) return;
      try {
        await connectToLiveKitRoom(payload.callId);
        setCallNotice('Upgraded to group audio call');
      } catch (err: any) {
        setCallNotice(err?.message || 'Could not upgrade to group call');
      }
    });

    const unParticipantJoined = socketManager.on(
      SOCKET_EVENTS.CALL_PARTICIPANT_JOINED,
      (payload: any) => {
        const cur = activeCallRef.current;
        if (!cur || (payload?.callId !== cur.callId && payload?.callSessionId !== cur.callId)) return;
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
      }
    );

    const unParticipantLeft = socketManager.on(
      SOCKET_EVENTS.CALL_PARTICIPANT_LEFT,
      (payload: any) => {
        const cur = activeCallRef.current;
        if (!cur || (payload?.callId !== cur.callId && payload?.callSessionId !== cur.callId)) return;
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
          setSfuParticipants((prev) => prev.filter((p) => p.userId !== leftId));
        }
      }
    );

    const unMute = socketManager.on(SOCKET_EVENTS.CALL_MUTE, ({ callId, isMuted }: any) => {
      if (activeCallRef.current?.callId === callId) {
        setPeerMuted(Boolean(isMuted));
      }
    });

    const handleRemoteEnd = (payload: any) => {
      const cid = payload?.callId;
      dismissIncomingOsAlert();
      setIncomingCall((prev) => (prev && (!cid || prev.callId === cid) ? null : prev));
      const cur = activeCallRef.current;
      if (cur && (!cid || cur.callId === cid)) {
        terminateCallState(cur.callId);
      }
    };

    const unReject = socketManager.on(SOCKET_EVENTS.CALL_REJECT, handleRemoteEnd);
    const unCancel = socketManager.on(SOCKET_EVENTS.CALL_CANCEL, handleRemoteEnd);
    const unBusy = socketManager.on(SOCKET_EVENTS.CALL_BUSY, handleRemoteEnd);
    const unEnd = socketManager.on(SOCKET_EVENTS.CALL_END, handleRemoteEnd);

    return () => {
      unConnect();
      unDisconnect();
      unIncoming();
      unGroupInvite();
      unRinging();
      unAccept();
      unOffer();
      unAnswer();
      unIce();
      unEscalated();
      unParticipantJoined();
      unParticipantLeft();
      unMute();
      unReject();
      unCancel();
      unBusy();
      unEnd();
    };
  }, [
    user?.id,
    connectToLiveKitRoom,
    createMeshPeerConnection,
    createPeerConnection,
    dismissIncomingOsAlert,
    markConnected,
    presentIncomingOsAlert,
    reconcileWithServer,
    startOfferAsCaller,
    terminateCallState,
  ]);

  const ensureCallFromScreen = useCallback(
    async (params: EnsureCallParams) => {
      const { callId } = params;
      if (!callId || endedCallsRef.current.has(callId)) return;

      const existing = activeCallRef.current;
      if (existing && existing.callId === callId) {
        setIsMinimized((prev) => (prev ? false : prev));
        // Flush any buffered incoming SDP offer that arrived before mount completed
        const buffered = pendingOfferRef.current;
        if (buffered && buffered.callId === callId) {
          pendingOfferRef.current = null;
          try {
            const targetId = buffered.callerId || existing.recipientId;
            const pc = await createPeerConnection(callId, targetId);
            if (pc) {
              await pc.setRemoteDescription(new RTCSessionDescription(buffered.payload));
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              socketManager.sendCallAnswer(callId, targetId, answer);
              for (const cand of pendingIceRef.current) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
              }
              pendingIceRef.current = [];
            }
            markConnected();
          } catch {}
        }
        return;
      }

      // Clean up any stale previous call before starting a brand-new call session
      if (existing && existing.callId !== callId) {
        terminateCallState(existing.callId);
      }

      let resolvedRecipientId = params.recipientId || '';
      let resolvedName = params.name || (params.isGroup ? 'Group Audio Call' : 'Audio Call');
      let resolvedAvatarUrl = params.avatarUrl || null;
      let resolvedConversationId = params.conversationId || null;

      if (!resolvedRecipientId && !params.isGroup) {
        try {
          const activeRes = await apiClient.getActiveCall();
          const serverCall = activeRes.data;
          if (serverCall && serverCall.id === callId) {
            const isCaller = serverCall.callerId === userRef.current?.id;
            const peer = isCaller ? serverCall.recipient : serverCall.caller;
            resolvedRecipientId = isCaller ? serverCall.recipientId : serverCall.callerId;
            resolvedName = peer?.profile?.displayName || resolvedName;
            resolvedAvatarUrl = peer?.profile?.avatarUrl || resolvedAvatarUrl;
            resolvedConversationId = serverCall.conversationId || resolvedConversationId;
          }
        } catch {}
      }

      const direction = params.direction === 'incoming' ? 'incoming' : 'outgoing';
      const nextCall: ActiveManagedCall = {
        callId,
        callerId: direction === 'incoming' ? resolvedRecipientId : userRef.current?.id || '',
        recipientId: resolvedRecipientId,
        conversationId: resolvedConversationId,
        displayName: resolvedName,
        avatarUrl: resolvedAvatarUrl,
        direction,
        callMode: params.isGroup ? CallMode.SFU_GROUP : CallMode.P2P,
        status: direction === 'incoming' ? 'CONNECTING' : 'OUTGOING',
        startTimestamp: Date.now(),
        connectedTimestamp: null,
        e2eeKeySalt: params.e2eeKeySalt || null,
      };

      activeCallRef.current = nextCall;
      setActiveCall(nextCall);
      setIsMinimized(false);
      setCallNotice(null);

      await ensureNativeGlobalsAndPermission();
      await socketManager.connect().catch(() => {});

      if (params.isGroup) {
        if (direction === 'incoming') {
          const response = await apiClient
            .respondToGroupCallInvite(params.callSessionId || callId, 'ACCEPT')
            .catch((err) => ({ success: false, message: err?.message }));
          if (!response.success) {
            terminateCallState(callId);
            setCallNotice(response.message || 'This group call is no longer available');
            return;
          }
        }
        try {
          await connectToLiveKitRoom(callId);
        } catch (err: any) {
          setCallNotice(err?.message || 'Unable to join group call');
        }
        return;
      }

      if (direction === 'incoming' && resolvedRecipientId) {
        try {
          await createPeerConnection(callId, resolvedRecipientId);
        } catch {}
        const response = await apiClient.respondToCall(callId, 'ACCEPT').catch((err) => ({
          success: false,
          message: err?.message || 'This call is no longer available',
        }));
        if (!response.success) {
          terminateCallState(callId);
          setCallNotice(response.message || 'This call is no longer available');
          return;
        }
        // Redundant socket accept in case caller missed or reconnected during REST accept
        socketManager.sendCallAccept(callId, resolvedRecipientId);
        const buffered = pendingOfferRef.current;
        if (buffered && buffered.callId === callId) {
          pendingOfferRef.current = null;
          try {
            const pc = pcRef.current || (await createPeerConnection(callId, resolvedRecipientId));
            if (pc) {
              await pc.setRemoteDescription(new RTCSessionDescription(buffered.payload));
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              socketManager.sendCallAnswer(callId, resolvedRecipientId, answer);
              for (const cand of pendingIceRef.current) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
              }
              pendingIceRef.current = [];
            }
          } catch {}
        }
      } else if (direction === 'outgoing' && resolvedRecipientId) {
        if (!missedTimerRef.current) {
          missedTimerRef.current = setTimeout(() => {
            const cur = activeCallRef.current;
            if (
              cur &&
              cur.callId === callId &&
              cur.status !== 'CONNECTED' &&
              cur.status !== 'RECONNECTING'
            ) {
              apiClient.updateCallState(callId, CallStatus.MISSED).catch(() => {});
              socketManager.cancelCall(callId, resolvedRecipientId);
              terminateCallState(callId);
            }
          }, 45000);
        }
      }
    },
    [connectToLiveKitRoom, createPeerConnection, ensureNativeGlobalsAndPermission, markConnected, terminateCallState]
  );

  const startOutgoingCall = useCallback(
    async (params: {
      recipientId: string;
      conversationId?: string;
      displayName: string;
      avatarUrl?: string | null;
    }) => {
      if (activeCallRef.current || initiatingCallRef.current) {
        throw new Error('You are already in a call');
      }
      initiatingCallRef.current = true;
      try {
        const response = await apiClient.initiateCall(params.recipientId, params.conversationId);
        if (!response.success || !response.data) {
          throw new Error(response.message || 'Unable to start the call');
        }

        const call = response.data;
        const nextCall: ActiveManagedCall = {
          callId: call.id,
          callerId: userRef.current?.id || '',
          recipientId: params.recipientId,
          conversationId: params.conversationId || null,
          displayName: params.displayName,
          avatarUrl: params.avatarUrl || null,
          direction: 'outgoing',
          callMode: CallMode.P2P,
          status: 'OUTGOING',
          startTimestamp: Date.now(),
          connectedTimestamp: null,
        };
        activeCallRef.current = nextCall;
        setActiveCall(nextCall);
        setIsMinimized(false);
        await socketManager.connect().catch(() => {});
        routerRef.current.push({
          pathname: '/call/[id]',
          params: {
            id: call.id,
            recipientId: params.recipientId,
            name: params.displayName,
            avatarUrl: params.avatarUrl || '',
            conversationId: params.conversationId || '',
            direction: 'outgoing',
          },
        });
      } finally {
        initiatingCallRef.current = false;
      }
    },
    []
  );

  const startGroupCall = useCallback(async (conversationId: string, displayName: string) => {
    if (activeCallRef.current || initiatingCallRef.current) {
      throw new Error('You are already in a call');
    }
    initiatingCallRef.current = true;
    try {
      const response = await apiClient.initiateGroupCall(conversationId);
      if (!response.success || !response.data?.callSession?.id) {
        throw new Error(response.message || 'Unable to start the group call');
      }

      const callId = response.data.callSession.id;
      const nextCall: ActiveManagedCall = {
        callId,
        callerId: userRef.current?.id || '',
        recipientId: '',
        conversationId,
        displayName: displayName || 'Group Audio Call',
        avatarUrl: null,
        direction: 'outgoing',
        callMode: CallMode.SFU_GROUP,
        status: 'CONNECTING',
        startTimestamp: Date.now(),
        connectedTimestamp: null,
        e2eeKeySalt: response.data.e2eeKeySalt || null,
      };
      activeCallRef.current = nextCall;
      setActiveCall(nextCall);
      setIsMinimized(false);
      routerRef.current.push({
        pathname: '/call/[id]',
        params: {
          id: callId,
          name: displayName || 'Group Audio Call',
          isGroup: 'true',
          e2eeKeySalt: response.data.e2eeKeySalt || '',
          direction: 'outgoing',
        },
      });
    } finally {
      initiatingCallRef.current = false;
    }
  }, []);

  const acceptIncomingCall = useCallback(
    async (inviteOverride?: IncomingCallInvite | null) => {
      const invite = inviteOverride ?? incomingCallRef.current;
      if (!invite) return;

      const response = invite.isGroupInvite
        ? await apiClient
            .respondToGroupCallInvite(invite.callSessionId || invite.callId, 'ACCEPT')
            .catch((err) => ({ success: false, message: err?.message }))
        : await apiClient
            .respondToCall(invite.callId, 'ACCEPT')
            .catch((err) => ({ success: false, message: err?.message }));
      if (!response.success) {
        setCallNotice(response.message || 'This call is no longer available');
        return;
      }

      dismissIncomingOsAlert();
      setIncomingCall(null);

      // Register activeCallRef immediately so offers arriving during screen mount are accepted
      const preActive: ActiveManagedCall = {
        callId: invite.callId,
        callerId: invite.callerId,
        recipientId: invite.callerId,
        conversationId: invite.conversationId || null,
        displayName: invite.callerName,
        avatarUrl: invite.callerAvatarUrl || null,
        direction: 'incoming',
        callMode: invite.isGroupInvite ? CallMode.SFU_GROUP : CallMode.P2P,
        status: 'CONNECTING',
        startTimestamp: Date.now(),
        connectedTimestamp: null,
        e2eeKeySalt: invite.e2eeKeySalt || null,
      };
      activeCallRef.current = preActive;
      setActiveCall(preActive);
      setIsMinimized(false);
      if (invite.isGroupInvite) {
        connectToLiveKitRoom(invite.callSessionId || invite.callId).catch((err) => {
          setCallNotice(err?.message || 'Unable to join group call');
        });
      }

      routerRef.current.push({
        pathname: '/call/[id]',
        params: {
          id: invite.callId,
          recipientId: invite.callerId,
          name: invite.callerName,
          avatarUrl: invite.callerAvatarUrl || '',
          conversationId: invite.conversationId || '',
          isGroup: invite.isGroupInvite ? 'true' : 'false',
          e2eeKeySalt: invite.e2eeKeySalt || '',
          direction: 'incoming',
        },
      });
    },
    [dismissIncomingOsAlert]
  );

  const rejectIncomingCall = useCallback(async (inviteOverride?: IncomingCallInvite | null) => {
    const invite = inviteOverride ?? incomingCallRef.current;
    if (!invite) return;
    dismissIncomingOsAlert();
    setIncomingCall(null);
    endedCallsRef.current.add(invite.callId);
    if (invite.isGroupInvite) {
      await apiClient
        .respondToGroupCallInvite(invite.callSessionId || invite.callId, 'REJECT')
        .catch(() => {});
    } else {
      await apiClient.respondToCall(invite.callId, 'REJECT').catch(() => {});
    }
  }, [dismissIncomingOsAlert]);

  const minimizeCall = useCallback(() => {
    if (!activeCallRef.current) return;
    setIsMinimized((prev) => (prev ? prev : true));
    setIsCallScreenVisible((prev) => (prev ? false : prev));
  }, []);

  const restoreCall = useCallback(() => {
    const cur = activeCallRef.current;
    if (!cur) return;
    setIsMinimized(false);
    routerRef.current.push({
      pathname: '/call/[id]',
      params: {
        id: cur.callId,
        recipientId: cur.recipientId || '',
        name: cur.displayName,
        avatarUrl: cur.avatarUrl || '',
        conversationId: cur.conversationId || '',
        isGroup: cur.callMode === CallMode.SFU_GROUP ? 'true' : 'false',
        e2eeKeySalt: cur.e2eeKeySalt || '',
        direction: cur.direction,
      },
    });
  }, []);

  const endCall = useCallback(() => {
    const cur = activeCallRef.current;
    const dur = callDurationRef.current;
    if (!cur) {
      terminateCallState();
      return;
    }

    if (cur.callMode === CallMode.SFU_GROUP || livekitRoomRef.current) {
      apiClient.updateCallState(cur.callId, CallStatus.ENDED, dur).catch(() => {});
    } else if (cur.recipientId) {
      if (cur.status !== 'CONNECTED' && cur.direction !== 'incoming') {
        socketManager.cancelCall(cur.callId, cur.recipientId);
      } else {
        socketManager.endCall(cur.callId, cur.recipientId, dur);
      }
    }

    terminateCallState(cur.callId);
  }, [terminateCallState]);

  const toggleMute = useCallback(async () => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    if (livekitRoomRef.current) {
      await livekitRoomRef.current.localParticipant.setMicrophoneEnabled(!next).catch(() => {});
    }
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
    const cur = activeCallRef.current;
    if (cur && cur.recipientId && cur.callMode === CallMode.P2P) {
      socketManager.toggleMute(cur.callId, cur.recipientId, next);
    }
  }, []);

  const toggleSpeaker = useCallback(async () => {
    const next = !speakerRef.current;
    speakerRef.current = next;
    setSpeaker(next);
    const lkNative = getLiveKitNative();
    if (lkNative) {
      try {
        await lkNative.AudioSession.selectAudioOutput(next ? 'speaker' : 'earpiece');
      } catch {}
    }
  }, []);

  const escalateToGroup = useCallback(async (friendUserIds: string[]) => {
    const cur = activeCallRef.current;
    if (!cur) return;
    const res = await apiClient.escalateCallToGroup(cur.callId, friendUserIds);
    if (!res.success) {
      throw new Error(res.message || 'Failed to invite friend');
    }
    setCallNotice('Invitation sent. Upgrading to group call...');
  }, []);

  const clearCallNotice = useCallback(() => {
    setCallNotice(null);
  }, []);

  const contextValue = useMemo<MobileCallContextValue>(
    () => ({
      activeCall,
      incomingCall,
      isMinimized,
      isCallScreenVisible,
      muted,
      peerMuted,
      speaker,
      callDuration,
      webrtcState,
      networkStatus,
      sfuParticipants,
      callNotice,
      clearCallNotice,
      setCallScreenVisible: setIsCallScreenVisible,
      startGroupCall,
      startOutgoingCall,
      ensureCallFromScreen,
      acceptIncomingCall,
      rejectIncomingCall,
      minimizeCall,
      restoreCall,
      endCall,
      toggleMute,
      toggleSpeaker,
      escalateToGroup,
      reconcileWithServer,
      setIncomingFromExternal: setIncomingCall,
    }),
    [
      activeCall,
      incomingCall,
      isMinimized,
      isCallScreenVisible,
      muted,
      peerMuted,
      speaker,
      callDuration,
      webrtcState,
      networkStatus,
      sfuParticipants,
      callNotice,
      clearCallNotice,
      startGroupCall,
      startOutgoingCall,
      ensureCallFromScreen,
      acceptIncomingCall,
      rejectIncomingCall,
      minimizeCall,
      restoreCall,
      endCall,
      toggleMute,
      toggleSpeaker,
      escalateToGroup,
      reconcileWithServer,
    ]
  );

  return (
    <MobileCallContext.Provider value={contextValue}>
      {children}
    </MobileCallContext.Provider>
  );
};

export const useMobileCall = (): MobileCallContextValue => {
  const ctx = useContext(MobileCallContext);
  if (!ctx) {
    throw new Error('useMobileCall must be used within MobileCallProvider');
  }
  return ctx;
};

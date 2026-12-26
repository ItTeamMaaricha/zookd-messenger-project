import React, { createContext, useContext, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { AppState, DeviceEventEmitter, NativeModules, PermissionsAndroid, Platform, Vibration } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import type { Room } from 'livekit-client';
import {
  CALL_QUALITY_THRESHOLDS,
  CallKeyExchangeState,
  CallMediaState,
  CallMode,
  CallQualityLevel,
  CallStatus,
  CallSubtitleItem,
  CallTelemetryMetrics,
  CallType,
  DEFAULT_CALL_RING_TIMEOUT_SECONDS,
  SOCKET_EVENTS,
  SubtitleTextSize,
  User,
  decryptCallRelayChunk,
  encryptCallRelayChunk,
} from '@messenger/shared';
import { apiClient, RESOLVED_API_URL, socketManager } from './app-services';
import { mobileE2ee } from './e2eeMobile';

export type AudioRoute = 'EARPIECE' | 'SPEAKER' | 'BLUETOOTH' | 'WIRED_HEADSET';

export interface SfuParticipantItem {
  userId: string;
  name: string;
  isMuted: boolean;
  isSpeaking: boolean;
  isVideoEnabled?: boolean;
}

export interface IncomingCallInvite {
  callId: string;
  callSessionId?: string;
  callerId: string;
  callerName: string;
  callerAvatarUrl?: string | null;
  conversationId?: string | null;
  isGroupInvite?: boolean;
  callType?: 'AUDIO' | 'VIDEO';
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
  callType: CallType;
  status: ManagedCallStateStatus;
  startTimestamp: number;
  connectedTimestamp: number | null;
  keyEpoch: number;
}

export interface EnsureCallParams {
  callId: string;
  callSessionId?: string;
  recipientId?: string;
  name?: string;
  avatarUrl?: string | null;
  conversationId?: string | null;
  isGroup?: boolean;
  callType?: CallType;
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
  isVideoEnabled: boolean;
  isCameraFront: boolean;
  localVideoStream: MediaStream | null;
  remoteVideoStreams: Record<string, MediaStream>;
  relayVideoFrames: Record<string, string>;
  isRelayActive: boolean;
  sfuVideoTracks: Record<string, any>;
  localSfuVideoTrack: any;
  remoteMediaState: Record<string, { isMuted?: boolean; isVideoEnabled?: boolean }>;
  audioRoute: AudioRoute;
  availableAudioRoutes: AudioRoute[];
  mediaState: CallMediaState;
  keyState: CallKeyExchangeState;
  callQuality: CallTelemetryMetrics | null;
  lowDataMode: boolean;
  callDuration: number;
  webrtcState: string;
  networkStatus: 'online' | 'reconnecting';
  sfuParticipants: SfuParticipantItem[];
  callNotice: string | null;
  subtitlesEnabled: boolean;
  subtitleStatus: string | null;
  activeSubtitles: CallSubtitleItem[];
  spokenLanguage: string;
  subtitleLanguage: string;
  showOriginalSubtitles: boolean;
  subtitleTextSize: SubtitleTextSize;
  clearCallNotice: () => void;
  setCallScreenVisible: (visible: boolean) => void;
  startGroupCall: (conversationId: string, displayName: string, callType?: CallType) => Promise<void>;
  startOutgoingCall: (params: {
    recipientId: string;
    conversationId?: string;
    displayName: string;
    avatarUrl?: string | null;
    callType?: CallType;
  }) => Promise<void>;
  ensureCallFromScreen: (params: EnsureCallParams) => Promise<void>;
  acceptIncomingCall: (inviteOverride?: IncomingCallInvite | null) => Promise<void>;
  rejectIncomingCall: (inviteOverride?: IncomingCallInvite | null) => Promise<void>;
  minimizeCall: () => void;
  restoreCall: () => void;
  endCall: () => void;
  toggleMute: () => Promise<void>;
  toggleVideo: () => Promise<void>;
  flipCamera: () => Promise<void>;
  toggleSpeaker: () => Promise<void>;
  selectAudioRoute: (route: AudioRoute) => Promise<void>;
  toggleSubtitles: () => void;
  refreshCallSettings: () => void;
  escalateToGroup: (friendUserIds: string[]) => Promise<void>;
  removeParticipant: (userId: string) => Promise<void>;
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
  const [isVideoEnabled, setIsVideoEnabled] = useState(false);
  const [isCameraFront, setIsCameraFront] = useState(true);
  const [localVideoStream, setLocalVideoStream] = useState<MediaStream | null>(null);
  const [remoteVideoStreams, setRemoteVideoStreams] = useState<Record<string, MediaStream>>({});
  const [relayVideoFrames, setRelayVideoFrames] = useState<Record<string, string>>({});
  const [isRelayActive, setIsRelayActive] = useState(false);
  const [sfuVideoTracks, setSfuVideoTracks] = useState<Record<string, any>>({});
  const [localSfuVideoTrack, setLocalSfuVideoTrack] = useState<any>(null);
  const [remoteMediaState, setRemoteMediaState] = useState<
    Record<string, { isMuted?: boolean; isVideoEnabled?: boolean }>
  >({});
  const [audioRoute, setAudioRoute] = useState<AudioRoute>('EARPIECE');
  const [availableAudioRoutes, setAvailableAudioRoutes] = useState<AudioRoute[]>([
    'EARPIECE',
    'SPEAKER',
  ]);
  const [mediaState, setMediaState] = useState<CallMediaState>('disconnected');
  const [keyState, setKeyState] = useState<CallKeyExchangeState>('pending');
  const [callQuality, setCallQuality] = useState<CallTelemetryMetrics | null>(null);
  const [lowDataMode, setLowDataMode] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [webrtcState, setWebrtcState] = useState('new');
  const [networkStatus, setNetworkStatus] = useState<'online' | 'reconnecting'>('online');
  const [sfuParticipants, setSfuParticipants] = useState<SfuParticipantItem[]>([]);
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const [subtitlesEnabled, setSubtitlesEnabled] = useState(false);
  const [defaultSubtitlesEnabled, setDefaultSubtitlesEnabled] = useState(false);
  const [spokenLanguage, setSpokenLanguage] = useState('en-US');
  const [subtitleLanguage, setSubtitleLanguage] = useState('en');
  const [showOriginalSubtitles, setShowOriginalSubtitles] = useState(true);
  const [subtitleTextSize, setSubtitleTextSize] = useState<SubtitleTextSize>('MEDIUM');
  const [activeSubtitles, setActiveSubtitles] = useState<CallSubtitleItem[]>([]);
  const [subtitleStatus, setSubtitleStatus] = useState<string | null>(null);
  const [peerSubtitleSubscribers, setPeerSubtitleSubscribers] = useState<string[]>([]);

  const activeCallRef = useRef<ActiveManagedCall | null>(null);
  const subtitleIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const subtitleSeqRef = useRef<number>(0);
  const lastInterimEmitAtRef = useRef<number>(0);
  const prevManagedCallIdRef = useRef<string | null>(null);
  const subtitlesEnabledRef = useRef(false);
  subtitlesEnabledRef.current = subtitlesEnabled;
  const defaultSubtitlesEnabledRef = useRef(false);
  defaultSubtitlesEnabledRef.current = defaultSubtitlesEnabled;
  const spokenLanguageRef = useRef('en-US');
  spokenLanguageRef.current = spokenLanguage;
  const subtitleLanguageRef = useRef('en');
  subtitleLanguageRef.current = subtitleLanguage;
  const reconcileWithServerRef = useRef<() => Promise<void>>(async () => {});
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
  const isVideoEnabledRef = useRef(false);
  isVideoEnabledRef.current = isVideoEnabled;
  const isCameraFrontRef = useRef(true);
  isCameraFrontRef.current = isCameraFront;
  const wasVideoBeforeBackgroundRef = useRef(false);
  const audioRouteRef = useRef<AudioRoute>('EARPIECE');
  audioRouteRef.current = audioRoute;
  const lowDataModeRef = useRef(false);
  lowDataModeRef.current = lowDataMode;
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const meshPeersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const meshPendingIceRef = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const livekitRoomRef = useRef<Room | null>(null);
  const livekitKeyProviderRef = useRef<any>(null);
  const currentCallKeyRef = useRef<string | null>(null);
  const statsHistoryRef = useRef<Array<{ rttMs: number; jitterMs: number; packetLossPct: number }>>([]);
  const foregroundActiveRef = useRef(false);
  const sfuWebAudioMapRef = useRef<Map<string, HTMLMediaElement>>(new Map());
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const pendingOfferRef = useRef<{ callId: string; callerId: string; payload: any } | null>(null);
  const creatingOfferForCallRef = useRef<string | null>(null);
  const creatingPcPromiseRef = useRef<Promise<RTCPeerConnection | null> | null>(null);
  const hasTurnRelayRef = useRef<boolean>(false);
  const relayActiveRef = useRef<boolean>(false);
  const relayReadyRef = useRef<boolean>(false);
  const relayAudioQueueRef = useRef<string[]>([]);
  const lastRelayKeyRecoveryAtRef = useRef<number>(0);
  const relaySeqRef = useRef<number>(0);
  const activateMobileMediaRelayRef = useRef<
    (callId: string, peerId: string, notifyPeer?: boolean) => Promise<void>
  >(async () => {});
  const initiatingCallRef = useRef(false);
  const audioSessionStartedRef = useRef(false);
  const missedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const endedCallsRef = useRef<Set<string>>(new Set());
  const incomingNotifIdRef = useRef<string | null>(null);

  const refreshCallSettings = useCallback(() => {
    if (!userRef.current?.id) return;
    apiClient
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
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    refreshCallSettings();
  }, [user?.id, refreshCallSettings]);

  useEffect(() => {
    const nextId = activeCall?.callId || null;
    if (nextId && prevManagedCallIdRef.current !== nextId) {
      prevManagedCallIdRef.current = nextId;
      setActiveSubtitles([]);
      setPeerSubtitleSubscribers([]);
      setSubtitleStatus(null);
      setSubtitlesEnabled(defaultSubtitlesEnabledRef.current);
    } else if (!nextId) {
      prevManagedCallIdRef.current = null;
    }
  }, [activeCall?.callId]);

  const refreshAudioRoutes = useCallback(async () => {
    if (Platform.OS === 'android' && NativeModules?.CallAudioBridge?.getAvailableAudioRoutes) {
      try {
        const routes = await NativeModules.CallAudioBridge.getAvailableAudioRoutes();
        if (Array.isArray(routes) && routes.length > 0) {
          setAvailableAudioRoutes(routes as AudioRoute[]);
        }
      } catch {}
    }
  }, []);

  const syncForegroundService = useCallback(
    async (call: ActiveManagedCall | null) => {
      if (Platform.OS !== 'android' || !NativeModules?.CallAudioBridge) return;
      if (call && (call.status === 'CONNECTING' || call.status === 'CONNECTED' || call.status === 'RECONNECTING')) {
        foregroundActiveRef.current = true;
        await NativeModules.CallAudioBridge.startOngoingCallService(
          call.callId,
          call.displayName,
          call.callMode === CallMode.SFU_GROUP,
          call.recipientId || '',
          call.callType === CallType.VIDEO ? 'VIDEO' : 'AUDIO',
          call.avatarUrl || ''
        ).catch(() => {});
        void refreshAudioRoutes();
      } else if (!call && foregroundActiveRef.current) {
        foregroundActiveRef.current = false;
        await NativeModules.CallAudioBridge.stopOngoingCallService().catch(() => {});
      }
    },
    [refreshAudioRoutes]
  );

  const dismissIncomingOsAlert = useCallback((callId?: string) => {
    Vibration.cancel();
    const targetCallId = callId || incomingCallRef.current?.callId;
    if (
      targetCallId &&
      Platform.OS === 'android' &&
      NativeModules?.CallAudioBridge?.dismissIncomingCallNotification
    ) {
      void NativeModules.CallAudioBridge.dismissIncomingCallNotification(targetCallId).catch(() => {});
    }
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
      if (Platform.OS === 'android') {
        if (NativeModules?.CallAudioBridge?.showIncomingCallNotification) {
          await NativeModules.CallAudioBridge.showIncomingCallNotification(
            invite.callId,
            invite.callerName || 'Zookd Friend',
            invite.callType === 'VIDEO' ? 'VIDEO' : 'AUDIO',
            Boolean(invite.isGroupInvite),
            invite.callerId || '',
            invite.callerAvatarUrl || '',
            invite.conversationId || '',
            invite.callSessionId || invite.callId
          ).catch(() => {});
        }
        return;
      }
      if (AppState.currentState === 'active') return;
      const isVid = invite.callType === 'VIDEO';
      try {
        const perm = await Notifications.getPermissionsAsync();
        if (!perm.granted) return;
        const notifId = await Notifications.scheduleNotificationAsync({
          content: {
            title: invite.isGroupInvite
              ? `Incoming Group ${isVid ? 'Video' : 'Voice'} Call • ${invite.callerName}`
              : invite.callerName || 'Zookd Messenger',
            body: invite.isGroupInvite
              ? `Tap to join Zookd group ${isVid ? 'video' : 'voice'} call`
              : isVid
                ? 'Incoming video call'
                : 'Incoming voice call',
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
              callType: isVid ? 'VIDEO' : 'AUDIO',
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

  const ensureNativeGlobalsAndPermission = useCallback(async (wantVideo = false): Promise<boolean> => {
    if (!hasNativeWebRtc()) {
      setCallNotice(
        'Native WebRTC audio/video calling is unavailable in Expo Go. Open the Zookd Messenger Android/iOS build for live calls.'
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
              message: 'Zookd Messenger needs access to your microphone for calls.',
              buttonPositive: 'Allow',
              buttonNegative: 'Deny',
            }
          );
          if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
            setCallNotice('Microphone permission denied. Enable it in Settings to speak.');
            return false;
          }
        }
        if (wantVideo) {
          const camOk = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.CAMERA);
          if (!camOk) {
            await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA, {
              title: 'Camera Permission',
              message: 'Zookd Messenger needs camera access for video calls.',
              buttonPositive: 'Allow',
              buttonNegative: 'Deny',
            });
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
            defaultOutput: wantVideo ? 'speaker' : 'earpiece',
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
    if (Platform.OS === 'android' && NativeModules?.CallAudioBridge && foregroundActiveRef.current) {
      foregroundActiveRef.current = false;
      NativeModules.CallAudioBridge.stopOngoingCallService().catch(() => {});
    }
  }, [cleanupP2POnly]);

  const terminateCallState = useCallback(
    (closedCallId?: string) => {
      if (closedCallId) endedCallsRef.current.add(closedCallId);
      relayActiveRef.current = false;
      setIsRelayActive(false);
      setRelayVideoFrames({});
      if (Platform.OS === 'android' && NativeModules?.CallAudioBridge?.stopMediaRelay) {
        void NativeModules.CallAudioBridge.stopMediaRelay().catch(() => {});
      }
      creatingPcPromiseRef.current = null;
      relayReadyRef.current = false;
      relayAudioQueueRef.current = [];
      lastRelayKeyRecoveryAtRef.current = 0;
      if (Platform.OS === 'android' && NativeModules?.CallAudioBridge?.stopSpeechTranscription) {
        void NativeModules.CallAudioBridge.stopSpeechTranscription().catch(() => {});
      }
      if (subtitleIdleTimerRef.current) {
        clearTimeout(subtitleIdleTimerRef.current);
        subtitleIdleTimerRef.current = null;
      }
      setActiveSubtitles([]);
      setPeerSubtitleSubscribers([]);
      setSubtitleStatus(null);
      setSubtitlesEnabled(defaultSubtitlesEnabledRef.current);
      cleanupAllMedia();
      activeCallRef.current = null;
      currentCallKeyRef.current = null;
      livekitKeyProviderRef.current = null;
      statsHistoryRef.current = [];
      setActiveCall(null);
      setIsMinimized(false);
      setMuted(false);
      setPeerMuted(false);
      setSpeaker(false);
      setIsVideoEnabled(false);
      setIsCameraFront(true);
      setLocalVideoStream(null);
      setRemoteVideoStreams({});
      setSfuVideoTracks({});
      setLocalSfuVideoTrack(null);
      setRemoteMediaState({});
      wasVideoBeforeBackgroundRef.current = false;
      setAudioRoute('EARPIECE');
      setMediaState('disconnected');
      setKeyState('pending');
      setCallQuality(null);
      setCallDuration(0);
      setWebrtcState('closed');
      setSfuParticipants([]);
    },
    [cleanupAllMedia]
  );

  const prepareCallMediaKey = useCallback(
    async (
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
          const published = await mobileE2ee.createAndPublishCallKey(
            apiClient,
            myId,
            callId,
            epoch,
            participantUserIds,
            reason
          );
          currentCallKeyRef.current = published.callKeyB64;
          setKeyState('ready');
          return published.callKeyB64;
        }
        // Retry with exponential backoff in case initiator is still committing epoch envelopes
        for (let attempt = 0; attempt < 5; attempt++) {
          const res = await mobileE2ee
            .retrieveCallMediaKey(apiClient, myId, callId, epoch)
            .catch(() => null);
          if (res?.callKeyB64) {
            currentCallKeyRef.current = res.callKeyB64;
            setKeyState('ready');
            return res.callKeyB64;
          }
          if (attempt < 4) {
            await new Promise((resolve) => setTimeout(resolve, 350 * (attempt + 1)));
          }
        }
        setKeyState('failed');
        return null;
      } catch {
        setKeyState('failed');
        return null;
      }
    },
    []
  );

  const acquireMobileMedia = useCallback(async (wantVideo: boolean): Promise<MediaStream | null> => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      return null;
    }
    const audioCfg = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    } as any;
    const videoCfg = wantVideo
      ? ({
          facingMode: isCameraFrontRef.current ? 'user' : 'environment',
          width: { ideal: lowDataModeRef.current ? 480 : 1280 },
          height: { ideal: lowDataModeRef.current ? 360 : 720 },
          frameRate: { ideal: lowDataModeRef.current ? 15 : 30 },
        } as any)
      : false;

    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: audioCfg, video: videoCfg });
    } catch {
      if (wantVideo) {
        stream = await navigator.mediaDevices.getUserMedia({ audio: audioCfg, video: false });
        setCallNotice('Camera unavailable — joined call with audio only.');
      }
    }

    if (stream) {
      localStreamRef.current = stream;
      stream.getAudioTracks().forEach((t) => {
        t.enabled = !mutedRef.current;
      });
      const vidTracks = stream.getVideoTracks();
      if (vidTracks.length > 0 && typeof MediaStream !== 'undefined') {
        setIsVideoEnabled(true);
        setLocalVideoStream(new MediaStream([vidTracks[0]]));
      } else {
        setIsVideoEnabled(false);
        setLocalVideoStream(null);
      }
    }
    return stream;
  }, []);

  const markConnected = useCallback(() => {
    if (missedTimerRef.current) {
      clearTimeout(missedTimerRef.current);
      missedTimerRef.current = null;
    }
    setNetworkStatus('online');
    setMediaState('connected');
    setCallNotice((prev) => {
      const lower = prev?.toLowerCase() || '';
      return lower &&
        (lower.includes('nat') ||
          lower.includes('hotspot') ||
          lower.includes('turn') ||
          lower.includes('retrying') ||
          lower.includes('blocked'))
        ? null
        : prev;
    });
    setActiveCall((prev) => {
      if (!prev) return prev;
      const updated: ActiveManagedCall = {
        ...prev,
        status: 'CONNECTED',
        connectedTimestamp: prev.connectedTimestamp ?? Date.now(),
      };
      void syncForegroundService(updated);
      const lkNative = getLiveKitNative();
      if (Platform.OS === 'android' && !relayActiveRef.current && NativeModules?.CallAudioBridge?.resetAudioForCall) {
        void NativeModules.CallAudioBridge.resetAudioForCall().catch(() => {});
      }
      if (
        updated.callType === CallType.VIDEO &&
        audioRouteRef.current === 'EARPIECE'
      ) {
        speakerRef.current = true;
        setSpeaker(true);
        setAudioRoute('SPEAKER');
        if (lkNative) {
          void lkNative.AudioSession.selectAudioOutput('speaker').catch(() => {});
        }
        if (Platform.OS === 'android' && relayActiveRef.current && NativeModules?.CallAudioBridge?.setAudioRoute) {
          void NativeModules.CallAudioBridge.setAudioRoute('SPEAKER').catch(() => {});
        }
      } else if (Platform.OS === 'android') {
        if (relayActiveRef.current && NativeModules?.CallAudioBridge?.setAudioRoute) {
          void NativeModules.CallAudioBridge.setAudioRoute(audioRouteRef.current || 'EARPIECE').catch(() => {});
        } else if (lkNative && audioRouteRef.current && audioRouteRef.current !== 'EARPIECE') {
          const outKey =
            audioRouteRef.current === 'SPEAKER'
              ? 'speaker'
              : audioRouteRef.current === 'BLUETOOTH'
                ? 'bluetooth'
                : 'headset';
          void lkNative.AudioSession.selectAudioOutput(outKey).catch(() => {});
        }
      }
      return updated;
    });
  }, [syncForegroundService]);

  const activateMobileMediaRelay = useCallback(
    async (callId: string, peerId: string, notifyPeer = true) => {
      if (relayActiveRef.current) return;
      relayActiveRef.current = true;
      relayReadyRef.current = false;
      setIsRelayActive(true);
      setCallNotice(null);

      // Stop P2P WebRTC socket & audio track AND release LiveKit AudioSession before opening AudioRecord
      if (pcRef.current) {
        try {
          pcRef.current.close();
        } catch {}
        pcRef.current = null;
      }
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((t) => {
          try {
            t.stop();
          } catch {}
          localStreamRef.current?.removeTrack(t);
        });
      }

      const lkNative = getLiveKitNative();
      if (lkNative && audioSessionStartedRef.current) {
        try {
          await lkNative.AudioSession.stopAudioSession();
        } catch {}
        audioSessionStartedRef.current = false;
        // Brief pause so Android AudioFlinger releases WebRTC's native VOICE_COMMUNICATION input lock
        await new Promise((r) => setTimeout(r, 150));
      }

      if (Platform.OS === 'android' && NativeModules?.CallAudioBridge) {
        const wantSpeaker =
          activeCallRef.current?.callType === CallType.VIDEO || isVideoEnabledRef.current;
        const targetRoute: AudioRoute = wantSpeaker
          ? 'SPEAKER'
          : audioRouteRef.current || 'EARPIECE';
        if (NativeModules.CallAudioBridge.startRelayAudio) {
          await NativeModules.CallAudioBridge.startRelayAudio(mutedRef.current).catch(() => {});
        }
        if (NativeModules.CallAudioBridge.setAudioRoute) {
          await NativeModules.CallAudioBridge.setAudioRoute(targetRoute).catch(() => {});
        }
        relayReadyRef.current = true;
        const buffered = relayAudioQueueRef.current.splice(0);
        for (const chunk of buffered) {
          void NativeModules.CallAudioBridge.feedRelayAudioChunk?.(chunk).catch(() => {});
        }
        if (isVideoEnabledRef.current) {
          const vidTrack = localStreamRef.current?.getVideoTracks()[0] as any;
          if (vidTrack && typeof vidTrack._setVideoEffects === 'function') {
            try {
              vidTrack._setVideoEffects(['zookd_relay']);
            } catch {}
          }
          if (NativeModules.CallAudioBridge.setRelayVideoCaptureEnabled) {
            await NativeModules.CallAudioBridge.setRelayVideoCaptureEnabled(true).catch(() => {});
          }
        }
      } else {
        relayReadyRef.current = true;
      }

      if (notifyPeer && peerId) {
        socketManager.sendCallMediaRelay({
          callId,
          targetUserId: peerId,
          kind: 'control',
          seq: ++relaySeqRef.current,
          ts: Date.now(),
          payload: 'RELAY_START',
        });
      }

      markConnected();
    },
    [markConnected]
  );

  activateMobileMediaRelayRef.current = activateMobileMediaRelay;

  const createPeerConnection = useCallback(
    async (callId: string, targetUserId: string): Promise<RTCPeerConnection | null> => {
      const wantVideo =
        activeCallRef.current?.callType === CallType.VIDEO || isVideoEnabledRef.current;
      await ensureNativeGlobalsAndPermission(wantVideo);
      if (typeof RTCPeerConnection === 'undefined') {
        throw new Error('WebRTC is unavailable on this runtime.');
      }
      if (pcRef.current && (pcRef.current as any).signalingState !== 'closed') {
        return pcRef.current;
      }
      if (creatingPcPromiseRef.current) {
        return creatingPcPromiseRef.current;
      }

      const promise = (async (): Promise<RTCPeerConnection | null> => {
        let iceServers: RTCIceServer[] = [
          { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
        ];
        let hasTurn = false;
        try {
          const res = await apiClient.getIceServers();
          if (res.success && res.data?.iceServers?.length) {
            iceServers = res.data.iceServers;
            hasTurn =
              Boolean(res.data.hasTurnRelay) ||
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
        } as any);
        pcRef.current = pc;
        let lastIceRestartAt = 0;
        const attemptCallerIceRestart = () => {
          const now = Date.now();
          if (now - lastIceRestartAt < 5000) return;
          if (activeCallRef.current?.direction !== 'outgoing' || !targetUserId) return;
          lastIceRestartAt = now;
          void (async () => {
            try {
              const offer = await pc.createOffer({ iceRestart: true });
              await pc.setLocalDescription(offer);
              socketManager.sendCallOffer(callId, targetUserId, offer);
            } catch {}
          })();
        };

        try {
          const stream = await acquireMobileMedia(wantVideo);
          if (stream && stream.getTracks().length > 0) {
            stream.getAudioTracks().forEach((t) => {
              t.enabled = !mutedRef.current;
            });
            stream.getTracks().forEach((track) => {
              const sender = pc.addTrack(track, stream);
              if (
                track.kind === 'audio' &&
                lowDataModeRef.current &&
                sender &&
                typeof (sender as any).getParameters === 'function'
              ) {
                try {
                  const p = (sender as any).getParameters();
                  if (p?.encodings?.[0]) {
                    p.encodings[0].maxBitrate = 24000;
                    void (sender as any).setParameters(p).catch(() => {});
                  }
                } catch {}
              }
            });
          } else {
            try {
              (pc as any).addTransceiver?.('audio', { direction: 'recvonly' });
              if (wantVideo) (pc as any).addTransceiver?.('video', { direction: 'recvonly' });
            } catch {}
          }
        } catch (err: any) {
          setCallNotice(err?.message || 'Microphone access unavailable; listen-only mode enabled.');
          try {
            (pc as any).addTransceiver?.('audio', { direction: 'recvonly' });
            if (wantVideo) (pc as any).addTransceiver?.('video', { direction: 'recvonly' });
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
          if (evt.track) {
            evt.track.enabled = true;
          }
          if (remoteStream) {
            remoteStream.getAudioTracks().forEach((t) => {
              t.enabled = true;
            });
          }
          if (remoteStream && Platform.OS === 'web' && typeof Audio !== 'undefined') {
            const audio = remoteAudioRef.current || new Audio();
            audio.autoplay = true;
            audio.muted = false;
            audio.volume = 1.0;
            audio.srcObject = remoteStream;
            remoteAudioRef.current = audio;
            audio.play().catch(() => {});
          }
          if (
            remoteStream &&
            (evt.track?.kind === 'video' || remoteStream.getVideoTracks().length > 0)
          ) {
            setRemoteVideoStreams((prev) => {
              const existing = prev[targetUserId];
              if (existing && (existing === remoteStream || existing.id === remoteStream.id)) {
                return prev;
              }
              return { ...prev, [targetUserId]: remoteStream };
            });
            setRemoteMediaState((prev) => ({
              ...prev,
              [targetUserId]: { ...prev[targetUserId], isVideoEnabled: true },
            }));
          }
          const curIce = (pc as any).iceConnectionState;
          if (pc.connectionState === 'connected' || curIce === 'connected' || curIce === 'completed') {
            markConnected();
          }
        };

        pc.onconnectionstatechange = () => {
          const state = pc.connectionState || 'unknown';
          setWebrtcState(state);
          if (state === 'connected') {
            markConnected();
          } else if (state === 'connecting' || state === 'new') {
            setMediaState('connecting');
          } else if (state === 'disconnected') {
            setMediaState('reconnecting');
            setNetworkStatus('reconnecting');
            setActiveCall((prev) => (prev ? { ...prev, status: 'RECONNECTING' } : prev));
            attemptCallerIceRestart();
            void reconcileWithServerRef.current();
          } else if (state === 'closed') {
            void reconcileWithServerRef.current();
          } else if (state === 'failed') {
            setMediaState('reconnecting');
            setNetworkStatus('reconnecting');
            setActiveCall((prev) => (prev ? { ...prev, status: 'RECONNECTING' } : prev));
            setCallNotice(
              hasTurnRelayRef.current
                ? 'Media path interrupted — retrying connection...'
                : 'Direct P2P blocked on this network — switching to encrypted relay...'
            );
            attemptCallerIceRestart();
          }
        };

        (pc as any).oniceconnectionstatechange = () => {
          const iceState = (pc as any).iceConnectionState || 'unknown';
          if (iceState === 'connected' || iceState === 'completed') {
            markConnected();
          } else if (iceState === 'failed' || iceState === 'disconnected') {
            setNetworkStatus('reconnecting');
            attemptCallerIceRestart();
          }
        };

        return pc;
      })().finally(() => {
        creatingPcPromiseRef.current = null;
      });

      creatingPcPromiseRef.current = promise;
      return promise;
    },
    [acquireMobileMedia, ensureNativeGlobalsAndPermission, markConnected]
  );

  const createMeshPeerConnection = useCallback(
    async (callId: string, peerUserId: string): Promise<RTCPeerConnection | null> => {
      const existing = meshPeersRef.current.get(peerUserId);
      if (existing && (existing as any).signalingState !== 'closed') {
        return existing;
      }

      const wantVideo =
        activeCallRef.current?.callType === CallType.VIDEO || isVideoEnabledRef.current;
      const ready = await ensureNativeGlobalsAndPermission(wantVideo);
      if (!ready || typeof RTCPeerConnection === 'undefined') {
        return null;
      }

      let iceServers: RTCIceServer[] = [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
      ];
      let hasTurn = false;
      try {
        const res = await apiClient.getIceServers();
        if (res.success && res.data?.iceServers?.length) {
          iceServers = res.data.iceServers;
          hasTurn =
            Boolean(res.data.hasTurnRelay) ||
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
      } as any);
      meshPeersRef.current.set(peerUserId, pc);

      if (!localStreamRef.current) {
        try {
          await acquireMobileMedia(wantVideo);
        } catch {}
      }

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          if (track.kind === 'audio') track.enabled = !mutedRef.current;
          pc.addTrack(track, localStreamRef.current!);
        });
      } else {
        try {
          (pc as any).addTransceiver?.('audio', { direction: 'recvonly' });
          if (wantVideo) (pc as any).addTransceiver?.('video', { direction: 'recvonly' });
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
        if (
          remoteStream &&
          (evt.track?.kind === 'video' || remoteStream.getVideoTracks().length > 0)
        ) {
          setRemoteVideoStreams((prev) => ({
            ...prev,
            [peerUserId]: remoteStream,
          }));
          setRemoteMediaState((prev) => ({
            ...prev,
            [peerUserId]: { ...prev[peerUserId], isVideoEnabled: true },
          }));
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
    [acquireMobileMedia, ensureNativeGlobalsAndPermission, markConnected]
  );

  const connectToLiveKitRoom = useCallback(
    async (callId: string) => {
      if (livekitRoomRef.current) return;
      const initialWantVideo =
        activeCallRef.current?.callType === CallType.VIDEO || isVideoEnabledRef.current;
      const ready = await ensureNativeGlobalsAndPermission(initialWantVideo);
      if (!ready) {
        throw new Error('Native WebRTC is unavailable on this runtime.');
      }

      const myId = userRef.current?.id;
      const localDeviceId = myId ? await mobileE2ee.getLocalDeviceId(myId) : undefined;
      const tokenRes = await apiClient.getCallToken(callId, localDeviceId);
      if (!tokenRes.success || !tokenRes.data) {
        throw new Error(tokenRes.message || 'Unable to obtain group call session');
      }

      const tokenData: any = tokenRes.data;
      const resolvedCallType =
        tokenData.callType === CallType.VIDEO
          ? CallType.VIDEO
          : activeCallRef.current?.callType || CallType.AUDIO;
      const wantVideo = resolvedCallType === CallType.VIDEO || isVideoEnabledRef.current;
      const epoch: number = tokenData.keyEpoch || 1;
      const participantsList = Array.isArray(tokenData.participants) ? tokenData.participants : [];
      const participantIds = participantsList.map((p: any) => p.userId).filter(Boolean);
      const isInitiator = activeCallRef.current?.direction === 'outgoing';

      // Exchange/verify per-call E2EE media key BEFORE joining SFU room (fail-closed)
      let callKeyB64 = currentCallKeyRef.current;
      if (!callKeyB64 || (activeCallRef.current?.keyEpoch || 1) < epoch) {
        callKeyB64 = await prepareCallMediaKey(
          callId,
          epoch,
          participantIds,
          isInitiator,
          'SFU_ROOM_JOIN'
        );
      }

      if (tokenData.transport === 'WEBRTC_MESH' || !tokenData.token || !tokenData.livekitUrl) {
        // WebRTC Mesh fallback when LiveKit SFU is not configured
        const currentPeerId = activeCallRef.current?.recipientId;
        if (pcRef.current && currentPeerId && !meshPeersRef.current.has(currentPeerId)) {
          meshPeersRef.current.set(currentPeerId, pcRef.current);
          pcRef.current = null;
        }

        const mappedParticipants: SfuParticipantItem[] = participantsList.map((p: any) => ({
          userId: p.userId,
          name: p.user?.profile?.displayName || (p.userId === myId ? 'You' : 'Participant'),
          isMuted: false,
          isSpeaking: false,
          isVideoEnabled: Boolean(p.isVideoEnabled),
        }));
        if (mappedParticipants.length > 0) {
          setSfuParticipants(mappedParticipants);
        }

        setActiveCall((prev) =>
          prev
            ? { ...prev, callMode: CallMode.SFU_GROUP, callType: resolvedCallType, keyEpoch: epoch }
            : prev
        );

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

      // LiveKit SFU MUST fail closed if per-call E2EE media key could not be verified
      if (!callKeyB64) {
        setKeyState('failed');
        setMediaState('failed');
        throw new Error('End-to-end call encryption key could not be verified. Call aborted.');
      }

      const { token, livekitUrl } = tokenData;
      const { Room: LiveKitRoom, RoomEvent, Track, ExternalE2EEKeyProvider, VideoPresets } =
        require('livekit-client') as typeof import('livekit-client');

      let e2eeConfig: any = undefined;
      if (Platform.OS === 'web' && typeof Worker !== 'undefined') {
        try {
          const keyProvider = new ExternalE2EEKeyProvider();
          livekitKeyProviderRef.current = keyProvider;
          e2eeConfig = {
            keyProvider,
            worker: new Worker(
              new URL('livekit-client/e2ee-worker', (globalThis as any).location?.href || 'http://localhost'),
              { type: 'module' }
            ),
          };
          await keyProvider.setKey(callKeyB64);
        } catch {
          setKeyState('failed');
          setMediaState('failed');
          throw new Error('Failed to initialize media frame encryption worker');
        }
      }

      const room = new LiveKitRoom({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: {
          facingMode: isCameraFrontRef.current ? 'user' : 'environment',
          resolution: lowDataModeRef.current ? VideoPresets.h360.resolution : VideoPresets.h720.resolution,
        },
        publishDefaults: {
          simulcast: true,
          videoEncoding: {
            maxBitrate: lowDataModeRef.current ? 450_000 : 1_500_000,
            maxFramerate: lowDataModeRef.current ? 15 : 30,
          },
        },
        ...(e2eeConfig ? { e2ee: e2eeConfig } : {}),
      });
      livekitRoomRef.current = room;

      const normalizeIdentity = (identity: string) => identity.split(':')[0] || identity;

      const syncParticipants = () => {
        const list: SfuParticipantItem[] = [
          {
            userId: normalizeIdentity(room.localParticipant.identity),
            name: room.localParticipant.name || 'You',
            isMuted: !room.localParticipant.isMicrophoneEnabled,
            isSpeaking: room.localParticipant.isSpeaking,
            isVideoEnabled: room.localParticipant.isCameraEnabled,
          },
        ];
        room.remoteParticipants.forEach((p) => {
          list.push({
            userId: normalizeIdentity(p.identity),
            name: p.name || 'Participant',
            isMuted: !p.isMicrophoneEnabled,
            isSpeaking: p.isSpeaking,
            isVideoEnabled: p.isCameraEnabled,
          });
        });
        setSfuParticipants(list);
      };

      room
        .on(RoomEvent.ParticipantConnected, syncParticipants)
        .on(RoomEvent.ParticipantDisconnected, (p) => {
          const uid = normalizeIdentity(p.identity);
          setSfuVideoTracks((prev) => {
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
          if (pub.kind === Track.Kind.Video && pub.track) {
            setIsVideoEnabled(true);
            setLocalSfuVideoTrack(pub.track);
            if ((pub.track as any).mediaStreamTrack && typeof MediaStream !== 'undefined') {
              setLocalVideoStream(new MediaStream([(pub.track as any).mediaStreamTrack]));
            }
          }
          syncParticipants();
        })
        .on(RoomEvent.LocalTrackUnpublished, (pub) => {
          if (pub.kind === Track.Kind.Video) {
            setIsVideoEnabled(false);
            setLocalSfuVideoTrack(null);
            setLocalVideoStream(null);
          }
          syncParticipants();
        })
        .on(RoomEvent.Reconnecting, () => {
          setNetworkStatus('reconnecting');
          setActiveCall((prev) => (prev ? { ...prev, status: 'RECONNECTING' } : prev));
        })
        .on(RoomEvent.Reconnected, () => {
          setNetworkStatus('online');
          markConnected();
        })
        .on(RoomEvent.TrackSubscribed, (track, _pub, participant) => {
          const uid = normalizeIdentity(participant.identity);
          if (
            Platform.OS === 'web' &&
            track.kind === Track.Kind.Audio &&
            typeof document !== 'undefined'
          ) {
            const el = track.attach();
            el.autoplay = true;
            sfuWebAudioMapRef.current.set(uid, el);
            document.body.appendChild(el);
          } else if (track.kind === Track.Kind.Video) {
            setSfuVideoTracks((prev) => ({ ...prev, [uid]: track }));
            if ((track as any).mediaStreamTrack && typeof MediaStream !== 'undefined') {
              setRemoteVideoStreams((prev) => ({
                ...prev,
                [uid]: new MediaStream([(track as any).mediaStreamTrack]),
              }));
            }
          }
          syncParticipants();
        })
        .on(RoomEvent.TrackUnsubscribed, (track, _pub, participant) => {
          const uid = normalizeIdentity(participant.identity);
          if (Platform.OS === 'web') {
            track.detach();
            const el = sfuWebAudioMapRef.current.get(uid);
            if (el) {
              el.remove();
              sfuWebAudioMapRef.current.delete(uid);
            }
          }
          if (track.kind === Track.Kind.Video) {
            setSfuVideoTracks((prev) => {
              const next = { ...prev };
              delete next[uid];
              return next;
            });
            setRemoteVideoStreams((prev) => {
              const next = { ...prev };
              delete next[uid];
              return next;
            });
          }
          syncParticipants();
        })
        .on(RoomEvent.Disconnected, () => {
          terminateCallState(callId);
        });

      await room.connect(livekitUrl, token);
      await room.localParticipant.setMicrophoneEnabled(!mutedRef.current);
      if (wantVideo) {
        try {
          await room.localParticipant.setCameraEnabled(true);
          setIsVideoEnabled(true);
        } catch {
          setCallNotice('Camera unavailable — joined group call with audio only.');
        }
      }
      setActiveCall((prev) =>
        prev
          ? { ...prev, callMode: CallMode.SFU_GROUP, callType: resolvedCallType, keyEpoch: epoch }
          : prev
      );
      markConnected();
      syncParticipants();
      cleanupP2POnly();
    },
    [cleanupP2POnly, createMeshPeerConnection, ensureNativeGlobalsAndPermission, markConnected, prepareCallMediaKey, terminateCallState]
  );

  // Adaptive audio telemetry & quality scoring (rolling 2.5s window over WebRTC getStats)
  useEffect(() => {
    const status = activeCall?.status;
    if (status !== 'CONNECTED' && status !== 'RECONNECTING') return;

    let prevBytes = 0;
    let prevTs = 0;
    const poll = async () => {
      const pc = pcRef.current || meshPeersRef.current.values().next().value;
      if (!pc || typeof (pc as any).getStats !== 'function') return;
      try {
        const curIce = (pc as any).iceConnectionState;
        if (
          pc.connectionState !== 'connected' &&
          curIce !== 'connected' &&
          curIce !== 'completed'
        ) {
          return;
        }
        const stats = await (pc as any).getStats();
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
        if (!hasSucceededPair && curIce !== 'connected' && curIce !== 'completed') {
          return;
        }

        const totalPackets = packetsLost + packetsReceived;
        const packetLossPct =
          totalPackets > 0 ? Number(((packetsLost / totalPackets) * 100).toFixed(2)) : 0;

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
        if (statsHistoryRef.current.length > 4) {
          statsHistoryRef.current.shift();
        }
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
        } else if (
          avgRtt > CALL_QUALITY_THRESHOLDS.GOOD_RTT_MS ||
          avgJitter > CALL_QUALITY_THRESHOLDS.GOOD_JITTER_MS ||
          avgLoss > CALL_QUALITY_THRESHOLDS.GOOD_LOSS_PCT
        ) {
          quality = 'DEGRADED';
        }

        setCallQuality({
          rttMs: avgRtt,
          jitterMs: avgJitter,
          packetLossPct: avgLoss,
          bitrateKbps,
          quality,
          updatedAt: now,
        });

        // Dynamically adapt outbound audio bitrate when network is CRITICAL or Low Data Mode is active
        const targetBitrate = lowDataModeRef.current ? 24000 : quality === 'CRITICAL' ? 20000 : 48000;
        if (typeof (pc as any).getSenders === 'function') {
          for (const sender of (pc as any).getSenders()) {
            if (sender?.track?.kind === 'audio' && typeof sender.getParameters === 'function') {
              try {
                const params = sender.getParameters();
                if (params?.encodings?.[0] && params.encodings[0].maxBitrate !== targetBitrate) {
                  params.encodings[0].maxBitrate = targetBitrate;
                  void sender.setParameters(params).catch(() => {});
                }
              } catch {}
            }
          }
        }
      } catch {}
    };

    const timer = setInterval(() => void poll(), 2500);
    return () => clearInterval(timer);
  }, [activeCall?.callId, activeCall?.status]);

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
      const curIncoming = incomingCallRef.current;
      if (curIncoming && (!serverCall || serverCall.id !== curIncoming.callId)) {
        dismissIncomingOsAlert(curIncoming.callId);
        setIncomingCall(null);
      }
      if (cur && (!serverCall || serverCall.id !== cur.callId)) {
        // Call ended on server while offline or in background
        dismissIncomingOsAlert(cur.callId);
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
          const recoveredInvite: IncomingCallInvite = {
            callId: serverCall.id,
            callSessionId: serverCall.callSessionId || undefined,
            callerId: serverCall.callerId,
            callerName: serverCall.caller?.profile?.displayName || 'Zookd Friend',
            callerAvatarUrl: serverCall.caller?.profile?.avatarUrl || null,
            conversationId: serverCall.conversationId,
            isGroupInvite: serverCall.mode === CallMode.SFU_GROUP,
            callType: serverCall.callType === CallType.VIDEO ? 'VIDEO' : 'AUDIO',
            e2eeKeySalt: serverCall.e2eeKeySalt || undefined,
          };
          if (incomingCallRef.current?.callId !== serverCall.id) {
            setIncomingCall(recoveredInvite);
            void presentIncomingOsAlert(recoveredInvite);
          }
        }
      }
    } catch {}
  }, [dismissIncomingOsAlert, presentIncomingOsAlert, startOfferAsCaller, terminateCallState]);

  reconcileWithServerRef.current = reconcileWithServer;

  // Keep foreground service notification label (voice vs video) synced if upgraded mid-call
  useEffect(() => {
    if (activeCall) {
      void syncForegroundService(activeCall);
    }
  }, [activeCall?.callId, activeCall?.callType, activeCall?.status, syncForegroundService]);

  // Sync Android native CallAudioBridge auth context & native notification dismiss/action events
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    if (user?.id && NativeModules?.CallAudioBridge?.setAuthContext) {
      Promise.all([apiClient.getAccessToken(), apiClient.getRefreshToken()])
        .then(([tok, rtok]) => {
          if (tok) {
            return NativeModules.CallAudioBridge.setAuthContext(
              RESOLVED_API_URL,
              tok,
              rtok || ''
            );
          }
        })
        .catch(() => {});
    }

    const subDismiss = DeviceEventEmitter.addListener('ZookdNativeCallDismissed', (payload: any) => {
      const cid = payload?.callId;
      dismissIncomingOsAlert(cid);
      setIncomingCall((prev) => (prev && (!cid || prev.callId === cid) ? null : prev));
      const cur = activeCallRef.current;
      if (cur && (!cid || cur.callId === cid)) {
        terminateCallState(cur.callId);
      }
    });

    const subAction = DeviceEventEmitter.addListener('ZookdNativeCallAction', (payload: any) => {
      const cid = payload?.callId;
      const act = payload?.action;
      if (act === 'decline') {
        endedCallsRef.current.add(cid);
        dismissIncomingOsAlert(cid);
        setIncomingCall((prev) => (prev && (!cid || prev.callId === cid) ? null : prev));
      } else if (act === 'hangup') {
        const cur = activeCallRef.current;
        if (cur && (!cid || cur.callId === cid)) {
          terminateCallState(cur.callId);
        }
      }
    });

    const subRelayAudio = DeviceEventEmitter.addListener('ZookdRelayAudio', (payload: any) => {
      const cur = activeCallRef.current;
      const b64 = payload?.base64;
      if (!cur || !relayActiveRef.current || !cur.recipientId || !b64) return;
      const wrapped = encryptCallRelayChunk(currentCallKeyRef.current, cur.callId, b64);
      socketManager.sendCallMediaRelay({
        callId: cur.callId,
        targetUserId: cur.recipientId,
        kind: 'audio',
        seq: ++relaySeqRef.current,
        ts: Date.now(),
        ...wrapped,
      });
    });

    const subRelayVideo = DeviceEventEmitter.addListener('ZookdRelayVideoFrame', (payload: any) => {
      const cur = activeCallRef.current;
      const dataUrl = payload?.dataUrl;
      if (!cur || !relayActiveRef.current || !cur.recipientId || !dataUrl) return;
      const wrapped = encryptCallRelayChunk(currentCallKeyRef.current, cur.callId, dataUrl);
      socketManager.sendCallMediaRelay({
        callId: cur.callId,
        targetUserId: cur.recipientId,
        kind: 'video',
        seq: ++relaySeqRef.current,
        ts: Date.now(),
        ...wrapped,
      });
    });

    return () => {
      subDismiss.remove();
      subAction.remove();
      subRelayAudio.remove();
      subRelayVideo.remove();
    };
  }, [user?.id, dismissIncomingOsAlert, terminateCallState]);

  // Active-call heartbeat reconciliation so remote hangup is always detected even if a socket event was missed
  useEffect(() => {
    if (!user?.id || !activeCall?.callId) return;
    const heartbeat = setInterval(() => {
      void reconcileWithServer();
    }, 6000);
    return () => clearInterval(heartbeat);
  }, [user?.id, activeCall?.callId, reconcileWithServer]);

  // Immediate cold-start + foreground idle active-call recovery so opening the app while someone calls always shows incoming UI
  useEffect(() => {
    if (!user?.id || activeCall?.callId) return;
    void reconcileWithServer();
    const idlePoller = setInterval(() => {
      if (AppState.currentState === 'active') {
        void reconcileWithServer();
      }
    }, 4000);
    return () => clearInterval(idlePoller);
  }, [user?.id, activeCall?.callId, reconcileWithServer]);

  // AppState listener to reconcile active call state & safely pause/resume camera on background
  useEffect(() => {
    if (!user?.id) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        socketManager.connect().catch(() => {});
        void reconcileWithServer();
        if (wasVideoBeforeBackgroundRef.current && activeCallRef.current) {
          wasVideoBeforeBackgroundRef.current = false;
          if (livekitRoomRef.current) {
            void livekitRoomRef.current.localParticipant.setCameraEnabled(true).catch(() => {});
          }
          localStreamRef.current?.getVideoTracks().forEach((t) => {
            t.enabled = true;
          });
          setIsVideoEnabled(true);
        }
      } else if (state === 'background' && activeCallRef.current && isVideoEnabledRef.current) {
        wasVideoBeforeBackgroundRef.current = true;
        if (livekitRoomRef.current) {
          void livekitRoomRef.current.localParticipant.setCameraEnabled(false).catch(() => {});
        }
        localStreamRef.current?.getVideoTracks().forEach((t) => {
          t.enabled = false;
        });
        setIsVideoEnabled(false);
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
      if (
        cur.direction === 'outgoing' &&
        cur.status === 'CONNECTING' &&
        pcRef.current?.remoteDescription &&
        Date.now() - startedAt > 8000 &&
        Date.now() - startedAt < 11000 &&
        cur.recipientId
      ) {
        void (async () => {
          try {
            const pc = pcRef.current;
            if (!pc) return;
            const offer = await pc.createOffer({ iceRestart: true });
            await pc.setLocalDescription(offer);
            socketManager.sendCallOffer(cur.callId, cur.recipientId, offer);
          } catch {}
        })();
      }
      const relayAfterMs = hasTurnRelayRef.current ? 16000 : 10000;
      if (
        cur.status === 'CONNECTING' &&
        !relayActiveRef.current &&
        Date.now() - startedAt > relayAfterMs &&
        cur.recipientId
      ) {
        void activateMobileMediaRelayRef.current(cur.callId, cur.recipientId, true);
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
        callType: call.callType === CallType.VIDEO ? 'VIDEO' : 'AUDIO',
      };
      if (incomingCallRef.current?.callId !== callId) {
        setIncomingCall(nextInvite);
        void presentIncomingOsAlert(nextInvite);
      }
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
        const incomingType = payload.callType === CallType.VIDEO ? 'VIDEO' : 'AUDIO';
        const nextInvite: IncomingCallInvite = {
          callId: payload.callId,
          callSessionId: payload.callSessionId,
          callerId: payload.inviterId,
          callerName: incomingType === 'VIDEO' ? 'Group Video Call' : 'Group Audio Call',
          conversationId: payload.conversationId || null,
          isGroupInvite: true,
          callType: incomingType,
          e2eeKeySalt: payload.e2eeKeySalt,
        };
        if (incomingCallRef.current?.callId !== payload.callId) {
          setIncomingCall(nextInvite);
          void presentIncomingOsAlert(nextInvite);
        }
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
      async ({ callId, userId: responderId, deviceId }: any) => {
        const cur = activeCallRef.current;
        if (!cur || cur.callId !== callId) return;
        setActiveCall((prev) => (prev ? { ...prev, status: 'CONNECTING' } : prev));
        const targetId = responderId || cur.recipientId;
        if (targetId && (deviceId || !currentCallKeyRef.current)) {
          void prepareCallMediaKey(
            callId,
            cur.keyEpoch || 1,
            [targetId],
            true,
            'CALL_ACCEPT_SYNC'
          );
        }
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
            const curIce = (pcRef.current as any).iceConnectionState;
            if (
              pcRef.current.connectionState === 'connected' ||
              curIce === 'connected' ||
              curIce === 'completed'
            ) {
              markConnected();
            }
          }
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

    const cur = activeCallRef.current;
    if (cur) {
      activeCallRef.current = cur;
    }
    const unReject = socketManager.on(SOCKET_EVENTS.CALL_REJECT, handleRemoteEnd);
    const unCancel = socketManager.on(SOCKET_EVENTS.CALL_CANCEL, handleRemoteEnd);
    const unMissed = socketManager.on(SOCKET_EVENTS.CALL_MISSED, handleRemoteEnd);
    const unBusy = socketManager.on(SOCKET_EVENTS.CALL_BUSY, handleRemoteEnd);
    const unEnd = socketManager.on(SOCKET_EVENTS.CALL_END, handleRemoteEnd);

    const unParticipantRemoved = socketManager.on(
      SOCKET_EVENTS.CALL_PARTICIPANT_REMOVED,
      (payload: any) => {
        const cur = activeCallRef.current;
        if (!cur || (payload?.callId !== cur.callId && payload?.callSessionId !== cur.callId)) return;
        const removedId = payload?.removedUserId;
        if (removedId && removedId === userRef.current?.id) {
          setCallNotice('You were removed from the call by the host');
          terminateCallState(cur.callId);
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
          setSfuParticipants((prev) => prev.filter((p) => p.userId !== removedId));
        }
      }
    );

    const unKeyRotated = socketManager.on(
      SOCKET_EVENTS.CALL_KEY_ROTATED,
      async (payload: any) => {
        const cur = activeCallRef.current;
        if (!cur || (payload?.callId !== cur.callId && payload?.callSessionId !== cur.callId)) return;
        const nextEpoch = Number(payload?.epoch ?? payload?.keyEpoch ?? cur.keyEpoch ?? 1);
        if (currentCallKeyRef.current && nextEpoch < cur.keyEpoch) return;
        setActiveCall((prev) => (prev ? { ...prev, keyEpoch: nextEpoch } : prev));
        const myId = userRef.current?.id;
        if (!myId) return;
        const updatedKey = await prepareCallMediaKey(
          cur.callId,
          nextEpoch,
          [],
          false,
          payload?.reason || 'EPOCH_ROTATION'
        );
        if (updatedKey && livekitKeyProviderRef.current?.setKey) {
          await livekitKeyProviderRef.current.setKey(updatedKey).catch(() => {});
        }
      }
    );

    const unMediaState = socketManager.on(
      SOCKET_EVENTS.CALL_MEDIA_STATE,
      (payload: any) => {
        const cur = activeCallRef.current;
        if (!cur || (payload?.callId !== cur.callId && payload?.callSessionId !== cur.callId)) return;
        if (!payload?.userId) return;
        setRemoteMediaState((prev) => ({
          ...prev,
          [payload.userId]: {
            ...prev[payload.userId],
            ...(typeof payload.isMuted === 'boolean' ? { isMuted: payload.isMuted } : {}),
            ...(typeof payload.isVideoEnabled === 'boolean'
              ? { isVideoEnabled: payload.isVideoEnabled }
              : {}),
          },
        }));
        if (payload.callType === CallType.VIDEO) {
          setActiveCall((prev) => (prev ? { ...prev, callType: CallType.VIDEO } : prev));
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
                }
              : p
          )
        );
      }
    );

    const unUpgradeVideo = socketManager.on(
      SOCKET_EVENTS.CALL_UPGRADE_VIDEO,
      (payload: any) => {
        const cur = activeCallRef.current;
        if (!cur || (payload?.callId !== cur.callId && payload?.callSessionId !== cur.callId)) return;
        setActiveCall((prev) => (prev ? { ...prev, callType: CallType.VIDEO } : prev));
        setCallNotice('Peer switched to video calling');
      }
    );

    const unMediaRelay = socketManager.on(SOCKET_EVENTS.CALL_MEDIA_RELAY, (msg: any) => {
      const cur = activeCallRef.current;
      if (!cur || msg?.callId !== cur.callId || !msg?.payload) return;
      const peerId = msg.senderId || cur.recipientId;
      if (!relayActiveRef.current && peerId) {
        void activateMobileMediaRelayRef.current(cur.callId, peerId, false);
      }
      if (msg.kind === 'control') return;
      const decrypted = decryptCallRelayChunk(
        currentCallKeyRef.current,
        cur.callId,
        msg.payload,
        msg.iv,
        msg.enc
      );
      if (!decrypted) {
        const now = Date.now();
        if (now - lastRelayKeyRecoveryAtRef.current > 2000) {
          lastRelayKeyRecoveryAtRef.current = now;
          void prepareCallMediaKey(
            cur.callId,
            cur.keyEpoch || 1,
            [],
            false,
            'RELAY_KEY_RECOVERY'
          );
        }
        return;
      }
      if (msg.kind === 'audio' && Platform.OS === 'android' && NativeModules?.CallAudioBridge?.feedRelayAudioChunk) {
        if (!relayReadyRef.current) {
          if (relayAudioQueueRef.current.length < 16) {
            relayAudioQueueRef.current.push(decrypted);
          }
          return;
        }
        void NativeModules.CallAudioBridge.feedRelayAudioChunk(decrypted).catch(() => {});
      } else if (msg.kind === 'video' && peerId) {
        setRelayVideoFrames((prev) =>
          prev[peerId] === decrypted ? prev : { ...prev, [peerId]: decrypted }
        );
      }
    });

    const unCallSubtitle = socketManager.on(
      SOCKET_EVENTS.CALL_SUBTITLE,
      async (msg: any) => {
        const cur = activeCallRef.current;
        if (!cur || (msg?.callId !== cur.callId && msg?.callSessionId !== cur.callId)) return;
        const myId = userRef.current?.id;
        if (!msg?.senderId || msg.senderId === myId) return;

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

        const normIso = (raw: string) =>
          (raw || 'auto').trim().split(/[-_]/)[0].toLowerCase() || 'auto';

        let parsedText = '';
        let sourceLang = normIso(msg.sourceLang || 'auto');
        let speakerName = msg.speakerName || 'Participant';
        let isFinal = Boolean(msg.isFinal);

        if (msg.enc && msg.iv) {
          const decrypted = decryptCallRelayChunk(
            currentCallKeyRef.current,
            cur.callId,
            msg.payload,
            msg.iv,
            msg.enc
          );
          if (!decrypted) return;
          try {
            const obj = JSON.parse(decrypted);
            parsedText = String(obj.text || '').trim();
            sourceLang = normIso(obj.sourceLang || sourceLang);
            if (obj.speakerName) speakerName = String(obj.speakerName);
            if (typeof obj.isFinal === 'boolean') isFinal = obj.isFinal;
          } catch {
            parsedText = decrypted.trim();
          }
        } else {
          try {
            const obj = JSON.parse(msg.payload);
            parsedText = String(obj.text || '').trim();
            sourceLang = normIso(obj.sourceLang || sourceLang);
            if (obj.speakerName) speakerName = String(obj.speakerName);
            if (typeof obj.isFinal === 'boolean') isFinal = obj.isFinal;
          } catch {
            parsedText = String(msg.payload || '').trim();
          }
        }

        if (!parsedText) return;
        const targetLang = normIso(subtitleLanguageRef.current || 'en');
        let translatedText = parsedText;

        if (targetLang !== 'auto' && sourceLang !== targetLang) {
          if (
            Platform.OS === 'android' &&
            NativeModules?.CallAudioBridge?.translateTextOnDevice
          ) {
            try {
              const res = await NativeModules.CallAudioBridge.translateTextOnDevice(
                parsedText,
                sourceLang,
                targetLang
              );
              if (res?.translatedText) {
                translatedText = String(res.translatedText);
              }
            } catch {
              // Fall back to lightweight endpoint only if local ML Kit download fails
              try {
                const remote = await apiClient.translateSubtitleText(
                  parsedText,
                  targetLang,
                  sourceLang
                );
                if (remote.success && remote.data?.translatedText) {
                  translatedText = remote.data.translatedText;
                }
              } catch {}
            }
          } else {
            try {
              const remote = await apiClient.translateSubtitleText(
                parsedText,
                targetLang,
                sourceLang
              );
              if (remote.success && remote.data?.translatedText) {
                translatedText = remote.data.translatedText;
              }
            } catch {}
          }
        }

        if (!subtitlesEnabledRef.current || activeCallRef.current?.callId !== cur.callId) return;

        const nextItem: CallSubtitleItem = {
          id: `${msg.senderId}-${isFinal ? msg.seq || Date.now() : 'live'}`,
          callId: cur.callId,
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
      }
    );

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
      unMissed();
      unBusy();
      unEnd();
      unParticipantRemoved();
      unKeyRotated();
      unMediaState();
      unUpgradeVideo();
      unMediaRelay();
      unCallSubtitle();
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
              const curIce = (pc as any).iceConnectionState;
              if (
                pc.connectionState === 'connected' ||
                curIce === 'connected' ||
                curIce === 'completed'
              ) {
                markConnected();
              }
            }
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

      const resolvedCallType =
        params.callType === CallType.VIDEO ? CallType.VIDEO : CallType.AUDIO;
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
        callType: resolvedCallType,
        status: direction === 'incoming' ? 'CONNECTING' : 'OUTGOING',
        startTimestamp: Date.now(),
        connectedTimestamp: null,
        keyEpoch: 1,
      };

      activeCallRef.current = nextCall;
      setActiveCall(nextCall);
      setIsMinimized(false);
      setCallNotice(null);
      setMediaState('connecting');
      void syncForegroundService(nextCall);

      await ensureNativeGlobalsAndPermission(resolvedCallType === CallType.VIDEO);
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
        const myId = userRef.current?.id;
        const deviceId = myId ? await mobileE2ee.getLocalDeviceId(myId) : undefined;
        const response = await apiClient.respondToCall(callId, 'ACCEPT', deviceId).catch((err) => ({
          success: false,
          message: err?.message || 'This call is no longer available',
        }));
        if (!response.success) {
          terminateCallState(callId);
          setCallNotice(response.message || 'This call is no longer available');
          return;
        }
        // Verify P2P call E2EE envelope in parallel without blocking ICE negotiation
        void prepareCallMediaKey(callId, 1, [resolvedRecipientId], false, 'P2P_ACCEPT');
        // Redundant socket accept in case caller missed or reconnected during REST accept
        socketManager.sendCallAccept(callId, resolvedRecipientId, deviceId);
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
          }, DEFAULT_CALL_RING_TIMEOUT_SECONDS * 1000);
        }
      }
    },
    [connectToLiveKitRoom, createPeerConnection, ensureNativeGlobalsAndPermission, markConnected, prepareCallMediaKey, syncForegroundService, terminateCallState]
  );

  const startOutgoingCall = useCallback(
    async (params: {
      recipientId: string;
      conversationId?: string;
      displayName: string;
      avatarUrl?: string | null;
      callType?: CallType;
    }) => {
      if (activeCallRef.current || initiatingCallRef.current) {
        throw new Error('You are already in a call');
      }
      initiatingCallRef.current = true;
      const requestedType =
        params.callType === CallType.VIDEO ? CallType.VIDEO : CallType.AUDIO;
      try {
        const clientRequestId = `mob_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        const response = await apiClient.initiateCall(
          params.recipientId,
          params.conversationId,
          clientRequestId,
          requestedType
        );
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
          callType: requestedType,
          status: 'OUTGOING',
          startTimestamp: Date.now(),
          connectedTimestamp: null,
          keyEpoch: 1,
        };
        activeCallRef.current = nextCall;
        setActiveCall(nextCall);
        setIsMinimized(false);
        setMediaState('connecting');
        void prepareCallMediaKey(call.id, 1, [params.recipientId], true, 'P2P_INITIATE');
        await ensureNativeGlobalsAndPermission(requestedType === CallType.VIDEO);
        if (requestedType === CallType.VIDEO) {
          void createPeerConnection(call.id, params.recipientId).catch(() => {});
        }
        await socketManager.connect().catch(() => {});
        if (!missedTimerRef.current && params.recipientId) {
          missedTimerRef.current = setTimeout(() => {
            const cur = activeCallRef.current;
            if (
              cur &&
              cur.callId === call.id &&
              cur.status !== 'CONNECTED' &&
              cur.status !== 'RECONNECTING'
            ) {
              apiClient.updateCallState(call.id, CallStatus.MISSED).catch(() => {});
              socketManager.cancelCall(call.id, params.recipientId);
              terminateCallState(call.id);
            }
          }, DEFAULT_CALL_RING_TIMEOUT_SECONDS * 1000);
        }
      } finally {
        initiatingCallRef.current = false;
      }
    },
    [createPeerConnection, ensureNativeGlobalsAndPermission, prepareCallMediaKey, terminateCallState]
  );

  const startGroupCall = useCallback(
    async (
      conversationId: string,
      displayName: string,
      callType: CallType = CallType.AUDIO
    ) => {
      if (activeCallRef.current || initiatingCallRef.current) {
        throw new Error('You are already in a call');
      }
      initiatingCallRef.current = true;
      const requestedType = callType === CallType.VIDEO ? CallType.VIDEO : CallType.AUDIO;
      try {
        const response = await apiClient.initiateGroupCall(conversationId, requestedType);
        if (!response.success || !response.data?.callSession?.id) {
          throw new Error(response.message || 'Unable to start the group call');
        }

        const callId = response.data.callSession.id;
        const participants = response.data.callSession?.participants || [];
        const participantIds = participants.map((p: any) => p.userId).filter(Boolean);
        const nextCall: ActiveManagedCall = {
          callId,
          callerId: userRef.current?.id || '',
          recipientId: '',
          conversationId,
          displayName:
            displayName ||
            (requestedType === CallType.VIDEO ? 'Group Video Call' : 'Group Audio Call'),
          avatarUrl: null,
          direction: 'outgoing',
          callMode: CallMode.SFU_GROUP,
          callType: requestedType,
          status: 'CONNECTING',
          startTimestamp: Date.now(),
          connectedTimestamp: null,
          keyEpoch: 1,
        };
        activeCallRef.current = nextCall;
        setActiveCall(nextCall);
        setIsMinimized(false);
        setMediaState('connecting');
        void syncForegroundService(nextCall);
        await prepareCallMediaKey(callId, 1, participantIds, true, 'GROUP_CALL_INITIATE');
        connectToLiveKitRoom(callId).catch((err: any) => {
          setCallNotice(err?.message || 'Unable to join group call');
        });
      } finally {
        initiatingCallRef.current = false;
      }
    },
    [connectToLiveKitRoom, prepareCallMediaKey, syncForegroundService]
  );

  const acceptIncomingCall = useCallback(
    async (inviteOverride?: IncomingCallInvite | null) => {
      const invite = inviteOverride ?? incomingCallRef.current;
      if (!invite) return;

      const resolvedCallType =
        invite.callType === 'VIDEO' ? CallType.VIDEO : CallType.AUDIO;
      const myId = userRef.current?.id;
      const deviceId = myId ? await mobileE2ee.getLocalDeviceId(myId) : undefined;
      const response = invite.isGroupInvite
        ? await apiClient
            .respondToGroupCallInvite(invite.callSessionId || invite.callId, 'ACCEPT')
            .catch((err) => ({ success: false, message: err?.message }))
        : await apiClient
            .respondToCall(invite.callId, 'ACCEPT', deviceId)
            .catch((err) => ({ success: false, message: err?.message }));
      if (!response.success) {
        setCallNotice(response.message || 'This call is no longer available');
        dismissIncomingOsAlert(invite.callId);
        setIncomingCall(null);
        return;
      }

      dismissIncomingOsAlert(invite.callId);
      setIncomingCall(null);

      // Register activeCallRef immediately so offers arriving during media setup are accepted
      const preActive: ActiveManagedCall = {
        callId: invite.callId,
        callerId: invite.callerId,
        recipientId: invite.callerId,
        conversationId: invite.conversationId || null,
        displayName: invite.callerName,
        avatarUrl: invite.callerAvatarUrl || null,
        direction: 'incoming',
        callMode: invite.isGroupInvite ? CallMode.SFU_GROUP : CallMode.P2P,
        callType: resolvedCallType,
        status: 'CONNECTING',
        startTimestamp: Date.now(),
        connectedTimestamp: null,
        keyEpoch: 1,
      };
      activeCallRef.current = preActive;
      setActiveCall(preActive);
      setIsMinimized(false);
      setCallNotice(null);
      setMediaState('connecting');
      void syncForegroundService(preActive);

      await ensureNativeGlobalsAndPermission(resolvedCallType === CallType.VIDEO);
      await socketManager.connect().catch(() => {});

      if (invite.isGroupInvite) {
        connectToLiveKitRoom(invite.callSessionId || invite.callId).catch((err) => {
          setCallNotice(err?.message || 'Unable to join group call');
        });
        return;
      }

      if (invite.callerId) {
        try {
          await createPeerConnection(invite.callId, invite.callerId);
        } catch {}
        void prepareCallMediaKey(invite.callId, 1, [invite.callerId], false, 'P2P_ACCEPT');
        socketManager.sendCallAccept(invite.callId, invite.callerId, deviceId);
        const buffered = pendingOfferRef.current;
        if (buffered && buffered.callId === invite.callId) {
          pendingOfferRef.current = null;
          try {
            const pc = pcRef.current || (await createPeerConnection(invite.callId, invite.callerId));
            if (pc) {
              await pc.setRemoteDescription(new RTCSessionDescription(buffered.payload));
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              socketManager.sendCallAnswer(invite.callId, invite.callerId, answer);
              for (const cand of pendingIceRef.current) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
              }
              pendingIceRef.current = [];
            }
          } catch {}
        }
      }
    },
    [
      connectToLiveKitRoom,
      createPeerConnection,
      dismissIncomingOsAlert,
      ensureNativeGlobalsAndPermission,
      prepareCallMediaKey,
      syncForegroundService,
    ]
  );

  const rejectIncomingCall = useCallback(async (inviteOverride?: IncomingCallInvite | null) => {
    const invite = inviteOverride ?? incomingCallRef.current;
    if (!invite) return;
    dismissIncomingOsAlert(invite.callId);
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
  }, []);

  const endCall = useCallback(() => {
    const cur = activeCallRef.current;
    const dur = callDurationRef.current;
    if (!cur) {
      terminateCallState();
      return;
    }

    if (cur.callMode === CallMode.SFU_GROUP || livekitRoomRef.current) {
      apiClient.endCall(cur.callId, dur).catch(() => {
        apiClient.updateCallState(cur.callId, CallStatus.ENDED, dur).catch(() => {});
      });
    } else if (cur.recipientId) {
      if (cur.status !== 'CONNECTED' && cur.direction !== 'incoming') {
        apiClient.cancelCall(cur.callId).catch(() => {});
        socketManager.cancelCall(cur.callId, cur.recipientId);
      } else {
        apiClient.endCall(cur.callId, dur).catch(() => {});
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
    if (Platform.OS === 'android' && relayActiveRef.current && NativeModules?.CallAudioBridge?.setRelayAudioMuted) {
      void NativeModules.CallAudioBridge.setRelayAudioMuted(next).catch(() => {});
    }
    const cur = activeCallRef.current;
    if (cur) {
      if (cur.recipientId && cur.callMode === CallMode.P2P) {
        socketManager.toggleMute(cur.callId, cur.recipientId, next);
      }
      socketManager.sendCallMediaState(cur.callId, {
        ...(cur.callMode === CallMode.P2P && cur.recipientId ? { targetUserId: cur.recipientId } : {}),
        callSessionId: cur.callId,
        isMuted: next,
      });
    }
  }, []);

  const replaceMobileVideoTrack = useCallback(async (nextTrack: MediaStreamTrack | null) => {
    const cur = activeCallRef.current;
    const pcs: Array<{ peerId: string; pc: RTCPeerConnection }> = [];
    if (pcRef.current && cur?.recipientId) {
      pcs.push({ peerId: cur.recipientId, pc: pcRef.current });
    }
    meshPeersRef.current.forEach((pc, peerId) => pcs.push({ peerId, pc }));

    for (const { peerId, pc } of pcs) {
      const sender = pc
        .getSenders()
        .find((s) => s.track?.kind === 'video');
      if (sender) {
        await (sender as any).replaceTrack(nextTrack).catch(() => {});
      } else if (nextTrack) {
        const stream = localStreamRef.current || new MediaStream([nextTrack]);
        pc.addTrack(nextTrack, stream);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          if (cur) socketManager.sendCallOffer(cur.callId, peerId, offer);
        } catch {}
      }
    }
  }, []);

  const toggleVideo = useCallback(async () => {
    const cur = activeCallRef.current;
    if (!cur) return;
    const next = !isVideoEnabledRef.current;

    if (livekitRoomRef.current) {
      try {
        if (next) await ensureNativeGlobalsAndPermission(true);
        await livekitRoomRef.current.localParticipant.setCameraEnabled(next);
        setIsVideoEnabled(next);
        if (next && cur.callType !== CallType.VIDEO) {
          setActiveCall((prev) => (prev ? { ...prev, callType: CallType.VIDEO } : prev));
          void apiClient.upgradeCallToVideo(cur.callId).catch(() => {});
        }
        socketManager.sendCallMediaState(cur.callId, {
          callSessionId: cur.callId,
          isVideoEnabled: next,
          ...(next ? { callType: CallType.VIDEO } : {}),
        });
      } catch (err: any) {
        setCallNotice(err?.message || 'Camera access unavailable');
      }
      return;
    }

    if (!next) {
      localStreamRef.current?.getVideoTracks().forEach((t) => {
        if (typeof (t as any)._setVideoEffects === 'function') {
          try {
            (t as any)._setVideoEffects([]);
          } catch {}
        }
        t.stop();
        localStreamRef.current?.removeTrack(t);
      });
      if (Platform.OS === 'android' && NativeModules?.CallAudioBridge?.setRelayVideoCaptureEnabled) {
        void NativeModules.CallAudioBridge.setRelayVideoCaptureEnabled(false).catch(() => {});
      }
      await replaceMobileVideoTrack(null);
      setIsVideoEnabled(false);
      setLocalVideoStream(null);
      socketManager.sendCallMediaState(cur.callId, {
        ...(cur.callMode === CallMode.P2P && cur.recipientId ? { targetUserId: cur.recipientId } : {}),
        callSessionId: cur.callId,
        isVideoEnabled: false,
      });
      return;
    }

    try {
      await ensureNativeGlobalsAndPermission(true);
      const camStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: isCameraFrontRef.current ? 'user' : 'environment',
          width: { ideal: lowDataModeRef.current ? 480 : 1280 },
          height: { ideal: lowDataModeRef.current ? 360 : 720 },
        } as any,
        audio: false,
      });
      const vidTrack = camStream.getVideoTracks()[0];
      if (!vidTrack) throw new Error('Unable to capture camera video');
      if (!localStreamRef.current) {
        localStreamRef.current = new MediaStream([vidTrack]);
      } else {
        localStreamRef.current.getVideoTracks().forEach((t) => t.stop());
        localStreamRef.current.addTrack(vidTrack);
      }
      if (typeof MediaStream !== 'undefined') {
        setLocalVideoStream(new MediaStream([vidTrack]));
      }
      setIsVideoEnabled(true);
      if (cur.callType !== CallType.VIDEO) {
        setActiveCall((prev) => (prev ? { ...prev, callType: CallType.VIDEO } : prev));
        void apiClient.upgradeCallToVideo(cur.callId).catch(() => {});
      }
      await replaceMobileVideoTrack(vidTrack);
      if (relayActiveRef.current && Platform.OS === 'android' && NativeModules?.CallAudioBridge) {
        if (typeof (vidTrack as any)._setVideoEffects === 'function') {
          try {
            (vidTrack as any)._setVideoEffects(['zookd_relay']);
          } catch {}
        }
        void NativeModules.CallAudioBridge.setRelayVideoCaptureEnabled?.(true).catch(() => {});
      }
      socketManager.sendCallMediaState(cur.callId, {
        ...(cur.callMode === CallMode.P2P && cur.recipientId ? { targetUserId: cur.recipientId } : {}),
        callSessionId: cur.callId,
        isVideoEnabled: true,
        callType: CallType.VIDEO,
      });
    } catch (err: any) {
      setCallNotice(err?.message || 'Camera access unavailable');
    }
  }, [ensureNativeGlobalsAndPermission, replaceMobileVideoTrack]);

  const flipCamera = useCallback(async () => {
    const nextFront = !isCameraFrontRef.current;
    isCameraFrontRef.current = nextFront;
    setIsCameraFront(nextFront);

    const localTrack = localStreamRef.current?.getVideoTracks()[0] as any;
    if (localTrack && typeof localTrack._switchCamera === 'function') {
      try {
        localTrack._switchCamera();
        return;
      } catch {}
    }

    if (livekitRoomRef.current) {
      const pub = livekitRoomRef.current.localParticipant.getTrackPublication('camera' as any);
      const lkTrack = (pub?.track as any)?.mediaStreamTrack;
      if (lkTrack && typeof lkTrack._switchCamera === 'function') {
        try {
          lkTrack._switchCamera();
          return;
        } catch {}
      }
      try {
        await (livekitRoomRef.current.localParticipant as any).setCameraEnabled(false);
        await (livekitRoomRef.current.localParticipant as any).setCameraEnabled(true, {
          facingMode: nextFront ? 'user' : 'environment',
        });
      } catch {}
      return;
    }

    if (isVideoEnabledRef.current && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: nextFront ? 'user' : 'environment' } as any,
          audio: false,
        });
        const vidTrack = camStream.getVideoTracks()[0];
        if (!vidTrack) return;
        localStreamRef.current?.getVideoTracks().forEach((t) => t.stop());
        localStreamRef.current?.addTrack(vidTrack);
        if (typeof MediaStream !== 'undefined') {
          setLocalVideoStream(new MediaStream([vidTrack]));
        }
        await replaceMobileVideoTrack(vidTrack);
      } catch {}
    }
  }, [replaceMobileVideoTrack]);

  const selectAudioRoute = useCallback(async (route: AudioRoute) => {
    setAudioRoute(route);
    const isSpk = route === 'SPEAKER';
    speakerRef.current = isSpk;
    setSpeaker(isSpk);
    if (Platform.OS === 'android' && NativeModules?.CallAudioBridge?.setAudioRoute) {
      await NativeModules.CallAudioBridge.setAudioRoute(route).catch(() => {});
    }
    const lkNative = getLiveKitNative();
    if (lkNative) {
      try {
        await lkNative.AudioSession.selectAudioOutput(
          route === 'SPEAKER'
            ? 'speaker'
            : route === 'BLUETOOTH'
              ? 'bluetooth'
              : route === 'WIRED_HEADSET'
                ? 'headset'
                : 'earpiece'
        );
      } catch {}
    }
  }, []);

  const toggleSpeaker = useCallback(async () => {
    const nextRoute: AudioRoute = speakerRef.current ? 'EARPIECE' : 'SPEAKER';
    await selectAudioRoute(nextRoute);
  }, [selectAudioRoute]);

  const escalateToGroup = useCallback(
    async (friendUserIds: string[]) => {
      const cur = activeCallRef.current;
      if (!cur) return;
      const res = await apiClient.escalateCallToGroup(cur.callId, friendUserIds);
      if (!res.success) {
        throw new Error(res.message || 'Failed to invite friend');
      }
      const nextEpoch = res.data?.keyEpoch || cur.keyEpoch + 1;
      const allParticipants = [
        ...(res.data?.existingParticipantIds || []),
        ...(res.data?.invitedUserIds || friendUserIds),
      ];
      const rotatedKey = await prepareCallMediaKey(
        cur.callId,
        nextEpoch,
        allParticipants,
        true,
        'CALL_ESCALATED_TO_SFU'
      );
      if (rotatedKey && livekitKeyProviderRef.current?.setKey) {
        await livekitKeyProviderRef.current.setKey(rotatedKey).catch(() => {});
      }
      setActiveCall((prev) => (prev ? { ...prev, keyEpoch: nextEpoch } : prev));
      setCallNotice('Invitation sent. Rotating encrypted call key for group call...');
    },
    [prepareCallMediaKey]
  );

  const removeParticipant = useCallback(
    async (targetUserId: string) => {
      const cur = activeCallRef.current;
      if (!cur) return;
      const res = await apiClient.removeCallParticipant(cur.callId, targetUserId);
      if (!res.success || !res.data) {
        throw new Error(res.message || 'Failed to remove participant');
      }
      const nextEpoch = res.data.keyEpoch || cur.keyEpoch + 1;
      const remainingIds = (res.data.remainingParticipantIds || []).filter(Boolean);
      const rotatedKey = await prepareCallMediaKey(
        cur.callId,
        nextEpoch,
        remainingIds,
        true,
        'PARTICIPANT_REMOVED'
      );
      if (rotatedKey && livekitKeyProviderRef.current?.setKey) {
        await livekitKeyProviderRef.current.setKey(rotatedKey).catch(() => {});
      }
      setSfuParticipants((prev) => prev.filter((p) => p.userId !== targetUserId));
      setActiveCall((prev) => (prev ? { ...prev, keyEpoch: nextEpoch } : prev));
      setCallNotice('Participant removed and call encryption key rotated.');
    },
    [prepareCallMediaKey]
  );

  const toggleSubtitles = useCallback(() => {
    setSubtitlesEnabled((prev) => !prev);
  }, []);

  // Broadcast subtitle subscription to P2P/group peers when connected
  useEffect(() => {
    if (!activeCall || activeCall.status !== 'CONNECTED') return;
    socketManager.sendCallSubtitle({
      callId: activeCall.callId,
      ...(activeCall.callMode === CallMode.P2P && activeCall.recipientId
        ? { targetUserId: activeCall.recipientId }
        : {}),
      callSessionId: activeCall.callId,
      kind: 'control',
      seq: ++subtitleSeqRef.current,
      ts: Date.now(),
      payload: subtitlesEnabled ? 'SUBTITLE_SUBSCRIBE' : 'SUBTITLE_UNSUBSCRIBE',
      enc: false,
    });
  }, [
    activeCall?.callId,
    activeCall?.status,
    activeCall?.callMode,
    activeCall?.recipientId,
    subtitlesEnabled,
    sfuParticipants.length,
  ]);

  // Manage Android on-device SpeechRecognizer STT & native transcript emission
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const shouldTranscribe = Boolean(
      activeCall &&
        activeCall.status === 'CONNECTED' &&
        !muted &&
        (subtitlesEnabled || peerSubtitleSubscribers.length > 0)
    );

    if (!shouldTranscribe || !activeCall) {
      if (NativeModules?.CallAudioBridge?.stopSpeechTranscription) {
        void NativeModules.CallAudioBridge.stopSpeechTranscription().catch(() => {});
      }
      if (!subtitlesEnabled) setSubtitleStatus(null);
      return;
    }

    const subTranscript = DeviceEventEmitter.addListener(
      'ZookdLiveTranscript',
      (payload: any) => {
        const cur = activeCallRef.current;
        const text = String(payload?.text || '').trim();
        if (!cur || !text) return;
        const isFinal = Boolean(payload?.isFinal);
        const now = Date.now();
        if (!isFinal && now - lastInterimEmitAtRef.current < 320) return;
        lastInterimEmitAtRef.current = now;

        const iso =
          (spokenLanguageRef.current || 'en-US').trim().split(/[-_]/)[0].toLowerCase() || 'en';
        const speakerName =
          userRef.current?.profile?.displayName ||
          userRef.current?.profile?.username ||
          'Speaker';
        const body = JSON.stringify({
          text,
          sourceLang: iso,
          isFinal,
          speakerName,
        });
        const wrapped = encryptCallRelayChunk(currentCallKeyRef.current, cur.callId, body);
        socketManager.sendCallSubtitle({
          callId: cur.callId,
          ...(cur.callMode === CallMode.P2P && cur.recipientId
            ? { targetUserId: cur.recipientId }
            : {}),
          callSessionId: cur.callId,
          speakerName,
          kind: 'caption',
          sourceLang: iso,
          isFinal,
          seq: ++subtitleSeqRef.current,
          ts: now,
          ...wrapped,
        });
      }
    );

    const subStatus = DeviceEventEmitter.addListener(
      'ZookdLiveTranscriptStatus',
      (payload: any) => {
        if (payload?.active === false && payload?.reason) {
          setSubtitleStatus(String(payload.reason));
        } else if (payload?.active) {
          setSubtitleStatus(null);
        }
      }
    );

    if (NativeModules?.CallAudioBridge?.startSpeechTranscription) {
      void NativeModules.CallAudioBridge.startSpeechTranscription(spokenLanguage).catch((err: any) => {
        setSubtitleStatus(err?.message || 'On-device speech recognizer unavailable');
      });
    }

    return () => {
      subTranscript.remove();
      subStatus.remove();
      if (NativeModules?.CallAudioBridge?.stopSpeechTranscription) {
        void NativeModules.CallAudioBridge.stopSpeechTranscription().catch(() => {});
      }
    };
  }, [
    activeCall?.callId,
    activeCall?.status,
    muted,
    subtitlesEnabled,
    peerSubtitleSubscribers.length,
    spokenLanguage,
  ]);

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
      isVideoEnabled,
      isCameraFront,
      localVideoStream,
      remoteVideoStreams,
      relayVideoFrames,
      isRelayActive,
      sfuVideoTracks,
      localSfuVideoTrack,
      remoteMediaState,
      audioRoute,
      availableAudioRoutes,
      mediaState,
      keyState,
      callQuality,
      lowDataMode,
      callDuration,
      webrtcState,
      networkStatus,
      sfuParticipants,
      callNotice,
      subtitlesEnabled,
      subtitleStatus,
      activeSubtitles,
      spokenLanguage,
      subtitleLanguage,
      showOriginalSubtitles,
      subtitleTextSize,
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
      toggleVideo,
      flipCamera,
      toggleSpeaker,
      selectAudioRoute,
      toggleSubtitles,
      refreshCallSettings,
      escalateToGroup,
      removeParticipant,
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
      isVideoEnabled,
      isCameraFront,
      localVideoStream,
      remoteVideoStreams,
      relayVideoFrames,
      isRelayActive,
      sfuVideoTracks,
      localSfuVideoTrack,
      remoteMediaState,
      audioRoute,
      availableAudioRoutes,
      mediaState,
      keyState,
      callQuality,
      lowDataMode,
      callDuration,
      webrtcState,
      networkStatus,
      sfuParticipants,
      callNotice,
      subtitlesEnabled,
      subtitleStatus,
      activeSubtitles,
      spokenLanguage,
      subtitleLanguage,
      showOriginalSubtitles,
      subtitleTextSize,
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
      toggleVideo,
      flipCamera,
      toggleSpeaker,
      selectAudioRoute,
      toggleSubtitles,
      refreshCallSettings,
      escalateToGroup,
      removeParticipant,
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

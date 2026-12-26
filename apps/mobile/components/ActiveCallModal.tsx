import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  FlatList,
  TextInput,
  ActivityIndicator,
  Image,
  NativeModules,
  Platform,
  ScrollView,
  Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  PhoneOff,
  Mic,
  MicOff,
  Volume2,
  UserPlus,
  Users,
  ShieldCheck,
  X,
  ChevronDown,
  Video,
  VideoOff,
  RefreshCw,
  Subtitles,
} from 'lucide-react-native';
import { CallMode, CallType, Friendship, ThemePalette } from '@messenger/shared';
import { apiClient, RESOLVED_API_URL } from '../lib/app-services';
import { useMobileTheme } from '../lib/theme';
import { useMobileCall } from '../lib/call-manager';

const getNativeRtcView = () => {
  if (Platform.OS === 'web') return null;
  if (!NativeModules?.LKRNWebRTCModule && !NativeModules?.WebRTCModule) return null;
  try {
    return require('@livekit/react-native-webrtc').RTCView;
  } catch {
    return null;
  }
};

const getNativeLkVideoView = () => {
  if (Platform.OS === 'web') return null;
  if (!NativeModules?.LKRNWebRTCModule && !NativeModules?.WebRTCModule) return null;
  try {
    return require('@livekit/react-native').VideoView;
  } catch {
    return null;
  }
};

class VideoSurfaceErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#182229' }}>
          <VideoOff color="#8696a0" size={28} />
        </View>
      );
    }
    return this.props.children;
  }
}

class CallUiErrorBoundary extends React.Component<
  { onEndCall: () => void; onMinimize: () => void; callerName: string; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: {
    onEndCall: () => void;
    onMinimize: () => void;
    callerName: string;
    children: React.ReactNode;
  }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidUpdate(prevProps: { callerName: string }) {
    if (this.state.hasError && prevProps.callerName !== this.props.callerName) {
      this.setState({ hasError: false });
    }
  }
  render() {
    if (this.state.hasError) {
      return (
        <View
          style={{
            flex: 1,
            backgroundColor: '#0b141a',
            justifyContent: 'space-between',
            alignItems: 'center',
            paddingVertical: 64,
            paddingHorizontal: 24,
          }}
        >
          <View style={{ alignItems: 'center', marginTop: 48 }}>
            <Text style={{ color: '#e9edef', fontSize: 22, fontWeight: '700' }}>
              {this.props.callerName || 'Active Call'}
            </Text>
            <Text style={{ color: '#00a884', fontSize: 14, marginTop: 8 }}>
              Call audio session active
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 28 }}>
            <TouchableOpacity
              onPress={() => {
                this.setState({ hasError: false });
                this.props.onMinimize();
              }}
              style={{
                backgroundColor: '#202c33',
                paddingHorizontal: 22,
                paddingVertical: 14,
                borderRadius: 999,
              }}
            >
              <Text style={{ color: '#ffffff', fontWeight: '600' }}>Minimize</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                this.setState({ hasError: false });
                this.props.onEndCall();
              }}
              style={{
                backgroundColor: '#ef4444',
                paddingHorizontal: 26,
                paddingVertical: 14,
                borderRadius: 999,
              }}
            >
              <Text style={{ color: '#ffffff', fontWeight: '700' }}>End Call</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }
    return this.props.children;
  }
}

const MobileVideoSurface = React.memo<{
  stream?: MediaStream | null;
  lkTrack?: any;
  mirror?: boolean;
  zOrder?: number;
  style?: any;
}>(({ stream, lkTrack, mirror = false, zOrder = 0, style }) => {
  const webVideoRef = useRef<any>(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || !webVideoRef.current) return;
    if (stream) {
      webVideoRef.current.srcObject = stream;
      webVideoRef.current.play?.().catch?.(() => {});
    } else if (lkTrack?.attach) {
      lkTrack.attach(webVideoRef.current);
      return () => {
        lkTrack.detach?.(webVideoRef.current);
      };
    }
  }, [stream, lkTrack]);

  if (Platform.OS === 'web') {
    const VideoTag: any = 'video';
    return (
      <VideoTag
        ref={webVideoRef}
        autoPlay
        playsInline
        muted
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          transform: mirror ? 'scaleX(-1)' : undefined,
          ...(style || {}),
        }}
      />
    );
  }

  const NativeLkVideoView = lkTrack ? getNativeLkVideoView() : null;
  if (NativeLkVideoView && lkTrack) {
    return (
      <VideoSurfaceErrorBoundary>
        <View collapsable={false} style={[{ width: '100%', height: '100%' }, style]}>
          <NativeLkVideoView
            videoTrack={lkTrack}
            objectFit="cover"
            mirror={mirror}
            zOrder={zOrder}
            style={{ width: '100%', height: '100%' }}
          />
        </View>
      </VideoSurfaceErrorBoundary>
    );
  }

  const NativeRtcView = stream ? getNativeRtcView() : null;
  const streamUrl =
    stream && typeof (stream as any).toURL === 'function' ? (stream as any).toURL() : undefined;
  if (NativeRtcView && typeof streamUrl === 'string' && streamUrl.length > 0) {
    return (
      <VideoSurfaceErrorBoundary>
        <View collapsable={false} style={[{ width: '100%', height: '100%' }, style]}>
          <NativeRtcView
            key={streamUrl}
            streamURL={streamUrl}
            objectFit="cover"
            mirror={mirror}
            zOrder={zOrder}
            style={{ width: '100%', height: '100%' }}
          />
        </View>
      </VideoSurfaceErrorBoundary>
    );
  }

  return null;
}, (prev, next) => {
  const prevUrl =
    prev.stream && typeof (prev.stream as any).toURL === 'function'
      ? (prev.stream as any).toURL()
      : prev.stream;
  const nextUrl =
    next.stream && typeof (next.stream as any).toURL === 'function'
      ? (next.stream as any).toURL()
      : next.stream;
  return (
    prevUrl === nextUrl &&
    prev.lkTrack === next.lkTrack &&
    prev.mirror === next.mirror &&
    prev.zOrder === next.zOrder
  );
});

const DoubleBufferedRelayImage: React.FC<{ uri: string }> = React.memo(({ uri }) => {
  const [frontUri, setFrontUri] = useState(uri);
  const [pendingUri, setPendingUri] = useState<string | null>(null);

  useEffect(() => {
    if (!uri || uri === frontUri || uri === pendingUri) return;
    setPendingUri(uri);
  }, [uri, frontUri, pendingUri]);

  return (
    <View style={StyleSheet.absoluteFillObject} collapsable={false}>
      <Image
        source={{ uri: frontUri }}
        fadeDuration={0}
        resizeMode="cover"
        style={StyleSheet.absoluteFillObject}
      />
      {pendingUri ? (
        <Image
          source={{ uri: pendingUri }}
          fadeDuration={0}
          resizeMode="cover"
          style={[StyleSheet.absoluteFillObject, { opacity: 0.01 }]}
          onLoadEnd={() => {
            setFrontUri(pendingUri);
            setPendingUri(null);
          }}
          onError={() => {
            setPendingUri(null);
          }}
        />
      ) : null}
    </View>
  );
});

function resolveAvatar(avatarUrl?: string | null): string | null {
  if (!avatarUrl) return null;
  if (/^https?:\/\//i.test(avatarUrl) || avatarUrl.startsWith('data:')) return avatarUrl;
  const base = RESOLVED_API_URL.replace(/\/api\/v1\/?$/, '');
  return `${base}${avatarUrl.startsWith('/') ? '' : '/'}${avatarUrl}`;
}

export const ActiveCallModal: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const {
    activeCall,
    isMinimized,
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
    keyState,
    callQuality,
    callDuration,
    networkStatus,
    sfuParticipants,
    callNotice,
    subtitlesEnabled,
    subtitleStatus,
    activeSubtitles,
    subtitleLanguage,
    showOriginalSubtitles,
    subtitleTextSize,
    clearCallNotice,
    setCallScreenVisible,
    minimizeCall,
    endCall,
    toggleMute,
    toggleVideo,
    flipCamera,
    toggleSpeaker,
    selectAudioRoute,
    toggleSubtitles,
    escalateToGroup,
    removeParticipant,
  } = useMobileCall();

  const [showAddModal, setShowAddModal] = useState(false);
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [friendSearch, setFriendSearch] = useState('');
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);

  const visible = Boolean(activeCall) && !isMinimized;

  useEffect(() => {
    setCallScreenVisible(visible);
    if (Platform.OS === 'android' && NativeModules?.CallAudioBridge?.setKeepScreenOn) {
      void NativeModules.CallAudioBridge.setKeepScreenOn(visible).catch(() => {});
    }
    return () => {
      setCallScreenVisible(false);
      if (Platform.OS === 'android' && NativeModules?.CallAudioBridge?.setKeepScreenOn) {
        void NativeModules.CallAudioBridge.setKeepScreenOn(false).catch(() => {});
      }
    };
  }, [visible, setCallScreenVisible]);

  useEffect(() => {
    if (!visible) {
      setShowAddModal(false);
      setLocalNotice(null);
    }
  }, [visible]);

  if (!visible || !activeCall) {
    return null;
  }

  const openAddPersonModal = async () => {
    setShowAddModal(true);
    setFriendsLoading(true);
    try {
      const res = await apiClient.getFriends();
      if (res.success && res.data?.friends) {
        setFriends(res.data.friends);
      }
    } catch {
      setLocalNotice('Unable to load friends list');
    } finally {
      setFriendsLoading(false);
    }
  };

  const handleInviteFriend = async (friendUserId: string) => {
    setInvitingId(friendUserId);
    try {
      await escalateToGroup([friendUserId]);
      setShowAddModal(false);
    } catch (err: any) {
      setLocalNotice(err?.message || 'Could not add person to call');
    } finally {
      setInvitingId(null);
    }
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const callMode = activeCall.callMode || CallMode.P2P;
  const displayName =
    activeCall.displayName || (callMode === CallMode.SFU_GROUP ? 'Group Call' : 'Zookd Call');
  const resolvedAvatar = resolveAvatar(activeCall.avatarUrl);
  const isConnected = activeCall.status === 'CONNECTED' || activeCall.status === 'RECONNECTING';
  const callStateLabel =
    networkStatus === 'reconnecting' || activeCall.status === 'RECONNECTING'
      ? 'Reconnecting...'
      : activeCall.status === 'CONNECTED'
        ? 'Connected'
        : activeCall.status === 'RINGING'
          ? 'Ringing...'
          : activeCall.status === 'CONNECTING'
            ? 'Connecting...'
            : 'Calling...';

  const activeUserIds = new Set(sfuParticipants.map((p) => p.userId));
  if (activeCall.recipientId) activeUserIds.add(activeCall.recipientId);

  const filteredFriends = friends.filter((f) => {
    const fId = f.friend?.id || f.friendId;
    if (activeUserIds.has(fId)) return false;
    const label = (f.friend?.profile?.displayName || f.friend?.profile?.username || '').toLowerCase();
    return label.includes(friendSearch.trim().toLowerCase());
  });

  const activeNotice = localNotice || callNotice;
  const hasRemoteVideo =
    Object.keys(sfuVideoTracks).length > 0 ||
    Object.values(remoteVideoStreams).some((s) => s.getVideoTracks().length > 0);
  const isVideoExperience =
    activeCall.callType === CallType.VIDEO ||
    isVideoEnabled ||
    hasRemoteVideo ||
    Boolean(localSfuVideoTrack);
  const peerUserId = activeCall.recipientId || '';
  const peerRemoteStream = peerUserId ? remoteVideoStreams[peerUserId] : undefined;

  // High-contrast call control tokens across Dark mode, Light mode, and dark Video stage
  const accent = palette.primaryColor.primary;
  const ctrl = isVideoExperience
    ? {
        canvasBg: '#0b141a',
        pillBg: 'rgba(32, 44, 51, 0.90)',
        pillBorder: 'rgba(255, 255, 255, 0.18)',
        btnBg: 'rgba(32, 44, 51, 0.92)',
        btnBorder: 'rgba(255, 255, 255, 0.18)',
        btnActiveBg: accent,
        btnActiveBorder: accent,
        icon: '#ffffff',
        iconActive: '#ffffff',
        label: '#e9edef',
        labelActive: '#ffffff',
        pillText: '#e9edef',
      }
    : palette.isDark
      ? {
          canvasBg: palette.bgPanel,
          pillBg: '#202c33',
          pillBorder: 'rgba(255, 255, 255, 0.14)',
          btnBg: '#202c33',
          btnBorder: 'rgba(255, 255, 255, 0.14)',
          btnActiveBg: accent,
          btnActiveBorder: accent,
          icon: '#e9edef',
          iconActive: '#ffffff',
          label: '#aebac1',
          labelActive: '#ffffff',
          pillText: '#e9edef',
        }
      : {
          canvasBg: '#f4f6f8',
          pillBg: '#ffffff',
          pillBorder: 'rgba(17, 27, 33, 0.12)',
          btnBg: '#ffffff',
          btnBorder: 'rgba(17, 27, 33, 0.12)',
          btnActiveBg: accent,
          btnActiveBorder: accent,
          icon: '#111b21',
          iconActive: '#ffffff',
          label: '#54656f',
          labelActive: '#ffffff',
          pillText: '#111b21',
        };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={() => {
        if (showAddModal) {
          setShowAddModal(false);
        } else {
          minimizeCall();
        }
      }}
    >
      <CallUiErrorBoundary
        callerName={displayName}
        onEndCall={endCall}
        onMinimize={minimizeCall}
      >
        <View
          style={[
            styles.container,
            { backgroundColor: ctrl.canvasBg },
            isVideoExperience && { paddingHorizontal: 10 },
            {
              paddingTop: Math.max(insets.top + 12, 48),
              paddingBottom: Math.max(insets.bottom + 20, 40),
            },
          ]}
        >
          <View style={[styles.headerBar, { zIndex: 10 }]}>
            <TouchableOpacity
              onPress={minimizeCall}
              style={[
                styles.minimizeBtn,
                { backgroundColor: ctrl.pillBg, borderColor: ctrl.pillBorder },
              ]}
              accessibilityLabel="Minimize call"
            >
              <ChevronDown color={ctrl.pillText} size={20} />
              <Text style={[styles.minimizeText, { color: ctrl.pillText }]}>
                Minimize
              </Text>
            </TouchableOpacity>

            <View
              style={[
                styles.modePill,
                { backgroundColor: ctrl.pillBg, borderColor: ctrl.pillBorder },
              ]}
            >
              <ShieldCheck
                color={keyState === 'failed' ? '#f59e0b' : accent}
                size={14}
              />
              <Text style={[styles.modePillText, { color: ctrl.pillText }]}>
                {callMode === CallMode.SFU_GROUP
                  ? isVideoExperience
                    ? 'SFU Video'
                    : 'SFU E2EE'
                  : isVideoExperience
                    ? keyState === 'ready'
                      ? 'E2EE Video'
                      : 'Video'
                    : keyState === 'ready'
                      ? 'E2EE Verified'
                      : keyState === 'exchanging'
                        ? 'Securing...'
                        : 'SRTP Active'}
              </Text>
            </View>

            {isRelayActive ? (
              <View
                style={[
                  styles.modePill,
                  {
                    backgroundColor: ctrl.pillBg,
                    borderColor: accent,
                  },
                ]}
              >
                <Text style={[styles.modePillText, { color: ctrl.pillText }]}>
                  E2EE Relay
                </Text>
              </View>
            ) : callQuality ? (
              <View
                style={[
                  styles.modePill,
                  {
                    backgroundColor: ctrl.pillBg,
                    borderColor:
                      callQuality.quality === 'GOOD'
                        ? '#22c55e'
                        : callQuality.quality === 'DEGRADED'
                          ? '#f59e0b'
                          : '#ef4444',
                  },
                ]}
              >
                <Text style={[styles.modePillText, { color: ctrl.pillText }]}>
                  {callQuality.quality === 'GOOD'
                    ? `Good • ${callQuality.rttMs}ms`
                    : callQuality.quality === 'DEGRADED'
                      ? `Fair • ${callQuality.rttMs}ms`
                      : `Poor • ${callQuality.packetLossPct}%`}
                </Text>
              </View>
            ) : (
              <View style={{ width: 84 }} />
            )}
          </View>

          {activeNotice && (
            <View style={styles.noticeBanner}>
              <Text style={styles.noticeText} numberOfLines={2}>
                {activeNotice}
              </Text>
              <TouchableOpacity
                onPress={() => {
                  setLocalNotice(null);
                  clearCallNotice();
                }}
              >
                <X color={palette.textSecondary} size={16} />
              </TouchableOpacity>
            </View>
          )}

          {isVideoExperience ? (
            <View style={styles.videoStage}>
              {callMode === CallMode.P2P ? (
                <View style={styles.p2pVideoWrap}>
                  {isConnected && !isRelayActive && peerRemoteStream && peerRemoteStream.getVideoTracks().length > 0 ? (
                    <MobileVideoSurface
                      stream={peerRemoteStream}
                      zOrder={0}
                      style={StyleSheet.absoluteFillObject}
                    />
                  ) : peerUserId && relayVideoFrames[peerUserId] ? (
                    <DoubleBufferedRelayImage uri={relayVideoFrames[peerUserId]} />
                  ) : (
                    <View style={styles.videoPlaceholder}>
                      <View style={styles.avatarContainer}>
                        {resolvedAvatar ? (
                          <Image source={{ uri: resolvedAvatar }} style={styles.avatarImage} />
                        ) : (
                          <Text style={styles.avatarText}>{displayName[0]?.toUpperCase() || 'U'}</Text>
                        )}
                      </View>
                      <Text style={[styles.callingText, { color: '#e9edef' }]}>{displayName}</Text>
                      <Text style={styles.statusText}>
                        {isConnected ? `${callStateLabel} • ${formatDuration(callDuration)}` : callStateLabel}
                      </Text>
                      <Text style={[styles.subText, { color: '#8696a0' }]}>
                        {remoteMediaState[peerUserId]?.isVideoEnabled === false
                          ? 'Camera is off'
                          : peerMuted
                            ? 'Peer microphone muted'
                            : 'Connecting video stream...'}
                      </Text>
                    </View>
                  )}

                  <View style={styles.videoTopBadge}>
                    <Text style={styles.videoBadgeText} numberOfLines={1}>
                      {displayName} • {isConnected ? formatDuration(callDuration) : callStateLabel}
                    </Text>
                  </View>

                  {isVideoEnabled && (localVideoStream || localSfuVideoTrack) ? (
                    <View style={styles.localPipBox}>
                      <MobileVideoSurface
                        stream={localVideoStream}
                        lkTrack={localSfuVideoTrack}
                        mirror={isCameraFront}
                        zOrder={1}
                        style={{ width: '100%', height: '100%' }}
                      />
                    </View>
                  ) : null}
                </View>
              ) : (
                <ScrollView
                  style={{ flex: 1, width: '100%' }}
                  contentContainerStyle={styles.videoGrid}
                >
                  {(sfuParticipants.length > 0
                    ? sfuParticipants
                    : [
                        {
                          userId: 'local',
                          name: 'You',
                          isMuted: muted,
                          isSpeaking: false,
                          isVideoEnabled,
                        },
                      ]
                  ).map((p) => {
                    const isLocalTile =
                      p.userId === 'local' ||
                      (activeCall.callerId === p.userId && activeCall.direction === 'outgoing') ||
                      p.name === 'You';
                    const lkTrack = isLocalTile ? localSfuVideoTrack : sfuVideoTracks[p.userId];
                    const meshStream = isLocalTile ? localVideoStream : remoteVideoStreams[p.userId];
                    const hasVideo = Boolean(
                      lkTrack || (meshStream && meshStream.getVideoTracks().length > 0)
                    );
                    const canRemove =
                      activeCall.direction === 'outgoing' &&
                      p.userId !== activeCall.callerId &&
                      !isLocalTile;

                    return (
                      <View
                        key={p.userId}
                        style={[styles.videoTile, p.isSpeaking && styles.videoTileSpeaking]}
                      >
                        {hasVideo ? (
                          <MobileVideoSurface
                            stream={meshStream}
                            lkTrack={lkTrack}
                            mirror={isLocalTile && isCameraFront}
                            zOrder={0}
                            style={StyleSheet.absoluteFillObject}
                          />
                        ) : (
                          <View style={styles.videoTileAvatar}>
                            <View style={styles.tileInitialCircle}>
                              <Text style={styles.tileInitialText}>
                                {p.name[0]?.toUpperCase() || 'U'}
                              </Text>
                            </View>
                          </View>
                        )}

                        <View style={styles.videoTileFooter}>
                          <Text style={styles.videoTileName} numberOfLines={1}>
                            {p.name}
                            {p.isMuted ? ' (Muted)' : ''}
                          </Text>
                          {canRemove && (
                            <TouchableOpacity
                              onPress={() =>
                                void removeParticipant(p.userId).catch((err: any) =>
                                  setLocalNotice(err?.message || 'Unable to remove participant')
                                )
                              }
                              accessibilityLabel={`Remove ${p.name}`}
                            >
                              <X color="#ef4444" size={14} />
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </ScrollView>
              )}
            </View>
          ) : (
            <View style={styles.topInfo}>
              <View style={styles.avatarContainer}>
                {callMode === CallMode.SFU_GROUP ? (
                  <Users color="#ffffff" size={42} />
                ) : resolvedAvatar ? (
                  <Image source={{ uri: resolvedAvatar }} style={styles.avatarImage} />
                ) : (
                  <Text style={styles.avatarText}>{displayName[0]?.toUpperCase() || 'U'}</Text>
                )}
              </View>

              <Text style={styles.callingText}>
                {callMode === CallMode.SFU_GROUP && sfuParticipants.length > 0
                  ? `${displayName} (${sfuParticipants.length})`
                  : displayName}
              </Text>
              <Text style={styles.statusText}>
                {isConnected ? `${callStateLabel} • ${formatDuration(callDuration)}` : callStateLabel}
              </Text>
              <Text style={styles.subText}>
                {peerMuted
                  ? 'Peer microphone muted'
                  : callMode === CallMode.SFU_GROUP
                    ? 'LiveKit SFU encrypted group audio'
                    : 'Zookd Messenger WebRTC audio'}
              </Text>

              {callMode === CallMode.SFU_GROUP && sfuParticipants.length > 0 && (
                <View style={styles.participantsWrap}>
                  {sfuParticipants.map((p) => {
                    const canRemove =
                      activeCall.direction === 'outgoing' &&
                      p.userId !== activeCall.callerId &&
                      p.name !== 'You';
                    return (
                      <View
                        key={p.userId}
                        style={[styles.participantChip, p.isSpeaking && styles.participantChipSpeaking]}
                      >
                        <Text style={styles.participantChipText} numberOfLines={1}>
                          {p.name}
                          {p.isMuted ? ' (Muted)' : ''}
                        </Text>
                        {canRemove && (
                          <TouchableOpacity
                            onPress={() =>
                              void removeParticipant(p.userId).catch((err: any) =>
                                setLocalNotice(err?.message || 'Unable to remove participant')
                              )
                            }
                            style={{ marginLeft: 6 }}
                            accessibilityLabel={`Remove ${p.name}`}
                          >
                            <X color="#ef4444" size={14} />
                          </TouchableOpacity>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {subtitlesEnabled && (
            <View style={styles.subtitleOverlayWrap} pointerEvents="none">
              {activeSubtitles.length > 0 ? (
                activeSubtitles.map((sub) => (
                  <View key={sub.id} style={styles.subtitleBubble}>
                    <Text
                      style={[
                        styles.subtitleTranslatedText,
                        {
                          fontSize:
                            subtitleTextSize === 'LARGE'
                              ? 16
                              : subtitleTextSize === 'SMALL'
                                ? 12
                                : 14,
                        },
                      ]}
                    >
                      <Text style={{ color: accent, fontWeight: '700' }}>
                        {sub.speakerName}:{' '}
                      </Text>
                      {sub.translatedText}
                    </Text>
                    {showOriginalSubtitles &&
                      sub.originalText &&
                      sub.originalText.toLowerCase() !== sub.translatedText.toLowerCase() && (
                        <Text style={styles.subtitleOriginalText}>{sub.originalText}</Text>
                      )}
                  </View>
                ))
              ) : (
                <View style={styles.subtitleStatusPill}>
                  <Text style={styles.subtitleStatusText}>
                    {subtitleStatus ||
                      `Live captions (${(subtitleLanguage || 'en').toUpperCase()})`}
                  </Text>
                </View>
              )}
            </View>
          )}

          <View style={[styles.actions, { flexWrap: 'wrap', gap: 10 }]}>
            <TouchableOpacity
              style={[
                styles.actionBtn,
                { backgroundColor: muted ? ctrl.btnActiveBg : ctrl.btnBg, borderColor: muted ? ctrl.btnActiveBorder : ctrl.btnBorder },
              ]}
              onPress={() => void toggleMute()}
            >
              {muted ? (
                <MicOff color={ctrl.iconActive} size={22} />
              ) : (
                <Mic color={ctrl.icon} size={22} />
              )}
              <Text style={[styles.actionLabel, { color: muted ? ctrl.labelActive : ctrl.label }]}>
                {muted ? 'Unmute' : 'Mute'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.actionBtn,
                {
                  backgroundColor: isVideoEnabled ? ctrl.btnActiveBg : ctrl.btnBg,
                  borderColor: isVideoEnabled ? ctrl.btnActiveBorder : ctrl.btnBorder,
                },
              ]}
              onPress={() => void toggleVideo()}
            >
              {isVideoEnabled ? (
                <Video color={ctrl.iconActive} size={22} />
              ) : (
                <VideoOff color={ctrl.icon} size={22} />
              )}
              <Text
                style={[
                  styles.actionLabel,
                  { color: isVideoEnabled ? ctrl.labelActive : ctrl.label },
                ]}
              >
                {isVideoEnabled ? 'Cam On' : 'Video'}
              </Text>
            </TouchableOpacity>

            {isVideoEnabled && (
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: ctrl.btnBg, borderColor: ctrl.btnBorder }]}
                onPress={() => void flipCamera()}
              >
                <RefreshCw color={ctrl.icon} size={21} />
                <Text style={[styles.actionLabel, { color: ctrl.label }]}>Flip</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[
                styles.actionBtn,
                {
                  backgroundColor:
                    speaker || audioRoute !== 'EARPIECE' ? ctrl.btnActiveBg : ctrl.btnBg,
                  borderColor:
                    speaker || audioRoute !== 'EARPIECE' ? ctrl.btnActiveBorder : ctrl.btnBorder,
                },
              ]}
              onPress={() => {
                if (availableAudioRoutes.length > 2) {
                  const idx = availableAudioRoutes.indexOf(audioRoute);
                  const next = availableAudioRoutes[(idx + 1) % availableAudioRoutes.length];
                  void selectAudioRoute(next);
                } else {
                  void toggleSpeaker();
                }
              }}
            >
              <Volume2
                color={speaker || audioRoute !== 'EARPIECE' ? ctrl.iconActive : ctrl.icon}
                size={22}
              />
              <Text
                style={[
                  styles.actionLabel,
                  { color: speaker || audioRoute !== 'EARPIECE' ? ctrl.labelActive : ctrl.label },
                ]}
              >
                {audioRoute === 'BLUETOOTH'
                  ? 'Bluetooth'
                  : audioRoute === 'WIRED_HEADSET'
                    ? 'Headset'
                    : speaker || audioRoute === 'SPEAKER'
                      ? 'Speaker'
                      : 'Earpiece'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.actionBtn,
                {
                  backgroundColor: subtitlesEnabled ? ctrl.btnActiveBg : ctrl.btnBg,
                  borderColor: subtitlesEnabled ? ctrl.btnActiveBorder : ctrl.btnBorder,
                },
              ]}
              onPress={toggleSubtitles}
            >
              <Subtitles
                color={subtitlesEnabled ? ctrl.iconActive : ctrl.icon}
                size={22}
              />
              <Text
                style={[
                  styles.actionLabel,
                  { color: subtitlesEnabled ? ctrl.labelActive : ctrl.label },
                ]}
              >
                {subtitlesEnabled ? 'CC On' : 'Captions'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: ctrl.btnBg, borderColor: ctrl.btnBorder }]}
              onPress={openAddPersonModal}
            >
              <UserPlus color={ctrl.icon} size={22} />
              <Text style={[styles.actionLabel, { color: ctrl.label }]}>Add</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.endBtn} onPress={endCall}>
              <PhoneOff color="#ffffff" size={22} />
              <Text style={styles.endLabel}>End</Text>
            </TouchableOpacity>
          </View>

          {showAddModal && (
            <Pressable style={styles.modalOverlay} onPress={() => setShowAddModal(false)}>
              <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Add Person to Call</Text>
                  <TouchableOpacity onPress={() => setShowAddModal(false)}>
                    <X color={palette.textSecondary} size={22} />
                  </TouchableOpacity>
                </View>

                <TextInput
                  style={styles.searchInput}
                  placeholder="Search friends..."
                  placeholderTextColor={palette.textSecondary}
                  value={friendSearch}
                  onChangeText={setFriendSearch}
                />

                {friendsLoading ? (
                  <ActivityIndicator color={palette.primaryColor.primary} style={{ marginVertical: 24 }} />
                ) : (
                  <FlatList
                    data={filteredFriends}
                    keyExtractor={(item) => item.id}
                    style={{ maxHeight: 320 }}
                    ListEmptyComponent={
                      <Text style={styles.emptyText}>No available friends to add.</Text>
                    }
                    renderItem={({ item }) => {
                      const fUser = item.friend;
                      const fId = fUser?.id || item.friendId;
                      const fName = fUser?.profile?.displayName || fUser?.profile?.username || 'Friend';
                      const isInviting = invitingId === fId;
                      return (
                        <View style={styles.friendRow}>
                          <View style={styles.friendAvatar}>
                            <Text style={styles.friendAvatarText}>{fName[0]?.toUpperCase() || 'F'}</Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.friendName}>{fName}</Text>
                            {fUser?.profile?.username && (
                              <Text style={styles.friendSub}>@{fUser.profile.username}</Text>
                            )}
                          </View>
                          <TouchableOpacity
                            style={styles.inviteBtn}
                            disabled={isInviting}
                            onPress={() => handleInviteFriend(fId)}
                          >
                            <Text style={styles.inviteBtnText}>
                              {isInviting ? 'Inviting...' : 'Invite'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      );
                    }}
                  />
                )}
              </Pressable>
            </Pressable>
          )}
        </View>
      </CallUiErrorBoundary>
    </Modal>
  );
};

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: palette.bgPanel,
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 20,
    },
    headerBar: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    minimizeBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: palette.bgHeader,
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    minimizeText: {
      color: palette.textPrimary,
      fontSize: 12,
      fontWeight: '600',
    },
    noticeBanner: {
      position: 'absolute',
      top: 96,
      left: 16,
      right: 16,
      backgroundColor: palette.bgHeader,
      borderColor: palette.primaryColor.primary,
      borderWidth: 1,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      zIndex: 20,
    },
    noticeText: {
      color: palette.textPrimary,
      fontSize: 12,
      flex: 1,
    },
    topInfo: {
      alignItems: 'center',
      width: '100%',
    },
    videoStage: {
      flex: 1,
      width: '100%',
      marginVertical: 12,
      borderRadius: 20,
      overflow: 'hidden',
      backgroundColor: '#111b21',
    },
    p2pVideoWrap: {
      flex: 1,
      width: '100%',
      position: 'relative',
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: '#182229',
    },
    videoPlaceholder: {
      alignItems: 'center',
      justifyContent: 'center',
      padding: 20,
    },
    videoTopBadge: {
      position: 'absolute',
      top: 12,
      left: 12,
      backgroundColor: 'rgba(0,0,0,0.6)',
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      maxWidth: '65%',
    },
    videoBadgeText: {
      color: '#ffffff',
      fontSize: 12,
      fontWeight: '600',
    },
    localPipBox: {
      position: 'absolute',
      right: 12,
      bottom: 12,
      width: 104,
      height: 150,
      borderRadius: 14,
      overflow: 'hidden',
      backgroundColor: '#202c33',
      borderWidth: 1.5,
      borderColor: 'rgba(255,255,255,0.28)',
    },
    videoGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      padding: 8,
      justifyContent: 'center',
    },
    videoTile: {
      width: '48%',
      aspectRatio: 0.78,
      borderRadius: 16,
      overflow: 'hidden',
      backgroundColor: '#182229',
      borderWidth: 2,
      borderColor: 'transparent',
      position: 'relative',
    },
    videoTileSpeaking: {
      borderColor: '#00a884',
    },
    videoTileAvatar: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    tileInitialCircle: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: '#00a884',
      justifyContent: 'center',
      alignItems: 'center',
    },
    tileInitialText: {
      color: '#ffffff',
      fontSize: 26,
      fontWeight: '700',
    },
    videoTileFooter: {
      position: 'absolute',
      bottom: 8,
      left: 8,
      right: 8,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: 'rgba(0,0,0,0.62)',
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 4,
      gap: 6,
    },
    videoTileName: {
      color: '#ffffff',
      fontSize: 11,
      fontWeight: '600',
      flex: 1,
    },
    modePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: palette.bgHeader,
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    modePillText: {
      color: palette.textSecondary,
      fontSize: 12,
      fontWeight: '600',
    },
    avatarContainer: {
      width: 112,
      height: 112,
      borderRadius: 56,
      backgroundColor: palette.primaryColor.primary,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 20,
      overflow: 'hidden',
    },
    avatarImage: {
      width: 112,
      height: 112,
      borderRadius: 56,
    },
    avatarText: {
      color: '#ffffff',
      fontSize: 44,
      fontWeight: '700',
    },
    callingText: {
      color: palette.textPrimary,
      fontSize: 22,
      fontWeight: '600',
      marginBottom: 8,
      textAlign: 'center',
    },
    statusText: {
      color: palette.primaryColor.primary,
      fontSize: 15,
      fontWeight: '500',
    },
    subText: {
      color: palette.textSecondary,
      fontSize: 12,
      marginTop: 6,
    },
    participantsWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'center',
      gap: 8,
      marginTop: 20,
      paddingHorizontal: 10,
    },
    participantChip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: palette.bgHeader,
      borderWidth: 1,
      borderColor: palette.border,
    },
    participantChipSpeaking: {
      borderColor: palette.primaryColor.primary,
      backgroundColor: palette.bgActive,
    },
    participantChipText: {
      color: palette.textPrimary,
      fontSize: 12,
      fontWeight: '500',
    },
    actions: {
      flexDirection: 'row',
      gap: 16,
      alignItems: 'center',
      justifyContent: 'center',
      width: '100%',
    },
    actionBtn: {
      width: 68,
      height: 68,
      borderRadius: 34,
      backgroundColor: palette.bgHeader,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 0.5,
      borderColor: palette.border,
      gap: 2,
    },
    actionBtnActive: {
      backgroundColor: palette.bgActive,
      borderColor: palette.primaryColor.primary,
    },
    actionLabel: {
      color: palette.textSecondary,
      fontSize: 10,
      fontWeight: '500',
    },
    endBtn: {
      width: 68,
      height: 68,
      borderRadius: 34,
      backgroundColor: '#ef4444',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 2,
    },
    endLabel: {
      color: '#ffffff',
      fontSize: 10,
      fontWeight: '600',
    },
    subtitleOverlayWrap: {
      marginHorizontal: 14,
      marginBottom: 10,
      gap: 6,
      alignItems: 'center',
      zIndex: 18,
    },
    subtitleBubble: {
      width: '100%',
      backgroundColor: 'rgba(11, 20, 26, 0.86)',
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderWidth: 0.5,
      borderColor: 'rgba(255,255,255,0.14)',
    },
    subtitleTranslatedText: {
      color: '#ffffff',
      fontWeight: '600',
      textAlign: 'center',
      lineHeight: 20,
    },
    subtitleOriginalText: {
      color: 'rgba(255,255,255,0.72)',
      fontSize: 11,
      fontStyle: 'italic',
      textAlign: 'center',
      marginTop: 2,
    },
    subtitleStatusPill: {
      backgroundColor: 'rgba(11, 20, 26, 0.78)',
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderWidth: 0.5,
      borderColor: 'rgba(255,255,255,0.14)',
    },
    subtitleStatusText: {
      color: 'rgba(255,255,255,0.85)',
      fontSize: 11,
      fontWeight: '500',
    },
    modalOverlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: 'rgba(0,0,0,0.68)',
      justifyContent: 'flex-end',
      zIndex: 50,
    },
    modalCard: {
      backgroundColor: palette.bgHeader,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      padding: 20,
      borderTopWidth: 1,
      borderColor: palette.border,
    },
    modalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: 14,
    },
    modalTitle: {
      color: palette.textPrimary,
      fontSize: 18,
      fontWeight: '600',
    },
    searchInput: {
      backgroundColor: palette.bgPanel,
      color: palette.textPrimary,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      marginBottom: 12,
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    emptyText: {
      color: palette.textSecondary,
      textAlign: 'center',
      paddingVertical: 24,
    },
    friendRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 10,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    friendAvatar: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: '#00a884',
      justifyContent: 'center',
      alignItems: 'center',
    },
    friendAvatarText: {
      color: '#ffffff',
      fontSize: 16,
      fontWeight: '700',
    },
    friendName: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: '500',
    },
    friendSub: {
      color: palette.textSecondary,
      fontSize: 12,
    },
    inviteBtn: {
      backgroundColor: palette.primaryColor.primary,
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 999,
    },
    inviteBtnText: {
      color: '#ffffff',
      fontSize: 12,
      fontWeight: '600',
    },
  });

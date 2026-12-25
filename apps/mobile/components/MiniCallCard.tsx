import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, NativeModules, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Mic, MicOff, PhoneOff, Maximize2, Video } from 'lucide-react-native';
import { CallMode, CallType } from '@messenger/shared';
import { useMobileCall } from '../lib/call-manager';
import { useMobileTheme } from '../lib/theme';
import { RESOLVED_API_URL } from '../lib/app-services';

function formatTimer(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

function resolveAvatar(avatarUrl?: string | null): string | null {
  if (!avatarUrl) return null;
  if (/^https?:\/\//i.test(avatarUrl) || avatarUrl.startsWith('data:')) return avatarUrl;
  const base = RESOLVED_API_URL.replace(/\/api\/v1\/?$/, '');
  return `${base}${avatarUrl.startsWith('/') ? '' : '/'}${avatarUrl}`;
}

const getMiniRtcView = () => {
  if (Platform.OS === 'web') return null;
  if (!NativeModules?.LKRNWebRTCModule && !NativeModules?.WebRTCModule) return null;
  try {
    return require('@livekit/react-native-webrtc').RTCView;
  } catch {
    return null;
  }
};

export const MiniCallCard: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { palette } = useMobileTheme();
  const {
    activeCall,
    isMinimized,
    muted,
    callDuration,
    networkStatus,
    callQuality,
    remoteVideoStreams,
    localVideoStream,
    restoreCall,
    toggleMute,
    endCall,
  } = useMobileCall();

  if (!activeCall || !isMinimized) {
    return null;
  }

  const avatarUri = resolveAvatar(activeCall.avatarUrl);
  const isVideo = activeCall.callType === CallType.VIDEO;
  const peerVideoStream =
    Object.values(remoteVideoStreams).find((s) => s.getVideoTracks().length > 0) ||
    localVideoStream;
  const MiniRtcView = peerVideoStream ? getMiniRtcView() : null;
  const streamUrl =
    peerVideoStream && typeof (peerVideoStream as any).toURL === 'function'
      ? (peerVideoStream as any).toURL()
      : undefined;

  const qualityTag = callQuality
    ? callQuality.quality === 'GOOD'
      ? ' • Good'
      : callQuality.quality === 'DEGRADED'
        ? ' • Fair'
        : ' • Poor'
    : '';
  const statusText =
    networkStatus === 'reconnecting' || activeCall.status === 'RECONNECTING'
      ? 'Reconnecting...'
      : activeCall.status === 'CONNECTED'
        ? `${isVideo ? 'Video' : 'Connected'} • ${formatTimer(callDuration)}${qualityTag}`
        : activeCall.status === 'RINGING'
          ? 'Ringing...'
          : activeCall.status === 'CONNECTING'
            ? 'Connecting...'
            : 'Calling...';

  return (
    <TouchableOpacity
      activeOpacity={0.92}
      onPress={restoreCall}
      style={[
        styles.card,
        {
          top: Math.max(insets.top + 8, 44),
          backgroundColor: palette.bgHeader,
          borderColor: palette.primaryColor.primary,
        },
      ]}
    >
      <View style={styles.leftRow}>
        {isVideo && MiniRtcView && streamUrl ? (
          <View style={styles.miniVideoThumb}>
            <MiniRtcView
              key={streamUrl}
              streamURL={streamUrl}
              objectFit="cover"
              zOrder={1}
              style={{ width: 42, height: 54 }}
            />
          </View>
        ) : (
          <View style={[styles.avatarWrap, { backgroundColor: palette.primaryColor.primary }]}>
            {isVideo ? (
              <Video color="#ffffff" size={18} />
            ) : avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
            ) : (
              <Text style={styles.avatarInitial}>
                {activeCall.displayName[0]?.toUpperCase() || 'Z'}
              </Text>
            )}
            <View
              style={[
                styles.liveDot,
                {
                  backgroundColor:
                    activeCall.status === 'RECONNECTING' ? '#f59e0b' : '#22c55e',
                },
              ]}
            />
          </View>
        )}

        <View style={styles.meta}>
          <Text style={[styles.name, { color: palette.textPrimary }]} numberOfLines={1}>
            {activeCall.callMode === CallMode.SFU_GROUP
              ? `${activeCall.displayName} (Group)`
              : activeCall.displayName}
          </Text>
          <Text style={[styles.status, { color: palette.primaryColor.primary }]} numberOfLines={1}>
            {statusText}
          </Text>
        </View>
      </View>

      <View style={styles.controls}>
        <TouchableOpacity
          onPress={(e) => {
            e.stopPropagation();
            void toggleMute();
          }}
          style={[
            styles.iconBtn,
            {
              backgroundColor: muted ? palette.bgActive : palette.bgPanel,
              borderColor: muted ? palette.primaryColor.primary : palette.border,
            },
          ]}
        >
          {muted ? (
            <MicOff color={palette.primaryColor.primary} size={17} />
          ) : (
            <Mic color={palette.textPrimary} size={17} />
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={restoreCall}
          style={[
            styles.iconBtn,
            { backgroundColor: palette.bgPanel, borderColor: palette.border },
          ]}
        >
          <Maximize2 color={palette.textPrimary} size={16} />
        </TouchableOpacity>

        <TouchableOpacity
          onPress={(e) => {
            e.stopPropagation();
            endCall();
          }}
          style={[styles.iconBtn, { backgroundColor: '#ef4444', borderColor: '#ef4444' }]}
        >
          <PhoneOff color="#ffffff" size={16} />
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: 12,
    right: 12,
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    zIndex: 980,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 10,
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
  },
  avatarWrap: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  miniVideoThumb: {
    width: 42,
    height: 54,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: '#0b141a',
    borderWidth: 1,
    borderColor: '#00a884',
  },
  avatarImg: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  avatarInitial: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '700',
  },
  liveDot: {
    position: 'absolute',
    right: -1,
    bottom: -1,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: '#111b21',
  },
  meta: {
    flex: 1,
  },
  name: {
    fontSize: 14,
    fontWeight: '600',
  },
  status: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 0.8,
  },
});

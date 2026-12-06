import React, { useState, useEffect, useMemo, useRef } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { PhoneOff, Mic, MicOff, Volume2 } from 'lucide-react-native';
import { apiClient, socketManager } from '../../lib/app-services';
import { CallStatus, SOCKET_EVENTS, ThemePalette } from '@messenger/shared';
import { useMobileTheme } from '../../lib/theme';

export default function CallScreen() {
  const { id, recipientId, name, isGroup, direction } = useLocalSearchParams<{
    id: string;
    recipientId?: string;
    name?: string;
    isGroup?: string;
    direction?: string;
  }>();
  const [muted, setMuted] = useState(false);
  const [peerMuted, setPeerMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [callStateLabel, setCallStateLabel] = useState(
    direction === 'incoming' ? 'Connecting...' : 'Calling...'
  );
  const [connected, setConnected] = useState(false);
  const router = useRouter();
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const endedRef = useRef(false);
  const connectedRef = useRef(false);

  const markConnected = () => {
    connectedRef.current = true;
    setConnected(true);
    setCallStateLabel('Connected');
  };

  const displayName = name || (isGroup === 'true' ? 'Group Audio Call' : 'Audio Call');

  const cleanupMedia = () => {
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.pause();
      remoteAudioRef.current.srcObject = null;
      remoteAudioRef.current = null;
    }
    pendingIceRef.current = [];
  };

  const exitCallScreen = () => {
    if (endedRef.current) return;
    endedRef.current = true;
    cleanupMedia();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  };

  const createPeerConnection = async (targetUserId: string): Promise<RTCPeerConnection | null> => {
    if (typeof RTCPeerConnection === 'undefined') {
      return null;
    }
    if (pcRef.current) return pcRef.current;

    let iceServers: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];
    try {
      const res = await apiClient.getIceServers();
      if (res.success && res.data?.iceServers) iceServers = res.data.iceServers;
    } catch {}

    const pc = new RTCPeerConnection({ iceServers });
    pcRef.current = pc;

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        localStreamRef.current = stream;
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
      } catch {}
    }

    pc.onicecandidate = (evt) => {
      if (evt.candidate && targetUserId) {
        socketManager.sendIceCandidate(id, targetUserId, evt.candidate.toJSON());
      }
    };

    pc.ontrack = (evt) => {
      const [remoteStream] = evt.streams;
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
      if (pc.connectionState === 'connected') {
        markConnected();
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        setCallStateLabel('Reconnecting...');
      }
    };

    return pc;
  };

  useEffect(() => {
    socketManager.connect().catch(() => {});

    const unRinging = socketManager.on(SOCKET_EVENTS.CALL_RINGING, ({ callId }: any) => {
      if (callId === id && !connectedRef.current) {
        setCallStateLabel('Ringing...');
      }
    });

    const unAccept = socketManager.on(SOCKET_EVENTS.CALL_ACCEPT, async ({ callId, userId: responderId }: any) => {
      if (callId !== id) return;
      setCallStateLabel('Connecting...');
      connectedRef.current = true;
      setConnected(true);
      const targetId = responderId || recipientId;
      if (!targetId) return;
      try {
        const pc = await createPeerConnection(targetId);
        if (pc) {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socketManager.sendCallOffer(id, targetId, offer);
        }
      } catch {}
    });

    const unOffer = socketManager.on(SOCKET_EVENTS.CALL_OFFER, async ({ callId, callerId, payload }: any) => {
      if (callId !== id) return;
      try {
        const pc = await createPeerConnection(callerId || recipientId || '');
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(payload));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socketManager.sendCallAnswer(id, callerId || recipientId || '', answer);
          for (const cand of pendingIceRef.current) {
            await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
          pendingIceRef.current = [];
        }
        markConnected();
      } catch {}
    });

    const unAnswer = socketManager.on(SOCKET_EVENTS.CALL_ANSWER, async ({ callId, payload }: any) => {
      if (callId !== id) return;
      try {
        if (pcRef.current) {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(payload));
          for (const cand of pendingIceRef.current) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
          pendingIceRef.current = [];
        }
        markConnected();
      } catch {}
    });

    const unIce = socketManager.on(SOCKET_EVENTS.CALL_ICE_CANDIDATE, async ({ callId, payload }: any) => {
      if (callId !== id) return;
      try {
        if (pcRef.current && pcRef.current.remoteDescription) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(payload));
        } else {
          pendingIceRef.current.push(payload);
        }
      } catch {}
    });

    const unMute = socketManager.on(SOCKET_EVENTS.CALL_MUTE, ({ callId, isMuted }: any) => {
      if (callId === id) setPeerMuted(Boolean(isMuted));
    });

    const handleRemoteEnd = (payload: any) => {
      if (!payload?.callId || payload.callId === id) {
        exitCallScreen();
      }
    };
    const unReject = socketManager.on(SOCKET_EVENTS.CALL_REJECT, handleRemoteEnd);
    const unCancel = socketManager.on(SOCKET_EVENTS.CALL_CANCEL, handleRemoteEnd);
    const unBusy = socketManager.on(SOCKET_EVENTS.CALL_BUSY, handleRemoteEnd);
    const unEnd = socketManager.on(SOCKET_EVENTS.CALL_END, handleRemoteEnd);

    let missedTimer: ReturnType<typeof setTimeout> | null = null;
    if (direction !== 'incoming' && recipientId) {
      missedTimer = setTimeout(() => {
        if (!connectedRef.current && !endedRef.current) {
          apiClient.updateCallState(id, CallStatus.MISSED).catch(() => {});
          socketManager.cancelCall(id, recipientId);
          exitCallScreen();
        }
      }, 45000);
    }

    return () => {
      if (missedTimer) clearTimeout(missedTimer);
      unRinging();
      unAccept();
      unOffer();
      unAnswer();
      unIce();
      unMute();
      unReject();
      unCancel();
      unBusy();
      unEnd();
      cleanupMedia();
    };
  }, [id, recipientId]);

  useEffect(() => {
    if (!connected) return;
    const timer = setInterval(() => {
      setCallDuration((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [connected]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
    if (recipientId) {
      socketManager.toggleMute(id, recipientId, next);
    }
  };

  const handleEndCall = () => {
    if (recipientId) {
      if (!connected && direction !== 'incoming') {
        socketManager.cancelCall(id, recipientId);
      } else {
        socketManager.endCall(id, recipientId, callDuration);
      }
    }
    exitCallScreen();
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <View style={styles.container}>
      <View style={styles.topInfo}>
        <View style={styles.avatarContainer}>
          <Text style={styles.avatarText}>{displayName[0]?.toUpperCase() || 'U'}</Text>
        </View>
        <Text style={styles.callingText}>{displayName}</Text>
        <Text style={styles.statusText}>
          {connected ? `${callStateLabel} • ${formatDuration(callDuration)}` : callStateLabel}
        </Text>
        <Text style={styles.subText}>
          {peerMuted
            ? 'Peer microphone muted'
            : isGroup === 'true'
            ? 'LiveKit SFU encrypted group audio'
            : 'End-to-end encrypted WebRTC audio'}
        </Text>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.actionBtn, muted && styles.actionBtnActive]}
          onPress={handleToggleMute}
        >
          {muted ? <MicOff color={palette.textPrimary} size={24} /> : <Mic color={palette.textPrimary} size={24} />}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, speaker && styles.actionBtnActive]}
          onPress={() => setSpeaker(!speaker)}
        >
          <Volume2 color={palette.textPrimary} size={24} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.endBtn} onPress={handleEndCall}>
          <PhoneOff color="#ffffff" size={24} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: palette.bgPanel,
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 80,
      paddingHorizontal: 20,
    },
    topInfo: {
      alignItems: 'center',
    },
    avatarContainer: {
      width: 100,
      height: 100,
      borderRadius: 50,
      backgroundColor: '#6b7c85',
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 20,
      borderWidth: 2,
      borderColor: palette.primaryColor.primary,
    },
    avatarText: {
      color: '#ffffff',
      fontSize: 40,
      fontWeight: 'bold',
    },
    callingText: {
      color: palette.textPrimary,
      fontSize: 22,
      fontWeight: '500',
      marginBottom: 8,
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
    actions: {
      flexDirection: 'row',
      gap: 28,
      alignItems: 'center',
    },
    actionBtn: {
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: palette.bgHeader,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    actionBtnActive: {
      backgroundColor: palette.bgActive,
      borderColor: palette.primaryColor.primary,
    },
    endBtn: {
      width: 68,
      height: 68,
      borderRadius: 34,
      backgroundColor: '#ef4444',
      justifyContent: 'center',
      alignItems: 'center',
    },
  });

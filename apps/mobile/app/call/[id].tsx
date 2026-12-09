import '../../lib/webrtc-polyfills';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  NativeModules,
  PermissionsAndroid,
  Modal,
  FlatList,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { PhoneOff, Mic, MicOff, Volume2, UserPlus, Users, ShieldCheck, X } from 'lucide-react-native';
import type { Room } from 'livekit-client';
import { apiClient, socketManager } from '../../lib/app-services';
import { CallMode, CallStatus, Friendship, SOCKET_EVENTS, ThemePalette } from '@messenger/shared';
import { useMobileTheme } from '../../lib/theme';

interface SfuParticipantItem {
  userId: string;
  name: string;
  isMuted: boolean;
  isSpeaking: boolean;
}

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

export default function CallScreen() {
  const { id, recipientId, name, isGroup, direction, e2eeKeySalt } = useLocalSearchParams<{
    id: string;
    recipientId?: string;
    name?: string;
    isGroup?: string;
    direction?: string;
    e2eeKeySalt?: string;
  }>();

  const [muted, setMuted] = useState(false);
  const [peerMuted, setPeerMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [callMode, setCallMode] = useState<CallMode>(
    isGroup === 'true' ? CallMode.SFU_GROUP : CallMode.P2P
  );
  const [callStateLabel, setCallStateLabel] = useState(
    direction === 'incoming' || isGroup === 'true' ? 'Connecting...' : 'Calling...'
  );
  const [callNotice, setCallNotice] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [sfuParticipants, setSfuParticipants] = useState<SfuParticipantItem[]>([]);

  // Add-person modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [friendSearch, setFriendSearch] = useState('');
  const [invitingId, setInvitingId] = useState<string | null>(null);

  const router = useRouter();
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const livekitRoomRef = useRef<Room | null>(null);
  const sfuWebAudioMapRef = useRef<Map<string, HTMLMediaElement>>(new Map());
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const endedRef = useRef(false);
  const connectedRef = useRef(false);
  const audioSessionStartedRef = useRef(false);

  const displayName = name || (callMode === CallMode.SFU_GROUP ? 'Group Audio Call' : 'Audio Call');

  const markConnected = () => {
    connectedRef.current = true;
    setConnected(true);
    setCallStateLabel('Connected');
  };

  const ensureNativeGlobalsAndPermission = async (): Promise<boolean> => {
    if (!hasNativeWebRtc()) {
      setCallNotice(
        'Native WebRTC audio calling is unavailable in Expo Go. Open the Zookd Messenger Android/iOS build (or Web app) for live voice calls.'
      );
      return false;
    }

    const lkNative = getLiveKitNative();
    if (lkNative && typeof RTCPeerConnection === 'undefined') {
      try {
        lkNative.registerGlobals();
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
  };

  const cleanupP2POnly = () => {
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
  };

  const cleanupMedia = () => {
    cleanupP2POnly();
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
    await ensureNativeGlobalsAndPermission();
    if (typeof RTCPeerConnection === 'undefined') {
      setCallNotice('WebRTC is unavailable on this runtime.');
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
        stream.getTracks().forEach((track) => {
          track.enabled = !muted;
          pc.addTrack(track, stream);
        });
      } catch (err: any) {
        setCallNotice(err?.message || 'Unable to capture microphone audio');
      }
    }

    pc.onicecandidate = (evt) => {
      if (evt.candidate && targetUserId) {
        const payload =
          typeof evt.candidate.toJSON === 'function' ? evt.candidate.toJSON() : evt.candidate;
        socketManager.sendIceCandidate(id, targetUserId, payload);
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

  const connectToLiveKitRoom = async (callId: string, saltOverride?: string | null) => {
    if (livekitRoomRef.current) return;
    const ready = await ensureNativeGlobalsAndPermission();
    if (!ready) {
      throw new Error('Native WebRTC is unavailable on this runtime.');
    }

    const tokenRes = await apiClient.getCallToken(callId);
    if (!tokenRes.success || !tokenRes.data) {
      throw new Error(tokenRes.message || 'Unable to obtain group call token');
    }

    const { token, livekitUrl } = tokenRes.data;
    const { Room: LiveKitRoom, RoomEvent, Track } = require('livekit-client') as typeof import('livekit-client');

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
      .on(RoomEvent.TrackSubscribed, (track, _pub, participant) => {
        if (Platform.OS === 'web' && track.kind === Track.Kind.Audio && typeof document !== 'undefined') {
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
        exitCallScreen();
      });

    await room.connect(livekitUrl, token);
    await room.localParticipant.setMicrophoneEnabled(!muted);
    setCallMode(CallMode.SFU_GROUP);
    markConnected();
    syncParticipants();

    // Seamlessly close legacy P2P connection once SFU audio room is active
    cleanupP2POnly();
  };

  useEffect(() => {
    let active = true;
    let missedTimer: ReturnType<typeof setTimeout> | null = null;

    const setup = async () => {
      await ensureNativeGlobalsAndPermission();
      await socketManager.connect().catch(() => {});
      if (!active) return;

      if (isGroup === 'true') {
        try {
          await connectToLiveKitRoom(id, e2eeKeySalt || null);
        } catch (err: any) {
          setCallNotice(err?.message || 'Unable to join group call');
        }
        return;
      }

      // Emit CALL_ACCEPT only after CallScreen listeners are registered below
      if (direction === 'incoming' && recipientId) {
        socketManager.emit(SOCKET_EVENTS.CALL_ACCEPT, {
          callId: id,
          targetUserId: recipientId,
        });
      }
    };

    const unRinging = socketManager.on(SOCKET_EVENTS.CALL_RINGING, ({ callId }: any) => {
      if (callId === id && !connectedRef.current) {
        setCallStateLabel('Ringing...');
      }
    });

    const unAccept = socketManager.on(SOCKET_EVENTS.CALL_ACCEPT, async ({ callId, userId: responderId }: any) => {
      if (callId !== id) return;
      setCallStateLabel('Connecting...');
      const targetId = responderId || recipientId;
      if (!targetId) return;
      try {
        const pc = await createPeerConnection(targetId);
        if (pc) {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socketManager.sendCallOffer(id, targetId, offer);
        }
      } catch (err: any) {
        setCallNotice(err?.message || 'Failed to establish audio offer');
      }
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
      } catch (err: any) {
        setCallNotice(err?.message || 'Failed to answer audio offer');
      }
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

    const unEscalated = socketManager.on(SOCKET_EVENTS.CALL_ESCALATED, async (payload: any) => {
      if (payload?.callId !== id) return;
      try {
        await connectToLiveKitRoom(payload.callId, payload.e2eeKeySalt);
        setCallNotice('Upgraded to encrypted SFU group call');
      } catch (err: any) {
        setCallNotice(err?.message || 'Could not upgrade to group call');
      }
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

    setup();

    if (direction !== 'incoming' && isGroup !== 'true' && recipientId) {
      missedTimer = setTimeout(() => {
        if (!connectedRef.current && !endedRef.current) {
          apiClient.updateCallState(id, CallStatus.MISSED).catch(() => {});
          socketManager.cancelCall(id, recipientId);
          exitCallScreen();
        }
      }, 45000);
    }

    return () => {
      active = false;
      if (missedTimer) clearTimeout(missedTimer);
      unRinging();
      unAccept();
      unOffer();
      unAnswer();
      unIce();
      unEscalated();
      unMute();
      unReject();
      unCancel();
      unBusy();
      unEnd();
      cleanupMedia();
    };
  }, [id, recipientId, isGroup]);

  useEffect(() => {
    if (!connected) return;
    const timer = setInterval(() => {
      setCallDuration((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [connected]);

  const handleToggleMute = async () => {
    const next = !muted;
    setMuted(next);
    if (livekitRoomRef.current) {
      await livekitRoomRef.current.localParticipant.setMicrophoneEnabled(!next).catch(() => {});
    }
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
    }
    if (recipientId && callMode === CallMode.P2P) {
      socketManager.toggleMute(id, recipientId, next);
    }
  };

  const handleToggleSpeaker = async () => {
    const next = !speaker;
    setSpeaker(next);
    const lkNative = getLiveKitNative();
    if (lkNative) {
      try {
        await lkNative.AudioSession.selectAudioOutput(next ? 'speaker' : 'earpiece');
      } catch {}
    }
  };

  const openAddPersonModal = async () => {
    setShowAddModal(true);
    setFriendsLoading(true);
    try {
      const res = await apiClient.getFriends();
      if (res.success && res.data?.friends) {
        setFriends(res.data.friends);
      }
    } catch {
      setCallNotice('Unable to load friends list');
    } finally {
      setFriendsLoading(false);
    }
  };

  const handleInviteFriend = async (friendUserId: string) => {
    setInvitingId(friendUserId);
    try {
      const res = await apiClient.escalateCallToGroup(id, [friendUserId]);
      if (!res.success) {
        throw new Error(res.message || 'Failed to invite friend');
      }
      setCallNotice('Invitation sent. Upgrading to group call...');
      setShowAddModal(false);
    } catch (err: any) {
      setCallNotice(err?.message || 'Could not add person to call');
    } finally {
      setInvitingId(null);
    }
  };

  const handleEndCall = () => {
    if (callMode === CallMode.SFU_GROUP || livekitRoomRef.current) {
      apiClient.updateCallState(id, CallStatus.ENDED, callDuration).catch(() => {});
    } else if (recipientId) {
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

  const activeUserIds = new Set(sfuParticipants.map((p) => p.userId));
  if (recipientId) activeUserIds.add(recipientId);

  const filteredFriends = friends.filter((f) => {
    const fId = f.friend?.id || f.friendId;
    if (activeUserIds.has(fId)) return false;
    const label = (f.friend?.profile?.displayName || f.friend?.profile?.username || '').toLowerCase();
    return label.includes(friendSearch.trim().toLowerCase());
  });

  return (
    <View style={styles.container}>
      {callNotice && (
        <View style={styles.noticeBanner}>
          <Text style={styles.noticeText} numberOfLines={2}>
            {callNotice}
          </Text>
          <TouchableOpacity onPress={() => setCallNotice(null)}>
            <X color={palette.textSecondary} size={16} />
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.topInfo}>
        <View style={styles.modePill}>
          <ShieldCheck color={palette.primaryColor.primary} size={14} />
          <Text style={styles.modePillText}>
            {callMode === CallMode.SFU_GROUP ? 'SFU Group Call' : 'End-to-End Encrypted Audio'}
          </Text>
        </View>

        <View style={styles.avatarContainer}>
          {callMode === CallMode.SFU_GROUP ? (
            <Users color="#ffffff" size={42} />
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
          {connected ? `${callStateLabel} • ${formatDuration(callDuration)}` : callStateLabel}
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
            {sfuParticipants.map((p) => (
              <View
                key={p.userId}
                style={[styles.participantChip, p.isSpeaking && styles.participantChipSpeaking]}
              >
                <Text style={styles.participantChipText} numberOfLines={1}>
                  {p.name}
                  {p.isMuted ? ' (Muted)' : ''}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.actionBtn, muted && styles.actionBtnActive]}
          onPress={handleToggleMute}
        >
          {muted ? (
            <MicOff color={palette.textPrimary} size={24} />
          ) : (
            <Mic color={palette.textPrimary} size={24} />
          )}
          <Text style={styles.actionLabel}>{muted ? 'Unmute' : 'Mute'}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, speaker && styles.actionBtnActive]}
          onPress={handleToggleSpeaker}
        >
          <Volume2 color={palette.textPrimary} size={24} />
          <Text style={styles.actionLabel}>{speaker ? 'Speaker' : 'Earpiece'}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionBtn} onPress={openAddPersonModal}>
          <UserPlus color={palette.textPrimary} size={24} />
          <Text style={styles.actionLabel}>Add</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.endBtn} onPress={handleEndCall}>
          <PhoneOff color="#ffffff" size={24} />
          <Text style={styles.endLabel}>End</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={showAddModal} transparent animationType="slide" onRequestClose={() => setShowAddModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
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
          </View>
        </View>
      </Modal>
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
      paddingVertical: 64,
      paddingHorizontal: 20,
    },
    noticeBanner: {
      position: 'absolute',
      top: 44,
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
      marginTop: 24,
      width: '100%',
    },
    modePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: palette.bgHeader,
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 0.5,
      borderColor: palette.border,
      marginBottom: 24,
    },
    modePillText: {
      color: palette.primaryColor.primary,
      fontSize: 12,
      fontWeight: '600',
    },
    avatarContainer: {
      width: 104,
      height: 104,
      borderRadius: 52,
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
      gap: 18,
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
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.65)',
      justifyContent: 'flex-end',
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

import '../../lib/webrtc-polyfills';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  FlatList,
  TextInput,
  ActivityIndicator,
  BackHandler,
  Image,
} from 'react-native';
import { useLocalSearchParams, useRouter, useNavigation } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  PhoneOff,
  Phone,
  Mic,
  MicOff,
  Volume2,
  UserPlus,
  Users,
  ShieldCheck,
  X,
  ChevronDown,
} from 'lucide-react-native';
import { apiClient, RESOLVED_API_URL } from '../../lib/app-services';
import { CallMode, Friendship, ThemePalette } from '@messenger/shared';
import { useMobileTheme } from '../../lib/theme';
import { useMobileCall } from '../../lib/call-manager';

function resolveAvatar(avatarUrl?: string | null): string | null {
  if (!avatarUrl) return null;
  if (/^https?:\/\//i.test(avatarUrl) || avatarUrl.startsWith('data:')) return avatarUrl;
  const base = RESOLVED_API_URL.replace(/\/api\/v1\/?$/, '');
  return `${base}${avatarUrl.startsWith('/') ? '' : '/'}${avatarUrl}`;
}

export default function CallScreen() {
  const {
    id,
    recipientId,
    name,
    avatarUrl,
    conversationId,
    isGroup,
    direction,
    e2eeKeySalt,
    callSessionId,
    callAction,
  } =
    useLocalSearchParams<{
      id: string;
      recipientId?: string;
      name?: string;
      avatarUrl?: string;
      conversationId?: string;
      isGroup?: string;
      direction?: string;
      e2eeKeySalt?: string;
      callSessionId?: string;
      callAction?: string;
    }>();

  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const {
    activeCall,
    isMinimized,
    muted,
    peerMuted,
    speaker,
    audioRoute,
    availableAudioRoutes,
    keyState,
    callQuality,
    callDuration,
    networkStatus,
    sfuParticipants,
    callNotice,
    clearCallNotice,
    setCallScreenVisible,
    ensureCallFromScreen,
    minimizeCall,
    endCall,
    toggleMute,
    toggleSpeaker,
    selectAudioRoute,
    escalateToGroup,
    removeParticipant,
  } = useMobileCall();

  const [showAddModal, setShowAddModal] = useState(false);
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [friendSearch, setFriendSearch] = useState('');
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [localNotice, setLocalNotice] = useState<string | null>(null);

  const allowExitRef = useRef(false);
  const sawActiveForIdRef = useRef(false);
  const hasNavigatedOutRef = useRef(false);
  const initializedCallActionRef = useRef<string | null>(null);
  const incomingStartedRef = useRef(false);
  const activeCallRef = useRef(activeCall);
  activeCallRef.current = activeCall;
  const isMinimizedRef = useRef(isMinimized);
  isMinimizedRef.current = isMinimized;
  const showAddModalRef = useRef(showAddModal);
  showAddModalRef.current = showAddModal;
  const minimizeCallRef = useRef(minimizeCall);
  minimizeCallRef.current = minimizeCall;

  const navigateOut = useCallback(() => {
    if (hasNavigatedOutRef.current) return;
    hasNavigatedOutRef.current = true;
    allowExitRef.current = true;
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  }, [router]);

  const handleMinimize = useCallback(() => {
    allowExitRef.current = true;
    minimizeCallRef.current();
    navigateOut();
  }, [navigateOut]);

  const handleMinimizeRef = useRef(handleMinimize);
  handleMinimizeRef.current = handleMinimize;

  const handleEndCall = useCallback(() => {
    allowExitRef.current = true;
    endCall();
    navigateOut();
  }, [endCall, navigateOut]);

  useEffect(() => {
    setCallScreenVisible(true);
    return () => {
      setCallScreenVisible(false);
    };
  }, [setCallScreenVisible]);

  const incomingInvite = useMemo(
    () => ({
      callId: id,
      callSessionId: callSessionId || id,
      callerId: recipientId || '',
      callerName: name || (isGroup === 'true' ? 'Group Audio Call' : 'Friend'),
      callerAvatarUrl: avatarUrl || null,
      conversationId: conversationId || null,
      isGroupInvite: isGroup === 'true',
      e2eeKeySalt: e2eeKeySalt || undefined,
    }),
    [id, callSessionId, recipientId, name, avatarUrl, conversationId, isGroup, e2eeKeySalt]
  );
  const incomingRinging =
    direction === 'incoming' &&
    callAction !== 'answer' &&
    callAction !== 'decline' &&
    activeCall?.callId !== id;

  const startIncomingCall = useCallback(async () => {
    if (!id || incomingStartedRef.current) return;
    incomingStartedRef.current = true;
    await ensureCallFromScreen({
      callId: id,
      callSessionId: callSessionId || id,
      recipientId,
      name,
      avatarUrl: avatarUrl || null,
      conversationId: conversationId || null,
      isGroup: isGroup === 'true',
      direction: 'incoming',
      e2eeKeySalt: e2eeKeySalt || null,
    });
  }, [
    id,
    callSessionId,
    recipientId,
    name,
    avatarUrl,
    conversationId,
    isGroup,
    e2eeKeySalt,
    ensureCallFromScreen,
  ]);

  const declineIncomingCall = useCallback(async () => {
    if (!id) return;
    try {
      const response = incomingInvite.isGroupInvite
        ? await apiClient.respondToGroupCallInvite(incomingInvite.callSessionId || id, 'REJECT')
        : await apiClient.respondToCall(id, 'REJECT');
      if (!response.success) {
        setLocalNotice(response.message || 'Unable to decline this call');
        return;
      }
    } catch (error: any) {
      setLocalNotice(error?.message || 'Unable to decline this call');
      return;
    }
    navigateOut();
  }, [id, incomingInvite, navigateOut]);

  useEffect(() => {
    if (!id) return;
    const launchKey = `${id}:${callAction || 'default'}`;
    if (initializedCallActionRef.current === launchKey) return;
    initializedCallActionRef.current = launchKey;
    sawActiveForIdRef.current = false;
    hasNavigatedOutRef.current = false;
    allowExitRef.current = false;

    if (callAction === 'hangup') {
      allowExitRef.current = true;
      endCall();
      navigateOut();
      return;
    }
    if (direction === 'incoming' && callAction === 'decline') {
      void declineIncomingCall();
      return;
    }
    if (direction === 'incoming' && callAction !== 'answer' && activeCall?.callId !== id) {
      return;
    }
    incomingStartedRef.current = false;
    void ensureCallFromScreen({
      callId: id,
      callSessionId: callSessionId || id,
      recipientId,
      name,
      avatarUrl: avatarUrl || null,
      conversationId: conversationId || null,
      isGroup: isGroup === 'true',
      direction: direction === 'incoming' ? 'incoming' : 'outgoing',
      e2eeKeySalt: e2eeKeySalt || null,
    });
  }, [
    id,
    callAction,
    callSessionId,
    recipientId,
    name,
    avatarUrl,
    conversationId,
    isGroup,
    direction,
    e2eeKeySalt,
    activeCall?.callId,
    declineIncomingCall,
    ensureCallFromScreen,
  ]);

  // If the remote side ends/cancels/rejects the call while this screen is visible, exit gracefully
  useEffect(() => {
    if (activeCall && activeCall.callId === id) {
      sawActiveForIdRef.current = true;
      return;
    }
    if (sawActiveForIdRef.current && !activeCall && !allowExitRef.current) {
      navigateOut();
    }
  }, [activeCall, id, navigateOut]);

  // Intercept Android Hardware Back -> Minimize instead of cutting the call
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showAddModalRef.current) {
        setShowAddModal(false);
        return true;
      }
      if (activeCallRef.current && activeCallRef.current.callId === id) {
        handleMinimizeRef.current();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [id]);

  // Intercept iOS swipe-back / stack back -> minimize call seamlessly instead of terminating
  useEffect(() => {
    const unsub = navigation.addListener('beforeRemove', () => {
      if (
        !allowExitRef.current &&
        !isMinimizedRef.current &&
        activeCallRef.current &&
        activeCallRef.current.callId === id
      ) {
        minimizeCallRef.current();
      }
    });
    return unsub;
  }, [navigation, id]);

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

  const currentCall = activeCall?.callId === id ? activeCall : null;
  const callMode = currentCall?.callMode || (isGroup === 'true' ? CallMode.SFU_GROUP : CallMode.P2P);
  const displayName =
    currentCall?.displayName ||
    name ||
    (callMode === CallMode.SFU_GROUP ? 'Group Audio Call' : 'Audio Call');
  const resolvedAvatar = resolveAvatar(currentCall?.avatarUrl || avatarUrl);

  const isConnected = currentCall?.status === 'CONNECTED' || currentCall?.status === 'RECONNECTING';
  const callStateLabel =
    networkStatus === 'reconnecting' || currentCall?.status === 'RECONNECTING'
      ? 'Reconnecting...'
      : currentCall?.status === 'CONNECTED'
        ? 'Connected'
        : currentCall?.status === 'RINGING'
          ? 'Ringing...'
          : currentCall?.status === 'CONNECTING'
            ? 'Connecting...'
            : 'Calling...';

  const activeUserIds = new Set(sfuParticipants.map((p) => p.userId));
  if (recipientId) activeUserIds.add(recipientId);
  if (currentCall?.recipientId) activeUserIds.add(currentCall.recipientId);

  const filteredFriends = friends.filter((f) => {
    const fId = f.friend?.id || f.friendId;
    if (activeUserIds.has(fId)) return false;
    const label = (f.friend?.profile?.displayName || f.friend?.profile?.username || '').toLowerCase();
    return label.includes(friendSearch.trim().toLowerCase());
  });

  const activeNotice = localNotice || callNotice;

  if (incomingRinging) {
    return (
      <View
        style={[
          styles.container,
          {
            paddingTop: Math.max(insets.top + 12, 48),
            paddingBottom: Math.max(insets.bottom + 24, 48),
            justifyContent: 'space-between',
          },
        ]}
      >
        <View style={styles.topInfo}>
          <View style={styles.avatarContainer}>
            {resolvedAvatar ? (
              <Image source={{ uri: resolvedAvatar }} style={styles.avatarImage} />
            ) : (
              <Text style={styles.avatarText}>
                {displayName[0]?.toUpperCase() || 'U'}
              </Text>
            )}
          </View>
          <Text style={styles.callingText}>{displayName}</Text>
          <Text style={styles.statusText}>Incoming audio call</Text>
          {activeNotice ? <Text style={styles.subText}>{activeNotice}</Text> : null}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 48 }}>
          <TouchableOpacity
            style={[styles.endBtn, { backgroundColor: '#ef4444' }]}
            onPress={() => void declineIncomingCall()}
            accessibilityRole="button"
            accessibilityLabel="Decline incoming call"
          >
            <PhoneOff color="#ffffff" size={24} />
            <Text style={styles.endLabel}>Decline</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.endBtn, { backgroundColor: '#00a884' }]}
            onPress={() => void startIncomingCall()}
            accessibilityRole="button"
            accessibilityLabel="Answer incoming call"
          >
            <Phone color="#ffffff" size={24} />
            <Text style={styles.endLabel}>Answer</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top + 12, 48), paddingBottom: Math.max(insets.bottom + 24, 48) }]}>
      <View style={styles.headerBar}>
        <TouchableOpacity
          onPress={handleMinimize}
          style={styles.minimizeBtn}
          accessibilityLabel="Minimize call"
        >
          <ChevronDown color={palette.textPrimary} size={22} />
          <Text style={styles.minimizeText}>Minimize</Text>
        </TouchableOpacity>

        <View style={styles.modePill}>
          <ShieldCheck
            color={keyState === 'failed' ? '#ef4444' : palette.primaryColor.primary}
            size={14}
          />
          <Text style={styles.modePillText}>
            {keyState === 'failed'
              ? 'Key Error'
              : callMode === CallMode.SFU_GROUP
                ? 'SFU E2EE'
                : keyState === 'ready'
                  ? 'E2EE Verified'
                  : 'Securing Audio...'}
          </Text>
        </View>

        {callQuality ? (
          <View
            style={[
              styles.modePill,
              {
                borderColor:
                  callQuality.quality === 'GOOD'
                    ? '#22c55e'
                    : callQuality.quality === 'DEGRADED'
                      ? '#f59e0b'
                      : '#ef4444',
              },
            ]}
          >
            <Text style={styles.modePillText}>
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
                currentCall?.direction === 'outgoing' &&
                p.userId !== currentCall?.callerId &&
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

      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.actionBtn, muted && styles.actionBtnActive]}
          onPress={() => void toggleMute()}
        >
          {muted ? (
            <MicOff color={palette.textPrimary} size={24} />
          ) : (
            <Mic color={palette.textPrimary} size={24} />
          )}
          <Text style={styles.actionLabel}>{muted ? 'Unmute' : 'Mute'}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, (speaker || audioRoute !== 'EARPIECE') && styles.actionBtnActive]}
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
          <Volume2 color={palette.textPrimary} size={24} />
          <Text style={styles.actionLabel}>
            {audioRoute === 'BLUETOOTH'
              ? 'Bluetooth'
              : audioRoute === 'WIRED_HEADSET'
                ? 'Headset'
                : speaker || audioRoute === 'SPEAKER'
                  ? 'Speaker'
                  : 'Earpiece'}
          </Text>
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

      <Modal
        visible={showAddModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowAddModal(false)}
      >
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

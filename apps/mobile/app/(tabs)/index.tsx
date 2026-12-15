import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  TextInput,
  Modal,
  Pressable,
  Image,
  ActivityIndicator,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { apiClient, socketManager } from '../../lib/app-services';
import { useAuth } from '../../lib/app-context';
import { Conversation, ConversationType, Message, MessageStatus, MessageType, SOCKET_EVENTS, ThemePalette } from '@messenger/shared';
import {
  MessageSquarePlus,
  Search,
  Check,
  CheckCheck,
  Pin,
  VolumeX,
  Volume2,
  Mail,
  MailOpen,
  Archive,
  Trash2,
  MoreVertical,
  Phone,
  X,
} from 'lucide-react-native';
import { useMobileTheme } from '../../lib/theme';
import { mobileE2ee } from '../../lib/e2eeMobile';
import { useMobileCall } from '../../lib/call-manager';
import { ChatListSkeleton } from '../../components/LoadingSkeleton';

export default function ChatsScreen() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [previewMap, setPreviewMap] = useState<Record<string, string>>({});
  const [typingMap, setTypingMap] = useState<Record<string, string | null>>({});
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'UNREAD' | 'GROUPS' | 'REQUESTS'>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [menuConv, setMenuConv] = useState<Conversation | null>(null);
  const [confirmDeleteConv, setConfirmDeleteConv] = useState<Conversation | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const { user } = useAuth();
  const router = useRouter();
  const { startGroupCall, startOutgoingCall } = useMobileCall();
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const formatPreview = async (lastMsg: Message): Promise<string> => {
    if (lastMsg.isDeletedForEveryone) return 'This message was deleted';
    const payload = user ? await mobileE2ee.decryptMessagePayload(user.id, lastMsg) : null;
    const text = payload ? payload.text : lastMsg.content;
    if (text.startsWith('🔒')) return text;

    const fileName = payload?.media?.fileName || lastMsg.attachments?.[0]?.fileName;
    if (lastMsg.type === MessageType.IMAGE) return fileName ? `📷 ${fileName}` : '📷 Photo';
    if (lastMsg.type === MessageType.VIDEO) return fileName ? `🎥 ${fileName}` : '🎥 Video';
    if (lastMsg.type === MessageType.VOICE || lastMsg.type === MessageType.AUDIO) {
      return '🎤 Voice message';
    }
    if (lastMsg.type === MessageType.FILE) return fileName ? `📎 ${fileName}` : `📎 ${text || 'Document'}`;
    return text;
  };

  const inflightConvLoadRef = useRef<Promise<void> | null>(null);
  const convLoadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadConversations = async (): Promise<void> => {
    if (inflightConvLoadRef.current) {
      return inflightConvLoadRef.current;
    }
    const req = (async () => {
      try {
        const res = await apiClient.getConversations(false);
        if (res.success && res.data) {
          setConversations(res.data);
          const nextPreviews: Record<string, string> = {};
          for (const c of res.data) {
            if (c.lastMessage) {
              nextPreviews[c.id] = await formatPreview(c.lastMessage);
            }
          }
          setPreviewMap(nextPreviews);
        }
      } catch {}
    })().finally(() => {
      inflightConvLoadRef.current = null;
      setLoading(false);
    });
    inflightConvLoadRef.current = req;
    return req;
  };

  const scheduleLoadConversations = (delayMs = 250) => {
    if (convLoadTimerRef.current) clearTimeout(convLoadTimerRef.current);
    convLoadTimerRef.current = setTimeout(() => {
      convLoadTimerRef.current = null;
      loadConversations();
    }, delayMs);
  };

  useEffect(() => {
    return () => {
      if (convLoadTimerRef.current) clearTimeout(convLoadTimerRef.current);
    };
  }, []);

  useEffect(() => {
    loadConversations();
    socketManager.connect().catch(() => {});

    const unNew = socketManager.on('message:new', () => scheduleLoadConversations());
    const unEdit = socketManager.on('message:edited', () => scheduleLoadConversations());
    const unDelete = socketManager.on('message:deleted', () => scheduleLoadConversations());
    const unDelivered = socketManager.on('message:delivered', () => scheduleLoadConversations(350));
    const unRead = socketManager.on('message:read', () => scheduleLoadConversations(350));
    const unTypingStart = socketManager.on('typing:start', ({ conversationId, userId: uid, activity }: any) => {
      if (uid !== user?.id) {
        setTypingMap((prev) => ({ ...prev, [conversationId]: activity || 'typing...' }));
      }
    });
    const unTypingStop = socketManager.on('typing:stop', ({ conversationId }: any) => {
      setTypingMap((prev) => ({ ...prev, [conversationId]: null }));
    });
    const unOnline = socketManager.on('user:online', ({ userId: peerId }: any) => {
      setConversations((prev) =>
        prev.map((c) => ({
          ...c,
          participants: c.participants.map((p) =>
            p.userId === peerId && p.user?.profile
              ? { ...p, user: { ...p.user, profile: { ...p.user.profile, isOnline: true } } }
              : p
          ),
        }))
      );
    });
    const unOffline = socketManager.on('user:offline', ({ userId: peerId }: any) => {
      setConversations((prev) =>
        prev.map((c) => ({
          ...c,
          participants: c.participants.map((p) =>
            p.userId === peerId && p.user?.profile
              ? { ...p, user: { ...p.user, profile: { ...p.user.profile, isOnline: false } } }
              : p
          ),
        }))
      );
    });
    const unConvDeleted = socketManager.on(
      SOCKET_EVENTS.CONVERSATION_DELETED_PERMANENTLY,
      ({ conversationId }: { conversationId: string }) => {
        if (user?.id) {
          mobileE2ee.clearCachedConversation(user.id, conversationId).catch(() => {});
        }
        setConversations((prev) => prev.filter((c) => c.id !== conversationId));
      }
    );
    const unRel1 = socketManager.on(SOCKET_EVENTS.FRIEND_REQUEST_ACCEPTED, () => scheduleLoadConversations());
    const unRel2 = socketManager.on(SOCKET_EVENTS.FRIEND_REQUEST_REJECTED, () => scheduleLoadConversations());
    const unRel3 = socketManager.on(SOCKET_EVENTS.FRIEND_REQUEST_RECEIVED, () => scheduleLoadConversations());
    const unRel4 = socketManager.on(SOCKET_EVENTS.FRIEND_REMOVED, () => scheduleLoadConversations());
    const unRel5 = socketManager.on(SOCKET_EVENTS.USER_BLOCKED, () => scheduleLoadConversations());
    const unRel6 = socketManager.on(SOCKET_EVENTS.USER_UNBLOCKED, () => scheduleLoadConversations());
    const unPrefsUpdated = socketManager.on(
      SOCKET_EVENTS.CONVERSATION_PREFERENCES_UPDATED,
      (payload: {
        conversationId: string;
        isPinned?: boolean;
        isMuted?: boolean;
        isArchived?: boolean;
        markedUnread?: boolean;
      }) => {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === payload.conversationId
              ? {
                  ...c,
                  ...(typeof payload.isPinned === 'boolean' ? { isPinned: payload.isPinned } : {}),
                  ...(typeof payload.isMuted === 'boolean' ? { isMuted: payload.isMuted } : {}),
                  ...(typeof payload.isArchived === 'boolean' ? { isArchived: payload.isArchived } : {}),
                  ...(typeof payload.markedUnread === 'boolean'
                    ? {
                        markedUnread: payload.markedUnread,
                        unreadCount: payload.markedUnread ? Math.max(1, c.unreadCount || 0) : 0,
                      }
                    : {}),
                }
              : c
          )
        );
      }
    );

    return () => {
      unNew();
      unEdit();
      unDelete();
      unDelivered();
      unRead();
      unTypingStart();
      unTypingStop();
      unOnline();
      unOffline();
      unConvDeleted();
      unRel1();
      unRel2();
      unRel3();
      unRel4();
      unRel5();
      unRel6();
      unPrefsUpdated();
    };
  }, [user?.id]);

  useFocusEffect(
    React.useCallback(() => {
      loadConversations();
    }, [user?.id])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadConversations();
    setRefreshing(false);
  };

  const getConvTitle = (c: Conversation | null) => {
    if (!c) return 'Chat';
    if (c.type === ConversationType.GROUP) return c.name || 'Group';
    const other = c.participants.find((p) => p.userId !== user?.id);
    return other?.user?.profile?.displayName || 'Friend';
  };

  const handleTogglePin = async (c: Conversation) => {
    setMenuConv(null);
    const nextPinned = !c.isPinned;
    try {
      await apiClient.updateConversationPreferences(c.id, { isPinned: nextPinned });
      setConversations((prev) =>
        prev.map((item) => (item.id === c.id ? { ...item, isPinned: nextPinned } : item))
      );
    } catch (err: any) {
      setActionError(err?.message || 'Failed to update pin status');
    }
  };

  const handleToggleMute = async (c: Conversation) => {
    setMenuConv(null);
    const nextMuted = !c.isMuted;
    try {
      await apiClient.updateConversationPreferences(c.id, { isMuted: nextMuted });
      setConversations((prev) =>
        prev.map((item) => (item.id === c.id ? { ...item, isMuted: nextMuted } : item))
      );
    } catch (err: any) {
      setActionError(err?.message || 'Failed to update mute status');
    }
  };

  const handleToggleUnread = async (c: Conversation) => {
    setMenuConv(null);
    const hasUnread = Boolean((c.unreadCount || 0) > 0 || c.markedUnread);
    const nextUnread = !hasUnread;
    try {
      await apiClient.updateConversationPreferences(c.id, { markedUnread: nextUnread });
      setConversations((prev) =>
        prev.map((item) =>
          item.id === c.id
            ? {
                ...item,
                markedUnread: nextUnread,
                unreadCount: nextUnread ? Math.max(1, item.unreadCount || 0) : 0,
              }
            : item
        )
      );
    } catch (err: any) {
      setActionError(err?.message || 'Failed to update read status');
    }
  };

  const handleToggleArchive = async (c: Conversation) => {
    setMenuConv(null);
    try {
      if (c.isArchived) {
        await apiClient.unarchiveConversation(c.id);
      } else {
        await apiClient.archiveConversation(c.id);
      }
      setConversations((prev) => prev.filter((item) => item.id !== c.id));
    } catch (err: any) {
      setActionError(err?.message || 'Failed to archive chat');
    }
  };

  const handleCallFromList = async (c: Conversation) => {
    setMenuConv(null);
    try {
      if (c.type === ConversationType.GROUP) {
        await startGroupCall(c.id, c.name || 'Group Audio Call');
      } else {
        const other = c.participants.find((p) => p.userId !== user?.id);
        if (!other) return;
        await startOutgoingCall({
          recipientId: other.userId,
          conversationId: c.id,
          displayName: other.user?.profile?.displayName || 'Friend',
          avatarUrl: other.user?.profile?.avatarUrl || null,
        });
      }
    } catch (err: any) {
      setActionError(err?.message || 'Failed to initiate call');
    }
  };

  const handlePermanentDelete = async () => {
    if (!confirmDeleteConv) return;
    setDeleting(true);
    try {
      const extraMediaUrls = user?.id
        ? await mobileE2ee.getCachedMediaUrlsForConversation(user.id, confirmDeleteConv.id)
        : [];
      await apiClient.deleteConversationPermanently(confirmDeleteConv.id, extraMediaUrls);
      if (user?.id) {
        await mobileE2ee.clearCachedConversation(user.id, confirmDeleteConv.id);
      }
      setConversations((prev) => prev.filter((c) => c.id !== confirmDeleteConv.id));
      setConfirmDeleteConv(null);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to permanently delete chat');
    } finally {
      setDeleting(false);
    }
  };

  const filtered = useMemo(() => {
    return conversations
      .filter((c) => {
        const isGroup = c.type === ConversationType.GROUP;
        const other = c.participants.find((p) => p.userId !== user?.id);
        const name = isGroup ? c.name : other?.user?.profile?.displayName;
        const matchesSearch = !search.trim() || (name || '').toLowerCase().includes(search.toLowerCase());
        const matchesFilter =
          filter === 'ALL' ||
          (filter === 'UNREAD' && ((c.unreadCount || 0) > 0 || Boolean(c.markedUnread))) ||
          (filter === 'GROUPS' && isGroup) ||
          (filter === 'REQUESTS' &&
            (c.relationshipStatus === 'PENDING_RECEIVED' || c.relationshipStatus === 'PENDING_SENT'));
        return matchesSearch && matchesFilter;
      })
      .sort((a, b) => {
        const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
        if (pinDiff !== 0) return pinDiff;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [conversations, search, filter, user?.id]);

  return (
    <View style={styles.container}>
      {/* Search + Filter Chips */}
      <View style={styles.searchWrap}>
        <View style={styles.searchBox}>
          <Search color={palette.textSecondary} size={16} />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder="Search or start new chat"
            placeholderTextColor={palette.textSecondary}
          />
        </View>
        <View style={styles.filterRow}>
          {(['ALL', 'UNREAD', 'GROUPS', 'REQUESTS'] as const).map((f) => {
            const active = filter === f;
            const reqCount =
              f === 'REQUESTS'
                ? conversations.filter((c) => c.relationshipStatus === 'PENDING_RECEIVED').length
                : 0;
            return (
              <TouchableOpacity
                key={f}
                style={[
                  styles.filterChip,
                  active && { backgroundColor: `${palette.primaryColor.primary}28` },
                ]}
                onPress={() => setFilter(f)}
              >
                <Text
                  style={[
                    styles.filterText,
                    active && { color: palette.primaryColor.primary, fontWeight: '600' },
                  ]}
                >
                  {f === 'ALL'
                    ? 'All'
                    : f === 'UNREAD'
                    ? 'Unread'
                    : f === 'GROUPS'
                    ? 'Groups'
                    : reqCount > 0
                    ? `Requests (${reqCount})`
                    : 'Requests'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Error Notice */}
      {actionError ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{actionError}</Text>
          <TouchableOpacity onPress={() => setActionError(null)}>
            <X color="#fecaca" size={14} />
          </TouchableOpacity>
        </View>
      ) : null}

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={palette.primaryColor.primary}
          />
        }
        ListEmptyComponent={
          loading && conversations.length === 0 ? (
            <ChatListSkeleton palette={palette} />
          ) : (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyTitle}>No chats yet</Text>
              <Text style={styles.emptySubtitle}>
                Go to Friends to connect with your contacts and start chatting
              </Text>
              <TouchableOpacity style={styles.actionBtn} onPress={() => router.push('/(tabs)/friends')}>
                <Text style={styles.actionBtnText}>View Friends</Text>
              </TouchableOpacity>
            </View>
          )
        }
        renderItem={({ item }) => {
          const isGroup = item.type === ConversationType.GROUP;
          const otherParticipant = item.participants.find((p) => p.userId !== user?.id);
          const title = isGroup ? item.name : otherParticipant?.user?.profile?.displayName || 'Friend';
          const rawAvatar = isGroup ? item.avatarUrl : otherParticipant?.user?.profile?.avatarUrl;
          const avatarUri = apiClient.resolveMediaUrl(rawAvatar);
          const isOnline = !isGroup && otherParticipant?.user?.profile?.isOnline;
          const lastMsg = item.lastMessage;
          const typingLabel = typingMap[item.id];
          const otherReceipts = (lastMsg?.receipts || []).filter((r) => r.userId !== user?.id);
          const isRead = otherReceipts.some((r) => r.status === MessageStatus.READ);
          const isDelivered =
            isRead || otherReceipts.some((r) => r.status === MessageStatus.DELIVERED);
          const hasUnread = Boolean((item.unreadCount || 0) > 0 || item.markedUnread);

          return (
            <TouchableOpacity
              style={styles.chatItem}
              onPress={() => {
                if (item.markedUnread) {
                  apiClient.updateConversationPreferences(item.id, { markedUnread: false }).catch(() => {});
                }
                router.push({ pathname: '/chat/[id]', params: { id: item.id } });
              }}
              onLongPress={() => setMenuConv(item)}
              delayLongPress={280}
            >
              <View style={styles.avatar}>
                {avatarUri ? (
                  <Image
                    source={{ uri: avatarUri }}
                    style={{ width: '100%', height: '100%', borderRadius: 25 }}
                  />
                ) : (
                  <Text style={styles.avatarText}>{title?.[0]?.toUpperCase() || 'C'}</Text>
                )}
                {isOnline && <View style={styles.onlineDot} />}
              </View>
              <View style={styles.chatDetails}>
                <View style={styles.chatHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, marginRight: 8 }}>
                    <Text style={[styles.chatName, { flex: 0, flexShrink: 1, marginRight: 0 }]} numberOfLines={1}>
                      {title}
                    </Text>
                    {!isGroup && item.relationshipStatus === 'PENDING_RECEIVED' ? (
                      <View style={{ backgroundColor: `${palette.primaryColor.primary}25`, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 }}>
                        <Text style={{ color: palette.primaryColor.primary, fontSize: 10, fontWeight: '700' }}>Request</Text>
                      </View>
                    ) : !isGroup && item.relationshipStatus === 'PENDING_SENT' ? (
                      <View style={{ backgroundColor: 'rgba(245,158,11,0.18)', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 }}>
                        <Text style={{ color: '#fbbf24', fontSize: 10, fontWeight: '700' }}>Pending</Text>
                      </View>
                    ) : null}
                  </View>
                  {lastMsg && (
                    <Text
                      style={[
                        styles.chatTime,
                        hasUnread && { color: palette.primaryColor.primary, fontWeight: '600' },
                      ]}
                    >
                      {new Date(lastMsg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: true,
                      })}
                    </Text>
                  )}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  {typingLabel ? (
                    <Text style={{ color: palette.primaryColor.primaryLight, fontSize: 13 }}>
                      {typingLabel}
                    </Text>
                  ) : (
                    <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 }}>
                      {lastMsg && lastMsg.senderId === user?.id && !lastMsg.isDeletedForEveryone && (
                        isRead ? (
                          <CheckCheck color={palette.blueCheck} size={14} style={{ marginRight: 4 }} />
                        ) : isDelivered ? (
                          <CheckCheck color={palette.textSecondary} size={14} style={{ marginRight: 4 }} />
                        ) : (
                          <Check color={palette.textSecondary} size={14} style={{ marginRight: 4 }} />
                        )
                      )}
                      <Text style={styles.lastMessage} numberOfLines={1}>
                        {lastMsg
                          ? previewMap[item.id] ?? lastMsg.content
                          : item.relationshipStatus === 'PENDING_RECEIVED'
                          ? 'Sent you a friend request'
                          : item.relationshipStatus === 'PENDING_SENT'
                          ? 'Request pending — send a message'
                          : 'No messages yet'}
                      </Text>
                    </View>
                  )}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {item.isMuted ? <VolumeX color={palette.textSecondary} size={14} /> : null}
                    {item.isPinned ? (
                      <Pin
                        color={palette.textSecondary}
                        size={14}
                        style={{ transform: [{ rotate: '45deg' }] }}
                      />
                    ) : null}
                    {hasUnread && (
                      <View style={[styles.unreadBadge, { backgroundColor: palette.primaryColor.primary }]}>
                        <Text style={styles.unreadText}>
                          {(item.unreadCount || 0) > 0 ? item.unreadCount : 1}
                        </Text>
                      </View>
                    )}
                    <TouchableOpacity
                      onPress={() => setMenuConv(item)}
                      hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
                      style={{ padding: 2 }}
                      accessibilityLabel="Chat options"
                    >
                      <MoreVertical color={palette.textSecondary} size={16} />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          );
        }}
      />

      <TouchableOpacity style={styles.fab} onPress={() => router.push('/group/new')}>
        <MessageSquarePlus color="#ffffff" size={24} />
      </TouchableOpacity>

      {/* WhatsApp / Telegram Chat List Row Action Sheet */}
      <Modal
        visible={Boolean(menuConv)}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuConv(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setMenuConv(null)}>
          <Pressable style={styles.sheetCard} onPress={() => {}}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle} numberOfLines={1}>
                {getConvTitle(menuConv)}
              </Text>
              <TouchableOpacity onPress={() => setMenuConv(null)}>
                <X color={palette.textSecondary} size={18} />
              </TouchableOpacity>
            </View>

            {menuConv ? (
              <>
                <TouchableOpacity style={styles.sheetRow} onPress={() => handleTogglePin(menuConv)}>
                  <Pin color={palette.textSecondary} size={18} />
                  <Text style={styles.sheetRowText}>
                    {menuConv.isPinned ? 'Unpin chat' : 'Pin chat'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.sheetRow} onPress={() => handleToggleMute(menuConv)}>
                  {menuConv.isMuted ? (
                    <Volume2 color={palette.textSecondary} size={18} />
                  ) : (
                    <VolumeX color={palette.textSecondary} size={18} />
                  )}
                  <Text style={styles.sheetRowText}>
                    {menuConv.isMuted ? 'Unmute notifications' : 'Mute notifications'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.sheetRow} onPress={() => handleToggleUnread(menuConv)}>
                  {(menuConv.unreadCount || 0) > 0 || menuConv.markedUnread ? (
                    <MailOpen color={palette.textSecondary} size={18} />
                  ) : (
                    <Mail color={palette.textSecondary} size={18} />
                  )}
                  <Text style={styles.sheetRowText}>
                    {(menuConv.unreadCount || 0) > 0 || menuConv.markedUnread
                      ? 'Mark as read'
                      : 'Mark as unread'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.sheetRow} onPress={() => handleToggleArchive(menuConv)}>
                  <Archive color={palette.textSecondary} size={18} />
                  <Text style={styles.sheetRowText}>
                    {menuConv.isArchived ? 'Unarchive chat' : 'Archive chat'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.sheetRow} onPress={() => handleCallFromList(menuConv)}>
                  <Phone color={palette.primaryColor.primary} size={18} />
                  <Text style={styles.sheetRowText}>Audio Call</Text>
                </TouchableOpacity>

                <View style={styles.sheetDivider} />

                <TouchableOpacity
                  style={styles.sheetRow}
                  onPress={() => {
                    const target = menuConv;
                    setMenuConv(null);
                    setConfirmDeleteConv(target);
                  }}
                >
                  <Trash2 color="#ef4444" size={18} />
                  <Text style={[styles.sheetRowText, { color: '#ef4444' }]}>
                    Delete chat & shared files permanently
                  </Text>
                </TouchableOpacity>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Permanent Chat Delete Confirmation Modal */}
      <Modal
        visible={Boolean(confirmDeleteConv)}
        transparent
        animationType="fade"
        onRequestClose={() => !deleting && setConfirmDeleteConv(null)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => !deleting && setConfirmDeleteConv(null)}
        >
          <Pressable style={styles.confirmCard} onPress={() => {}}>
            <Text style={styles.confirmTitle}>
              Delete chat with {getConvTitle(confirmDeleteConv)}?
            </Text>
            <Text style={styles.confirmDesc}>
              This permanently erases the entire conversation, all messages, and all shared files/media from your account, {getConvTitle(confirmDeleteConv)}&apos;s account, all connected devices, and the server. There is no backup or recovery.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <TouchableOpacity
                disabled={deleting}
                onPress={() => setConfirmDeleteConv(null)}
                style={styles.cancelBtn}
              >
                <Text style={{ color: palette.textSecondary, fontSize: 13 }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={deleting}
                onPress={handlePermanentDelete}
                style={styles.deleteBtn}
              >
                {deleting ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '700' }}>
                    Delete Permanently
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: palette.bgPanel },
    searchWrap: {
      paddingHorizontal: 14,
      paddingTop: 10,
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
      backgroundColor: palette.bgPanel,
    },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: palette.bgInput,
      borderWidth: 0,
      borderRadius: 28,
      paddingHorizontal: 16,
      paddingVertical: 10,
    },
    searchInput: { flex: 1, color: palette.textPrimary, fontSize: 14 },
    filterRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
    filterChip: {
      paddingHorizontal: 16,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: palette.bgHeader,
      borderWidth: 1,
      borderColor: palette.border,
    },
    filterText: { color: palette.textSecondary, fontSize: 12, fontWeight: '600' },
    chatItem: {
      flexDirection: 'row',
      marginHorizontal: 10,
      marginVertical: 2,
      paddingHorizontal: 12,
      paddingVertical: 12,
      borderRadius: 18,
      alignItems: 'center',
    },
    avatar: {
      width: 50,
      height: 50,
      borderRadius: 25,
      backgroundColor: '#6b7c85',
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 14,
      position: 'relative',
    },
    onlineDot: {
      position: 'absolute',
      bottom: 0,
      right: 0,
      width: 12,
      height: 12,
      borderRadius: 6,
      backgroundColor: palette.primaryColor.primaryLight,
      borderWidth: 2,
      borderColor: palette.bgPanel,
    },
    avatarText: { color: '#ffffff', fontSize: 20, fontWeight: 'bold' },
    chatDetails: { flex: 1 },
    chatHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
    chatName: { color: palette.textPrimary, fontSize: 16, fontWeight: '500', flex: 1, marginRight: 8 },
    chatTime: { color: palette.textSecondary, fontSize: 12 },
    lastMessage: { color: palette.textSecondary, fontSize: 14, flexShrink: 1 },
    unreadBadge: {
      minWidth: 20,
      height: 20,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 5,
    },
    unreadText: { color: '#ffffff', fontSize: 11, fontWeight: 'bold' },
    emptyContainer: { padding: 40, alignItems: 'center' },
    emptyTitle: { color: palette.textPrimary, fontSize: 18, fontWeight: 'bold', marginBottom: 8 },
    emptySubtitle: { color: palette.textSecondary, fontSize: 14, textAlign: 'center', marginBottom: 20 },
    actionBtn: {
      backgroundColor: palette.primaryColor.primary,
      paddingHorizontal: 20,
      paddingVertical: 12,
      borderRadius: 10,
    },
    actionBtnText: { color: '#ffffff', fontWeight: 'bold' },
    fab: {
      position: 'absolute',
      right: 20,
      bottom: 24,
      backgroundColor: palette.primaryColor.primary,
      width: 56,
      height: 56,
      borderRadius: 16,
      justifyContent: 'center',
      alignItems: 'center',
      elevation: 4,
      shadowColor: '#000',
      shadowOpacity: 0.25,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
    },
    errorBanner: {
      backgroundColor: '#7f1d1d',
      paddingHorizontal: 14,
      paddingVertical: 10,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    errorText: { color: '#fecaca', fontSize: 12, flex: 1, marginRight: 8 },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.65)',
      justifyContent: 'center',
      padding: 18,
    },
    sheetCard: {
      backgroundColor: palette.bgHeader,
      borderRadius: 16,
      borderWidth: 0.5,
      borderColor: palette.border,
      paddingVertical: 8,
    },
    sheetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    sheetTitle: { color: palette.textPrimary, fontSize: 16, fontWeight: '600', flex: 1, marginRight: 8 },
    sheetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 13,
    },
    sheetRowText: { color: palette.textPrimary, fontSize: 14, fontWeight: '500' },
    sheetDivider: {
      height: 0.5,
      backgroundColor: palette.border,
      marginVertical: 4,
    },
    confirmCard: {
      backgroundColor: palette.bgHeader,
      borderRadius: 16,
      borderWidth: 0.5,
      borderColor: palette.border,
      padding: 18,
    },
    confirmTitle: { color: palette.textPrimary, fontSize: 16, fontWeight: '700', marginBottom: 8 },
    confirmDesc: { color: palette.textSecondary, fontSize: 13, lineHeight: 19 },
    cancelBtn: {
      flex: 1,
      backgroundColor: palette.bgPanel,
      borderRadius: 10,
      paddingVertical: 10,
      alignItems: 'center',
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    deleteBtn: {
      flex: 1,
      backgroundColor: '#dc2626',
      borderRadius: 10,
      paddingVertical: 10,
      alignItems: 'center',
    },
  });

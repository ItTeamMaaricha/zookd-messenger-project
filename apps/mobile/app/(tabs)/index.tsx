import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  TextInput,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { apiClient, socketManager } from '../../lib/app-services';
import { useAuth } from '../../lib/app-context';
import { Conversation, ConversationType, Message, MessageStatus, MessageType, SOCKET_EVENTS, ThemePalette } from '@messenger/shared';
import { MessageSquarePlus, Search, Check, CheckCheck } from 'lucide-react-native';
import { useMobileTheme } from '../../lib/theme';
import { mobileE2ee } from '../../lib/e2eeMobile';

export default function ChatsScreen() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [previewMap, setPreviewMap] = useState<Record<string, string>>({});
  const [typingMap, setTypingMap] = useState<Record<string, string | null>>({});
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'ALL' | 'UNREAD' | 'GROUPS'>('ALL');
  const [refreshing, setRefreshing] = useState(false);
  const { user } = useAuth();
  const router = useRouter();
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

  const loadConversations = async () => {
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
  };

  useEffect(() => {
    loadConversations();
    socketManager.connect().catch(() => {});

    const unNew = socketManager.on('message:new', () => loadConversations());
    const unEdit = socketManager.on('message:edited', () => loadConversations());
    const unDelete = socketManager.on('message:deleted', () => loadConversations());
    const unDelivered = socketManager.on('message:delivered', () => loadConversations());
    const unRead = socketManager.on('message:read', () => loadConversations());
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
        setConversations((prev) => prev.filter((c) => c.id !== conversationId));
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

  const filtered = useMemo(() => {
    return conversations.filter((c) => {
      const isGroup = c.type === ConversationType.GROUP;
      const other = c.participants.find((p) => p.userId !== user?.id);
      const name = isGroup ? c.name : other?.user?.profile?.displayName;
      const matchesSearch = !search.trim() || (name || '').toLowerCase().includes(search.toLowerCase());
      const matchesFilter =
        filter === 'ALL' ||
        (filter === 'UNREAD' && (c.unreadCount || 0) > 0) ||
        (filter === 'GROUPS' && isGroup);
      return matchesSearch && matchesFilter;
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
          {(['ALL', 'UNREAD', 'GROUPS'] as const).map((f) => {
            const active = filter === f;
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
                  {f === 'ALL' ? 'All' : f === 'UNREAD' ? 'Unread' : 'Groups'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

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
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyTitle}>No chats yet</Text>
            <Text style={styles.emptySubtitle}>
              Go to Friends to connect with your contacts and start chatting
            </Text>
            <TouchableOpacity style={styles.actionBtn} onPress={() => router.push('/(tabs)/friends')}>
              <Text style={styles.actionBtnText}>View Friends</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item }) => {
          const isGroup = item.type === ConversationType.GROUP;
          const otherParticipant = item.participants.find((p) => p.userId !== user?.id);
          const title = isGroup ? item.name : otherParticipant?.user?.profile?.displayName || 'Friend';
          const isOnline = !isGroup && otherParticipant?.user?.profile?.isOnline;
          const lastMsg = item.lastMessage;
          const typingLabel = typingMap[item.id];
          const otherReceipts = (lastMsg?.receipts || []).filter((r) => r.userId !== user?.id);
          const isRead = otherReceipts.some((r) => r.status === MessageStatus.READ);
          const isDelivered =
            isRead || otherReceipts.some((r) => r.status === MessageStatus.DELIVERED);

          return (
            <TouchableOpacity
              style={styles.chatItem}
              onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })}
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{title?.[0]?.toUpperCase() || 'C'}</Text>
                {isOnline && <View style={styles.onlineDot} />}
              </View>
              <View style={styles.chatDetails}>
                <View style={styles.chatHeader}>
                  <Text style={styles.chatName} numberOfLines={1}>
                    {title}
                  </Text>
                  {lastMsg && (
                    <Text style={styles.chatTime}>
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
                        {lastMsg ? previewMap[item.id] ?? lastMsg.content : 'No messages yet'}
                      </Text>
                    </View>
                  )}
                  {(item.unreadCount || 0) > 0 && (
                    <View style={[styles.unreadBadge, { backgroundColor: palette.primaryColor.primary }]}>
                      <Text style={styles.unreadText}>{item.unreadCount}</Text>
                    </View>
                  )}
                </View>
              </View>
            </TouchableOpacity>
          );
        }}
      />

      <TouchableOpacity style={styles.fab} onPress={() => router.push('/group/new')}>
        <MessageSquarePlus color="#ffffff" size={24} />
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: palette.bgPanel },
    searchWrap: {
      paddingHorizontal: 14,
      paddingTop: 10,
      paddingBottom: 8,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
      backgroundColor: palette.bgPanel,
    },
    searchBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: palette.bgHeader,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    searchInput: { flex: 1, color: palette.textPrimary, fontSize: 14 },
    filterRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
    filterChip: {
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderRadius: 14,
      backgroundColor: palette.bgHeader,
    },
    filterText: { color: palette.textSecondary, fontSize: 12 },
    chatItem: {
      flexDirection: 'row',
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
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
      borderRadius: 28,
      justifyContent: 'center',
      alignItems: 'center',
      elevation: 4,
    },
  });

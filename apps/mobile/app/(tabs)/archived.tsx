import React, { useState, useMemo } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl, ActivityIndicator } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { apiClient } from '../../lib/app-services';
import { useAuth } from '../../lib/app-context';
import { Conversation, ConversationType, ThemePalette } from '@messenger/shared';
import { useMobileTheme } from '../../lib/theme';
import { ChatListSkeleton } from '../../components/LoadingSkeleton';

export default function ArchivedScreen() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const { user } = useAuth();
  const router = useRouter();
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const loadArchived = async () => {
    try {
      const res = await apiClient.getConversations(true);
      if (res.success && res.data) {
        setConversations(res.data);
      }
    } catch {} finally {
      setLoading(false);
    }
  };

  useFocusEffect(
    React.useCallback(() => {
      loadArchived();
    }, [])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadArchived();
    setRefreshing(false);
  };

  const handleUnarchive = async (convId: string) => {
    try {
      await apiClient.unarchiveConversation(convId);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
    } catch {}
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={conversations}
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
            <ChatListSkeleton palette={palette} count={4} />
          ) : (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>No archived chats</Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          const isGroup = item.type === ConversationType.GROUP;
          const other = item.participants.find((p) => p.userId !== user?.id);
          const label = isGroup ? item.name : other?.user?.profile?.displayName || 'Private Chat';
          return (
            <View style={styles.item}>
              <TouchableOpacity
                style={{ flex: 1 }}
                onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })}
              >
                <Text style={styles.title}>{label}</Text>
                <Text style={styles.subtitle}>{isGroup ? 'Group chat' : 'Private chat'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.unarchiveBtn} onPress={() => handleUnarchive(item.id)}>
                <Text style={[styles.unarchiveText, { color: palette.primaryColor.primary }]}>
                  Unarchive
                </Text>
              </TouchableOpacity>
            </View>
          );
        }}
      />
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: palette.bgPanel, padding: 16 },
    empty: { padding: 40, alignItems: 'center' },
    emptyText: { color: palette.textSecondary, fontSize: 14 },
    item: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: 16,
      backgroundColor: palette.bgHeader,
      borderRadius: 20,
      borderWidth: 0.5,
      borderColor: palette.border,
      marginBottom: 8,
    },
    title: { color: palette.textPrimary, fontWeight: '500', fontSize: 15 },
    subtitle: { color: palette.textSecondary, fontSize: 12, marginTop: 2 },
    unarchiveBtn: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 20,
      backgroundColor: palette.bgInput,
      marginLeft: 10,
    },
    unarchiveText: { fontSize: 12, fontWeight: '600' },
  });

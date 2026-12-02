import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { apiClient } from '../_layout';
import { Conversation, ConversationType, ThemePalette } from '@messenger/shared';
import { MessageSquarePlus } from 'lucide-react-native';
import { useMobileTheme } from '../../lib/theme';

export default function ChatsScreen() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const router = useRouter();
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const loadConversations = async () => {
    try {
      const res = await apiClient.getConversations(false);
      if (res.success && res.data) {
        setConversations(res.data);
      }
    } catch {}
  };

  useEffect(() => {
    loadConversations();
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      loadConversations();
    }, [])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadConversations();
    setRefreshing(false);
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
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyTitle}>No chats yet</Text>
            <Text style={styles.emptySubtitle}>Go to Friends to connect with your contacts and start chatting</Text>
            <TouchableOpacity style={styles.actionBtn} onPress={() => router.push('/(tabs)/friends')}>
              <Text style={styles.actionBtnText}>View Friends</Text>
            </TouchableOpacity>
          </View>
        }
        renderItem={({ item }) => {
          const isGroup = item.type === ConversationType.GROUP;
          const otherParticipant = item.participants[0];
          const title = isGroup ? item.name : otherParticipant?.user?.profile?.displayName || 'Friend';
          const lastMsg = item.lastMessage;

          return (
            <TouchableOpacity
              style={styles.chatItem}
              onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })}
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{title?.[0]?.toUpperCase() || 'C'}</Text>
              </View>
              <View style={styles.chatDetails}>
                <View style={styles.chatHeader}>
                  <Text style={styles.chatName}>{title}</Text>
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
                <Text style={styles.lastMessage} numberOfLines={1}>
                  {lastMsg ? lastMsg.content : 'No messages yet'}
                </Text>
              </View>
            </TouchableOpacity>
          );
        }}
      />

      {/* Primary Accent Floating Action Button */}
      <TouchableOpacity style={styles.fab} onPress={() => router.push('/group/new')}>
        <MessageSquarePlus color="#ffffff" size={24} />
      </TouchableOpacity>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: palette.bgPanel,
    },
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
    },
    avatarText: {
      color: '#ffffff',
      fontSize: 20,
      fontWeight: 'bold',
    },
    chatDetails: {
      flex: 1,
    },
    chatHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginBottom: 4,
    },
    chatName: {
      color: palette.textPrimary,
      fontSize: 16,
      fontWeight: '500',
    },
    chatTime: {
      color: palette.textSecondary,
      fontSize: 12,
    },
    lastMessage: {
      color: palette.textSecondary,
      fontSize: 14,
    },
    emptyContainer: {
      padding: 40,
      alignItems: 'center',
    },
    emptyTitle: {
      color: palette.textPrimary,
      fontSize: 18,
      fontWeight: '600',
      marginBottom: 6,
    },
    emptySubtitle: {
      color: palette.textSecondary,
      fontSize: 13,
      textAlign: 'center',
      marginBottom: 16,
      lineHeight: 20,
    },
    actionBtn: {
      backgroundColor: palette.primaryColor.primary,
      paddingHorizontal: 18,
      paddingVertical: 10,
      borderRadius: 20,
    },
    actionBtnText: {
      color: '#ffffff',
      fontWeight: '600',
      fontSize: 13,
    },
    fab: {
      position: 'absolute',
      bottom: 24,
      right: 24,
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: palette.primaryColor.primary,
      justifyContent: 'center',
      alignItems: 'center',
      elevation: 6,
      shadowColor: palette.primaryColor.primary,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.35,
      shadowRadius: 8,
    },
  });

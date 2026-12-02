import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { apiClient } from '../_layout';
import { Conversation, ThemePalette } from '@messenger/shared';
import { useMobileTheme } from '../../lib/theme';

export default function ArchivedScreen() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const router = useRouter();
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  useEffect(() => {
    apiClient.getConversations(true).then((res) => {
      if (res.success && res.data) {
        setConversations(res.data);
      }
    });
  }, []);

  return (
    <View style={styles.container}>
      <FlatList
        data={conversations}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Text style={styles.emptyText}>No archived chats</Text>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.item}
            onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })}
          >
            <Text style={styles.title}>{item.name || 'Private Chat'}</Text>
          </TouchableOpacity>
        )}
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
      padding: 16,
      backgroundColor: palette.bgHeader,
      borderRadius: 12,
      borderWidth: 0.5,
      borderColor: palette.border,
      marginBottom: 8,
    },
    title: { color: palette.textPrimary, fontWeight: '500', fontSize: 15 },
  });

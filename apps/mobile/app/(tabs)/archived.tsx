import React, { useState, useEffect } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { apiClient } from '../_layout';
import { Conversation } from '@messenger/shared';

export default function ArchivedScreen() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const router = useRouter();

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

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111b21', padding: 16 },
  empty: { padding: 40, alignItems: 'center' },
  emptyText: { color: '#8696a0', fontSize: 14 },
  item: {
    padding: 16,
    backgroundColor: '#1f2c34',
    borderRadius: 12,
    borderWidth: 0.5,
    borderColor: '#222e35',
    marginBottom: 8,
  },
  title: { color: '#e9edef', fontWeight: '500', fontSize: 15 },
});

import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { apiClient, useAuth } from '../_layout';
import { Message } from '@messenger/shared';
import { Phone, Send } from 'lucide-react-native';

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const { user } = useAuth();
  const router = useRouter();

  const loadMessages = async () => {
    try {
      const res = await apiClient.getMessages(id);
      if (res.success && res.data) {
        setMessages(res.data.messages);
      }
    } catch {}
  };

  useEffect(() => {
    loadMessages();
  }, [id]);

  const handleSend = async () => {
    if (!text.trim()) return;
    const clientGeneratedId = `mob_${Date.now()}`;
    try {
      const res = await apiClient.sendMessage({
        conversationId: id,
        content: text.trim(),
        clientGeneratedId,
      });
      if (res.success && res.data) {
        setMessages((prev) => [res.data!, ...prev]);
        setText('');
      }
    } catch (err: any) {
      alert(err.message || 'Failed to send message');
    }
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={messages}
        inverted
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const isMe = item.senderId === user?.id;
          return (
            <View style={[styles.bubble, isMe ? styles.bubbleMe : styles.bubbleThem]}>
              <Text style={styles.bubbleText}>{item.content}</Text>
            </View>
          );
        }}
      />

      <View style={styles.inputContainer}>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="Message..."
          placeholderTextColor="#64748b"
        />
        <TouchableOpacity style={styles.sendBtn} onPress={handleSend}>
          <Send color="#ffffff" size={18} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#020617', padding: 12 },
  bubble: {
    maxWidth: '80%',
    padding: 12,
    borderRadius: 16,
    marginVertical: 4,
  },
  bubbleMe: {
    backgroundColor: '#16a34a',
    alignSelf: 'flex-end',
    borderBottomRightRadius: 2,
  },
  bubbleThem: {
    backgroundColor: '#1e293b',
    alignSelf: 'flex-start',
    borderBottomLeftRadius: 2,
  },
  bubbleText: { color: '#ffffff', fontSize: 14 },
  inputContainer: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 8,
  },
  input: {
    flex: 1,
    backgroundColor: '#0f172a',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#ffffff',
  },
  sendBtn: {
    backgroundColor: '#16a34a',
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
});


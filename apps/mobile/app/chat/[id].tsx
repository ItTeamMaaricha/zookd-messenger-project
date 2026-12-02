import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, FlatList, StyleSheet, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiClient, socketManager, useAuth } from '../_layout';
import { Conversation, ConversationType, Message } from '@messenger/shared';
import { ArrowLeft, Phone, Send, CheckCheck } from 'lucide-react-native';
import { mobileE2ee } from '../../lib/e2eeMobile';

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [text, setText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remoteTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { user } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      const next: Record<string, string> = {};
      for (const m of messages) {
        next[m.id] = await mobileE2ee.decryptMessage(user.id, m);
      }
      if (!cancelled) setDecryptedMap(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [messages, user?.id]);

  const loadData = async () => {
    try {
      const [msgRes, convRes] = await Promise.all([
        apiClient.getMessages(id),
        apiClient.getConversation(id),
      ]);
      if (msgRes.success && msgRes.data) {
        setMessages(msgRes.data.messages);
      }
      if (convRes.success && convRes.data) {
        setConversation(convRes.data);
      }
    } catch {}
  };

  useEffect(() => {
    loadData();

    // Connect socket and join conversation room for real-time delivery
    socketManager.connect().then(() => {
      socketManager.joinConversation(id);
    });

    const unNewMsg = socketManager.on('message:new', (newMsg: Message) => {
      if (newMsg.conversationId === id) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === newMsg.id || m.clientGeneratedId === newMsg.clientGeneratedId)) {
            return prev;
          }
          return [newMsg, ...prev];
        });
      }
    });

    const unTypingStart = socketManager.on('typing:start', ({ conversationId, userId: remoteUserId }: any) => {
      if (conversationId === id && remoteUserId !== user?.id) {
        setIsTyping(true);
        if (remoteTypingTimeoutRef.current) clearTimeout(remoteTypingTimeoutRef.current);
        remoteTypingTimeoutRef.current = setTimeout(() => {
          setIsTyping(false);
        }, 3000);
      }
    });

    const unTypingStop = socketManager.on('typing:stop', ({ conversationId, userId: remoteUserId }: any) => {
      if (conversationId === id && remoteUserId !== user?.id) {
        if (remoteTypingTimeoutRef.current) clearTimeout(remoteTypingTimeoutRef.current);
        setIsTyping(false);
      }
    });

    return () => {
      socketManager.leaveConversation(id);
      unNewMsg();
      unTypingStart();
      unTypingStop();
      if (remoteTypingTimeoutRef.current) clearTimeout(remoteTypingTimeoutRef.current);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, [id, user?.id]);

  const isGroup = conversation?.type === ConversationType.GROUP;
  const otherParticipant = conversation?.participants.find((p) => p.userId !== user?.id);
  const title = isGroup
    ? conversation?.name || 'Group Chat'
    : otherParticipant?.user?.profile?.displayName || 'Friend';
  const isOnline = !isGroup && otherParticipant?.user?.profile?.isOnline;

  const handleCall = async () => {
    if (!otherParticipant) {
      Alert.alert('Call Unavailable', 'Audio calling is available for 1-on-1 chats with friends.');
      return;
    }
    try {
      await apiClient.initiateCall(otherParticipant.userId, id);
    } catch {}
    router.push({
      pathname: '/call/[id]',
      params: {
        id,
        recipientId: otherParticipant.userId,
        name: title,
      },
    });
  };

  const handleTextChange = (val: string) => {
    setText(val);
    if (val.trim()) {
      socketManager.startTyping(id);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        socketManager.stopTyping(id);
        typingTimeoutRef.current = null;
      }, 2000);
    } else {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
      socketManager.stopTyping(id);
    }
  };

  const handleSend = async () => {
    if (!text.trim()) return;
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    socketManager.stopTyping(id);

    const clientGeneratedId = `mob_${Date.now()}`;
    const sentText = text.trim();
    setText('');

    try {
      let res;
      if (user) {
        const enc = await mobileE2ee.encryptMessage(
          apiClient,
          user.id,
          id,
          conversation?.type || ConversationType.PRIVATE,
          sentText
        );
        const useEncrypted = enc.envelopes.length > 0;
        res = await apiClient.sendMessage({
          conversationId: id,
          content: useEncrypted ? '[Encrypted Message]' : sentText,
          clientGeneratedId,
          isEncrypted: useEncrypted,
          senderDeviceId: enc.senderDeviceId,
          envelopes: enc.envelopes,
        });
      } else {
        res = await apiClient.sendMessage({
          conversationId: id,
          content: sentText,
          clientGeneratedId,
        });
      }
      if (res.success && res.data) {
        setDecryptedMap((prev) => ({ ...prev, [res.data!.id]: sentText }));
        setMessages((prev) => {
          if (prev.some((m) => m.id === res.data!.id || m.clientGeneratedId === res.data!.clientGeneratedId)) {
            return prev;
          }
          return [res.data!, ...prev];
        });
      }
    } catch (err: any) {
      Alert.alert('Send Failed', err.message || 'Failed to send message');
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* WhatsApp Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
            accessibilityLabel="Back"
          >
            <ArrowLeft color="#e9edef" size={22} />
          </TouchableOpacity>

          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{title[0]?.toUpperCase() || 'U'}</Text>
            {isOnline && <View style={styles.onlineBadge} />}
          </View>

          <View style={styles.headerInfo}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={[styles.headerSubtitle, (isOnline || isTyping) && styles.onlineSubtitle]}>
              {isTyping
                ? 'typing...'
                : isGroup
                ? `${conversation?.participants.length || 0} members`
                : isOnline
                ? 'online'
                : 'offline'}
            </Text>
          </View>
        </View>

        {/* Audio Call Button */}
        {!isGroup && otherParticipant && (
          <TouchableOpacity
            style={styles.callBtn}
            onPress={handleCall}
            accessibilityLabel="Audio Call"
          >
            <Phone color="#00a884" size={20} />
          </TouchableOpacity>
        )}
      </View>

      {/* Messages List on WhatsApp Dark Wallpaper */}
      <FlatList
        data={messages}
        inverted
        contentContainerStyle={styles.messagesList}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => {
          const isMe = item.senderId === user?.id;
          return (
            <View style={[styles.bubble, isMe ? styles.bubbleMe : styles.bubbleThem]}>
              <Text style={styles.bubbleText}>
                {decryptedMap[item.id] ?? item.content}
              </Text>
              <View style={styles.timeRow}>
                <Text style={styles.bubbleTime}>
                  {new Date(item.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                    hour12: true,
                  })}
                </Text>
                {isMe && (
                  <CheckCheck color="#53bdeb" size={14} style={{ marginLeft: 4 }} />
                )}
              </View>
            </View>
          );
        }}
      />

      {/* WhatsApp Style Bottom Input Bar */}
      <View style={[styles.inputContainer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <View style={styles.inputWrapper}>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={handleTextChange}
            placeholder="Message"
            placeholderTextColor="#8696a0"
          />
        </View>
        <TouchableOpacity style={styles.sendBtn} onPress={handleSend}>
          <Send color="#ffffff" size={18} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0b141a',
  },
  header: {
    height: 60,
    backgroundColor: '#1f2c34',
    borderBottomWidth: 0.5,
    borderBottomColor: '#222e35',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  backBtn: {
    padding: 6,
    marginRight: 4,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#6b7c85',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    position: 'relative',
  },
  avatarText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  onlineBadge: {
    position: 'absolute',
    bottom: -1,
    right: -1,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#25d366',
    borderWidth: 1.5,
    borderColor: '#1f2c34',
  },
  headerInfo: {
    flex: 1,
  },
  headerTitle: {
    color: '#e9edef',
    fontSize: 16,
    fontWeight: '500',
  },
  headerSubtitle: {
    color: '#8696a0',
    fontSize: 12,
  },
  onlineSubtitle: {
    color: '#00a884',
    fontWeight: '500',
  },
  callBtn: {
    padding: 10,
  },
  messagesList: {
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  bubble: {
    maxWidth: '82%',
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 6,
    borderRadius: 10,
    marginVertical: 3,
  },
  bubbleMe: {
    backgroundColor: '#005c4b',
    alignSelf: 'flex-end',
    borderTopRightRadius: 2,
  },
  bubbleThem: {
    backgroundColor: '#202c33',
    alignSelf: 'flex-start',
    borderTopLeftRadius: 2,
  },
  bubbleText: {
    color: '#e9edef',
    fontSize: 15,
    lineHeight: 20,
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    marginTop: 2,
  },
  bubbleTime: {
    fontSize: 11,
    color: '#8696a0',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingTop: 6,
    backgroundColor: '#0b141a',
  },
  inputWrapper: {
    flex: 1,
    backgroundColor: '#202c33',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  input: {
    color: '#e9edef',
    fontSize: 15,
    padding: 0,
  },
  sendBtn: {
    backgroundColor: '#00a884',
    width: 46,
    height: 46,
    borderRadius: 23,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

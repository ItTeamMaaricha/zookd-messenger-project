import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { useAuth } from './context/AuthContext';
import { useSocket } from './context/SocketContext';
import { useNotifications } from './context/NotificationContext';
import { AuthScreen } from './components/auth/AuthScreen';
import { SubscriptionGate } from './components/auth/SubscriptionGate';
import { SidebarRail } from './components/layout/SidebarRail';
import { ChatList } from './components/chat/ChatList';
import { ChatWindow } from './components/chat/ChatWindow';
import { CallHistoryPanel } from './components/calls/CallHistoryPanel';
import { Conversation, Message, MessageType, ConversationType, DecryptedMediaPointer, E2eeEnvelopePayload, SOCKET_EVENTS } from '@messenger/shared';
import { APP_NAME } from './components/brand/BrandLogo';
import { webE2ee } from './lib/e2eeClient';
import { Phone } from 'lucide-react';

const FriendsModal = lazy(() =>
  import('./components/friends/FriendsModal').then((m) => ({ default: m.FriendsModal }))
);
const NewGroupModal = lazy(() =>
  import('./components/groups/NewGroupModal').then((m) => ({ default: m.NewGroupModal }))
);
const SettingsModal = lazy(() =>
  import('./components/settings/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const AudioCallModal = lazy(() =>
  import('./components/calls/AudioCallModal').then((m) => ({ default: m.AudioCallModal }))
);
const NotificationCenterModal = lazy(() =>
  import('./components/notifications/NotificationCenterModal').then((m) => ({
    default: m.NotificationCenterModal,
  }))
);

export const App: React.FC = () => {
  const { user, isLoading, api, refreshUser } = useAuth();
  const { socket } = useSocket();
  const { toastNotification, dismissToast, markRead } = useNotifications();

  const isSubscribed =
    Boolean(user) &&
    user?.subscriptionStatus === 'ACTIVE' &&
    (!user?.subscriptionExpiresAt || new Date(user.subscriptionExpiresAt) > new Date());

  const [currentTab, setCurrentTab] = useState<'CHATS' | 'FRIENDS' | 'ARCHIVED' | 'CALLS'>('CHATS');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loadingConversations, setLoadingConversations] = useState(true);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [typingConversations, setTypingConversations] = useState<Record<string, string>>({});
  const [toastNotice, setToastNotice] = useState<{ message: string; type: 'error' | 'info' } | null>(null);

  const showNotice = (message: string, type: 'error' | 'info' = 'error') => {
    setToastNotice({ message, type });
  };

  useEffect(() => {
    if (!toastNotice) return;
    const timer = setTimeout(() => setToastNotice(null), 4500);
    return () => clearTimeout(timer);
  }, [toastNotice]);

  // Modals
  const [isFriendsModalOpen, setIsFriendsModalOpen] = useState(false);
  const [isNewGroupModalOpen, setIsNewGroupModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isNotificationsModalOpen, setIsNotificationsModalOpen] = useState(false);

  // Coalesced & debounced conversation loader
  const inflightConvLoadRef = useRef<Promise<void> | null>(null);
  const convLoadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadConversations = async (): Promise<void> => {
    if (inflightConvLoadRef.current) {
      return inflightConvLoadRef.current;
    }
    const req = (async () => {
      try {
        const isArchived = currentTab === 'ARCHIVED';
        const res = await api.getConversations(isArchived);
        if (res.success && res.data) {
          setConversations(res.data);
        }
      } catch {}
    })().finally(() => {
      inflightConvLoadRef.current = null;
      setLoadingConversations(false);
    });
    inflightConvLoadRef.current = req;
    return req;
  };

  const scheduleLoadConversations = (delayMs = 250, onDone?: () => void) => {
    if (convLoadTimerRef.current) clearTimeout(convLoadTimerRef.current);
    convLoadTimerRef.current = setTimeout(() => {
      convLoadTimerRef.current = null;
      loadConversations().then(() => onDone?.());
    }, delayMs);
  };

  useEffect(() => {
    return () => {
      if (convLoadTimerRef.current) clearTimeout(convLoadTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (user && isSubscribed) {
      if (currentTab === 'CALLS') {
        setActiveConversationId(null);
        return;
      }
      loadConversations();
    } else {
      setConversations([]);
      setMessages([]);
      setActiveConversationId(null);
    }
  }, [user, isSubscribed, currentTab]);

  useEffect(() => {
    if (!socket) return;
    const unSub = socket.on(SOCKET_EVENTS.SUBSCRIPTION_UPDATED, () => {
      refreshUser();
    });
    const unFriendLimit = socket.on(SOCKET_EVENTS.USER_FRIEND_LIMIT_UPDATED, () => {
      refreshUser();
    });
    const unRel1 = socket.on(SOCKET_EVENTS.FRIEND_REQUEST_ACCEPTED, () => {
      scheduleLoadConversations();
      refreshUser();
    });
    const unRel2 = socket.on(SOCKET_EVENTS.FRIEND_REQUEST_REJECTED, () => {
      scheduleLoadConversations();
    });
    const unRel3 = socket.on(SOCKET_EVENTS.FRIEND_REQUEST_RECEIVED, () => {
      scheduleLoadConversations();
    });
    const unRel4 = socket.on(SOCKET_EVENTS.FRIEND_REMOVED, () => {
      scheduleLoadConversations();
      refreshUser();
    });
    const unRel5 = socket.on(SOCKET_EVENTS.USER_BLOCKED, () => {
      scheduleLoadConversations();
      refreshUser();
    });
    const unRel6 = socket.on(SOCKET_EVENTS.USER_UNBLOCKED, () => {
      scheduleLoadConversations();
    });
    return () => {
      unSub();
      unFriendLimit();
      unRel1();
      unRel2();
      unRel3();
      unRel4();
      unRel5();
      unRel6();
    };
  }, [socket]);

  // Load active conversation messages
  const loadMessages = async (convId: string) => {
    try {
      const res = await api.getMessages(convId);
      if (res.success && res.data && res.data.messages) {
        const chronological = res.data.messages.slice().reverse();
        setMessages(chronological);

        // Mark latest message from peer as read right away
        const latestIncoming = [...chronological].reverse().find((m) => m.senderId !== user?.id);
        if (latestIncoming && socket) {
          socket.markRead(latestIncoming.id, convId);
        }
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
        );
      }
    } catch (err) {
      console.error('Error loading messages:', err);
    }
  };

  useEffect(() => {
    if (activeConversationId) {
      setMessages([]);
      loadMessages(activeConversationId);
    } else {
      setMessages([]);
    }
  }, [activeConversationId]);

  // Join active conversation room and re-sync on socket reconnect
  useEffect(() => {
    if (!socket || !activeConversationId) return;
    socket.joinConversation(activeConversationId);
    const unReconnect = socket.on('connect', () => {
      socket.joinConversation(activeConversationId);
      loadMessages(activeConversationId);
    });
    return () => {
      unReconnect();
      socket.leaveConversation(activeConversationId);
    };
  }, [socket, activeConversationId]);

  // Real-time message & presence listeners (new, edit, delete, receipts, online/offline)
  useEffect(() => {
    if (!socket) return;

    const unNew = socket.on('message:new', (newMsg: Message) => {
      const isFromPeer = newMsg.senderId !== user?.id;
      if (isFromPeer) {
        socket.markDelivered(newMsg.id, newMsg.conversationId);
        setTypingConversations((prev) => {
          if (!prev[newMsg.conversationId]) return prev;
          const copy = { ...prev };
          delete copy[newMsg.conversationId];
          return copy;
        });
      }

      if (newMsg.conversationId === activeConversationId) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === newMsg.id || m.clientGeneratedId === newMsg.clientGeneratedId)) {
            return prev;
          }
          return [...prev, newMsg];
        });
        if (isFromPeer) {
          socket.markRead(newMsg.id, newMsg.conversationId);
        }
      }
      setConversations((prev) =>
        prev.map((c) =>
          c.id === newMsg.conversationId
            ? {
                ...c,
                lastMessage: newMsg,
                updatedAt: newMsg.createdAt,
                unreadCount:
                  newMsg.conversationId === activeConversationId
                    ? 0
                    : isFromPeer
                      ? (c.unreadCount || 0) + 1
                      : c.unreadCount,
              }
            : c
        )
      );
      scheduleLoadConversations(250, () => {
        if (newMsg.conversationId === activeConversationId) {
          setConversations((prev) =>
            prev.map((c) => (c.id === activeConversationId ? { ...c, unreadCount: 0 } : c))
          );
        }
      });
    });

    const unEdit = socket.on('message:edited', (editedMsg: Message) => {
      if (editedMsg.conversationId === activeConversationId) {
        setMessages((prev) => prev.map((m) => (m.id === editedMsg.id ? editedMsg : m)));
      }
      scheduleLoadConversations();
    });

    const unDelete = socket.on('message:deleted', ({ messageId, deleteForEveryone }: any) => {
      setMessages((prev) => {
        if (deleteForEveryone) {
          return prev.map((m) =>
            m.id === messageId
              ? { ...m, isDeletedForEveryone: true, isEncrypted: false, content: 'This message was deleted', attachments: [] }
              : m
          );
        }
        return prev.filter((m) => m.id !== messageId);
      });
      scheduleLoadConversations();
    });

    const unReaction = socket.on('message:reaction', ({ messageId, reactions }: any) => {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions } : m)));
    });

    const unPinned = socket.on('message:pinned', ({ messageId, isPinned }: any) => {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, isPinned } : m)));
    });

    const updateReceipt = ({ messageId, userId: receiptUserId, status, timestamp }: any) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          const existing = m.receipts || [];
          const hasStatus = existing.some((r) => r.userId === receiptUserId && r.status === status);
          if (hasStatus) return m;
          return {
            ...m,
            receipts: [
              ...existing,
              {
                id: `${messageId}_${receiptUserId}_${status}`,
                messageId,
                userId: receiptUserId,
                status,
                timestamp: timestamp || new Date().toISOString(),
              },
            ],
          };
        })
      );
    };

    const unDelivered = socket.on('message:delivered', updateReceipt);
    const unRead = socket.on('message:read', updateReceipt);

    const updatePeerOnline = (peerUserId: string, online: boolean) => {
      setConversations((prev) =>
        prev.map((conv) => ({
          ...conv,
          participants: conv.participants.map((p) =>
            p.userId === peerUserId && p.user?.profile
              ? { ...p, user: { ...p.user, profile: { ...p.user.profile, isOnline: online } } }
              : p
          ),
        }))
      );
    };

    const unOnline = socket.on('user:online', ({ userId: peerId }: any) => {
      if (peerId) updatePeerOnline(peerId, true);
    });
    const unOffline = socket.on('user:offline', ({ userId: peerId }: any) => {
      if (peerId) updatePeerOnline(peerId, false);
    });

    const unConvDeleted = socket.on(
      SOCKET_EVENTS.CONVERSATION_DELETED_PERMANENTLY,
      ({ conversationId, deletedByUserId }: { conversationId: string; deletedByUserId?: string }) => {
        if (user?.id) {
          webE2ee.clearCachedConversation(user.id, conversationId);
        }
        setConversations((prev) => prev.filter((c) => c.id !== conversationId));
        if (conversationId === activeConversationId) {
          setMessages((prev) => {
            if (user?.id) {
              const keys: string[] = [];
              for (const m of prev) {
                keys.push(m.id);
                if (m.clientGeneratedId) keys.push(m.clientGeneratedId);
              }
              webE2ee.clearCachedDecryptedMessages(user.id, keys);
            }
            return [];
          });
          setActiveConversationId(null);
        }
        if (deletedByUserId !== user?.id) {
          showNotice('Conversation and shared files were permanently deleted', 'info');
        }
      }
    );

    const unPrefsUpdated = socket.on(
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

    const unKeySyncFulfilled = socket.on(
      SOCKET_EVENTS.E2EE_KEY_SYNC_FULFILLED,
      (payload: { conversationId: string }) => {
        if (payload?.conversationId && payload.conversationId === activeConversationId) {
          loadMessages(activeConversationId);
        }
      }
    );

    return () => {
      unNew();
      unEdit();
      unDelete();
      unReaction();
      unPinned();
      unDelivered();
      unRead();
      unOnline();
      unOffline();
      unConvDeleted();
      unPrefsUpdated();
      unKeySyncFulfilled();
    };
  }, [socket, activeConversationId, user?.id]);

  // Global typing tracker for all conversations
  useEffect(() => {
    if (!socket) return;

    const unTypingStart = socket.on('typing:start', ({ conversationId, userId: remoteUserId, activity }: any) => {
      if (remoteUserId !== user?.id) {
        setTypingConversations((prev) => ({ ...prev, [conversationId]: activity || 'typing...' }));
      }
    });

    const unTypingStop = socket.on('typing:stop', ({ conversationId, userId: remoteUserId }: any) => {
      if (remoteUserId !== user?.id) {
        setTypingConversations((prev) => {
          const copy = { ...prev };
          delete copy[conversationId];
          return copy;
        });
      }
    });

    return () => {
      unTypingStart();
      unTypingStop();
    };
  }, [socket, user?.id]);

  const handleSendMessage = async (options: {
    content: string;
    type?: MessageType;
    replyToId?: string | null;
    forwardedFromId?: string | null;
    media?: DecryptedMediaPointer | null;
    plainAttachment?: { url: string; fileName: string; fileSize: number; mimeType: string } | null;
    targetConversationId?: string;
  }) => {
    const convId = options.targetConversationId || activeConversationId;
    if (!convId || !user) return;
    const convObj = conversations.find((c) => c.id === convId);
    const clientGeneratedId = `web_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    try {
      const encrypted = await webE2ee.encryptMessageForConversation(
        api,
        user.id,
        convId,
        convObj?.type || ConversationType.PRIVATE,
        {
          text: options.content,
          replyToId: options.replyToId || null,
          forwardedFromId: options.forwardedFromId || null,
          media: options.media || null,
        }
      );

      webE2ee.setCachedDecrypted(user.id, clientGeneratedId, encrypted.localPayload, undefined, convId);

      const useEncrypted = encrypted.envelopes.length > 0;
      const attached = options.media || options.plainAttachment || null;
      const res = await api.sendMessage({
        conversationId: convId,
        content: useEncrypted ? '[Encrypted Message]' : options.content,
        type: options.type || MessageType.TEXT,
        clientGeneratedId,
        replyToId: options.replyToId || null,
        forwardedFromId: options.forwardedFromId || null,
        isEncrypted: useEncrypted,
        senderDeviceId: encrypted.senderDeviceId,
        envelopes: encrypted.envelopes,
        mediaUrl: attached?.url || null,
        mediaFileName: attached?.fileName || null,
        mediaFileSize: attached?.fileSize || null,
        mediaMimeType: attached?.mimeType || null,
        mediaEncrypted: Boolean(options.media),
        mediaSha256: options.media?.ciphertextSha256B64 || null,
      });

      if (res.success && res.data) {
        webE2ee.setCachedDecrypted(user.id, res.data.id, encrypted.localPayload, res.data.updatedAt, convId);
        if (convId === activeConversationId) {
          setMessages((prev) => {
            if (prev.some((m) => m.id === res.data!.id || m.clientGeneratedId === res.data!.clientGeneratedId)) {
              return prev;
            }
            return [...prev, res.data!];
          });
        }
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, lastMessage: res.data!, updatedAt: res.data!.createdAt } : c))
        );
        scheduleLoadConversations();
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to send message';
      showNotice(msg, 'error');
      throw err;
    }
  };

  const handleEditMessage = async (messageId: string, content: string) => {
    if (!activeConversationId || !user) return;
    const existingMsg = messages.find((m) => m.id === messageId);
    if (
      existingMsg &&
      (existingMsg.type !== MessageType.TEXT ||
        (existingMsg.attachments && existingMsg.attachments.length > 0))
    ) {
      const msg = 'Only text messages can be edited';
      showNotice(msg, 'error');
      throw new Error(msg);
    }
    const convObj = conversations.find((c) => c.id === activeConversationId);
    try {
      const encrypted = await webE2ee.encryptMessageForConversation(
        api,
        user.id,
        activeConversationId,
        convObj?.type || ConversationType.PRIVATE,
        { text: content }
      );
      const useEncrypted = encrypted.envelopes.length > 0;
      const res = await api.editMessage(
        messageId,
        useEncrypted ? '[Encrypted Message]' : content,
        useEncrypted,
        encrypted.envelopes
      );
      if (res.success && res.data) {
        webE2ee.setCachedDecrypted(user.id, messageId, encrypted.localPayload, res.data.updatedAt, activeConversationId);
        setMessages((prev) => prev.map((m) => (m.id === messageId ? res.data! : m)));
        scheduleLoadConversations();
      } else {
        throw new Error(res.message || 'Failed to edit message');
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to edit message';
      showNotice(msg, 'error');
      throw err;
    }
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    try {
      const res = await api.toggleReaction(messageId, emoji);
      if (res.success && res.data) {
        setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions: res.data!.reactions } : m)));
      }
    } catch {}
  };

  const handlePinMessage = async (messageId: string, pinned: boolean) => {
    if (!activeConversationId) return;
    try {
      await api.pinMessage(activeConversationId, messageId, pinned);
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, isPinned: pinned } : m)));
    } catch {}
  };

  const handleStarMessage = async (messageId: string, starred: boolean) => {
    try {
      await api.starMessage(messageId, starred);
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, isStarred: starred } : m)));
    } catch {}
  };

  const handleForwardMessage = async (
    targetConversationId: string,
    payload: E2eeEnvelopePayload,
    sourceMessage: Message
  ) => {
    const firstAtt = sourceMessage.attachments?.[0];
    const plainAtt =
      !payload.media && firstAtt && !firstAtt.isEncrypted
        ? {
            url: firstAtt.url,
            fileName: firstAtt.fileName || 'Attachment',
            fileSize: firstAtt.fileSize || 0,
            mimeType: firstAtt.mimeType || 'application/octet-stream',
          }
        : null;
    await handleSendMessage({
      targetConversationId,
      content: payload.text,
      type: sourceMessage.type,
      forwardedFromId: sourceMessage.id,
      media: payload.media || null,
      plainAttachment: plainAtt,
    });
  };

  const handleDeleteMessage = async (messageId: string, deleteForEveryone: boolean) => {
    try {
      await api.deleteMessage(messageId, deleteForEveryone);
      if (deleteForEveryone) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? { ...m, isDeletedForEveryone: true, isEncrypted: false, content: 'This message was deleted', attachments: [] }
              : m
          )
        );
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      }
      scheduleLoadConversations();
    } catch (err: any) {
      showNotice(err.message || 'Failed to delete message', 'error');
    }
  };

  const handleArchiveToggle = async (conversationId: string, isArchived: boolean) => {
    try {
      if (isArchived) {
        await api.unarchiveConversation(conversationId);
      } else {
        await api.archiveConversation(conversationId);
      }
      await loadConversations();
      if (activeConversationId === conversationId) {
        setActiveConversationId(null);
      }
    } catch (err: any) {
      showNotice(err.message || 'Failed to toggle archive', 'error');
    }
  };

  const handlePinToggle = async (conversationId: string, currentlyPinned: boolean) => {
    try {
      await api.updateConversationPreferences(conversationId, { isPinned: !currentlyPinned });
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, isPinned: !currentlyPinned } : c))
      );
    } catch (err: any) {
      showNotice(err.message || 'Failed to pin/unpin chat', 'error');
    }
  };

  const handleMuteToggle = async (conversationId: string, currentlyMuted: boolean) => {
    try {
      await api.updateConversationPreferences(conversationId, { isMuted: !currentlyMuted });
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, isMuted: !currentlyMuted } : c))
      );
    } catch (err: any) {
      showNotice(err.message || 'Failed to mute/unmute chat', 'error');
    }
  };

  const handleMarkUnreadToggle = async (conversationId: string, markAsUnread: boolean) => {
    try {
      await api.updateConversationPreferences(conversationId, { markedUnread: markAsUnread });
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                markedUnread: markAsUnread,
                unreadCount: markAsUnread ? Math.max(1, c.unreadCount || 0) : 0,
              }
            : c
        )
      );
    } catch (err: any) {
      showNotice(err.message || 'Failed to update read status', 'error');
    }
  };

  const handleDeleteConversationFromList = async (conv: Conversation) => {
    try {
      const extraMediaUrls = new Set<string>();
      if (user?.id) {
        for (const u of webE2ee.getCachedMediaUrlsForConversation(user.id, conv.id)) {
          extraMediaUrls.add(u);
        }
      }
      if (conv.id === activeConversationId) {
        for (const m of messages) {
          const dec = user?.id ? webE2ee.decryptMessage(user.id, m) : null;
          if (dec?.media?.url) extraMediaUrls.add(dec.media.url);
          for (const att of m.attachments || []) {
            if (att.url) extraMediaUrls.add(att.url);
          }
        }
      }

      await api.deleteConversationPermanently(conv.id, Array.from(extraMediaUrls));
      if (user?.id) {
        webE2ee.clearCachedConversation(user.id, conv.id);
      }
      setConversations((prev) => prev.filter((c) => c.id !== conv.id));
      if (activeConversationId === conv.id) {
        setMessages([]);
        setActiveConversationId(null);
      }
      showNotice('Conversation and shared files permanently deleted', 'info');
    } catch (err: any) {
      showNotice(err.message || 'Failed to permanently delete conversation', 'error');
    }
  };

  const handleStartChatWithFriend = async (friendId: string) => {
    try {
      const res = await api.createPrivateConversation(friendId);
      if (res.success && res.data) {
        await loadConversations();
        setActiveConversationId(res.data.id);
      }
    } catch (err: any) {
      showNotice(err.message || 'Failed to start chat with friend', 'error');
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-wa-bg-panel flex flex-col items-center justify-center text-wa-green gap-4 select-none">
        <div className="w-10 h-10 border-2 border-wa-green border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-medium text-wa-text-secondary">{APP_NAME}</p>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  if (!isSubscribed) {
    return <SubscriptionGate />;
  }

  const activeConversation = conversations.find((c) => c.id === activeConversationId) || null;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-wa-bg-panel select-none font-sans">
      {/* 1. Sidebar Rail */}
      <SidebarRail
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        openFriendsModal={() => setIsFriendsModalOpen(true)}
        openNewGroupModal={() => setIsNewGroupModalOpen(true)}
        openSettingsModal={() => setIsSettingsModalOpen(true)}
        openNotificationsModal={() => setIsNotificationsModalOpen(true)}
        unreadCount={conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0)}
      />

      {/* 2. Chat List Column */}
      {currentTab === 'CALLS' ? (
        <CallHistoryPanel />
      ) : (
        <ChatList
          conversations={conversations}
          loading={loadingConversations}
          activeConversationId={activeConversationId}
          onSelectConversation={(id) => {
            setActiveConversationId(id);
            const target = conversations.find((c) => c.id === id);
            if (target?.markedUnread) {
              handleMarkUnreadToggle(id, false);
            }
          }}
          openNewGroupModal={() => setIsNewGroupModalOpen(true)}
          openFriendsModal={() => setIsFriendsModalOpen(true)}
          currentUserId={user.id}
          typingConversations={typingConversations}
          onPinToggle={handlePinToggle}
          onMuteToggle={handleMuteToggle}
          onMarkUnreadToggle={handleMarkUnreadToggle}
          onArchiveToggle={handleArchiveToggle}
          onDeleteConversationPermanently={handleDeleteConversationFromList}
        />
      )}

      {/* 3. Main Chat Viewport */}
      {currentTab === 'CALLS' ? (
        <section className="flex-1 min-w-0 flex items-center justify-center bg-wa-bg-panel text-center px-8">
          <div className="max-w-sm">
            <div className="mx-auto mb-4 w-16 h-16 rounded-full bg-wa-green/10 text-wa-green flex items-center justify-center">
              <Phone className="w-7 h-7" />
            </div>
            <h2 className="text-base font-semibold text-wa-text-primary">Your call history</h2>
            <p className="mt-2 text-sm text-wa-text-secondary">
              Select a recent call to call that contact again.
            </p>
          </div>
        </section>
      ) : (
        <ChatWindow
          conversation={activeConversation}
          conversations={conversations}
          messages={messages}
          onSendMessage={handleSendMessage}
          onEditMessage={handleEditMessage}
          onDeleteMessage={handleDeleteMessage}
          onArchiveToggle={handleArchiveToggle}
          onToggleReaction={handleToggleReaction}
          onPinMessage={handlePinMessage}
          onStarMessage={handleStarMessage}
          onForwardMessage={handleForwardMessage}
          onRefreshMessages={() => {
            if (activeConversationId) {
              loadMessages(activeConversationId);
            }
          }}
          onRelationshipChanged={() => {
            scheduleLoadConversations();
            refreshUser();
          }}
          onConversationDeleted={(convId) => {
            setConversations((prev) => prev.filter((c) => c.id !== convId));
            if (activeConversationId === convId) {
              setMessages([]);
              setActiveConversationId(null);
            }
            showNotice('Conversation and shared files permanently deleted', 'info');
          }}
        />
      )}

      {/* Modals & Audio Call Overlay */}
      <Suspense fallback={null}>
        {isFriendsModalOpen && (
          <FriendsModal
            isOpen={isFriendsModalOpen}
            onClose={() => setIsFriendsModalOpen(false)}
            onStartChat={handleStartChatWithFriend}
          />
        )}

        {isNewGroupModalOpen && (
          <NewGroupModal
            isOpen={isNewGroupModalOpen}
            onClose={() => setIsNewGroupModalOpen(false)}
            onGroupCreated={(group) => {
              scheduleLoadConversations();
              setActiveConversationId(group.id);
            }}
          />
        )}

        {isSettingsModalOpen && (
          <SettingsModal
            isOpen={isSettingsModalOpen}
            onClose={() => setIsSettingsModalOpen(false)}
          />
        )}

        {isNotificationsModalOpen && (
          <NotificationCenterModal
            isOpen={isNotificationsModalOpen}
            onClose={() => setIsNotificationsModalOpen(false)}
            onSelectConversation={(convId) => {
              setCurrentTab('CHATS');
              setActiveConversationId(convId);
            }}
            onOpenFriendsTab={() => setIsFriendsModalOpen(true)}
          />
        )}

        <AudioCallModal />
      </Suspense>

      {toastNotification && (
        <div
          onClick={() => {
            if (!toastNotification.isRead) void markRead(toastNotification.id);
            const convId = toastNotification.data?.conversationId;
            if (typeof convId === 'string') {
              setActiveConversationId(convId);
            } else {
              setIsNotificationsModalOpen(true);
            }
            dismissToast();
          }}
          className="fixed top-4 right-4 z-[55] max-w-sm bg-wa-bg-header border border-wa-green/60 text-wa-text-primary rounded-xl px-4 py-3 shadow-2xl cursor-pointer flex items-start justify-between gap-3"
        >
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-wa-green truncate">{toastNotification.title}</p>
            <p className="text-xs text-wa-text-secondary line-clamp-2 mt-0.5">{toastNotification.body}</p>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              dismissToast();
            }}
            className="text-wa-text-secondary hover:text-white text-xs px-1"
          >
            ✕
          </button>
        </div>
      )}

      {toastNotice && (
        <div
          role="alert"
          className={`fixed top-4 right-4 z-[60] max-w-sm rounded-xl px-4 py-3 border flex items-center justify-between gap-3 text-sm ${
            toastNotice.type === 'error'
              ? 'bg-rose-950/95 border-rose-500/60 text-rose-100'
              : 'bg-wa-bg-header border-wa-green/60 text-wa-text-primary'
          }`}
        >
          <span>{toastNotice.message}</span>
          <button
            type="button"
            onClick={() => setToastNotice(null)}
            className="text-xs opacity-75 hover:opacity-100 font-semibold"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
};


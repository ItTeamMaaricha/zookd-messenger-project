import React, { useState, useEffect } from 'react';
import { useAuth } from './context/AuthContext';
import { useSocket } from './context/SocketContext';
import { AuthScreen } from './components/auth/AuthScreen';
import { SidebarRail } from './components/layout/SidebarRail';
import { ChatList } from './components/chat/ChatList';
import { ChatWindow } from './components/chat/ChatWindow';
import { FriendsModal } from './components/friends/FriendsModal';
import { NewGroupModal } from './components/groups/NewGroupModal';
import { SettingsModal } from './components/settings/SettingsModal';
import { AudioCallModal } from './components/calls/AudioCallModal';
import { Conversation, Message, MessageType } from '@messenger/shared';
import { APP_NAME } from './components/brand/BrandLogo';

export const App: React.FC = () => {
  const { user, isLoading, api } = useAuth();
  const { socket } = useSocket();

  const [currentTab, setCurrentTab] = useState<'CHATS' | 'FRIENDS' | 'ARCHIVED'>('CHATS');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [typingConversations, setTypingConversations] = useState<Record<string, string>>({});

  // Modals
  const [isFriendsModalOpen, setIsFriendsModalOpen] = useState(false);
  const [isNewGroupModalOpen, setIsNewGroupModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);

  // Load conversations
  const loadConversations = async () => {
    try {
      const isArchived = currentTab === 'ARCHIVED';
      const res = await api.getConversations(isArchived);
      if (res.success && res.data) {
        setConversations(res.data);
      }
    } catch {}
  };

  useEffect(() => {
    if (user) {
      loadConversations();
    }
  }, [user, currentTab]);

  // Load active conversation messages
  const loadMessages = async (convId: string) => {
    try {
      const res = await api.getMessages(convId);
      if (res.success && res.data && res.data.messages) {
        setMessages(res.data.messages.slice().reverse()); // chronological order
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

  // Join active conversation room for targeted real-time delivery
  useEffect(() => {
    if (socket && activeConversationId) {
      socket.joinConversation(activeConversationId);
      return () => {
        socket.leaveConversation(activeConversationId);
      };
    }
  }, [socket, activeConversationId]);

  // Real-time message listener (new, edit, delete)
  useEffect(() => {
    if (!socket) return;

    const unNew = socket.on('message:new', (newMsg: Message) => {
      if (newMsg.conversationId === activeConversationId) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === newMsg.id || m.clientGeneratedId === newMsg.clientGeneratedId)) {
            return prev;
          }
          return [...prev, newMsg];
        });
      }
      loadConversations();
    });

    const unEdit = socket.on('message:edited', (editedMsg: Message) => {
      if (editedMsg.conversationId === activeConversationId) {
        setMessages((prev) => prev.map((m) => (m.id === editedMsg.id ? editedMsg : m)));
      }
      loadConversations();
    });

    const unDelete = socket.on('message:deleted', ({ messageId, deleteForEveryone }: any) => {
      setMessages((prev) => {
        if (deleteForEveryone) {
          return prev.map((m) =>
            m.id === messageId
              ? { ...m, isDeletedForEveryone: true, content: 'This message was deleted' }
              : m
          );
        }
        return prev.filter((m) => m.id !== messageId);
      });
      loadConversations();
    });

    return () => {
      unNew();
      unEdit();
      unDelete();
    };
  }, [socket, activeConversationId]);

  // Global typing tracker for all conversations
  useEffect(() => {
    if (!socket) return;

    const unTypingStart = socket.on('typing:start', ({ conversationId, userId: remoteUserId }: any) => {
      if (remoteUserId !== user?.id) {
        setTypingConversations((prev) => ({ ...prev, [conversationId]: 'typing' }));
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

  const handleSendMessage = async (
    content: string,
    replyToId?: string | null,
    mediaUrl?: string | null
  ) => {
    if (!activeConversationId) return;
    const clientGeneratedId = `web_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    try {
      const res = await api.sendMessage({
        conversationId: activeConversationId,
        content,
        clientGeneratedId,
        replyToId,
        type: mediaUrl ? MessageType.IMAGE : MessageType.TEXT,
      });

      if (res.success && res.data) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === res.data!.id || m.clientGeneratedId === res.data!.clientGeneratedId)) {
            return prev;
          }
          return [...prev, res.data!];
        });
        loadConversations();
      }
    } catch (err: any) {
      alert(err.message || 'Failed to send message');
    }
  };

  const handleEditMessage = async (messageId: string, content: string) => {
    try {
      const res = await api.editMessage(messageId, content);
      if (res.success && res.data) {
        setMessages((prev) => prev.map((m) => (m.id === messageId ? res.data! : m)));
      }
    } catch (err: any) {
      alert(err.message || 'Failed to edit message');
    }
  };

  const handleDeleteMessage = async (messageId: string, deleteForEveryone: boolean) => {
    try {
      await api.deleteMessage(messageId, deleteForEveryone);
      if (deleteForEveryone) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? { ...m, isDeletedForEveryone: true, content: 'This message was deleted' }
              : m
          )
        );
      } else {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      }
    } catch (err: any) {
      alert(err.message || 'Failed to delete message');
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
      alert(err.message || 'Failed to toggle archive');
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
      alert(err.message || 'Failed to start chat with friend');
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#111b21] flex flex-col items-center justify-center text-[#00a884] gap-4 select-none">
        <div className="w-10 h-10 border-2 border-[#00a884] border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-medium text-[#8696a0]">{APP_NAME}</p>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  const activeConversation = conversations.find((c) => c.id === activeConversationId) || null;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#111b21] select-none font-sans">
      {/* 1. Sidebar Rail */}
      <SidebarRail
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        openFriendsModal={() => setIsFriendsModalOpen(true)}
        openNewGroupModal={() => setIsNewGroupModalOpen(true)}
        openSettingsModal={() => setIsSettingsModalOpen(true)}
        unreadCount={0}
      />

      {/* 2. Chat List Column */}
      <ChatList
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={(id) => setActiveConversationId(id)}
        openNewGroupModal={() => setIsNewGroupModalOpen(true)}
        openFriendsModal={() => setIsFriendsModalOpen(true)}
        currentUserId={user.id}
        typingConversations={typingConversations}
      />

      {/* 3. Main Chat Viewport */}
      <ChatWindow
        conversation={activeConversation}
        messages={messages}
        onSendMessage={handleSendMessage}
        onEditMessage={handleEditMessage}
        onDeleteMessage={handleDeleteMessage}
        onArchiveToggle={handleArchiveToggle}
      />

      {/* Modals & Audio Call Overlay */}
      <FriendsModal
        isOpen={isFriendsModalOpen}
        onClose={() => setIsFriendsModalOpen(false)}
        onStartChat={handleStartChatWithFriend}
      />

      <NewGroupModal
        isOpen={isNewGroupModalOpen}
        onClose={() => setIsNewGroupModalOpen(false)}
        onGroupCreated={(group) => {
          loadConversations();
          setActiveConversationId(group.id);
        }}
      />

      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
      />

      <AudioCallModal />
    </div>
  );
};


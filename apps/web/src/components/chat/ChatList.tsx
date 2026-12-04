import React, { useState } from 'react';
import { Conversation, ConversationType, Message, MessageType } from '@messenger/shared';
import { Search, Users, CheckCheck, MessageSquarePlus, Filter } from 'lucide-react';
import { BrandLogo } from '../brand/BrandLogo';
import { webE2ee } from '../../lib/e2eeClient';

const formatLastMessagePreview = (currentUserId: string | undefined, lastMsg: Message): string => {
  if (lastMsg.isDeletedForEveryone) return 'This message was deleted';
  const decrypted = currentUserId ? webE2ee.decryptMessage(currentUserId, lastMsg) : null;
  const text = decrypted ? decrypted.text : lastMsg.content;
  const hasEncryptedLock =
    text === '🔒 Encrypted message' ||
    text === '🔒 Sent from another device' ||
    text.startsWith('🔒 Unable to decrypt');
  if (hasEncryptedLock) return text;

  const fileName = decrypted?.media?.fileName || lastMsg.attachments?.[0]?.fileName;
  if (lastMsg.type === MessageType.IMAGE) return fileName ? `📷 ${fileName}` : '📷 Photo';
  if (lastMsg.type === MessageType.VIDEO) return fileName ? `🎥 ${fileName}` : '🎥 Video';
  if (lastMsg.type === MessageType.VOICE || lastMsg.type === MessageType.AUDIO) return '🎤 Voice message';
  if (lastMsg.type === MessageType.FILE) return fileName ? `📎 ${fileName}` : `📎 ${text || 'Document'}`;
  return text;
};

interface ChatListProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  openNewGroupModal: () => void;
  openFriendsModal: () => void;
  currentUserId?: string;
  typingConversations?: Record<string, string>;
}

export const ChatList: React.FC<ChatListProps> = ({
  conversations,
  activeConversationId,
  onSelectConversation,
  openNewGroupModal,
  openFriendsModal,
  currentUserId,
  typingConversations = {},
}) => {
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'UNREAD' | 'GROUPS'>('ALL');

  const filtered = conversations.filter((c) => {
    // Filter chip check
    if (activeFilter === 'GROUPS' && c.type !== ConversationType.GROUP) return false;
    if (activeFilter === 'UNREAD' && !(c.unreadCount && c.unreadCount > 0)) return false;

    if (!search) return true;
    const query = search.toLowerCase();
    if (c.type === ConversationType.GROUP) {
      return c.name?.toLowerCase().includes(query);
    }
    const otherParticipant = c.participants.find((p) => p.userId !== currentUserId);
    return (
      otherParticipant?.user?.profile?.displayName.toLowerCase().includes(query) ||
      otherParticipant?.user?.profile?.username.toLowerCase().includes(query)
    );
  });

  return (
    <div className="w-[380px] md:w-[420px] bg-wa-bg-panel border-r border-wa-border flex flex-col h-full shrink-0 select-none">
      {/* 1. Top Header with Zookd Messenger Brand */}
      <div className="h-[60px] px-4 bg-wa-bg-header flex items-center justify-between border-b border-wa-border">
        <BrandLogo variant="full" size={26} />
        <div className="flex items-center gap-1 text-wa-text-secondary">
          <button
            onClick={openNewGroupModal}
            title="New community / group"
            className="p-2 hover:bg-wa-bg-active hover:text-wa-text-primary rounded-full transition-colors"
          >
            <Users className="w-5 h-5" />
          </button>
          <button
            onClick={openFriendsModal}
            title="New chat"
            className="p-2 hover:bg-wa-bg-active hover:text-wa-text-primary rounded-full transition-colors"
          >
            <MessageSquarePlus className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* 2. WhatsApp Search Bar */}
      <div className="p-3 bg-wa-bg-panel border-b border-wa-border/60 flex items-center gap-2">
        <div className="relative flex-1 bg-wa-bg-header rounded-lg flex items-center px-3 py-1.5">
          <Search className="w-4 h-4 text-wa-text-secondary mr-2 shrink-0" />
          <input
            type="text"
            placeholder="Search or start new chat"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-transparent text-sm text-wa-text-primary placeholder-wa-text-secondary focus:outline-none"
          />
        </div>
        <button
          title="Filter chats"
          className="p-2 text-wa-text-secondary hover:text-wa-text-primary rounded-lg hover:bg-wa-bg-header transition-colors shrink-0"
        >
          <Filter className="w-4 h-4" />
        </button>
      </div>

      {/* 3. Filter Chips (All, Unread, Groups) */}
      <div className="px-3 py-2 flex items-center gap-2 border-b border-wa-border/40 overflow-x-auto text-xs">
        <button
          onClick={() => setActiveFilter('ALL')}
          className={`px-3 py-1 rounded-full font-medium transition-colors ${
            activeFilter === 'ALL'
              ? 'bg-wa-green/20 text-wa-green'
              : 'bg-wa-bg-header text-wa-text-secondary hover:bg-wa-bg-active'
          }`}
        >
          All
        </button>
        <button
          onClick={() => setActiveFilter('UNREAD')}
          className={`px-3 py-1 rounded-full font-medium transition-colors ${
            activeFilter === 'UNREAD'
              ? 'bg-wa-green/20 text-wa-green'
              : 'bg-wa-bg-header text-wa-text-secondary hover:bg-wa-bg-active'
          }`}
        >
          Unread
        </button>
        <button
          onClick={() => setActiveFilter('GROUPS')}
          className={`px-3 py-1 rounded-full font-medium transition-colors ${
            activeFilter === 'GROUPS'
              ? 'bg-wa-green/20 text-wa-green'
              : 'bg-wa-bg-header text-wa-text-secondary hover:bg-wa-bg-active'
          }`}
        >
          Groups
        </button>
      </div>

      {/* 4. WhatsApp Conversations List */}
      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-wa-text-secondary">
            <p className="text-sm">No chats found</p>
            <button
              onClick={openFriendsModal}
              className="mt-3 text-xs text-wa-green hover:underline block mx-auto font-medium"
            >
              Start chatting with a friend
            </button>
          </div>
        ) : (
          filtered.map((c) => {
            const isGroup = c.type === ConversationType.GROUP;
            const otherParticipant = c.participants.find((p) => p.userId !== currentUserId);
            const title = isGroup ? c.name : otherParticipant?.user?.profile?.displayName || 'Friend';
            const avatar = isGroup ? c.avatarUrl : otherParticipant?.user?.profile?.avatarUrl;
            const isOnline = !isGroup && otherParticipant?.user?.profile?.isOnline;
            const isSelected = c.id === activeConversationId;
            const lastMsg = c.lastMessage;
            const isTyping = !!typingConversations[c.id];

            return (
              <div
                key={c.id}
                onClick={() => onSelectConversation(c.id)}
                className={`h-[72px] px-3.5 flex items-center gap-3.5 cursor-pointer transition-colors relative border-b border-wa-border/50 ${
                  isSelected
                    ? 'bg-wa-bg-active'
                    : 'hover:bg-wa-bg-header'
                }`}
              >
                {/* 48px Circular Avatar with WhatsApp green online ring */}
                <div className="relative shrink-0">
                  <div className="w-12 h-12 rounded-full overflow-hidden bg-[#6b7c85] flex items-center justify-center text-white font-medium text-lg">
                    {avatar ? (
                      <img src={avatar} alt={title || ''} className="w-full h-full object-cover" />
                    ) : (
                      title?.[0]?.toUpperCase() || 'C'
                    )}
                  </div>
                  {isOnline && (
                    <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-wa-green-light ring-2 ring-wa-bg-panel" />
                  )}
                </div>

                {/* Chat Summary Details */}
                <div className="flex-1 min-w-0 pr-1">
                  <div className="flex justify-between items-baseline mb-0.5">
                    <h3 className="text-[16px] font-normal text-wa-text-primary truncate">{title}</h3>
                    {lastMsg && (
                      <span className="text-[12px] text-wa-text-secondary shrink-0 ml-2">
                        {new Date(lastMsg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: true,
                        })}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[13.5px] text-wa-text-secondary truncate">
                    {isTyping ? (
                      <span className="text-wa-green-light font-normal animate-pulse">
                        {typingConversations[c.id] || 'typing...'}
                      </span>
                    ) : lastMsg ? (
                      <div className="flex items-center truncate">
                        {lastMsg.senderId === currentUserId && (
                          <CheckCheck className="w-4 h-4 text-[#53bdeb] mr-1 shrink-0" />
                        )}
                        <span className="truncate">
                          {formatLastMessagePreview(currentUserId, lastMsg)}
                        </span>
                      </div>
                    ) : (
                      <span className="text-wa-text-muted italic">No messages yet</span>
                    )}
                    {c.unreadCount && c.unreadCount > 0 ? (
                      <span className="ml-2 px-1.5 py-0.5 min-w-[20px] text-center rounded-full bg-wa-green text-white text-[11px] font-bold shrink-0">
                        {c.unreadCount}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

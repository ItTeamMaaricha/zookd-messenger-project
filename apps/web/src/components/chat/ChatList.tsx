import React, { useState } from 'react';
import { Conversation, ConversationType } from '@messenger/shared';
import { Search, Users, CheckCheck, MessageSquarePlus, Filter } from 'lucide-react';
import { BrandLogo } from '../brand/BrandLogo';
import { webE2ee } from '../../lib/e2eeClient';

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
    <div className="w-[380px] md:w-[420px] bg-[#111b21] border-r border-[#222e35] flex flex-col h-full shrink-0 select-none">
      {/* 1. Top Header with Zookd Messenger Brand */}
      <div className="h-[60px] px-4 bg-[#202c33] flex items-center justify-between border-b border-[#222e35]">
        <BrandLogo variant="full" size={26} />
        <div className="flex items-center gap-1 text-[#aebac1]">
          <button
            onClick={openNewGroupModal}
            title="New community / group"
            className="p-2 hover:bg-[#374248] hover:text-[#e9edef] rounded-full transition-colors"
          >
            <Users className="w-5 h-5" />
          </button>
          <button
            onClick={openFriendsModal}
            title="New chat"
            className="p-2 hover:bg-[#374248] hover:text-[#e9edef] rounded-full transition-colors"
          >
            <MessageSquarePlus className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* 2. WhatsApp Search Bar */}
      <div className="p-3 bg-[#111b21] border-b border-[#222e35]/60 flex items-center gap-2">
        <div className="relative flex-1 bg-[#202c33] rounded-lg flex items-center px-3 py-1.5">
          <Search className="w-4 h-4 text-[#8696a0] mr-2 shrink-0" />
          <input
            type="text"
            placeholder="Search or start new chat"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full bg-transparent text-sm text-[#e9edef] placeholder-[#8696a0] focus:outline-none"
          />
        </div>
        <button
          title="Filter chats"
          className="p-2 text-[#8696a0] hover:text-[#e9edef] rounded-lg hover:bg-[#202c33] transition-colors shrink-0"
        >
          <Filter className="w-4 h-4" />
        </button>
      </div>

      {/* 3. Filter Chips (All, Unread, Groups) */}
      <div className="px-3 py-2 flex items-center gap-2 border-b border-[#222e35]/40 overflow-x-auto text-xs">
        <button
          onClick={() => setActiveFilter('ALL')}
          className={`px-3 py-1 rounded-full font-medium transition-colors ${
            activeFilter === 'ALL'
              ? 'bg-[#00a884]/20 text-[#00a884]'
              : 'bg-[#202c33] text-[#8696a0] hover:bg-[#2a3942]'
          }`}
        >
          All
        </button>
        <button
          onClick={() => setActiveFilter('UNREAD')}
          className={`px-3 py-1 rounded-full font-medium transition-colors ${
            activeFilter === 'UNREAD'
              ? 'bg-[#00a884]/20 text-[#00a884]'
              : 'bg-[#202c33] text-[#8696a0] hover:bg-[#2a3942]'
          }`}
        >
          Unread
        </button>
        <button
          onClick={() => setActiveFilter('GROUPS')}
          className={`px-3 py-1 rounded-full font-medium transition-colors ${
            activeFilter === 'GROUPS'
              ? 'bg-[#00a884]/20 text-[#00a884]'
              : 'bg-[#202c33] text-[#8696a0] hover:bg-[#2a3942]'
          }`}
        >
          Groups
        </button>
      </div>

      {/* 4. WhatsApp Conversations List */}
      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-[#8696a0]">
            <p className="text-sm">No chats found</p>
            <button
              onClick={openFriendsModal}
              className="mt-3 text-xs text-[#00a884] hover:underline block mx-auto font-medium"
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
                className={`h-[72px] px-3.5 flex items-center gap-3.5 cursor-pointer transition-colors relative border-b border-[#222e35]/50 ${
                  isSelected
                    ? 'bg-[#2a3942]'
                    : 'hover:bg-[#202c33]'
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
                    <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-[#25d366] ring-2 ring-[#111b21]" />
                  )}
                </div>

                {/* Chat Summary Details */}
                <div className="flex-1 min-w-0 pr-1">
                  <div className="flex justify-between items-baseline mb-0.5">
                    <h3 className="text-[16px] font-normal text-[#e9edef] truncate">{title}</h3>
                    {lastMsg && (
                      <span className="text-[12px] text-[#8696a0] shrink-0 ml-2">
                        {new Date(lastMsg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: true,
                        })}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between text-[13.5px] text-[#8696a0] truncate">
                    {isTyping ? (
                      <span className="text-[#25d366] font-normal animate-pulse">typing...</span>
                    ) : lastMsg ? (
                      <div className="flex items-center truncate">
                        {lastMsg.senderId === currentUserId && (
                          <CheckCheck className="w-4 h-4 text-[#53bdeb] mr-1 shrink-0" />
                        )}
                        <span className="truncate">
                          {currentUserId ? webE2ee.decryptMessage(currentUserId, lastMsg).text : lastMsg.content}
                        </span>
                      </div>
                    ) : (
                      <span className="text-[#667781] italic">No messages yet</span>
                    )}
                    {c.unreadCount && c.unreadCount > 0 ? (
                      <span className="ml-2 px-1.5 py-0.5 min-w-[20px] text-center rounded-full bg-[#00a884] text-[#111b21] text-[11px] font-bold shrink-0">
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

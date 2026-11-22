import React, { useState } from 'react';
import { Conversation, ConversationType } from '@messenger/shared';
import { Search, Plus, Users, Check, CheckCheck } from 'lucide-react';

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

  const filtered = conversations.filter((c) => {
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
    <div className="w-80 md:w-96 bg-slate-900 border-r border-slate-800 flex flex-col h-full shrink-0">
      {/* Header */}
      <div className="p-4 border-b border-slate-800 flex items-center justify-between">
        <h2 className="text-xl font-bold text-white tracking-tight">Chats</h2>
        <div className="flex items-center gap-1">
          <button
            onClick={openNewGroupModal}
            title="Create Group"
            className="p-2 text-slate-400 hover:text-yellow-400 hover:bg-slate-800 rounded-lg transition-all"
          >
            <Users className="w-5 h-5" />
          </button>
          <button
            onClick={openFriendsModal}
            title="Add Friend & Start Chat"
            className="p-2 text-slate-400 hover:text-yellow-400 hover:bg-slate-800 rounded-lg transition-all"
          >
            <Plus className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="p-3 border-b border-slate-800/60">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-500" />
          <input
            type="text"
            placeholder="Search conversations..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-xl text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-yellow-500"
          />
        </div>
      </div>

      {/* Conversations List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/40">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-slate-500">
            <p className="text-sm">No conversations found</p>
            <button
              onClick={openFriendsModal}
              className="mt-3 text-xs text-yellow-400 hover:underline"
            >
              Start chat with a friend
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

            return (
              <div
                key={c.id}
                onClick={() => onSelectConversation(c.id)}
                className={`p-3.5 flex items-center gap-3 cursor-pointer transition-all ${
                  isSelected
                    ? 'bg-slate-800/80 border-l-4 border-yellow-500'
                    : 'hover:bg-slate-800/40'
                }`}
              >
                {/* Avatar with Online badge */}
                <div className="relative shrink-0">
                  <div className="w-12 h-12 rounded-full overflow-hidden bg-slate-800 flex items-center justify-center text-white font-bold">
                    {avatar ? (
                      <img src={avatar} alt={title || ''} className="w-full h-full object-cover" />
                    ) : (
                      title?.[0] || 'C'
                    )}
                  </div>
                  {isOnline && (
                    <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-yellow-500 ring-2 ring-slate-900" />
                  )}
                </div>

                {/* Details */}
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-baseline mb-1">
                    <h3 className="text-sm font-semibold text-white truncate">{title}</h3>
                    {lastMsg && (
                      <span className="text-[11px] text-slate-500 shrink-0 ml-2">
                        {new Date(lastMsg.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center text-xs text-slate-400 truncate">
                    {typingConversations[c.id] ? (
                      <span className="text-yellow-400 font-semibold animate-pulse">typing...</span>
                    ) : lastMsg ? (
                      <>
                        {lastMsg.senderId === currentUserId && (
                          <CheckCheck className="w-3.5 h-3.5 text-yellow-400 mr-1 shrink-0" />
                        )}
                        <span className="truncate">{lastMsg.content}</span>
                      </>
                    ) : (
                      <span className="text-slate-500 italic">No messages yet</span>
                    )}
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


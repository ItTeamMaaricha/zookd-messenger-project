import React, { useEffect, useState } from 'react';
import { Conversation, ConversationType, Message, MessageType } from '@messenger/shared';
import {
  Search,
  Users,
  CheckCheck,
  MessageSquarePlus,
  Filter,
  Pin,
  VolumeX,
  Volume2,
  Mail,
  MailOpen,
  Archive,
  Trash2,
  MoreVertical,
} from 'lucide-react';
import { BrandLogo } from '../brand/BrandLogo';
import { webE2ee } from '../../lib/e2eeClient';
import { useAuth } from '../../context/AuthContext';
import { ChatListSkeleton } from '../ui/LoadingSkeleton';

const formatLastMessagePreview = (currentUserId: string | undefined, lastMsg: Message): string => {
  if (lastMsg.isDeletedForEveryone) return 'This message was deleted';
  const decrypted = currentUserId ? webE2ee.decryptMessage(currentUserId, lastMsg) : null;
  const text = decrypted ? decrypted.text : lastMsg.content;
  const hasEncryptedLock =
    text === '🔒 Encrypted message' ||
    text === '🔒 Sent from another device' ||
    text === '🔒 Encrypted for another device' ||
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
  loading?: boolean;
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  openNewGroupModal: () => void;
  openFriendsModal: () => void;
  currentUserId?: string;
  typingConversations?: Record<string, string>;
  onPinToggle: (conversationId: string, isPinned: boolean) => void;
  onMuteToggle: (conversationId: string, isMuted: boolean) => void;
  onMarkUnreadToggle: (conversationId: string, unread: boolean) => void;
  onArchiveToggle: (conversationId: string, isArchived: boolean) => void;
  onDeleteConversationPermanently: (conversation: Conversation) => Promise<void>;
}

export const ChatList: React.FC<ChatListProps> = ({
  conversations,
  loading = false,
  activeConversationId,
  onSelectConversation,
  openNewGroupModal,
  openFriendsModal,
  currentUserId,
  typingConversations = {},
  onPinToggle,
  onMuteToggle,
  onMarkUnreadToggle,
  onArchiveToggle,
  onDeleteConversationPermanently,
}) => {
  const { api } = useAuth();
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'UNREAD' | 'GROUPS' | 'REQUESTS'>('ALL');
  const [menuConvId, setMenuConvId] = useState<string | null>(null);
  const [confirmDeleteConv, setConfirmDeleteConv] = useState<Conversation | null>(null);
  const [deleting, setDeleting] = useState(false);

  const pendingRequestCount = conversations.filter(
    (c) => c.type === ConversationType.PRIVATE && c.relationshipStatus === 'PENDING_RECEIVED'
  ).length;

  useEffect(() => {
    if (!menuConvId) return;
    const handleClickOutside = () => setMenuConvId(null);
    window.addEventListener('click', handleClickOutside);
    return () => window.removeEventListener('click', handleClickOutside);
  }, [menuConvId]);

  const filtered = conversations
    .filter((c) => {
      if (activeFilter === 'GROUPS' && c.type !== ConversationType.GROUP) return false;
      if (activeFilter === 'UNREAD' && !(c.unreadCount && c.unreadCount > 0) && !c.markedUnread) {
        return false;
      }
      if (
        activeFilter === 'REQUESTS' &&
        c.relationshipStatus !== 'PENDING_RECEIVED' &&
        c.relationshipStatus !== 'PENDING_SENT'
      ) {
        return false;
      }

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
    })
    .sort((a, b) => {
      const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
      if (pinDiff !== 0) return pinDiff;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

  const getConversationTitle = (conv: Conversation) => {
    if (conv.type === ConversationType.GROUP) return conv.name || 'Group';
    const other = conv.participants.find((p) => p.userId !== currentUserId);
    return other?.user?.profile?.displayName || 'Friend';
  };

  return (
    <div className="w-[380px] md:w-[420px] bg-wa-bg-panel border-r border-wa-border flex flex-col h-full shrink-0 select-none relative">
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

      {/* 2. Material You Pill Search Bar */}
      <div className="px-3.5 pt-3 pb-2.5 bg-wa-bg-panel flex items-center gap-2">
        <div className="relative flex-1 bg-wa-bg-input/90 border border-transparent focus-within:border-wa-green/60 focus-within:bg-wa-bg-header rounded-full flex items-center px-3.5 py-2 transition-all">
          <Search className="w-4 h-4 text-wa-text-secondary mr-2.5 shrink-0" />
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
          className="p-2.5 text-wa-text-secondary hover:text-wa-text-primary rounded-full bg-wa-bg-input/90 hover:bg-wa-bg-active transition-colors shrink-0"
        >
          <Filter className="w-4 h-4" />
        </button>
      </div>

      {/* 3. Material You Segmented Filter Chips */}
      <div className="px-3.5 pb-3 flex items-center gap-2 border-b border-wa-border overflow-x-auto text-xs">
        <button
          onClick={() => setActiveFilter('ALL')}
          className={`px-3.5 py-1.5 rounded-full font-semibold transition-colors ${
            activeFilter === 'ALL'
              ? 'bg-wa-green/20 text-wa-green'
              : 'bg-wa-bg-input/70 text-wa-text-secondary hover:bg-wa-bg-active'
          }`}
        >
          All
        </button>
        <button
          onClick={() => setActiveFilter('UNREAD')}
          className={`px-3.5 py-1.5 rounded-full font-semibold transition-colors ${
            activeFilter === 'UNREAD'
              ? 'bg-wa-green/20 text-wa-green'
              : 'bg-wa-bg-input/70 text-wa-text-secondary hover:bg-wa-bg-active'
          }`}
        >
          Unread
        </button>
        <button
          onClick={() => setActiveFilter('GROUPS')}
          className={`px-3.5 py-1.5 rounded-full font-semibold transition-colors shrink-0 ${
            activeFilter === 'GROUPS'
              ? 'bg-wa-green/20 text-wa-green'
              : 'bg-wa-bg-input/70 text-wa-text-secondary hover:bg-wa-bg-active'
          }`}
        >
          Groups
        </button>
        <button
          onClick={() => setActiveFilter('REQUESTS')}
          className={`px-3.5 py-1.5 rounded-full font-semibold transition-colors shrink-0 flex items-center gap-1.5 ${
            activeFilter === 'REQUESTS'
              ? 'bg-wa-green/20 text-wa-green'
              : 'bg-wa-bg-input/70 text-wa-text-secondary hover:bg-wa-bg-active'
          }`}
        >
          <span>Requests</span>
          {pendingRequestCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-wa-green text-white text-[10px] font-bold">
              {pendingRequestCount}
            </span>
          )}
        </button>
      </div>

      {/* 4. Material You Inset Conversations List */}
      <div className="flex-1 overflow-y-auto py-1.5">
        {loading && conversations.length === 0 ? (
          <ChatListSkeleton />
        ) : filtered.length === 0 ? (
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
            const title = getConversationTitle(c);
            const rawAvatar = isGroup ? c.avatarUrl : otherParticipant?.user?.profile?.avatarUrl;
            const avatar = api.resolveMediaUrl(rawAvatar);
            const isOnline = !isGroup && otherParticipant?.user?.profile?.isOnline;
            const isSelected = c.id === activeConversationId;
            const lastMsg = c.lastMessage;
            const isTyping = !!typingConversations[c.id];
            const hasUnread = Boolean((c.unreadCount && c.unreadCount > 0) || c.markedUnread);
            const isMenuOpen = menuConvId === c.id;

            return (
              <div
                key={c.id}
                onClick={() => onSelectConversation(c.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setMenuConvId(c.id);
                }}
                className={`group h-[72px] mx-2 my-0.5 px-3 rounded-2xl flex items-center gap-3.5 cursor-pointer transition-colors relative ${
                  isSelected ? 'bg-wa-bg-active/90' : 'hover:bg-wa-bg-hover/70'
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
                  <div className="flex justify-between items-baseline mb-0.5 gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <h3 className="text-[16px] font-normal text-wa-text-primary truncate">{title}</h3>
                      {!isGroup && c.relationshipStatus === 'PENDING_RECEIVED' && (
                        <span className="px-1.5 py-0.5 rounded-full bg-wa-green/15 text-wa-green text-[10px] font-semibold shrink-0">
                          Request
                        </span>
                      )}
                      {!isGroup && c.relationshipStatus === 'PENDING_SENT' && (
                        <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-400 text-[10px] font-semibold shrink-0">
                          Pending
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 ml-2">
                      {lastMsg && (
                        <span
                          className={`text-[12px] ${
                            hasUnread ? 'text-wa-green font-medium' : 'text-wa-text-secondary'
                          }`}
                        >
                          {new Date(lastMsg.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: true,
                          })}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[13.5px] text-wa-text-secondary">
                    <div className="min-w-0 flex-1 truncate pr-2">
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
                      ) : c.relationshipStatus === 'PENDING_RECEIVED' ? (
                        <span className="text-wa-green font-medium italic">Sent you a friend request</span>
                      ) : c.relationshipStatus === 'PENDING_SENT' ? (
                        <span className="text-wa-text-muted italic">Request pending — send a message</span>
                      ) : (
                        <span className="text-wa-text-muted italic">No messages yet</span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {c.isMuted && (
                        <span title="Muted notifications" className="text-wa-text-secondary">
                          <VolumeX className="w-3.5 h-3.5" />
                        </span>
                      )}
                      {c.isPinned && (
                        <span title="Pinned chat" className="text-wa-text-secondary">
                          <Pin className="w-3.5 h-3.5 rotate-45" />
                        </span>
                      )}
                      {hasUnread && (
                        <span className="px-1.5 py-0.5 min-w-[20px] text-center rounded-full bg-wa-green text-white text-[11px] font-bold">
                          {c.unreadCount && c.unreadCount > 0 ? c.unreadCount : 1}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuConvId(isMenuOpen ? null : c.id);
                        }}
                        title="Chat options"
                        className={`p-1 rounded-full hover:bg-wa-bg-active text-wa-text-secondary hover:text-wa-text-primary transition-opacity ${
                          isMenuOpen ? 'opacity-100 bg-wa-bg-active' : 'opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* WhatsApp/Telegram Style Row Context Menu */}
                {isMenuOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-3 top-14 w-56 bg-wa-bg-header border border-wa-border rounded-xl py-1.5 z-40 text-sm"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setMenuConvId(null);
                        onPinToggle(c.id, !!c.isPinned);
                      }}
                      className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-wa-text-primary hover:bg-wa-bg-active transition-colors"
                    >
                      <Pin className="w-4 h-4 text-wa-text-secondary" />
                      <span>{c.isPinned ? 'Unpin chat' : 'Pin chat'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuConvId(null);
                        onMuteToggle(c.id, !!c.isMuted);
                      }}
                      className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-wa-text-primary hover:bg-wa-bg-active transition-colors"
                    >
                      {c.isMuted ? (
                        <Volume2 className="w-4 h-4 text-wa-text-secondary" />
                      ) : (
                        <VolumeX className="w-4 h-4 text-wa-text-secondary" />
                      )}
                      <span>{c.isMuted ? 'Unmute notifications' : 'Mute notifications'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuConvId(null);
                        onMarkUnreadToggle(c.id, !hasUnread);
                      }}
                      className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-wa-text-primary hover:bg-wa-bg-active transition-colors"
                    >
                      {hasUnread ? (
                        <MailOpen className="w-4 h-4 text-wa-text-secondary" />
                      ) : (
                        <Mail className="w-4 h-4 text-wa-text-secondary" />
                      )}
                      <span>{hasUnread ? 'Mark as read' : 'Mark as unread'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuConvId(null);
                        onArchiveToggle(c.id, !!c.isArchived);
                      }}
                      className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-wa-text-primary hover:bg-wa-bg-active transition-colors"
                    >
                      <Archive className="w-4 h-4 text-wa-text-secondary" />
                      <span>{c.isArchived ? 'Unarchive chat' : 'Archive chat'}</span>
                    </button>

                    <div className="my-1 border-t border-wa-border" />

                    <button
                      type="button"
                      onClick={() => {
                        setMenuConvId(null);
                        setConfirmDeleteConv(c);
                      }}
                      className="w-full px-3.5 py-2 flex items-center gap-2.5 text-left text-rose-400 hover:bg-rose-500/10 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete chat permanently</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Permanent Chat Delete Confirmation Modal */}
      {confirmDeleteConv && (
        <div
          className="fixed inset-0 bg-black/65 z-50 flex items-center justify-center p-4"
          onClick={() => !deleting && setConfirmDeleteConv(null)}
        >
          <div
            className="bg-wa-bg-header border border-wa-border rounded-2xl w-full max-w-sm p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 text-rose-400">
              <div className="w-10 h-10 rounded-full bg-rose-500/15 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-wa-text-primary">
                Delete chat with {getConversationTitle(confirmDeleteConv)}?
              </h3>
            </div>
            <p className="text-xs text-wa-text-secondary leading-5">
              This permanently erases the entire conversation, all messages, and all shared files/media from your account, {getConversationTitle(confirmDeleteConv)}&apos;s account, all connected devices, and the server. There is no backup or recovery.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDeleteConv(null)}
                className="px-4 py-2 rounded-lg bg-wa-bg-panel border border-wa-border text-xs font-medium text-wa-text-secondary hover:text-wa-text-primary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    await onDeleteConversationPermanently(confirmDeleteConv);
                    setConfirmDeleteConv(null);
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {deleting ? 'Deleting Everywhere...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

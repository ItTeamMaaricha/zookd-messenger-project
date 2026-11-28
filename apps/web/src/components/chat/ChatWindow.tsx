import React, { useState, useEffect, useRef } from 'react';
import { Conversation, Message, MessageType, ConversationType } from '@messenger/shared';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import {
  Phone,
  Archive,
  MoreVertical,
  Paperclip,
  Send,
  Check,
  CheckCheck,
  CornerUpLeft,
  Trash2,
  Edit2,
  X,
  Smile,
  Mic,
  Search,
  Lock,
  Laptop,
} from 'lucide-react';

interface ChatWindowProps {
  conversation: Conversation | null;
  messages: Message[];
  onSendMessage: (content: string, replyToId?: string | null, mediaUrl?: string | null) => void;
  onEditMessage: (messageId: string, content: string) => void;
  onDeleteMessage: (messageId: string, deleteForEveryone: boolean) => void;
  onArchiveToggle: (conversationId: string, isArchived: boolean) => void;
}

export const ChatWindow: React.FC<ChatWindowProps> = ({
  conversation,
  messages,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onArchiveToggle,
}) => {
  const { user, api } = useAuth();
  const { initiateAudioCall, socket } = useSocket();
  const [inputText, setInputText] = useState('');
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [isTyping, setIsTyping] = useState(false);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [activeMenuMessageId, setActiveMenuMessageId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remoteTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isGroup = conversation?.type === ConversationType.GROUP;
  const otherParticipant = conversation?.participants.find((p) => p.userId !== user?.id);
  const title = isGroup
    ? conversation?.name
    : otherParticipant?.user?.profile?.displayName || 'Friend';
  const subtitle = isTyping
    ? 'typing...'
    : isGroup
    ? `${conversation?.participants.length} members`
    : otherParticipant?.user?.profile?.isOnline
    ? 'online'
    : 'offline';

  // Listen for typing events
  useEffect(() => {
    if (!socket || !conversation) return;

    const unTypingStart = socket.on('typing:start', ({ conversationId, userId: remoteUserId }: any) => {
      if (conversationId === conversation.id && remoteUserId !== user?.id) {
        setIsTyping(true);
        setTypingUser(otherParticipant?.user?.profile?.displayName || 'Someone');

        if (remoteTypingTimeoutRef.current) clearTimeout(remoteTypingTimeoutRef.current);
        remoteTypingTimeoutRef.current = setTimeout(() => {
          setIsTyping(false);
          setTypingUser(null);
        }, 3500);
      }
    });

    const unTypingStop = socket.on('typing:stop', ({ conversationId, userId: remoteUserId }: any) => {
      if (conversationId === conversation.id && (remoteUserId === undefined || remoteUserId !== user?.id)) {
        if (remoteTypingTimeoutRef.current) clearTimeout(remoteTypingTimeoutRef.current);
        setIsTyping(false);
        setTypingUser(null);
      }
    });

    return () => {
      unTypingStart();
      unTypingStop();
      if (remoteTypingTimeoutRef.current) clearTimeout(remoteTypingTimeoutRef.current);
    };
  }, [socket, conversation?.id, user?.id, otherParticipant?.user?.profile?.displayName]);

  // Cleanup local typing on conversation change or unmount
  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
      if (socket && conversation) {
        socket.stopTyping(conversation.id);
      }
    };
  }, [conversation?.id]);

  // Auto scroll to bottom on new message or conversation change
  useEffect(() => {
    if (messages.length > 0 || isTyping) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isTyping, conversation?.id]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setInputText(val);

    if (socket && conversation) {
      if (val.trim()) {
        socket.startTyping(conversation.id);

        if (typingTimeoutRef.current) {
          clearTimeout(typingTimeoutRef.current);
        }
        typingTimeoutRef.current = setTimeout(() => {
          socket.stopTyping(conversation.id);
          typingTimeoutRef.current = null;
        }, 2000);
      } else {
        if (typingTimeoutRef.current) {
          clearTimeout(typingTimeoutRef.current);
          typingTimeoutRef.current = null;
        }
        socket.stopTyping(conversation.id);
      }
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    if (socket && conversation) {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
      socket.stopTyping(conversation.id);
    }

    if (editingMessage) {
      onEditMessage(editingMessage.id, inputText.trim());
      setEditingMessage(null);
    } else {
      onSendMessage(inputText.trim(), replyingTo?.id || null);
      setReplyingTo(null);
    }
    setInputText('');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await api.http.post('/media/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data.success && res.data.data) {
        onSendMessage(`[Attachment: ${file.name}]`, null, res.data.data.url);
      }
    } catch (err: any) {
      alert(err.message || 'File upload failed');
    }
  };

  // WhatsApp Web Empty State Screen
  if (!conversation) {
    return (
      <div className="flex-1 bg-[#111b21] border-l border-[#222e35] flex flex-col items-center justify-center p-8 text-center select-none relative">
        <div className="max-w-md flex flex-col items-center">
          <div className="w-64 h-44 mb-8 flex items-center justify-center text-[#00a884]">
            <div className="relative flex items-center justify-center">
              <Laptop className="w-36 h-36 text-[#3b4a54] stroke-1" />
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-16 h-16 rounded-full bg-[#202c33] border-2 border-[#00a884] flex items-center justify-center shadow-lg">
                  <Phone className="w-8 h-8 text-[#00a884]" />
                </div>
              </div>
            </div>
          </div>
          <h2 className="text-[32px] font-light text-[#e9edef] tracking-wide mb-3">
            WhatsApp Web
          </h2>
          <p className="text-[14px] text-[#8696a0] leading-6 mb-8 max-w-sm">
            Send and receive messages without keeping your phone online.
            Use WhatsApp on up to 4 linked devices and 1 phone at the same time.
          </p>
          <div className="flex items-center gap-2 text-xs text-[#667781] mt-8">
            <Lock className="w-3.5 h-3.5 text-[#667781]" />
            <span>End-to-end encrypted</span>
          </div>
        </div>
        <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-[#00a884]" />
      </div>
    );
  }

  return (
    <div className="flex-1 bg-[#0b141a] flex flex-col h-full relative overflow-hidden border-l border-[#222e35]">
      {/* 1. WhatsApp Top Chat Header */}
      <div className="h-[60px] px-4 bg-[#202c33] border-b border-[#222e35] flex items-center justify-between z-10 select-none shrink-0">
        <div className="flex items-center gap-3.5 cursor-pointer">
          <div className="relative">
            <div className="w-10 h-10 rounded-full bg-[#6b7c85] flex items-center justify-center text-white font-medium overflow-hidden text-base">
              {isGroup ? (
                conversation.avatarUrl ? (
                  <img src={conversation.avatarUrl} alt="" className="w-full h-full object-cover" />
                ) : (
                  'G'
                )
              ) : otherParticipant?.user?.profile?.avatarUrl ? (
                <img
                  src={otherParticipant.user.profile.avatarUrl}
                  alt=""
                  className="w-full h-full object-cover"
                />
              ) : (
                title?.[0]?.toUpperCase() || 'U'
              )}
            </div>
            {!isGroup && otherParticipant?.user?.profile?.isOnline && (
              <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#25d366] ring-2 ring-[#202c33]" />
            )}
          </div>

          <div className="min-w-0">
            <h3 className="text-[16px] font-normal text-[#e9edef] truncate leading-tight">
              {title}
            </h3>
            <p
              className={`text-[13px] leading-tight mt-0.5 truncate ${
                isTyping
                  ? 'text-[#25d366] font-normal animate-pulse'
                  : 'text-[#8696a0]'
              }`}
            >
              {subtitle}
            </p>
          </div>
        </div>

        {/* WhatsApp Header Actions */}
        <div className="flex items-center gap-3 text-[#aebac1]">
          {!isGroup && otherParticipant && (
            <button
              onClick={() => initiateAudioCall(otherParticipant.userId, conversation.id)}
              title="Voice call"
              className="p-2 hover:bg-[#374248] hover:text-[#e9edef] rounded-full transition-colors"
            >
              <Phone className="w-5 h-5" />
            </button>
          )}

          <button
            title="Search in chat"
            className="p-2 hover:bg-[#374248] hover:text-[#e9edef] rounded-full transition-colors"
          >
            <Search className="w-5 h-5" />
          </button>

          <button
            onClick={() => onArchiveToggle(conversation.id, !!conversation.isArchived)}
            title={conversation.isArchived ? 'Unarchive chat' : 'Archive chat'}
            className="p-2 hover:bg-[#374248] hover:text-[#e9edef] rounded-full transition-colors"
          >
            <Archive className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* 2. Messages Viewport with WhatsApp Doodle Wallpaper */}
      <div className="flex-1 overflow-y-auto px-6 md:px-16 py-4 space-y-2 whatsapp-chat-bg">
        {/* WhatsApp End-to-End Encryption Notice Badge */}
        <div className="flex justify-center my-3 select-none">
          <div className="bg-[#182229] border border-[#222e35]/70 text-[#ffd279] text-[12.5px] px-3.5 py-1.5 rounded-lg max-w-md text-center shadow-sm flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 text-[#ffd279] shrink-0" />
            <span className="text-[#ffd279]/90 text-[12px] leading-relaxed">
              Messages and calls are end-to-end encrypted. No one outside of this chat can read or listen to them.
            </span>
          </div>
        </div>

        {/* Date Divider (TODAY) */}
        <div className="flex justify-center my-2 select-none">
          <span className="bg-[#182229] text-[#8696a0] text-[11.5px] font-medium px-3 py-1 rounded-md shadow-sm uppercase tracking-wider">
            Today
          </span>
        </div>

        {/* Messages List */}
        {messages.length === 0 ? (
          <div className="flex justify-center my-6 select-none">
            <div className="bg-[#182229] text-[#8696a0] text-xs px-4 py-2 rounded-lg border border-[#222e35] text-center shadow-sm">
              No messages yet. Send a message to start the conversation!
            </div>
          </div>
        ) : (
          messages.map((m) => {
            const isMe = m.senderId === user?.id;
            const isDeleted = m.isDeletedForEveryone;

            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} group my-1`}
              >
                {/* Bubble Container */}
                <div
                  className={`relative max-w-[85%] md:max-w-[65%] px-3 py-1.5 rounded-lg shadow-sm text-[14.2px] leading-relaxed break-words select-text ${
                    isMe
                      ? 'bg-[#005c4b] text-[#e9edef] rounded-tr-none'
                      : 'bg-[#202c33] text-[#e9edef] rounded-tl-none'
                  }`}
                >
                  {/* Sender Name in Group Chats */}
                  {isGroup && !isMe && (
                    <span className="text-[12.5px] font-medium text-[#25d366] block mb-0.5">
                      {m.sender?.profile?.displayName || 'Member'}
                    </span>
                  )}

                  {/* Reply Quote Banner */}
                  {m.replyTo && !isDeleted && (
                    <div
                      className={`rounded p-2 text-xs border-l-4 border-[#25d366] mb-1.5 ${
                        isMe ? 'bg-[#025144]' : 'bg-[#182229]'
                      }`}
                    >
                      <span className="font-medium text-[#25d366] block text-[11px]">
                        {m.replyTo.sender?.profile?.displayName || 'Replied message'}
                      </span>
                      <span className="truncate block text-[#d1d7db]">{m.replyTo.content}</span>
                    </div>
                  )}

                  {/* Attachment if any */}
                  {m.attachments && m.attachments.length > 0 && !isDeleted && (
                    <div className="mb-2">
                      {m.attachments.map((att) => (
                        <div key={att.id} className="rounded-md overflow-hidden my-1 max-w-sm">
                          <img
                            src={att.url}
                            alt=""
                            className="max-h-60 rounded-md object-cover"
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = 'none';
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Message Content */}
                  <span className={`${isDeleted ? 'italic text-[#8696a0]' : ''}`}>
                    {m.content}
                  </span>

                  {/* Timestamp & WhatsApp Double Checkmarks */}
                  <span className="float-right inline-flex items-center gap-1 text-[11px] text-[#8696a0] ml-3 mt-1.5 select-none shrink-0">
                    {m.isEdited && !isDeleted && <span className="italic mr-0.5">edited</span>}
                    <span>
                      {new Date(m.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: true,
                      })}
                    </span>
                    {isMe && !isDeleted && (
                      <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb]" />
                    )}
                  </span>

                  {/* Hover Quick Actions Menu */}
                  {!isDeleted && (
                    <div
                      className={`absolute top-1 ${
                        isMe ? '-left-20' : '-right-20'
                      } hidden group-hover:flex items-center gap-1 bg-[#202c33] border border-[#222e35] rounded-md p-1 text-[#8696a0] shadow-lg z-20`}
                    >
                      <button
                        onClick={() => setReplyingTo(m)}
                        title="Reply"
                        className="p-1 hover:text-[#e9edef] hover:bg-[#374248] rounded transition-colors"
                      >
                        <CornerUpLeft className="w-3.5 h-3.5" />
                      </button>
                      {isMe && (
                        <>
                          <button
                            onClick={() => {
                              setEditingMessage(m);
                              setInputText(m.content);
                            }}
                            title="Edit"
                            className="p-1 hover:text-[#e9edef] hover:bg-[#374248] rounded transition-colors"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onDeleteMessage(m.id, true)}
                            title="Delete for everyone"
                            className="p-1 hover:text-rose-400 hover:bg-[#374248] rounded transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {/* Real-time typing bubble */}
        {isTyping && (
          <div className="flex items-center gap-2 text-xs text-[#25d366] bg-[#202c33] border border-[#222e35] px-3.5 py-2 rounded-lg rounded-tl-none w-fit shadow-sm my-2">
            <span className="font-normal">{typingUser || 'Friend'} is typing</span>
            <span className="flex items-center gap-1 ml-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#25d366] animate-bounce [animation-delay:-0.3s]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#25d366] animate-bounce [animation-delay:-0.15s]" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#25d366] animate-bounce" />
            </span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* 3. Reply / Edit Banner */}
      {replyingTo && (
        <div className="bg-[#202c33] px-4 py-2 border-t border-[#222e35] flex items-center justify-between text-xs text-[#e9edef]">
          <div className="border-l-4 border-[#25d366] pl-2.5">
            <span className="font-medium text-[#25d366] block">
              Replying to {replyingTo.sender?.profile?.displayName || 'Friend'}
            </span>
            <p className="truncate text-[#8696a0] max-w-md">{replyingTo.content}</p>
          </div>
          <button onClick={() => setReplyingTo(null)} className="text-[#8696a0] hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {editingMessage && (
        <div className="bg-[#202c33] px-4 py-2 border-t border-[#222e35] flex items-center justify-between text-xs text-[#e9edef]">
          <div className="border-l-4 border-[#00a884] pl-2.5">
            <span className="font-medium text-[#00a884] block">Editing Message</span>
            <p className="truncate text-[#8696a0] max-w-md">{editingMessage.content}</p>
          </div>
          <button onClick={() => setEditingMessage(null)} className="text-[#8696a0] hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4. WhatsApp Bottom Input Bar */}
      <form onSubmit={handleSend} className="px-4 py-2.5 bg-[#202c33] border-t border-[#222e35] flex items-center gap-2 shrink-0">
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileUpload}
          className="hidden"
          accept="image/*,audio/*,application/pdf"
        />

        {/* Emoji Button */}
        <button
          type="button"
          title="Emojis"
          className="p-2 text-[#8696a0] hover:text-[#d1d7db] rounded-full transition-colors shrink-0"
        >
          <Smile className="w-6 h-6" />
        </button>

        {/* Attachment Button */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Attach document or media"
          className="p-2 text-[#8696a0] hover:text-[#d1d7db] rounded-full transition-colors shrink-0"
        >
          <Paperclip className="w-6 h-6 rotate-45" />
        </button>

        {/* Text Input Container */}
        <div className="flex-1 bg-[#2a3942] rounded-lg px-4 py-2 flex items-center">
          <input
            type="text"
            value={inputText}
            onChange={handleInputChange}
            placeholder="Type a message"
            className="w-full bg-transparent text-[#d1d7db] placeholder-[#8696a0] text-[15px] focus:outline-none"
          />
        </div>

        {/* Voice Note Mic or WhatsApp Send Button */}
        {inputText.trim() ? (
          <button
            type="submit"
            className="p-2.5 bg-[#00a884] hover:bg-[#02906f] text-white rounded-full transition-all shadow-md shrink-0 flex items-center justify-center"
            title="Send"
          >
            <Send className="w-5 h-5 ml-0.5" />
          </button>
        ) : (
          <button
            type="button"
            title="Voice message"
            className="p-2.5 text-[#8696a0] hover:text-[#d1d7db] rounded-full transition-colors shrink-0"
          >
            <Mic className="w-6 h-6" />
          </button>
        )}
      </form>
    </div>
  );
};

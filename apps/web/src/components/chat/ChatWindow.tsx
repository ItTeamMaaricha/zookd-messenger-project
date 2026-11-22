import React, { useState, useEffect, useRef } from 'react';
import { Conversation, Message, MessageType, ConversationType } from '@messenger/shared';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import {
  PhoneCall,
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
  FileText,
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
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remoteTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isGroup = conversation?.type === ConversationType.GROUP;
  const otherParticipant = conversation?.participants.find((p) => p.userId !== user?.id);
  const title = isGroup ? conversation?.name : otherParticipant?.user?.profile?.displayName;
  const subtitle = isTyping
    ? isGroup
      ? `${typingUser || 'Someone'} is typing...`
      : 'typing...'
    : isGroup
    ? `${conversation?.participants.length} members`
    : otherParticipant?.user?.profile?.isOnline
    ? 'Online'
    : 'Offline';

  // Listen for typing events
  useEffect(() => {
    if (!socket || !conversation) return;

    const unTypingStart = socket.on('typing:start', ({ conversationId, userId: remoteUserId }: any) => {
      if (conversationId === conversation.id && remoteUserId !== user?.id) {
        setIsTyping(true);
        setTypingUser(otherParticipant?.user?.profile?.displayName || 'Someone');

        // Safety fallback: auto-clear after 3.5s if stop event was dropped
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

  // Auto scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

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

    // Immediately stop typing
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

  if (!conversation) {
    return (
      <div className="flex-1 bg-slate-950 flex flex-col items-center justify-center p-8 text-center text-slate-500">
        <div className="w-16 h-16 rounded-full bg-slate-900 flex items-center justify-center mb-4 text-yellow-500">
          <PhoneCall className="w-8 h-8" />
        </div>
        <h3 className="text-xl font-bold text-slate-300">Welcome to Messenger</h3>
        <p className="text-sm max-w-sm mt-1">
          Select a friend from the left sidebar to start a real-time private conversation or audio call.
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 bg-slate-950 flex flex-col h-full relative overflow-hidden">
      {/* Header */}
      <div className="h-16 px-6 bg-slate-900 border-b border-slate-800 flex items-center justify-between z-10">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center text-white font-bold overflow-hidden">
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
                title?.[0] || 'U'
              )}
            </div>
            {!isGroup && otherParticipant?.user?.profile?.isOnline && (
              <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-yellow-500 ring-2 ring-slate-900" />
            )}
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">{title}</h3>
            <p className={`text-xs ${isTyping ? 'text-yellow-400 font-semibold animate-pulse' : 'text-slate-400'}`}>
              {subtitle}
            </p>
          </div>
        </div>

        {/* Action icons */}
        <div className="flex items-center gap-2">
          {!isGroup && otherParticipant && (
            <button
              onClick={() => initiateAudioCall(otherParticipant.userId, conversation.id)}
              title="Start Audio Call (WebRTC)"
              className="p-2.5 bg-yellow-500/20 hover:bg-yellow-500/30 text-yellow-400 rounded-xl transition-all"
            >
              <PhoneCall className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={() => onArchiveToggle(conversation.id, !!conversation.isArchived)}
            title={conversation.isArchived ? 'Unarchive Chat' : 'Archive Chat'}
            className="p-2.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-xl transition-all"
          >
            <Archive className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Messages Viewport */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-slate-500 py-12">
            <div className="w-12 h-12 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center text-yellow-500 mb-3">
              <CheckCheck className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-300">No messages yet</p>
            <p className="text-xs text-slate-500 mt-1 max-w-xs">
              Say hello to start the conversation with {title}!
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const isMe = m.senderId === user?.id;
            const isDeleted = m.isDeletedForEveryone;

            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} group`}
              >
                {/* Message Bubble Container */}
                <div className="relative max-w-[75%] md:max-w-[60%]">
                  {/* Reply preview if replying */}
                  {m.replyTo && !isDeleted && (
                    <div className="bg-slate-900/80 rounded-t-lg p-2 text-xs border-l-2 border-yellow-500 mb-1 text-slate-300">
                      <span className="font-semibold text-yellow-400 block text-[10px]">
                        {m.replyTo.sender?.profile?.displayName || 'Replied message'}
                      </span>
                      <span className="truncate block">{m.replyTo.content}</span>
                    </div>
                  )}

                  <div
                    className={`px-4 py-2.5 rounded-2xl text-sm leading-relaxed shadow-sm ${
                      isMe
                        ? 'bg-yellow-500 text-slate-950 font-medium rounded-br-none'
                        : 'bg-slate-800 text-slate-100 rounded-bl-none'
                    } ${isDeleted ? 'italic text-slate-400' : ''}`}
                  >
                    {isGroup && !isMe && (
                      <span className="text-[11px] font-bold text-yellow-400 block mb-0.5">
                        {m.sender?.profile?.displayName}
                      </span>
                    )}

                    {/* Attachment if any */}
                    {m.attachments && m.attachments.length > 0 && !isDeleted && (
                      <div className="mb-2">
                        {m.attachments.map((att) => (
                          <div key={att.id} className="rounded-lg overflow-hidden my-1">
                            <img
                              src={att.url}
                              alt=""
                              className="max-h-48 rounded-lg object-cover"
                              onError={(e) => {
                                // If image fails, render file link
                                (e.target as HTMLElement).style.display = 'none';
                              }}
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    <p className="break-words">{m.content}</p>

                    {/* Timestamp & Receipts */}
                    <div
                      className={`flex items-center justify-end gap-1 text-[10px] mt-1 ${
                        isMe ? 'text-slate-900/70' : 'text-slate-400'
                      }`}
                    >
                      {m.isEdited && !isDeleted && <span className="italic mr-1">edited</span>}
                      <span>
                        {new Date(m.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      {isMe && !isDeleted && (
                        <CheckCheck className="w-3.5 h-3.5 text-slate-900" />
                      )}
                    </div>
                  </div>

                  {/* Hover Quick Actions */}
                  {!isDeleted && (
                    <div
                      className={`absolute top-0 ${
                        isMe ? '-left-20' : '-right-20'
                      } hidden group-hover:flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg p-1 text-slate-400 shadow-md`}
                    >
                    <button
                      onClick={() => setReplyingTo(m)}
                      title="Reply"
                      className="p-1 hover:text-yellow-400 rounded"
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
                          className="p-1 hover:text-yellow-400 rounded"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onDeleteMessage(m.id, true)}
                          title="Delete for Everyone"
                          className="p-1 hover:text-rose-400 rounded"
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
          <div className="flex items-center gap-2 text-xs text-yellow-400 bg-slate-900 border border-slate-800 px-3.5 py-2 rounded-2xl rounded-bl-none w-fit shadow-sm">
            <span className="font-medium">{typingUser || 'Friend'} is typing</span>
            <span className="flex items-center gap-1 ml-1">
              <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 animate-bounce [animation-delay:-0.3s]" />
              <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 animate-bounce [animation-delay:-0.15s]" />
              <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 animate-bounce" />
            </span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Reply Banner */}
      {replyingTo && (
        <div className="bg-slate-900 px-4 py-2 border-t border-slate-800 flex items-center justify-between text-xs text-slate-300">
          <div className="border-l-2 border-yellow-500 pl-2">
            <span className="font-semibold text-yellow-400">
              Replying to {replyingTo.sender?.profile?.displayName}
            </span>
            <p className="truncate text-slate-400 max-w-md">{replyingTo.content}</p>
          </div>
          <button onClick={() => setReplyingTo(null)} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Edit Banner */}
      {editingMessage && (
        <div className="bg-slate-900 px-4 py-2 border-t border-slate-800 flex items-center justify-between text-xs text-slate-300">
          <div className="border-l-2 border-amber-500 pl-2">
            <span className="font-semibold text-amber-400">Editing Message</span>
          </div>
          <button onClick={() => setEditingMessage(null)} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Input Form */}
      <form onSubmit={handleSend} className="p-3 bg-slate-900 border-t border-slate-800 flex items-center gap-2">
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileUpload}
          className="hidden"
          accept="image/*,audio/*,application/pdf"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Attach media or document"
          className="p-2.5 text-slate-400 hover:text-yellow-400 hover:bg-slate-800 rounded-xl transition-all shrink-0"
        >
          <Paperclip className="w-5 h-5" />
        </button>

        <input
          type="text"
          value={inputText}
          onChange={handleInputChange}
          placeholder="Type a message..."
          className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-yellow-500"
        />

        <button
          type="submit"
          disabled={!inputText.trim()}
          className="p-2.5 bg-yellow-500 hover:bg-yellow-400 text-slate-950 font-bold rounded-xl transition-all shadow-md shadow-yellow-500/30 disabled:opacity-40 shrink-0"
        >
          <Send className="w-5 h-5" />
        </button>
      </form>
    </div>
  );
};


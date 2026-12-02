import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Conversation,
  Message,
  MessageType,
  ConversationType,
  DecryptedMediaPointer,
  E2eeEnvelopePayload,
} from '@messenger/shared';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { webE2ee } from '../../lib/e2eeClient';
import { BrandLogo, BRAND_CONFIG } from '../brand/BrandLogo';
import {
  Phone,
  Archive,
  Paperclip,
  Send,
  CheckCheck,
  CornerUpLeft,
  Trash2,
  Edit2,
  X,
  Smile,
  Mic,
  Search,
  Lock,
  ShieldCheck,
  Pin,
  Star,
  Forward,
  Play,
  Pause,
  Download,
  FileText,
  Square,
  Users,
} from 'lucide-react';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '🎉'];

interface ChatWindowProps {
  conversation: Conversation | null;
  conversations: Conversation[];
  messages: Message[];
  onSendMessage: (options: {
    content: string;
    type?: MessageType;
    replyToId?: string | null;
    forwardedFromId?: string | null;
    media?: DecryptedMediaPointer | null;
  }) => Promise<void>;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string, deleteForEveryone: boolean) => Promise<void>;
  onArchiveToggle: (conversationId: string, isArchived: boolean) => void;
  onToggleReaction: (messageId: string, emoji: string) => Promise<void>;
  onPinMessage: (messageId: string, pinned: boolean) => Promise<void>;
  onStarMessage: (messageId: string, starred: boolean) => Promise<void>;
  onForwardMessage: (targetConversationId: string, payload: E2eeEnvelopePayload, sourceMessage: Message) => Promise<void>;
}

const EncryptedVoicePlayer: React.FC<{
  pointer: DecryptedMediaPointer;
  apiBaseUrl: string;
}> = ({ pointer, apiBaseUrl }) => {
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 1.5 | 2>(1);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(pointer.durationSeconds || 0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const loadAndToggle = async () => {
    if (!audioUrl) {
      setLoading(true);
      try {
        const url = await webE2ee.fetchAndDecryptMediaUrl(apiBaseUrl, pointer);
        setAudioUrl(url);
        const a = new Audio(url);
        a.playbackRate = speed;
        audioRef.current = a;
        a.onloadedmetadata = () => {
          if (isFinite(a.duration)) setDuration(Math.round(a.duration));
        };
        a.ontimeupdate = () => {
          if (a.duration) setProgress((a.currentTime / a.duration) * 100);
        };
        a.onended = () => {
          setPlaying(false);
          setProgress(0);
        };
        await a.play();
        setPlaying(true);
      } catch (err) {
        console.warn('Voice note decrypt/play failed:', err);
      } finally {
        setLoading(false);
      }
      return;
    }

    if (audioRef.current) {
      if (playing) {
        audioRef.current.pause();
        setPlaying(false);
      } else {
        await audioRef.current.play();
        setPlaying(true);
      }
    }
  };

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
    };
  }, []);

  const cycleSpeed = () => {
    setSpeed((prev) => (prev === 1 ? 1.5 : prev === 1.5 ? 2 : 1));
  };

  const bars = pointer.waveform?.length ? pointer.waveform : [30, 55, 80, 45, 70, 90, 40, 65, 50, 75, 40, 60];

  return (
    <div className="flex items-center gap-2.5 bg-black/20 rounded-xl px-3 py-2 min-w-[230px]">
      <button
        type="button"
        onClick={loadAndToggle}
        className="w-8 h-8 rounded-full bg-wa-green text-white flex items-center justify-center shrink-0"
      >
        {loading ? (
          <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
        ) : playing ? (
          <Pause className="w-4 h-4" />
        ) : (
          <Play className="w-4 h-4 ml-0.5" />
        )}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-end gap-0.5 h-5 mb-1">
          {bars.slice(0, 20).map((h, idx) => {
            const filled = (idx / Math.max(1, bars.slice(0, 20).length)) * 100 <= progress;
            return (
              <div
                key={idx}
                className={`flex-1 rounded-full transition-colors ${filled ? 'bg-wa-green-light' : 'bg-wa-text-secondary/40'}`}
                style={{ height: `${Math.max(20, Math.min(100, h))}%` }}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[10px] text-wa-text-secondary">
          <span>
            {Math.floor(duration / 60)}:{String(duration % 60).padStart(2, '0')}
          </span>
          <button
            type="button"
            onClick={cycleSpeed}
            className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-semibold"
          >
            {speed}x
          </button>
        </div>
      </div>
    </div>
  );
};

const EncryptedMediaCard: React.FC<{
  pointer: DecryptedMediaPointer;
  apiBaseUrl: string;
}> = ({ pointer, apiBaseUrl }) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const isImage = pointer.mimeType.startsWith('image/');
  const isVideo = pointer.mimeType.startsWith('video/');
  const isAudio = pointer.mimeType.startsWith('audio/');

  const startDecryptDownload = async () => {
    setLoading(true);
    setError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const url = await webE2ee.fetchAndDecryptMediaUrl(
        apiBaseUrl,
        pointer,
        (pct) => setProgress(pct),
        controller.signal
      );
      setObjectUrl(url);
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setError('Decryption failed');
      }
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  };

  useEffect(() => {
    if (isImage && !objectUrl && !loading) {
      startDecryptDownload();
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [pointer.url]);

  if (isAudio) {
    return <EncryptedVoicePlayer pointer={pointer} apiBaseUrl={apiBaseUrl} />;
  }

  if (isImage && objectUrl) {
    return (
      <div className="rounded-lg overflow-hidden my-1 max-w-xs">
        <img src={objectUrl} alt={pointer.fileName} className="max-h-64 rounded-lg object-cover" />
      </div>
    );
  }

  if (isVideo && objectUrl) {
    return (
      <div className="rounded-lg overflow-hidden my-1 max-w-xs">
        <video src={objectUrl} controls className="max-h-64 rounded-lg w-full" />
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 bg-black/10 border border-wa-border/50 rounded-xl px-3 py-2 my-1 min-w-[220px]">
      <FileText className="w-6 h-6 text-wa-green shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="text-xs font-medium text-wa-text-primary truncate">{pointer.fileName}</p>
        <p className="text-[10px] text-wa-text-secondary">
          {(pointer.fileSize / 1024).toFixed(1)} KB • AES-256-GCM
          {loading ? ` • ${progress}%` : error ? ` • ${error}` : ''}
        </p>
      </div>
      {loading ? (
        <button
          type="button"
          onClick={() => abortRef.current?.abort()}
          className="text-xs text-rose-400 hover:text-rose-300"
          title="Cancel download"
        >
          <X className="w-4 h-4" />
        </button>
      ) : objectUrl ? (
        <a
          href={objectUrl}
          download={pointer.fileName}
          className="p-1.5 rounded-lg bg-wa-green/20 text-wa-green hover:bg-wa-green/30"
          title="Save decrypted file"
        >
          <Download className="w-4 h-4" />
        </a>
      ) : (
        <button
          type="button"
          onClick={startDecryptDownload}
          className="p-1.5 rounded-lg bg-wa-green/20 text-wa-green hover:bg-wa-green/30"
          title="Decrypt & download"
        >
          <Download className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};

export const ChatWindow: React.FC<ChatWindowProps> = ({
  conversation,
  conversations,
  messages,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onArchiveToggle,
  onToggleReaction,
  onPinMessage,
  onStarMessage,
  onForwardMessage,
}) => {
  const { user, api } = useAuth();
  const { initiateAudioCall, initiateGroupAudioCall, socket } = useSocket();
  const [inputText, setInputText] = useState('');
  const [replyingTo, setReplyingTo] = useState<{ msg: Message; text: string } | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [isTyping, setIsTyping] = useState(false);
  const [typingUser, setTypingUser] = useState<string | null>(null);

  // New interactive features state
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [reactingMessageId, setReactingMessageId] = useState<string | null>(null);
  const [forwardingPayload, setForwardingPayload] = useState<{
    payload: E2eeEnvelopePayload;
    source: Message;
  } | null>(null);
  const [safetyNumber, setSafetyNumber] = useState<string | null>(null);
  const [showSafetyModal, setShowSafetyModal] = useState(false);

  // Encrypted upload state
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false);
  const [isRecordingLocked, setIsRecordingLocked] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [previewVoice, setPreviewVoice] = useState<{ blob: Blob; url: string; duration: number } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remoteTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const apiBaseUrl = (api.http.defaults.baseURL as string) || '';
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

  // Decrypt all messages once per render cycle
  const decryptedMap = useMemo(() => {
    const map = new Map<string, E2eeEnvelopePayload>();
    if (!user) return map;
    for (const m of messages) {
      map.set(m.id, webE2ee.decryptMessage(user.id, m));
    }
    return map;
  }, [messages, user?.id]);

  const pinnedMessages = useMemo(
    () => messages.filter((m) => m.isPinned && !m.isDeletedForEveryone),
    [messages]
  );

  const filteredMessages = useMemo(() => {
    if (!searchQuery.trim()) return messages;
    const q = searchQuery.toLowerCase();
    return messages.filter((m) => {
      const dec = decryptedMap.get(m.id);
      const text = dec?.text || m.content || '';
      const mediaName = dec?.media?.fileName || '';
      return text.toLowerCase().includes(q) || mediaName.toLowerCase().includes(q);
    });
  }, [messages, decryptedMap, searchQuery]);

  // Typing listener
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
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = setTimeout(() => {
          socket.stopTyping(conversation.id);
          typingTimeoutRef.current = null;
        }, 2000);
      } else {
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        socket.stopTyping(conversation.id);
      }
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !conversation) return;
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    socket?.stopTyping(conversation.id);

    const text = inputText.trim();
    setInputText('');
    setShowEmojiPicker(false);

    if (editingMessage) {
      await onEditMessage(editingMessage.id, text);
      setEditingMessage(null);
    } else {
      await onSendMessage({
        content: text,
        type: MessageType.TEXT,
        replyToId: replyingTo?.msg.id || null,
      });
      setReplyingTo(null);
    }
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    for (const file of files) {
      const controller = new AbortController();
      uploadAbortRef.current = controller;
      setUploadProgress(0);
      try {
        const pointer = await webE2ee.encryptAndUploadMedia(
          api,
          file,
          file.name,
          file.type || 'application/octet-stream',
          (pct) => setUploadProgress(pct),
          controller.signal
        );

        let msgType = MessageType.FILE;
        if (file.type.startsWith('image/')) msgType = MessageType.IMAGE;
        else if (file.type.startsWith('video/')) msgType = MessageType.VIDEO;
        else if (file.type.startsWith('audio/')) msgType = MessageType.AUDIO;

        await onSendMessage({
          content: file.name,
          type: msgType,
          media: pointer,
        });
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          alert(err.message || `Failed to encrypt/upload ${file.name}`);
        }
      } finally {
        setUploadProgress(null);
        uploadAbortRef.current = null;
      }
    }
  };

  const startVoiceRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      recordChunksRef.current = [];
      recorder.ondataavailable = (evt) => {
        if (evt.data.size > 0) recordChunksRef.current.push(evt.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
      };
      recorder.start(200);
      mediaRecorderRef.current = recorder;
      setIsRecording(true);
      setRecordSeconds(0);
      recordTimerRef.current = setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      alert('Microphone permission is required to record voice messages.');
    }
  };

  const stopVoiceRecording = (previewOnly: boolean) => {
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    const finalDur = Math.max(1, recordSeconds);

    recorder.onstop = async () => {
      recorder.stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(recordChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
      setIsRecording(false);
      setIsRecordingLocked(false);
      if (previewOnly) {
        setPreviewVoice({ blob, url: URL.createObjectURL(blob), duration: finalDur });
      } else {
        await sendVoiceBlob(blob, finalDur);
      }
    };
    recorder.stop();
  };

  const cancelVoiceRecording = () => {
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.onstop = () => recorder.stream.getTracks().forEach((t) => t.stop());
      recorder.stop();
    }
    setIsRecording(false);
    setIsRecordingLocked(false);
    setPreviewVoice(null);
  };

  const sendVoiceBlob = async (blob: Blob, durationSecs: number) => {
    setUploadProgress(0);
    try {
      const pointer = await webE2ee.encryptAndUploadMedia(
        api,
        blob,
        `voice_${Date.now()}.webm`,
        blob.type || 'audio/webm',
        (pct) => setUploadProgress(pct)
      );
      pointer.durationSeconds = durationSecs;
      pointer.waveform = Array.from({ length: 16 }, () => Math.floor(25 + Math.random() * 70));
      await onSendMessage({
        content: `Voice message (${durationSecs}s)`,
        type: MessageType.VOICE,
        media: pointer,
      });
      setPreviewVoice(null);
    } catch (err: any) {
      alert(err.message || 'Failed to send encrypted voice note');
    } finally {
      setUploadProgress(null);
    }
  };

  const openSafetyVerification = async () => {
    if (!user || !otherParticipant) return;
    setShowSafetyModal(true);
    const code = await webE2ee.getSafetyNumber(api, user.id, otherParticipant.userId);
    setSafetyNumber(code);
  };

  if (!conversation) {
    return (
      <div className="flex-1 bg-wa-bg-panel border-l border-wa-border flex flex-col items-center justify-center p-8 text-center select-none relative">
        <div className="max-w-md flex flex-col items-center">
          <div className="mb-6 flex items-center justify-center">
            <BrandLogo variant="icon" size={80} />
          </div>
          <h2 className="text-[32px] font-light text-wa-text-primary tracking-wide mb-3">
            <span className="font-extrabold text-wa-text-primary">zookd </span>
            <span className="font-light text-wa-green">messenger</span>
          </h2>
          <p className="text-[14px] text-wa-text-secondary leading-6 mb-8 max-w-sm">
            {BRAND_CONFIG.tagline} Connect with up to 100 verified friends with X3DH + Double Ratchet E2EE, encrypted media, voice notes, and P2P/SFU calls.
          </p>
          <div className="flex items-center gap-2 text-xs text-wa-text-muted mt-8">
            <Lock className="w-3.5 h-3.5 text-wa-green" />
            <span>End-to-end encrypted (X25519 + Double Ratchet + AES-256-GCM)</span>
          </div>
        </div>
        <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-wa-green" />
      </div>
    );
  }

  return (
    <div className="flex-1 bg-wa-bg-chat flex flex-col h-full relative overflow-hidden border-l border-wa-border">
      {/* 1. Chat Header */}
      <div className="h-[60px] px-4 bg-wa-bg-header border-b border-wa-border flex items-center justify-between z-10 select-none shrink-0">
        <div
          className="flex items-center gap-3.5 cursor-pointer min-w-0"
          onClick={() => !isGroup && openSafetyVerification()}
          title={!isGroup ? 'Verify E2EE safety number' : undefined}
        >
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
              <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-wa-green-light ring-2 ring-wa-bg-header" />
            )}
          </div>

          <div className="min-w-0">
            <h3 className="text-[16px] font-normal text-wa-text-primary truncate leading-tight flex items-center gap-1.5">
              {title}
              <Lock className="w-3.5 h-3.5 text-wa-green shrink-0" />
            </h3>
            <p className={`text-[13px] leading-tight mt-0.5 truncate ${isTyping ? 'text-wa-green-light' : 'text-wa-text-secondary'}`}>
              {subtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-wa-text-secondary">
          {!isGroup && otherParticipant ? (
            <button
              onClick={() => initiateAudioCall(otherParticipant.userId, conversation.id)}
              title="Voice call"
              className="p-2 hover:bg-wa-bg-active hover:text-wa-text-primary rounded-full transition-colors"
            >
              <Phone className="w-5 h-5" />
            </button>
          ) : isGroup ? (
            <button
              onClick={() => initiateGroupAudioCall(conversation.id)}
              title="Start group SFU voice call"
              className="p-2 hover:bg-wa-bg-active hover:text-wa-green rounded-full transition-colors flex items-center gap-1"
            >
              <Users className="w-4 h-4" />
              <Phone className="w-4 h-4" />
            </button>
          ) : null}

          <button
            onClick={() => {
              setShowSearch(!showSearch);
              setSearchQuery('');
            }}
            title="Search in chat"
            className={`p-2 rounded-full transition-colors ${
              showSearch ? 'bg-wa-green/20 text-wa-green' : 'hover:bg-wa-bg-active hover:text-wa-text-primary'
            }`}
          >
            <Search className="w-5 h-5" />
          </button>

          <button
            onClick={() => onArchiveToggle(conversation.id, !!conversation.isArchived)}
            title={conversation.isArchived ? 'Unarchive chat' : 'Archive chat'}
            className="p-2 hover:bg-wa-bg-active hover:text-wa-text-primary rounded-full transition-colors"
          >
            <Archive className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* In-Chat Decrypted Search Bar */}
      {showSearch && (
        <div className="px-4 py-2 bg-wa-bg-header border-b border-wa-border flex items-center gap-2 text-xs">
          <Search className="w-4 h-4 text-wa-text-secondary" />
          <input
            type="text"
            autoFocus
            placeholder="Search decrypted messages in this chat..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="flex-1 bg-transparent text-wa-text-primary focus:outline-none"
          />
          {searchQuery && (
            <span className="text-wa-text-secondary">{filteredMessages.length} matches</span>
          )}
          <button onClick={() => { setShowSearch(false); setSearchQuery(''); }} className="text-wa-text-secondary hover:text-wa-text-primary">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pinned Message Banner */}
      {pinnedMessages.length > 0 && (
        <div className="px-4 py-2 bg-wa-bg-header border-b border-wa-border flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <Pin className="w-3.5 h-3.5 text-wa-green shrink-0" />
            <span className="text-wa-text-primary truncate">
              {decryptedMap.get(pinnedMessages[pinnedMessages.length - 1].id)?.text ||
                pinnedMessages[pinnedMessages.length - 1].content}
            </span>
          </div>
          <button
            onClick={() => onPinMessage(pinnedMessages[pinnedMessages.length - 1].id, false)}
            className="text-wa-text-secondary hover:text-wa-text-primary ml-2"
            title="Unpin"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 2. Messages Viewport */}
      <div className="flex-1 overflow-y-auto px-6 md:px-16 py-4 space-y-2 whatsapp-chat-bg">
        <div className="flex justify-center my-3 select-none">
          <button
            type="button"
            onClick={() => !isGroup && openSafetyVerification()}
            className="bg-wa-bg-header border border-wa-border/70 text-amber-600 dark:text-[#ffd279] text-[12px] px-3.5 py-1.5 rounded-lg max-w-md text-center shadow-sm flex items-center gap-2 hover:border-wa-green/40"
          >
            <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-[#ffd279] shrink-0" />
            <span>
              Messages and attachments are end-to-end encrypted. Tap to verify safety numbers.
            </span>
          </button>
        </div>

        {filteredMessages.length === 0 ? (
          <div className="flex justify-center my-6 select-none">
            <div className="bg-wa-bg-header text-wa-text-secondary text-xs px-4 py-2 rounded-lg border border-wa-border text-center shadow-sm">
              {searchQuery ? 'No matching messages.' : 'No messages yet. Send an encrypted message to start!'}
            </div>
          </div>
        ) : (
          filteredMessages.map((m) => {
            const isMe = m.senderId === user?.id;
            const isDeleted = m.isDeletedForEveryone;
            const dec = decryptedMap.get(m.id);
            const displayText = isDeleted ? 'This message was deleted' : dec?.text ?? m.content;
            const mediaPointer = !isDeleted ? dec?.media : null;

            const groupedReactions: Record<string, number> = {};
            (m.reactions || []).forEach((r) => {
              groupedReactions[r.emoji] = (groupedReactions[r.emoji] || 0) + 1;
            });

            return (
              <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} group my-1`}>
                <div
                  className={`relative max-w-[85%] md:max-w-[65%] px-3 py-1.5 rounded-lg shadow-sm text-[14.2px] leading-relaxed break-words select-text ${
                    isMe
                      ? 'bg-wa-bubble-out text-wa-bubble-out-text rounded-tr-none'
                      : 'bg-wa-bubble-in text-wa-text-primary rounded-tl-none'
                  }`}
                >
                  {isGroup && !isMe && (
                    <span className="text-[12.5px] font-medium text-wa-green block mb-0.5">
                      {m.sender?.profile?.displayName || 'Member'}
                    </span>
                  )}

                  {m.forwardedFromId && !isDeleted && (
                    <span className={`text-[11px] italic flex items-center gap-1 mb-0.5 ${isMe ? 'text-wa-bubble-out-muted' : 'text-wa-text-secondary'}`}>
                      <Forward className="w-3 h-3" /> Forwarded
                    </span>
                  )}

                  {m.replyTo && !isDeleted && (
                    <div
                      className={`rounded p-2 text-xs border-l-4 border-wa-green mb-1.5 ${
                        isMe ? 'bg-black/15' : 'bg-wa-bg-panel'
                      }`}
                    >
                      <span className="font-medium text-wa-green block text-[11px]">
                        {m.replyTo.sender?.profile?.displayName || 'Replied message'}
                      </span>
                      <span className={`truncate block ${isMe ? 'text-wa-bubble-out-muted' : 'text-wa-text-secondary'}`}>
                        {decryptedMap.get(m.replyTo.id)?.text || m.replyTo.content}
                      </span>
                    </div>
                  )}

                  {/* Encrypted Attachment / Voice Note */}
                  {mediaPointer && (
                    <EncryptedMediaCard pointer={mediaPointer} apiBaseUrl={apiBaseUrl} />
                  )}

                  {/* Legacy unencrypted attachment fallback */}
                  {!mediaPointer && m.attachments && m.attachments.length > 0 && !isDeleted && (
                    <div className="mb-2">
                      {m.attachments.map((att) => (
                        <div key={att.id} className="rounded-md overflow-hidden my-1 max-w-sm">
                          <img src={att.url} alt="" className="max-h-60 rounded-md object-cover" />
                        </div>
                      ))}
                    </div>
                  )}

                  {(!mediaPointer || (displayText && displayText !== mediaPointer.fileName)) && (
                    <span className={`${isDeleted ? `italic ${isMe ? 'text-wa-bubble-out-muted' : 'text-wa-text-secondary'}` : ''}`}>{displayText}</span>
                  )}

                  <span className={`float-right inline-flex items-center gap-1 text-[11px] ml-3 mt-1.5 select-none shrink-0 ${isMe ? 'text-wa-bubble-out-muted' : 'text-wa-text-secondary'}`}>
                    {m.isPinned && !isDeleted && <Pin className="w-3 h-3 text-wa-green" />}
                    {m.isStarred && !isDeleted && <Star className="w-3 h-3 text-amber-400 fill-amber-400" />}
                    {m.isEdited && !isDeleted && <span className="italic mr-0.5">edited</span>}
                    <span>
                      {new Date(m.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: true,
                      })}
                    </span>
                    {isMe && !isDeleted && <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb]" />}
                  </span>

                  {/* Hover Action Bar */}
                  {!isDeleted && (
                    <div
                      className={`absolute -top-7 ${
                        isMe ? 'right-0' : 'left-0'
                      } hidden group-hover:flex items-center gap-0.5 bg-wa-bg-header border border-wa-border rounded-lg p-1 text-wa-text-secondary shadow-xl z-20`}
                    >
                      <button
                        onClick={() => setReactingMessageId(reactingMessageId === m.id ? null : m.id)}
                        title="React"
                        className="p-1 hover:text-wa-text-primary hover:bg-wa-bg-active rounded"
                      >
                        <Smile className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setReplyingTo({ msg: m, text: displayText })}
                        title="Reply"
                        className="p-1 hover:text-wa-text-primary hover:bg-wa-bg-active rounded"
                      >
                        <CornerUpLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setForwardingPayload({ payload: dec || { v: 1, text: displayText }, source: m })}
                        title="Forward"
                        className="p-1 hover:text-wa-text-primary hover:bg-wa-bg-active rounded"
                      >
                        <Forward className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onPinMessage(m.id, !m.isPinned)}
                        title={m.isPinned ? 'Unpin' : 'Pin'}
                        className="p-1 hover:text-wa-green hover:bg-wa-bg-active rounded"
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onStarMessage(m.id, !m.isStarred)}
                        title={m.isStarred ? 'Unstar' : 'Star'}
                        className="p-1 hover:text-amber-400 hover:bg-wa-bg-active rounded"
                      >
                        <Star className="w-3.5 h-3.5" />
                      </button>
                      {isMe && (
                        <>
                          <button
                            onClick={() => {
                              setEditingMessage(m);
                              setInputText(displayText);
                            }}
                            title="Edit"
                            className="p-1 hover:text-wa-text-primary hover:bg-wa-bg-active rounded"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onDeleteMessage(m.id, true)}
                            title="Delete for everyone"
                            className="p-1 hover:text-rose-400 hover:bg-wa-bg-active rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        onClick={() => onDeleteMessage(m.id, false)}
                        title="Delete for me"
                        className="p-1 hover:text-rose-300 hover:bg-wa-bg-active rounded text-[10px]"
                      >
                        Hide
                      </button>
                    </div>
                  )}

                  {/* Quick Reaction Selector */}
                  {reactingMessageId === m.id && (
                    <div className="absolute -top-14 right-0 bg-wa-bg-header border border-wa-bg-active rounded-full px-2 py-1 flex items-center gap-1 shadow-xl z-30">
                      {QUICK_EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          onClick={() => {
                            onToggleReaction(m.id, emoji);
                            setReactingMessageId(null);
                          }}
                          className="hover:scale-125 transition-transform text-base px-1"
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Reaction Badges */}
                {Object.keys(groupedReactions).length > 0 && (
                  <div className="flex items-center gap-1 mt-0.5 px-1">
                    {Object.entries(groupedReactions).map(([emoji, count]) => (
                      <button
                        key={emoji}
                        onClick={() => onToggleReaction(m.id, emoji)}
                        className="text-xs bg-wa-bg-header border border-wa-bg-active rounded-full px-2 py-0.5 text-wa-text-primary hover:border-wa-green"
                      >
                        {emoji} {count > 1 ? count : ''}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}

        {isTyping && (
          <div className="flex items-center gap-2 text-xs text-wa-green-light bg-wa-bg-header border border-wa-border px-3.5 py-2 rounded-lg rounded-tl-none w-fit shadow-sm my-2">
            <span>{typingUser || 'Friend'} is typing...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Upload Progress Banner */}
      {uploadProgress !== null && (
        <div className="bg-wa-bg-header px-4 py-2 border-t border-wa-border flex items-center justify-between text-xs text-wa-text-primary">
          <div className="flex-1 mr-3">
            <div className="flex justify-between mb-1">
              <span>Encrypting & uploading attachment...</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="h-1.5 bg-wa-bg-active rounded-full overflow-hidden">
              <div className="h-full bg-wa-green transition-all" style={{ width: `${uploadProgress}%` }} />
            </div>
          </div>
          <button
            type="button"
            onClick={() => uploadAbortRef.current?.abort()}
            className="text-rose-400 hover:text-rose-300 font-medium"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Reply / Edit Banner */}
      {replyingTo && (
        <div className="bg-wa-bg-header px-4 py-2 border-t border-wa-border flex items-center justify-between text-xs text-wa-text-primary">
          <div className="border-l-4 border-wa-green-light pl-2.5">
            <span className="font-medium text-wa-green-light block">
              Replying to {replyingTo.msg.sender?.profile?.displayName || 'Friend'}
            </span>
            <p className="truncate text-wa-text-secondary max-w-md">{replyingTo.text}</p>
          </div>
          <button onClick={() => setReplyingTo(null)} className="text-wa-text-secondary hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {editingMessage && (
        <div className="bg-wa-bg-header px-4 py-2 border-t border-wa-border flex items-center justify-between text-xs text-wa-text-primary">
          <div className="border-l-4 border-wa-green pl-2.5">
            <span className="font-medium text-wa-green block">Editing Encrypted Message</span>
            <p className="truncate text-wa-text-secondary max-w-md">
              {decryptedMap.get(editingMessage.id)?.text || editingMessage.content}
            </p>
          </div>
          <button onClick={() => { setEditingMessage(null); setInputText(''); }} className="text-wa-text-secondary hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Voice Note Preview Banner */}
      {previewVoice && (
        <div className="bg-wa-bg-header px-4 py-2.5 border-t border-wa-border flex items-center justify-between gap-3">
          <audio src={previewVoice.url} controls className="h-8 flex-1" />
          <button
            type="button"
            onClick={cancelVoiceRecording}
            className="px-3 py-1.5 rounded-lg bg-wa-bg-active text-rose-400 text-xs"
          >
            Discard
          </button>
          <button
            type="button"
            onClick={() => sendVoiceBlob(previewVoice.blob, previewVoice.duration)}
            className="px-3 py-1.5 rounded-lg bg-wa-green text-white text-xs font-medium"
          >
            Send Voice
          </button>
        </div>
      )}

      {/* Emoji Picker Bar */}
      {showEmojiPicker && (
        <div className="bg-wa-bg-header px-4 py-2 border-t border-wa-border flex items-center gap-2">
          {QUICK_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => setInputText((prev) => `${prev}${emoji}`)}
              className="text-xl hover:scale-125 transition-transform p-1"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* 4. Bottom Input Bar */}
      <form onSubmit={handleSend} className="px-4 py-2.5 bg-wa-bg-header border-t border-wa-border flex items-center gap-2 shrink-0">
        <input
          type="file"
          multiple
          ref={fileInputRef}
          onChange={handleFilesSelected}
          className="hidden"
          accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
        />

        {isRecording ? (
          <div className="flex-1 flex items-center justify-between bg-wa-bg-active rounded-xl px-4 py-2 text-sm text-wa-text-primary">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
              <span className="font-mono text-xs">
                Recording {Math.floor(recordSeconds / 60)}:{String(recordSeconds % 60).padStart(2, '0')}
              </span>
              {isRecordingLocked && <span className="text-[11px] text-wa-green">(Locked)</span>}
            </div>
            <div className="flex items-center gap-2">
              {!isRecordingLocked && (
                <button
                  type="button"
                  onClick={() => setIsRecordingLocked(true)}
                  className="text-xs px-2 py-1 rounded bg-wa-bg-header text-wa-green"
                >
                  Lock
                </button>
              )}
              <button
                type="button"
                onClick={cancelVoiceRecording}
                className="text-xs px-2 py-1 rounded bg-wa-bg-header text-rose-400"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => stopVoiceRecording(true)}
                className="text-xs px-2 py-1 rounded bg-wa-bg-header text-wa-text-primary"
                title="Preview recording"
              >
                <Square className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => stopVoiceRecording(false)}
                className="p-2 rounded-full bg-wa-green text-white"
                title="Send voice message"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setShowEmojiPicker(!showEmojiPicker)}
              title="Emojis"
              className={`p-2 rounded-full transition-colors shrink-0 ${
                showEmojiPicker ? 'text-wa-green' : 'text-wa-text-secondary hover:text-wa-text-secondary'
              }`}
            >
              <Smile className="w-6 h-6" />
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach encrypted document or media"
              className="p-2 text-wa-text-secondary hover:text-wa-text-secondary rounded-full transition-colors shrink-0"
            >
              <Paperclip className="w-6 h-6 rotate-45" />
            </button>

            <div className="flex-1 bg-wa-bg-active rounded-lg px-4 py-2 flex items-center">
              <input
                type="text"
                value={inputText}
                onChange={handleInputChange}
                placeholder="Type an encrypted message"
                className="w-full bg-transparent text-wa-text-secondary placeholder-wa-text-secondary text-[15px] focus:outline-none"
              />
            </div>

            {inputText.trim() ? (
              <button
                type="submit"
                className="p-2.5 bg-wa-green hover:bg-wa-green-dark text-white rounded-full transition-all shadow-md shrink-0 flex items-center justify-center"
                title="Send"
              >
                <Send className="w-5 h-5 ml-0.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={startVoiceRecording}
                title="Record encrypted voice message"
                className="p-2.5 text-wa-text-secondary hover:text-wa-green rounded-full transition-colors shrink-0"
              >
                <Mic className="w-6 h-6" />
              </button>
            )}
          </>
        )}
      </form>

      {/* Forward Message Modal */}
      {forwardingPayload && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-wa-bg-header border border-wa-border rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-wa-border flex items-center justify-between">
              <h3 className="text-sm font-medium text-wa-text-primary">Forward Encrypted Message To</h3>
              <button onClick={() => setForwardingPayload(null)} className="text-wa-text-secondary hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 max-h-72 overflow-y-auto space-y-1.5 bg-wa-bg-panel">
              {conversations.map((c) => {
                const label =
                  c.type === ConversationType.GROUP
                    ? c.name
                    : c.participants.find((p) => p.userId !== user?.id)?.user?.profile?.displayName || 'Chat';
                return (
                  <button
                    key={c.id}
                    onClick={async () => {
                      await onForwardMessage(c.id, forwardingPayload.payload, forwardingPayload.source);
                      setForwardingPayload(null);
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-xl bg-wa-bg-header hover:bg-wa-bg-active text-sm text-wa-text-primary"
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Safety Number Verification Modal */}
      {showSafetyModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-wa-bg-header border border-wa-border rounded-2xl w-full max-w-md p-6 text-center shadow-2xl space-y-4">
            <ShieldCheck className="w-12 h-12 text-wa-green mx-auto" />
            <h3 className="text-lg font-medium text-wa-text-primary">Verify Security Code</h3>
            <p className="text-xs text-wa-text-secondary">
              Compare this 60-digit safety number with {title} to verify end-to-end encryption keys:
            </p>
            <div className="bg-wa-bg-panel border border-wa-bg-active rounded-xl p-4 font-mono text-sm text-wa-green tracking-widest leading-7">
              {safetyNumber || 'Peer has not registered an active E2EE device key yet.'}
            </div>
            <button
              onClick={() => setShowSafetyModal(false)}
              className="w-full py-2.5 bg-wa-green hover:bg-wa-green-dark text-white rounded-lg text-sm font-medium"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import {
  Conversation,
  Message,
  MessageType,
  MessageStatus,
  ConversationType,
  DecryptedMediaPointer,
  E2eeEnvelopePayload,
  MESSAGE_EDIT_WINDOW_MINUTES,
  MESSAGE_DELETE_EVERYONE_WINDOW_HOURS,
  MAX_FRIENDS_LIMIT,
  SOCKET_EVENTS,
} from '@messenger/shared';
import { useAuth } from '../../context/AuthContext';
import { useSocket } from '../../context/SocketContext';
import { webE2ee } from '../../lib/e2eeClient';
import { BrandLogo, BRAND_CONFIG } from '../brand/BrandLogo';
import type { WebViewerMediaItem } from './MediaViewerModal';

const ContactProfileModal = lazy(() =>
  import('./ContactProfileModal').then((m) => ({ default: m.ContactProfileModal }))
);
const MediaViewerModal = lazy(() =>
  import('./MediaViewerModal').then((m) => ({ default: m.MediaViewerModal }))
);
import {
  Phone,
  Video,
  Archive,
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
  Maximize2,
  UserPlus,
  Ban,
  Clock,
  AlertTriangle,
  RefreshCw,
  KeyRound,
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
    plainAttachment?: { url: string; fileName: string; fileSize: number; mimeType: string } | null;
  }) => Promise<void>;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string, deleteForEveryone: boolean) => Promise<void>;
  onArchiveToggle: (conversationId: string, isArchived: boolean) => void;
  onToggleReaction: (messageId: string, emoji: string) => Promise<void>;
  onPinMessage: (messageId: string, pinned: boolean) => Promise<void>;
  onStarMessage: (messageId: string, starred: boolean) => Promise<void>;
  onForwardMessage: (targetConversationId: string, payload: E2eeEnvelopePayload, sourceMessage: Message) => Promise<void>;
  onRefreshMessages?: () => void;
  onConversationDeleted?: (conversationId: string) => void;
  onRelationshipChanged?: () => void;
}

const DEFAULT_VOICE_BARS = [
  28, 52, 78, 44, 68, 92, 38, 64, 50, 84, 36, 72, 58, 90, 42, 66, 80, 48, 70, 54, 86, 40, 62, 34,
];

const formatVoiceDuration = (secs: number): string => {
  const safe = Math.max(0, Math.round(secs));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
};

const EncryptedVoicePlayer: React.FC<{
  pointer?: DecryptedMediaPointer;
  plainUrl?: string;
  fileName?: string;
  isAudioFile?: boolean;
  apiBaseUrl: string;
  isMe?: boolean;
  onOpenViewer?: () => void;
}> = ({ pointer, plainUrl, fileName, isAudioFile = false, apiBaseUrl, isMe = false, onOpenViewer }) => {
  const [audioUrl, setAudioUrl] = useState<string | null>(plainUrl || null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 1.5 | 2>(1);
  const [progress, setProgress] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(pointer?.durationSeconds || 0);
  const [dragging, setDragging] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const waveRef = useRef<HTMLDivElement | null>(null);

  const initAudioElement = (srcUrl: string): HTMLAudioElement => {
    const a = new Audio(srcUrl);
    a.playbackRate = speed;
    a.onloadedmetadata = () => {
      if (isFinite(a.duration) && a.duration > 0) {
        setDuration(a.duration);
      }
    };
    a.ontimeupdate = () => {
      if (a.duration && isFinite(a.duration)) {
        setCurrentTime(a.currentTime);
        setProgress((a.currentTime / a.duration) * 100);
      }
    };
    a.onended = () => {
      setPlaying(false);
      setProgress(0);
      setCurrentTime(0);
    };
    audioRef.current = a;
    return a;
  };

  const ensureAudioReady = async (): Promise<HTMLAudioElement | null> => {
    if (audioRef.current) return audioRef.current;
    if (audioUrl) return initAudioElement(audioUrl);
    if (!pointer) return null;
    setLoading(true);
    try {
      const url = await webE2ee.fetchAndDecryptMediaUrl(apiBaseUrl, pointer);
      setAudioUrl(url);
      return initAudioElement(url);
    } catch (err) {
      console.warn('Voice note decrypt/play failed:', err);
      return null;
    } finally {
      setLoading(false);
    }
  };

  const loadAndToggle = async () => {
    const a = await ensureAudioReady();
    if (!a) return;
    if (playing) {
      a.pause();
      setPlaying(false);
    } else {
      await a.play();
      setPlaying(true);
    }
  };

  const seekByClientX = async (clientX: number) => {
    const el = waveRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const a = await ensureAudioReady();
    if (!a) return;
    const targetDuration = a.duration && isFinite(a.duration) ? a.duration : duration;
    if (targetDuration > 0) {
      const nextTime = ratio * targetDuration;
      a.currentTime = nextTime;
      setCurrentTime(nextTime);
      setProgress(ratio * 100);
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

  const rawBars = pointer?.waveform?.length ? pointer.waveform : DEFAULT_VOICE_BARS;
  const bars = useMemo(() => {
    const target = 24;
    return Array.from({ length: target }, (_, i) => {
      const srcIdx = Math.floor((i / target) * rawBars.length);
      return rawBars[srcIdx] ?? 45;
    });
  }, [rawBars]);

  const primaryTextClass = isMe ? 'text-wa-bubble-out-text' : 'text-wa-text-primary';
  const mutedTextClass = isMe ? 'text-wa-bubble-out-muted' : 'text-wa-text-secondary';
  const activeBarClass = isMe ? 'bg-white' : 'bg-wa-green-light';
  const inactiveBarClass = isMe ? 'bg-white/35' : 'bg-wa-text-secondary/35';
  const displayFileName = fileName || pointer?.fileName;

  return (
    <div className="bg-black/15 rounded-xl px-3 py-2 min-w-[245px] max-w-[310px] my-0.5">
      {isAudioFile && displayFileName && (
        <div className="flex items-center justify-between gap-2 mb-1.5 pb-1 border-b border-white/10">
          <button
            type="button"
            onClick={() => onOpenViewer?.()}
            className={`text-[11px] font-medium truncate text-left hover:underline ${primaryTextClass}`}
            title={`Open ${displayFileName} in media viewer`}
          >
            🎵 {displayFileName}
          </button>
          {(audioUrl || plainUrl) && (
            <a
              href={audioUrl || plainUrl}
              download={displayFileName}
              onClick={(e) => e.stopPropagation()}
              className={`p-1 rounded hover:bg-black/20 ${mutedTextClass}`}
              title={`Download ${displayFileName}`}
            >
              <Download className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}
      <div className="flex items-center gap-2.5">
      <button
        type="button"
        onClick={loadAndToggle}
        className="w-9 h-9 rounded-full bg-wa-green hover:bg-wa-green-dark text-white flex items-center justify-center shrink-0 shadow-sm transition-colors"
        title={playing ? 'Pause voice note' : 'Play voice note'}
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
        <div
          ref={waveRef}
          role="slider"
          aria-label="Audio playback progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
          onPointerDown={(e) => {
            setDragging(true);
            seekByClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (dragging) seekByClientX(e.clientX);
          }}
          onPointerUp={() => setDragging(false)}
          onPointerLeave={() => setDragging(false)}
          className="relative flex items-center gap-[2.5px] h-7 mb-1 cursor-pointer select-none touch-none"
        >
          {bars.map((h, idx) => {
            const threshold = ((idx + 0.5) / bars.length) * 100;
            const filled = threshold <= progress;
            return (
              <div
                key={idx}
                className={`flex-1 rounded-full transition-all duration-100 ${
                  filled ? activeBarClass : inactiveBarClass
                }`}
                style={{ height: `${Math.max(22, Math.min(100, h))}%` }}
              />
            );
          })}
          <span
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-wa-green-light ring-2 ring-white/80 shadow pointer-events-none transition-all duration-75"
            style={{ left: `${Math.max(2, Math.min(98, progress))}%` }}
          />
        </div>
        <div className={`flex items-center justify-between text-[10px] ${mutedTextClass}`}>
          <span className="font-mono">
            {playing || currentTime > 0
              ? formatVoiceDuration(currentTime)
              : formatVoiceDuration(duration)}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={cycleSpeed}
              className="px-1.5 py-0.5 rounded-md bg-black/20 hover:bg-black/30 text-[10px] font-semibold"
              title="Playback speed"
            >
              {speed}x
            </button>
            {onOpenViewer && (
              <button
                type="button"
                onClick={onOpenViewer}
                className="p-0.5 rounded bg-black/20 hover:bg-black/30"
                title="Open in media viewer"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>
      </div>
    </div>
  );
};

const resolveMediaUrl = (apiBaseUrl: string, rawUrl: string): string => {
  if (!rawUrl) return '';
  if (/^(https?:|blob:|data:)/i.test(rawUrl)) return rawUrl;
  const normalizedPath = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
  if (!apiBaseUrl || apiBaseUrl.startsWith('/')) {
    return normalizedPath;
  }
  try {
    const origin = new URL(apiBaseUrl).origin;
    return `${origin}${normalizedPath}`;
  } catch {
    return normalizedPath;
  }
};

const inferMimeType = (fileName?: string | null, mimeType?: string | null): string => {
  if (mimeType && mimeType !== 'application/octet-stream') return mimeType;
  const ext = (fileName || '').split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    bmp: 'image/bmp',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    mkv: 'video/x-matroska',
    avi: 'video/x-msvideo',
    m4v: 'video/mp4',
    '3gp': 'video/3gpp',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    flac: 'audio/flac',
    opus: 'audio/opus',
    wma: 'audio/x-ms-wma',
    amr: 'audio/amr',
    pdf: 'application/pdf',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    xls: 'application/vnd.ms-excel',
    csv: 'text/csv',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    txt: 'text/plain',
    zip: 'application/zip',
  };
  return map[ext] || mimeType || 'application/octet-stream';
};

const formatFileSize = (bytes?: number | null): string => {
  if (!bytes || bytes <= 0) return 'File';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const PlainAttachmentCard: React.FC<{
  attachment: {
    id: string;
    url: string;
    fileName?: string | null;
    fileSize?: number | null;
    mimeType?: string | null;
    isEncrypted?: boolean;
  };
  messageType?: MessageType;
  apiBaseUrl: string;
  isMe: boolean;
  onOpenViewer?: () => void;
  onRequestKeySync?: () => void;
}> = ({ attachment, messageType, apiBaseUrl, isMe, onOpenViewer, onRequestKeySync }) => {
  const fileName = attachment.fileName || 'Attachment';
  const effectiveMime = inferMimeType(fileName, attachment.mimeType);
  const resolvedUrl = resolveMediaUrl(apiBaseUrl, attachment.url);
  const extBadge = fileName.includes('.') ? fileName.split('.').pop()?.toUpperCase().slice(0, 6) : 'FILE';
  const primaryTextClass = isMe ? 'text-wa-bubble-out-text' : 'text-wa-text-primary';
  const mutedTextClass = isMe ? 'text-wa-bubble-out-muted' : 'text-wa-text-secondary';

  // If the file blob itself is AES-GCM encrypted (.enc) without an available key envelope
  if (attachment.isEncrypted || attachment.url.endsWith('.enc')) {
    return (
      <div className="flex items-center gap-3 bg-black/15 border border-wa-border/40 rounded-xl px-3 py-2 my-1 min-w-[230px]">
        <Lock className="w-5 h-5 text-amber-400 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className={`text-xs font-medium truncate ${primaryTextClass}`}>{fileName}</p>
          <p className={`text-[10px] ${mutedTextClass}`}>
            {formatFileSize(attachment.fileSize)} • Encrypted on another device
          </p>
        </div>
        {onRequestKeySync && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRequestKeySync();
            }}
            className="text-[11px] font-medium px-2 py-1 rounded-lg bg-wa-green/20 text-wa-green hover:bg-wa-green/30 transition-colors shrink-0"
            title="Request key sync from sender or another logged-in device"
          >
            Sync
          </button>
        )}
      </div>
    );
  }

  const isImage = messageType === MessageType.IMAGE || effectiveMime.startsWith('image/');
  const isVideo = messageType === MessageType.VIDEO || effectiveMime.startsWith('video/');
  const isAudio =
    messageType === MessageType.AUDIO ||
    messageType === MessageType.VOICE ||
    effectiveMime.startsWith('audio/');

  if (isImage) {
    return (
      <div className="relative group rounded-lg overflow-hidden my-1 max-w-xs">
        <button
          type="button"
          onClick={() => onOpenViewer?.()}
          title={`View ${fileName}`}
          className="block w-full text-left"
        >
          <img
            src={resolvedUrl}
            alt={fileName}
            className="max-h-64 w-full rounded-lg object-cover bg-black/20 cursor-pointer"
          />
        </button>
        <a
          href={resolvedUrl}
          download={fileName}
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-2 right-2 p-1.5 rounded-full bg-black/60 text-white opacity-90 hover:opacity-100 transition-opacity"
          title={`Download ${fileName}`}
        >
          <Download className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  }

  if (isVideo) {
    return (
      <div className="relative group rounded-lg overflow-hidden my-1 max-w-xs bg-black/30">
        <video src={resolvedUrl} controls playsInline className="max-h-64 rounded-lg w-full" />
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-black/40">
          <button
            type="button"
            onClick={() => onOpenViewer?.()}
            className={`text-[11px] truncate text-left hover:underline ${primaryTextClass}`}
            title={`Open ${fileName} in media viewer`}
          >
            🎬 {fileName}
          </button>
          <div className="flex items-center gap-1 shrink-0">
            {onOpenViewer && (
              <button
                type="button"
                onClick={onOpenViewer}
                className="p-1 rounded bg-wa-green/20 text-wa-green hover:bg-wa-green/30"
                title="Open in media viewer"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            )}
            <a
              href={resolvedUrl}
              download={fileName}
              className="p-1 rounded bg-wa-green/20 text-wa-green hover:bg-wa-green/30 shrink-0"
              title={`Download ${fileName}`}
            >
              <Download className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (isAudio) {
    return (
      <EncryptedVoicePlayer
        plainUrl={resolvedUrl}
        fileName={fileName}
        isAudioFile={messageType !== MessageType.VOICE}
        apiBaseUrl={apiBaseUrl}
        isMe={isMe}
        onOpenViewer={onOpenViewer}
      />
    );
  }

  return (
    <div
      onClick={() => onOpenViewer?.()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onOpenViewer?.();
      }}
      className="flex items-center gap-3 bg-black/15 border border-wa-border/40 hover:border-wa-green/60 rounded-xl px-3 py-2.5 my-1 min-w-[230px] cursor-pointer transition-colors"
    >
      <div className="w-9 h-9 rounded-lg bg-wa-green/20 flex flex-col items-center justify-center shrink-0">
        <FileText className="w-4 h-4 text-wa-green" />
        <span className="text-[8px] font-bold text-wa-green leading-none mt-0.5">{extBadge}</span>
      </div>
      <div className="flex-1 min-w-0">
        <p className={`text-xs font-medium truncate ${primaryTextClass}`} title={fileName}>
          {fileName}
        </p>
        <p className={`text-[10px] ${mutedTextClass}`}>
          {formatFileSize(attachment.fileSize)} • {extBadge}
        </p>
      </div>
      <a
        href={resolvedUrl}
        download={fileName}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="p-1.5 rounded-lg bg-wa-green/20 text-wa-green hover:bg-wa-green/30 shrink-0"
        title={`Download ${fileName}`}
      >
        <Download className="w-4 h-4" />
      </a>
    </div>
  );
};

const EncryptedMediaCard: React.FC<{
  pointer: DecryptedMediaPointer;
  apiBaseUrl: string;
  isMe: boolean;
  onOpenViewer?: () => void;
}> = ({ pointer, apiBaseUrl, isMe, onOpenViewer }) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const effectiveMime = inferMimeType(pointer.fileName, pointer.mimeType);
  const isImage = effectiveMime.startsWith('image/');
  const isVideo = effectiveMime.startsWith('video/');
  const isAudio = effectiveMime.startsWith('audio/');
  const primaryTextClass = isMe ? 'text-wa-bubble-out-text' : 'text-wa-text-primary';
  const mutedTextClass = isMe ? 'text-wa-bubble-out-muted' : 'text-wa-text-secondary';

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
    if ((isImage || isVideo) && !objectUrl && !loading) {
      startDecryptDownload();
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [pointer.url]);

  if (isAudio) {
    return (
      <EncryptedVoicePlayer
        pointer={pointer}
        fileName={pointer.fileName}
        isAudioFile={!pointer.durationSeconds}
        apiBaseUrl={apiBaseUrl}
        isMe={isMe}
        onOpenViewer={onOpenViewer}
      />
    );
  }

  if (isImage && objectUrl) {
    return (
      <div className="relative group rounded-lg overflow-hidden my-1 max-w-xs">
        <button
          type="button"
          onClick={() => onOpenViewer?.()}
          title={`View ${pointer.fileName}`}
          className="block w-full text-left"
        >
          <img src={objectUrl} alt={pointer.fileName} className="max-h-64 rounded-lg object-cover cursor-pointer" />
        </button>
        <a
          href={objectUrl}
          download={pointer.fileName}
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-2 right-2 p-1.5 rounded-full bg-black/60 text-white opacity-90 hover:opacity-100 transition-opacity"
          title={`Save ${pointer.fileName}`}
        >
          <Download className="w-3.5 h-3.5" />
        </a>
      </div>
    );
  }

  if (isVideo && objectUrl) {
    return (
      <div className="relative rounded-lg overflow-hidden my-1 max-w-xs bg-black/30">
        <video src={objectUrl} controls className="max-h-64 rounded-lg w-full" />
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-black/40">
          <button
            type="button"
            onClick={() => onOpenViewer?.()}
            className={`text-[11px] truncate text-left hover:underline ${primaryTextClass}`}
            title={`Open ${pointer.fileName} in media viewer`}
          >
            🎬 {pointer.fileName}
          </button>
          {onOpenViewer && (
            <button
              type="button"
              onClick={onOpenViewer}
              className="p-1 rounded bg-wa-green/20 text-wa-green hover:bg-wa-green/30 shrink-0"
              title="Open in media viewer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={() => onOpenViewer?.()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onOpenViewer?.();
      }}
      className="flex items-center gap-3 bg-black/15 border border-wa-border/40 hover:border-wa-green/60 rounded-xl px-3 py-2.5 my-1 min-w-[230px] cursor-pointer transition-colors"
    >
      <FileText className="w-6 h-6 text-wa-green shrink-0" />
      <div className="flex-1 min-w-0">
        <p className={`text-xs font-medium truncate ${primaryTextClass}`} title={pointer.fileName}>
          {pointer.fileName}
        </p>
        <p className={`text-[10px] ${mutedTextClass}`}>
          {formatFileSize(pointer.fileSize)} • AES-256-GCM
          {loading ? ` • ${progress}%` : error ? ` • ${error}` : ''}
        </p>
      </div>
      {loading ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            abortRef.current?.abort();
          }}
          className="text-xs text-rose-400 hover:text-rose-300"
          title="Cancel download"
        >
          <X className="w-4 h-4" />
        </button>
      ) : objectUrl ? (
        <a
          href={objectUrl}
          download={pointer.fileName}
          onClick={(e) => e.stopPropagation()}
          className="p-1.5 rounded-lg bg-wa-green/20 text-wa-green hover:bg-wa-green/30 shrink-0"
          title="Save decrypted file"
        >
          <Download className="w-4 h-4" />
        </a>
      ) : (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            startDecryptDownload();
          }}
          className="p-1.5 rounded-lg bg-wa-green/20 text-wa-green hover:bg-wa-green/30 shrink-0"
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
  onRefreshMessages,
  onConversationDeleted,
  onRelationshipChanged,
}) => {
  const { user, api } = useAuth();
  const { initiateAudioCall, initiateVideoCall, initiateGroupAudioCall, initiateGroupVideoCall, socket } = useSocket();
  const [inputText, setInputText] = useState('');
  const [replyingTo, setReplyingTo] = useState<{ msg: Message; text: string } | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [isTyping, setIsTyping] = useState(false);
  const [typingActivity, setTypingActivity] = useState<string>('typing...');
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
  const [showContactProfile, setShowContactProfile] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  // Encrypted upload state
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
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
  const inputRef = useRef<HTMLInputElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remoteTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [deletingTarget, setDeletingTarget] = useState<{
    msg: Message;
    canDeleteForEveryone: boolean;
  } | null>(null);
  const [relActionLoading, setRelActionLoading] = useState(false);
  const [decryptTick, setDecryptTick] = useState(0);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [showUnlockBackup, setShowUnlockBackup] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockLoading, setUnlockLoading] = useState(false);
  const autoSyncedMsgsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const ticker = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(ticker);
  }, []);

  useEffect(() => {
    if (!chatError) return;
    const t = setTimeout(() => setChatError(null), 4500);
    return () => clearTimeout(t);
  }, [chatError]);

  useEffect(() => {
    setEditingMessage(null);
    setReplyingTo(null);
    setInputText('');
    setShowEmojiPicker(false);
    setReactingMessageId(null);
    setShowSearch(false);
    setSearchQuery('');
    setChatError(null);
    setDeletingTarget(null);
    setShowContactProfile(false);
    setShowSafetyModal(false);
  }, [conversation?.id]);

  const apiBaseUrl = (api.http.defaults.baseURL as string) || '';
  const isGroup = conversation?.type === ConversationType.GROUP;
  const otherParticipant = conversation?.participants.find((p) => p.userId !== user?.id);
  const relationshipStatus = isGroup ? 'FRIENDS' : (conversation?.relationshipStatus || 'FRIENDS');
  const isAcceptedFriend = isGroup || relationshipStatus === 'FRIENDS';
  const isPendingReceived = !isGroup && relationshipStatus === 'PENDING_RECEIVED';
  const isPendingSent = !isGroup && relationshipStatus === 'PENDING_SENT';
  const userMaxFriends = user?.maxFriends ?? MAX_FRIENDS_LIMIT;
  const isFriendLimitFull = (user?.friendCount ?? 0) >= userMaxFriends;
  const canSendInChat = isAcceptedFriend || (isPendingSent && !isFriendLimitFull);
  const title = isGroup
    ? conversation?.name
    : otherParticipant?.user?.profile?.displayName || 'Friend';
  const subtitle = isTyping
    ? typingActivity
    : isGroup
    ? `${conversation?.participants.length} members`
    : isPendingReceived
    ? 'Friend request received'
    : isPendingSent
    ? 'Friend request pending'
    : relationshipStatus === 'BLOCKED'
    ? 'Blocked'
    : relationshipStatus === 'REJECTED'
    ? 'Request declined'
    : otherParticipant?.user?.profile?.isOnline
    ? 'online'
    : 'offline';

  // Decrypt all messages in chronological order so X3DH initial envelopes process before subsequent ratchets
  const decryptedMap = useMemo(() => {
    if (!user) return new Map<string, E2eeEnvelopePayload>();
    return webE2ee.decryptMessagesChronologically(user.id, messages);
  }, [messages, user?.id, decryptTick]);

  const lockedMessageIds = useMemo(() => {
    const lockedTexts = new Set([
      '🔒 Encrypted for another device',
      '🔒 Sent from another device',
      '🔒 Unable to decrypt message on this device',
    ]);
    return messages
      .filter((m) => !m.isDeletedForEveryone && m.isEncrypted && lockedTexts.has(decryptedMap.get(m.id)?.text || ''))
      .map((m) => m.id);
  }, [messages, decryptedMap]);

  const triggerLiveKeySync = async (explicit = false) => {
    if (!socket || !conversation || !user || lockedMessageIds.length === 0) return;
    try {
      const bundle = await webE2ee.ensureDeviceRegistered(api, user.id);
      socket.emit(SOCKET_EVENTS.E2EE_KEY_SYNC_REQUEST, {
        conversationId: conversation.id,
        targetDeviceId: bundle.deviceId,
        messageIds: lockedMessageIds.slice(0, 100),
      });
      if (explicit) {
        setSyncNotice('Key sync requested. Any online participant or your other device will share keys automatically.');
        setTimeout(() => setSyncNotice(null), 5000);
      }
    } catch {}
  };

  useEffect(() => {
    if (!socket || !conversation || !user || lockedMessageIds.length === 0) return;
    const unrequested = lockedMessageIds.filter((id) => !autoSyncedMsgsRef.current.has(id));
    if (unrequested.length === 0) return;
    unrequested.forEach((id) => autoSyncedMsgsRef.current.add(id));
    triggerLiveKeySync(false);
  }, [socket, conversation?.id, user?.id, lockedMessageIds.join(',')]);

  const handleUnlockBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !unlockPassword.trim()) return;
    setUnlockLoading(true);
    try {
      const res = await webE2ee.restoreOrSyncWithPassword(api, user.id, unlockPassword);
      setDecryptTick((t) => t + 1);
      onRefreshMessages?.();
      setShowUnlockBackup(false);
      setUnlockPassword('');
      setSyncNotice(
        res.restoredCount > 0
          ? 'Encrypted backup unlocked and messages restored.'
          : 'Vault checked. If messages were sent before backup existed, use Sync from online device.'
      );
      setTimeout(() => setSyncNotice(null), 5000);
    } catch {
      setChatError('Could not unlock backup with that password.');
    } finally {
      setUnlockLoading(false);
    }
  };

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

  const viewerGallery = useMemo<WebViewerMediaItem[]>(() => {
    const items: WebViewerMediaItem[] = [];
    for (const m of messages) {
      if (m.isDeletedForEveryone) continue;
      const dec = decryptedMap.get(m.id);
      const senderName =
        m.senderId === user?.id
          ? 'You'
          : m.sender?.profile?.displayName || otherParticipant?.user?.profile?.displayName || 'Contact';

      if (dec?.media) {
        const caption =
          dec.text && dec.text !== dec.media.fileName ? dec.text : undefined;
        items.push({
          id: `${m.id}_enc`,
          fileName: dec.media.fileName || 'Encrypted file',
          mimeType: dec.media.mimeType || 'application/octet-stream',
          fileSize: dec.media.fileSize || 0,
          createdAt: m.createdAt,
          senderName,
          caption,
          pointer: dec.media,
        });
      } else if (m.attachments && m.attachments.length > 0) {
        for (const att of m.attachments) {
          if (att.isEncrypted || att.url.endsWith('.enc')) continue;
          const rawText = dec?.text || m.content;
          const caption =
            rawText && rawText !== (att.fileName || '') ? rawText : undefined;
          items.push({
            id: att.id || `${m.id}_att`,
            fileName: att.fileName || 'Attachment',
            mimeType: att.mimeType || 'application/octet-stream',
            fileSize: att.fileSize || 0,
            createdAt: m.createdAt,
            senderName,
            caption,
            plainUrl: att.url,
          });
        }
      }
    }
    return items;
  }, [messages, decryptedMap, user?.id, otherParticipant?.user?.profile?.displayName]);

  const openMediaViewerById = (itemId: string) => {
    const idx = viewerGallery.findIndex((item) => item.id === itemId);
    if (idx !== -1) setViewerIndex(idx);
  };

  // Typing listener
  useEffect(() => {
    if (!socket || !conversation) return;

    const unTypingStart = socket.on('typing:start', ({ conversationId, userId: remoteUserId, activity }: any) => {
      if (conversationId === conversation.id && remoteUserId !== user?.id) {
        setIsTyping(true);
        setTypingActivity(activity || 'typing...');
        setTypingUser(otherParticipant?.user?.profile?.displayName || 'Someone');
        if (remoteTypingTimeoutRef.current) clearTimeout(remoteTypingTimeoutRef.current);
        remoteTypingTimeoutRef.current = setTimeout(() => {
          setIsTyping(false);
          setTypingActivity('typing...');
          setTypingUser(null);
        }, 4000);
      }
    });

    const unTypingStop = socket.on('typing:stop', ({ conversationId, userId: remoteUserId }: any) => {
      if (conversationId === conversation.id && (remoteUserId === undefined || remoteUserId !== user?.id)) {
        if (remoteTypingTimeoutRef.current) clearTimeout(remoteTypingTimeoutRef.current);
        setIsTyping(false);
        setTypingActivity('typing...');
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
    setIsTyping(false);
    setTypingActivity('typing...');
  }, [messages.length]);

  useEffect(() => {
    if (messages.length > 0 || isTyping) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, messages[messages.length - 1]?.id, isTyping, typingActivity, conversation?.id]);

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
    if (!inputText.trim() || !conversation || submitting) return;
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    socket?.stopTyping(conversation.id);

    const text = inputText.trim();
    setShowEmojiPicker(false);
    setChatError(null);
    setSubmitting(true);

    try {
      if (editingMessage) {
        const currentOriginal = decryptedMap.get(editingMessage.id)?.text || editingMessage.content;
        if (text === currentOriginal) {
          setEditingMessage(null);
          setInputText('');
          return;
        }
        await onEditMessage(editingMessage.id, text);
        setEditingMessage(null);
        setInputText('');
      } else {
        setInputText('');
        await onSendMessage({
          content: text,
          type: MessageType.TEXT,
          replyToId: replyingTo?.msg.id || null,
        });
        setReplyingTo(null);
      }
    } catch (err: any) {
      const msg = err?.message || (editingMessage ? 'Failed to edit message' : 'Failed to send message');
      setChatError(msg);
      if (editingMessage && /15 minutes|Only text messages|deleted message/i.test(msg)) {
        setEditingMessage(null);
        setInputText('');
      } else if (!editingMessage) {
        setInputText(text);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const uploadAndSendFiles = async (files: File[]) => {
    if (files.length === 0 || !conversation || !user) return;

    const canEncrypt = await webE2ee.hasRemotePeerDevices(api, user.id, conversation.id);

    for (const file of files) {
      const controller = new AbortController();
      uploadAbortRef.current = controller;
      setUploadProgress(0);
      const mime = inferMimeType(file.name, file.type);
      let msgType = MessageType.FILE;
      let activity = 'sending file...';
      if (mime.startsWith('image/')) {
        msgType = MessageType.IMAGE;
        activity = 'sending photo...';
      } else if (mime.startsWith('video/')) {
        msgType = MessageType.VIDEO;
        activity = 'sending video...';
      } else if (mime.startsWith('audio/')) {
        msgType = MessageType.AUDIO;
        activity = 'sending audio...';
      }

      socket?.startTyping(conversation.id, activity);
      const activityHeartbeat = setInterval(() => {
        socket?.startTyping(conversation.id, activity);
      }, 1800);

      try {
        if (canEncrypt) {
          const pointer = await webE2ee.encryptAndUploadMedia(
            api,
            file,
            file.name,
            mime,
            (pct) => setUploadProgress(pct),
            controller.signal,
            conversation.id
          );

          await onSendMessage({
            content: file.name,
            type: msgType,
            media: pointer,
          });
        } else {
          const uploaded = await webE2ee.uploadPlainMedia(
            api,
            file,
            file.name,
            mime,
            (pct) => setUploadProgress(pct),
            controller.signal,
            conversation.id
          );

          await onSendMessage({
            content: file.name,
            type: msgType,
            plainAttachment: uploaded,
          });
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          setChatError(err.message || `Failed to upload ${file.name}`);
        }
      } finally {
        clearInterval(activityHeartbeat);
        socket?.stopTyping(conversation.id);
        setUploadProgress(null);
        uploadAbortRef.current = null;
      }
    }
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    await uploadAndSendFiles(files);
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
      setChatError('Microphone permission is required to record voice messages.');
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
    if (!conversation || !user) return;
    setUploadProgress(0);
    try {
      const canEncrypt = await webE2ee.hasRemotePeerDevices(api, user.id, conversation.id);
      const voiceFileName = `voice_${Date.now()}.webm`;
      const voiceMime = blob.type || 'audio/webm';

      if (canEncrypt) {
        const pointer = await webE2ee.encryptAndUploadMedia(
          api,
          blob,
          voiceFileName,
          voiceMime,
          (pct) => setUploadProgress(pct),
          undefined,
          conversation.id
        );
        pointer.durationSeconds = durationSecs;
        pointer.waveform = Array.from({ length: 24 }, () => Math.floor(25 + Math.random() * 70));
        await onSendMessage({
          content: `Voice message (${durationSecs}s)`,
          type: MessageType.VOICE,
          media: pointer,
        });
      } else {
        const uploaded = await webE2ee.uploadPlainMedia(
          api,
          blob,
          voiceFileName,
          voiceMime,
          (pct) => setUploadProgress(pct),
          undefined,
          conversation.id
        );
        await onSendMessage({
          content: `Voice message (${durationSecs}s)`,
          type: MessageType.VOICE,
          plainAttachment: uploaded,
        });
      }
      setPreviewVoice(null);
    } catch (err: any) {
      setChatError(err.message || 'Failed to send voice note');
    } finally {
      setUploadProgress(null);
    }
  };

  const handleAcceptRequest = async () => {
    if (!conversation?.friendRequestId) return;
    setRelActionLoading(true);
    try {
      await api.acceptFriendRequest(conversation.friendRequestId);
      onRelationshipChanged?.();
    } catch (err: any) {
      setChatError(err?.message || 'Failed to accept friend request');
    } finally {
      setRelActionLoading(false);
    }
  };

  const handleDeclineRequest = async () => {
    if (!conversation?.friendRequestId) return;
    setRelActionLoading(true);
    try {
      await api.rejectFriendRequest(conversation.friendRequestId);
      onRelationshipChanged?.();
    } catch (err: any) {
      setChatError(err?.message || 'Failed to decline friend request');
    } finally {
      setRelActionLoading(false);
    }
  };

  const handleCancelPendingRequest = async () => {
    if (!conversation?.friendRequestId) return;
    setRelActionLoading(true);
    try {
      await api.cancelFriendRequest(conversation.friendRequestId);
      onRelationshipChanged?.();
    } catch (err: any) {
      setChatError(err?.message || 'Failed to cancel friend request');
    } finally {
      setRelActionLoading(false);
    }
  };

  const handleBlockOtherUser = async () => {
    if (!otherParticipant) return;
    setRelActionLoading(true);
    try {
      await api.blockUser(otherParticipant.userId);
      onRelationshipChanged?.();
    } catch (err: any) {
      setChatError(err?.message || 'Failed to block user');
    } finally {
      setRelActionLoading(false);
    }
  };

  const handleSendNewFriendRequest = async () => {
    if (!otherParticipant) return;
    setRelActionLoading(true);
    try {
      await api.sendFriendRequest(otherParticipant.userId);
      onRelationshipChanged?.();
    } catch (err: any) {
      setChatError(err?.message || 'Failed to send friend request');
    } finally {
      setRelActionLoading(false);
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
            {BRAND_CONFIG.tagline} Connect with up to {userMaxFriends} verified friends with X3DH + Double Ratchet E2EE, encrypted media, voice notes, and P2P/SFU calls.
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
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (canSendInChat && !isDraggingFile) setIsDraggingFile(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingFile(false);
      }}
      onDrop={async (e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        if (!canSendInChat) return;
        const dropped = Array.from(e.dataTransfer?.files || []);
        if (dropped.length > 0) await uploadAndSendFiles(dropped);
      }}
      className="flex-1 bg-wa-bg-chat flex flex-col h-full relative overflow-hidden border-l border-wa-border"
    >
      {isDraggingFile && (
        <div className="absolute inset-0 z-40 bg-wa-bg-panel/85 backdrop-blur-sm border-2 border-dashed border-wa-green flex flex-col items-center justify-center pointer-events-none">
          <Paperclip className="w-10 h-10 text-wa-green mb-2" />
          <p className="text-sm font-semibold text-wa-text-primary">
            Drop audio, video, images, or documents to share
          </p>
        </div>
      )}
      {/* 1. Chat Header */}
      <div className="h-[60px] px-4 bg-wa-bg-header border-b border-wa-border flex items-center justify-between z-10 select-none shrink-0">
        <div
          className="flex items-center gap-3.5 cursor-pointer min-w-0"
          onClick={() => !isGroup && setShowContactProfile(true)}
          title={!isGroup ? 'View contact info, media & privacy' : undefined}
        >
          <div className="relative">
            <div className="w-10 h-10 rounded-full bg-[#6b7c85] flex items-center justify-center text-white font-medium overflow-hidden text-base">
              {isGroup ? (
                conversation.avatarUrl ? (
                  <img src={api.resolveMediaUrl(conversation.avatarUrl)} alt="" className="w-full h-full object-cover" />
                ) : (
                  'G'
                )
              ) : otherParticipant?.user?.profile?.avatarUrl ? (
                <img
                  src={api.resolveMediaUrl(otherParticipant.user.profile.avatarUrl)}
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
            <>
              <button
                onClick={() => isAcceptedFriend && initiateVideoCall(otherParticipant.userId, conversation.id)}
                disabled={!isAcceptedFriend}
                title={isAcceptedFriend ? 'Video call' : 'Accept friend request to enable video calls'}
                className="p-2 hover:bg-wa-bg-active hover:text-wa-green rounded-full transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <Video className="w-5 h-5" />
              </button>
              <button
                onClick={() => isAcceptedFriend && initiateAudioCall(otherParticipant.userId, conversation.id)}
                disabled={!isAcceptedFriend}
                title={isAcceptedFriend ? 'Voice call' : 'Accept friend request to enable audio calls'}
                className="p-2 hover:bg-wa-bg-active hover:text-wa-text-primary rounded-full transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <Phone className="w-5 h-5" />
              </button>
            </>
          ) : isGroup ? (
            <>
              <button
                onClick={() => initiateGroupVideoCall(conversation.id)}
                title="Start group video conference"
                className="p-2 hover:bg-wa-bg-active hover:text-wa-green rounded-full transition-colors"
              >
                <Video className="w-5 h-5" />
              </button>
              <button
                onClick={() => initiateGroupAudioCall(conversation.id)}
                title="Start group voice call"
                className="p-2 hover:bg-wa-bg-active hover:text-wa-green rounded-full transition-colors flex items-center gap-1"
              >
                <Users className="w-4 h-4" />
                <Phone className="w-4 h-4" />
              </button>
            </>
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
            className="bg-wa-bg-header border border-wa-border text-amber-600 dark:text-[#ffd279] text-[12px] px-4 py-1.5 rounded-full max-w-md text-center flex items-center gap-2 hover:border-wa-green/50 transition-colors"
          >
            <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-[#ffd279] shrink-0" />
            <span>
              Messages and attachments are end-to-end encrypted. Tap to verify safety numbers.
            </span>
          </button>
        </div>

        {lockedMessageIds.length > 0 && (
          <div className="max-w-xl mx-auto mb-3 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3.5 py-2.5 text-xs text-wa-text-primary">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="text-[11.5px] text-wa-text-secondary">
                  {lockedMessageIds.length} message{lockedMessageIds.length > 1 ? 's/files were' : '/file was'} encrypted on an earlier login.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => triggerLiveKeySync(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-wa-green/20 text-wa-green hover:bg-wa-green/30 font-medium text-[11px] transition-colors"
                >
                  <RefreshCw className="w-3 h-3" />
                  Sync keys
                </button>
                <button
                  type="button"
                  onClick={() => setShowUnlockBackup((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-wa-bg-panel border border-wa-border text-wa-text-primary hover:bg-wa-bg-hover font-medium text-[11px] transition-colors"
                >
                  <KeyRound className="w-3 h-3" />
                  Unlock backup
                </button>
              </div>
            </div>
            {syncNotice && (
              <p className="mt-1.5 text-[11px] text-wa-green">{syncNotice}</p>
            )}
            {showUnlockBackup && (
              <form onSubmit={handleUnlockBackup} className="mt-2.5 flex items-center gap-2">
                <input
                  type="password"
                  value={unlockPassword}
                  onChange={(e) => setUnlockPassword(e.target.value)}
                  placeholder="Enter account password to unlock key backup..."
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-wa-bg-panel border border-wa-border text-xs text-wa-text-primary focus:outline-none focus:border-wa-green"
                />
                <button
                  type="submit"
                  disabled={unlockLoading || !unlockPassword.trim()}
                  className="px-3 py-1.5 rounded-lg bg-wa-green text-black font-semibold text-[11px] disabled:opacity-50"
                >
                  {unlockLoading ? 'Unlocking...' : 'Unlock'}
                </button>
              </form>
            )}
          </div>
        )}

        {filteredMessages.length === 0 ? (
          <div className="flex justify-center my-6 select-none">
            <div className="bg-wa-bg-header text-wa-text-secondary text-xs px-4 py-2 rounded-full border border-wa-border text-center">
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
            const msgAgeMs = nowMs - new Date(m.createdAt).getTime();
            const canEdit =
              isMe &&
              !isDeleted &&
              m.type === MessageType.TEXT &&
              !mediaPointer &&
              !(m.attachments && m.attachments.length > 0) &&
              msgAgeMs <= MESSAGE_EDIT_WINDOW_MINUTES * 60 * 1000;
            const canDeleteForEveryone =
              isMe && msgAgeMs <= MESSAGE_DELETE_EVERYONE_WINDOW_HOURS * 60 * 60 * 1000;
            const otherReceipts = (m.receipts || []).filter((r) => r.userId !== user?.id);
            const isReadByPeer = otherReceipts.some((r) => r.status === MessageStatus.READ);
            const isDeliveredToPeer =
              isReadByPeer || otherReceipts.some((r) => r.status === MessageStatus.DELIVERED);

            const groupedReactions: Record<string, number> = {};
            (m.reactions || []).forEach((r) => {
              groupedReactions[r.emoji] = (groupedReactions[r.emoji] || 0) + 1;
            });

            return (
              <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} group my-1`}>
                <div
                  className={`relative max-w-[85%] md:max-w-[65%] px-3.5 py-2 rounded-2xl text-[14.2px] leading-relaxed break-words select-text ${
                    isMe
                      ? 'bg-wa-bubble-out text-wa-bubble-out-text rounded-tr-[4px]'
                      : 'bg-wa-bubble-in text-wa-text-primary rounded-tl-[4px] border border-wa-border/50'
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
                    <EncryptedMediaCard
                      pointer={mediaPointer}
                      apiBaseUrl={apiBaseUrl}
                      isMe={isMe}
                      onOpenViewer={() => openMediaViewerById(`${m.id}_enc`)}
                    />
                  )}

                  {/* Unencrypted attachment card fallback */}
                  {!mediaPointer && m.attachments && m.attachments.length > 0 && !isDeleted && (
                    <div className="mb-1">
                      {m.attachments.map((att) => (
                        <PlainAttachmentCard
                          key={att.id}
                          attachment={att}
                          messageType={m.type}
                          apiBaseUrl={apiBaseUrl}
                          isMe={isMe}
                          onOpenViewer={() => openMediaViewerById(att.id || `${m.id}_att`)}
                          onRequestKeySync={() => triggerLiveKeySync(true)}
                        />
                      ))}
                    </div>
                  )}

                  {(() => {
                    if (isDeleted) {
                      return (
                        <span className={`italic ${isMe ? 'text-wa-bubble-out-muted' : 'text-wa-text-secondary'}`}>
                          {displayText}
                        </span>
                      );
                    }
                    const attachmentNames = (m.attachments || []).map((a) => a.fileName).filter(Boolean);
                    const matchesMediaName =
                      (mediaPointer && displayText === mediaPointer.fileName) ||
                      (!mediaPointer && m.attachments && m.attachments.length > 0 && attachmentNames.includes(displayText));
                    if (!displayText || matchesMediaName) return null;
                    return <span>{displayText}</span>;
                  })()}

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
                    {isMe && !isDeleted && (
                      <span
                        title={isReadByPeer ? 'Read' : isDeliveredToPeer ? 'Delivered' : 'Sent'}
                        className="inline-flex items-center"
                      >
                        {isReadByPeer ? (
                          <CheckCheck className="w-3.5 h-3.5 text-[#53bdeb]" />
                        ) : isDeliveredToPeer ? (
                          <CheckCheck className="w-3.5 h-3.5 opacity-75" />
                        ) : (
                          <Check className="w-3.5 h-3.5 opacity-75" />
                        )}
                      </span>
                    )}
                  </span>

                  {/* Hover Action Bar */}
                  <div
                    className={`absolute -top-7 ${
                      isMe ? 'right-0' : 'left-0'
                    } hidden group-hover:flex items-center gap-0.5 bg-wa-bg-header border border-wa-border rounded-xl p-1 text-wa-text-secondary z-20`}
                  >
                    {!isDeleted && (
                      <>
                        <button
                          onClick={() => setReactingMessageId(reactingMessageId === m.id ? null : m.id)}
                          title="React"
                          className="p-1 hover:text-wa-text-primary hover:bg-wa-bg-active rounded"
                        >
                          <Smile className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            setEditingMessage(null);
                            setReplyingTo({ msg: m, text: displayText });
                            setTimeout(() => inputRef.current?.focus(), 0);
                          }}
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
                        {canEdit && (
                          <button
                            onClick={() => {
                              setReplyingTo(null);
                              setEditingMessage(m);
                              setInputText(displayText);
                              setTimeout(() => inputRef.current?.focus(), 0);
                            }}
                            title="Edit"
                            className="p-1 hover:text-wa-text-primary hover:bg-wa-bg-active rounded"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                    <button
                      onClick={() =>
                        setDeletingTarget({
                          msg: m,
                          canDeleteForEveryone: Boolean(isMe && !isDeleted && canDeleteForEveryone),
                        })
                      }
                      title="Delete message"
                      className="p-1 hover:text-rose-400 hover:bg-wa-bg-active rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Quick Reaction Selector */}
                  {reactingMessageId === m.id && (
                    <div className="absolute -top-14 right-0 bg-wa-bg-header border border-wa-border rounded-full px-2 py-1 flex items-center gap-1 z-30">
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
          <div className="flex items-center gap-2 text-xs text-wa-green-light bg-wa-bg-header border border-wa-border px-3.5 py-2 rounded-lg rounded-tl-none w-fit shadow-sm my-2 animate-pulse">
            <span>{typingUser || 'Friend'} is {typingActivity}</span>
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

      {chatError && (
        <div className="bg-rose-950/90 border-t border-rose-500/50 px-4 py-2 flex items-center justify-between text-xs text-rose-100">
          <span>{chatError}</span>
          <button
            type="button"
            onClick={() => setChatError(null)}
            className="text-rose-200 hover:text-white p-0.5 ml-2"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {editingMessage && (
        <div className="bg-wa-bg-header px-4 py-2 border-t border-wa-border flex items-center justify-between text-xs text-wa-text-primary">
          <div className="border-l-4 border-wa-green pl-2.5 min-w-0">
            <span className="font-medium text-wa-green block">
              {editingMessage.isEncrypted ? 'Editing Encrypted Message' : 'Editing Message'}
            </span>
            <p className="truncate text-wa-text-secondary max-w-md">
              {decryptedMap.get(editingMessage.id)?.text || editingMessage.content}
            </p>
          </div>
          <button
            type="button"
            onClick={() => { setEditingMessage(null); setInputText(''); }}
            className="text-wa-text-secondary hover:text-wa-text-primary p-1"
            title="Cancel edit"
          >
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

      {/* Pending Outgoing Request Info Banner */}
      {isPendingSent && !isFriendLimitFull && (
        <div className="px-4 py-2 bg-wa-bg-header/90 border-t border-wa-border flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-wa-text-secondary min-w-0">
            <Clock className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate">
              Friend request sent to <strong className="text-wa-text-primary">{title}</strong>. They can see your message(s) and reply once they accept.
            </span>
          </div>
          {conversation?.friendRequestId && (
            <button
              type="button"
              disabled={relActionLoading}
              onClick={handleCancelPendingRequest}
              className="px-2.5 py-1 rounded-full bg-wa-bg-active text-wa-text-secondary hover:text-rose-400 font-medium shrink-0 transition-colors"
            >
              Cancel Request
            </button>
          )}
        </div>
      )}

      {/* 4. Material You Floating Pill Input Bar OR Friend Request Decision Banner */}
      {isPendingReceived ? (
        <div className="px-4 py-3.5 bg-wa-bg-header border-t border-wa-border flex flex-col gap-3 shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-wa-text-primary flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-wa-green shrink-0" />
                <span>{title} sent you a friend request</span>
              </p>
              <p className="text-xs text-wa-text-secondary mt-0.5">
                Accept this request to reply to their messages and unlock audio calls.
              </p>
            </div>
          </div>
          {isFriendLimitFull && (
            <div className="px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                You reached your friend limit ({user?.friendCount}/{userMaxFriends}). Remove a friend or ask an admin to increase your limit before accepting.
              </span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={relActionLoading || isFriendLimitFull || !conversation?.friendRequestId}
              onClick={handleAcceptRequest}
              className="px-5 py-2 rounded-full bg-wa-green hover:bg-wa-green-dark text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 transition-colors"
            >
              <Check className="w-4 h-4" />
              Accept Request
            </button>
            <button
              type="button"
              disabled={relActionLoading || !conversation?.friendRequestId}
              onClick={handleDeclineRequest}
              className="px-4 py-2 rounded-full bg-wa-bg-active hover:bg-wa-bg-hover text-wa-text-primary text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 transition-colors"
            >
              <X className="w-4 h-4" />
              Decline
            </button>
            <button
              type="button"
              disabled={relActionLoading}
              onClick={handleBlockOtherUser}
              className="px-4 py-2 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 transition-colors ml-auto"
            >
              <Ban className="w-3.5 h-3.5" />
              Block
            </button>
          </div>
        </div>
      ) : !canSendInChat ? (
        <div className="px-4 py-3.5 bg-wa-bg-header border-t border-wa-border flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 text-xs text-rose-300 min-w-0">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>
              {isPendingSent && isFriendLimitFull
                ? `Friend limit reached (${user?.friendCount}/${userMaxFriends}). You cannot send messages to new people until you free a slot or an admin raises your limit.`
                : relationshipStatus === 'REJECTED'
                ? 'Friend request was declined. You cannot send messages in this chat.'
                : relationshipStatus === 'BLOCKED'
                ? 'Messaging is unavailable because this conversation is blocked.'
                : `You are not friends with ${title}.`}
            </span>
          </div>
          {isPendingSent && isFriendLimitFull && conversation?.friendRequestId ? (
            <button
              type="button"
              disabled={relActionLoading}
              onClick={handleCancelPendingRequest}
              className="px-3.5 py-1.5 rounded-full bg-wa-bg-active text-wa-text-primary text-xs font-semibold hover:text-rose-400 transition-colors"
            >
              Cancel Request
            </button>
          ) : relationshipStatus === 'NONE' && !isFriendLimitFull ? (
            <button
              type="button"
              disabled={relActionLoading}
              onClick={handleSendNewFriendRequest}
              className="px-4 py-1.5 rounded-full bg-wa-green hover:bg-wa-green-dark text-white text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5" />
              Add Friend
            </button>
          ) : null}
        </div>
      ) : (
      <form onSubmit={handleSend} className="px-4 py-3 bg-wa-bg-chat flex items-center gap-2.5 shrink-0">
        <input
          type="file"
          multiple
          ref={fileInputRef}
          onChange={handleFilesSelected}
          className="hidden"
          accept="image/*,video/*,audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac,.opus,.mp4,.mov,.mkv,.avi,.webm,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip"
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

            <div className="flex-1 bg-wa-bg-header border border-wa-border/70 focus-within:border-wa-green/60 rounded-[28px] px-4 py-2.5 flex items-center shadow-sm transition-all">
              <input
                ref={inputRef}
                type="text"
                value={inputText}
                onChange={handleInputChange}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    if (editingMessage) {
                      setEditingMessage(null);
                      setInputText('');
                    } else if (replyingTo) {
                      setReplyingTo(null);
                    }
                  }
                }}
                placeholder={editingMessage ? 'Edit your message...' : 'Type an encrypted message'}
                className="w-full bg-transparent text-wa-text-primary placeholder-wa-text-secondary text-[15px] focus:outline-none"
              />
            </div>

            {inputText.trim() ? (
              <button
                type="submit"
                className="w-11 h-11 bg-wa-green hover:bg-wa-green-dark text-white rounded-full shadow-md transition-all shrink-0 flex items-center justify-center"
                title="Send"
              >
                <Send className="w-5 h-5 ml-0.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={startVoiceRecording}
                title="Record encrypted voice message"
                className="w-11 h-11 bg-wa-bg-header border border-wa-border/70 text-wa-text-secondary hover:text-wa-green hover:border-wa-green/40 rounded-full transition-all shrink-0 flex items-center justify-center"
              >
                <Mic className="w-5 h-5" />
              </button>
            )}
          </>
        )}
      </form>
      )}

      {/* Forward Message Modal */}
      {forwardingPayload && (
        <div className="fixed inset-0 bg-black/65 z-50 flex items-center justify-center p-4">
          <div className="bg-wa-bg-header border border-wa-border rounded-2xl w-full max-w-sm overflow-hidden">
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

      {/* Delete Message Confirmation Modal */}
      {deletingTarget && (
        <div
          className="fixed inset-0 bg-black/65 z-50 flex items-center justify-center p-4"
          onClick={() => setDeletingTarget(null)}
        >
          <div
            className="bg-wa-bg-header border border-wa-border rounded-2xl w-full max-w-xs p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-medium text-wa-text-primary">Delete message?</h3>
            <p className="text-xs text-wa-text-secondary">
              {deletingTarget.canDeleteForEveryone
                ? 'Choose whether to remove this message for everyone in the chat or only from your view.'
                : 'This message will be permanently removed from your chat history.'}
            </p>
            <div className="flex flex-col gap-2 pt-1">
              {deletingTarget.canDeleteForEveryone && (
                <button
                  type="button"
                  onClick={async () => {
                    const targetId = deletingTarget.msg.id;
                    setDeletingTarget(null);
                    if (editingMessage?.id === targetId) {
                      setEditingMessage(null);
                      setInputText('');
                    }
                    await onDeleteMessage(targetId, true);
                  }}
                  className="w-full py-2 px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 text-sm font-medium text-right transition-colors"
                >
                  Delete for everyone
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  const targetId = deletingTarget.msg.id;
                  setDeletingTarget(null);
                  if (editingMessage?.id === targetId) {
                    setEditingMessage(null);
                    setInputText('');
                  }
                  await onDeleteMessage(targetId, false);
                }}
                className="w-full py-2 px-4 rounded-xl bg-wa-bg-active hover:bg-wa-green/20 text-wa-green text-sm font-medium text-right transition-colors"
              >
                Delete for me
              </button>
              <button
                type="button"
                onClick={() => setDeletingTarget(null)}
                className="w-full py-2 px-4 rounded-xl hover:bg-wa-bg-active text-wa-text-secondary text-sm text-right transition-colors"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-Screen Media & Document Viewer */}
      <Suspense fallback={null}>
        {viewerIndex !== null && (
          <MediaViewerModal
            isOpen={viewerIndex !== null}
            items={viewerGallery}
            initialIndex={viewerIndex ?? 0}
            onClose={() => setViewerIndex(null)}
          />
        )}

        {/* Contact Profile Modal */}
        {!isGroup && otherParticipant && showContactProfile && (
          <ContactProfileModal
            isOpen={showContactProfile}
            onClose={() => setShowContactProfile(false)}
            targetUserId={otherParticipant.userId}
            conversation={conversation}
            messages={messages}
            decryptedMap={decryptedMap}
            onStartCall={() => initiateAudioCall(otherParticipant.userId, conversation.id)}
            onStartVideoCall={() => initiateVideoCall(otherParticipant.userId, conversation.id)}
            onSearchInChat={() => {
              setShowSearch(true);
              setSearchQuery('');
            }}
            onArchiveToggle={() => onArchiveToggle(conversation.id, !!conversation.isArchived)}
            onConversationDeleted={(convId) => {
              onConversationDeleted?.(convId);
            }}
          />
        )}
      </Suspense>

      {/* Safety Number Verification Modal */}
      {showSafetyModal && (
        <div className="fixed inset-0 bg-black/65 z-50 flex items-center justify-center p-4">
          <div className="bg-wa-bg-header border border-wa-border rounded-2xl w-full max-w-md p-6 text-center space-y-4">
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

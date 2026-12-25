import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  PanResponder,
  ActivityIndicator,
  KeyboardAvoidingView,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { Audio, Video, ResizeMode } from 'expo-av';
import { apiClient, socketManager } from '../../lib/app-services';
import { useAuth } from '../../lib/app-context';
import {
  Conversation,
  ConversationType,
  DecryptedMediaPointer,
  E2eeEnvelopePayload,
  Message,
  MessageStatus,
  MessageType,
  MESSAGE_DELETE_EVERYONE_WINDOW_HOURS,
  MESSAGE_EDIT_WINDOW_MINUTES,
  MAX_FRIENDS_LIMIT,
  SOCKET_EVENTS,
  ThemePalette,
} from '@messenger/shared';
import { ContactProfileModal } from '../../components/ContactProfileModal';
import {
  ArrowLeft,
  Phone,
  Video as VideoIcon,
  Send,
  Check,
  CheckCheck,
  FileText,
  Download,
  Lock,
  Paperclip,
  Mic,
  Smile,
  Search,
  Archive,
  X,
  Pin,
  Star,
  CornerUpLeft,
  Forward,
  Edit2,
  Trash2,
  Play,
  Pause,
  Users,
  ShieldCheck,
  MoreVertical,
  Film,
  Music,
  Image as ImageIcon,
  Maximize2,
  UserPlus,
  Ban,
  Clock,
  AlertTriangle,
  RefreshCw,
  KeyRound,
} from 'lucide-react-native';
import { mobileE2ee, MobilePickedFile } from '../../lib/e2eeMobile';
import { useMobileTheme } from '../../lib/theme';
import { MediaViewerModal, MobileViewerMediaItem } from '../../components/MediaViewerModal';
import { useMobileCall } from '../../lib/call-manager';
import { ChatMessagesSkeleton } from '../../components/LoadingSkeleton';

const QUICK_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '🎉'];

const resolveMobileMediaUrl = (rawUrl: string): string => {
  if (!rawUrl) return '';
  if (/^(https?:|file:|content:|blob:|data:)/i.test(rawUrl)) return rawUrl;
  const baseUrl = (apiClient.http.defaults.baseURL as string) || '';
  const path = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
  try {
    const origin = new URL(baseUrl).origin;
    return `${origin}${path}`;
  } catch {
    return path;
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

const formatMobileFileSize = (bytes?: number | null): string => {
  if (!bytes || bytes <= 0) return 'File';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const DEFAULT_MOBILE_WAVEFORM = [
  28, 52, 78, 44, 68, 92, 38, 64, 50, 84, 36, 72, 58, 90, 42, 66, 80, 48, 70, 54, 86, 40, 62, 34,
];

const formatAudioDuration = (secs: number): string => {
  const safe = Math.max(0, Math.round(secs));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
};

const MobileVoicePlayer: React.FC<{
  uri?: string;
  pointer?: DecryptedMediaPointer;
  fileName?: string;
  isAudioFile?: boolean;
  apiBaseUrl: string;
  durationSeconds?: number;
  palette: ThemePalette;
  isMe: boolean;
  onOpenViewer?: () => void;
}> = ({ uri, pointer, fileName, isAudioFile = false, apiBaseUrl, durationSeconds, palette, isMe, onOpenViewer }) => {
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [rate, setRate] = useState<1 | 1.5 | 2>(1);
  const [progress, setProgress] = useState(0);
  const [currentSec, setCurrentSec] = useState(0);
  const [totalSec, setTotalSec] = useState(durationSeconds || pointer?.durationSeconds || 0);
  const [waveWidth, setWaveWidth] = useState(140);
  const [resolvedUri, setResolvedUri] = useState<string | null>(uri || null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const webAudioRef = useRef<HTMLAudioElement | null>(null);
  const waveViewRef = useRef<View | null>(null);
  const waveBoxRef = useRef<{ x: number; width: number }>({ x: 0, width: 140 });
  const seekByRatioRef = useRef<(ratio: number) => void>(() => {});

  useEffect(() => {
    return () => {
      soundRef.current?.unloadAsync().catch(() => {});
      if (webAudioRef.current) {
        webAudioRef.current.pause();
        webAudioRef.current = null;
      }
    };
  }, []);

  const ensureUri = async (): Promise<string> => {
    if (resolvedUri) return resolvedUri;
    if (!pointer) throw new Error('No audio source');
    const decUri = await mobileE2ee.fetchAndDecryptMediaUri(apiBaseUrl, pointer);
    setResolvedUri(decUri);
    return decUri;
  };

  const ensureWebAudio = async (): Promise<HTMLAudioElement> => {
    if (webAudioRef.current) return webAudioRef.current;
    setLoading(true);
    try {
      const src = await ensureUri();
      const audio = new window.Audio(src);
      audio.playbackRate = rate;
      audio.onloadedmetadata = () => {
        if (isFinite(audio.duration) && audio.duration > 0) {
          setTotalSec(audio.duration);
        }
      };
      audio.ontimeupdate = () => {
        if (audio.duration && isFinite(audio.duration)) {
          setCurrentSec(audio.currentTime);
          setProgress((audio.currentTime / audio.duration) * 100);
        }
      };
      audio.onended = () => {
        setPlaying(false);
        setProgress(0);
        setCurrentSec(0);
      };
      webAudioRef.current = audio;
      return audio;
    } finally {
      setLoading(false);
    }
  };

  const ensureNativeSound = async (): Promise<Audio.Sound> => {
    if (soundRef.current) return soundRef.current;
    setLoading(true);
    try {
      const src = await ensureUri();
      const { sound } = await Audio.Sound.createAsync(
        { uri: src },
        { shouldPlay: false, rate, shouldCorrectPitch: true, progressUpdateIntervalMillis: 120 }
      );
      sound.setOnPlaybackStatusUpdate((status) => {
        if (!status.isLoaded) return;
        const durMs = status.durationMillis || (totalSec > 0 ? totalSec * 1000 : 0);
        const posMs = status.positionMillis || 0;
        if (durMs > 0) {
          setTotalSec(durMs / 1000);
          setCurrentSec(posMs / 1000);
          setProgress(Math.min(100, (posMs / durMs) * 100));
        }
        if (status.didJustFinish) {
          setPlaying(false);
          setProgress(0);
          setCurrentSec(0);
        }
      });
      soundRef.current = sound;
      return sound;
    } finally {
      setLoading(false);
    }
  };

  const togglePlay = async () => {
    if (loading) return;
    if (Platform.OS === 'web') {
      try {
        const audio = await ensureWebAudio();
        if (playing) {
          audio.pause();
          setPlaying(false);
        } else {
          audio.playbackRate = rate;
          await audio.play();
          setPlaying(true);
        }
      } catch {}
      return;
    }

    try {
      const sound = await ensureNativeSound();
      if (playing) {
        await sound.pauseAsync();
        setPlaying(false);
      } else {
        await sound.setRateAsync(rate, true);
        await sound.playAsync();
        setPlaying(true);
      }
    } catch {}
  };

  const seekByRatio = async (ratio: number) => {
    const clamped = Math.max(0, Math.min(1, ratio));
    if (Platform.OS === 'web') {
      try {
        const audio = await ensureWebAudio();
        const dur = audio.duration && isFinite(audio.duration) ? audio.duration : totalSec;
        if (dur > 0) {
          const target = clamped * dur;
          audio.currentTime = target;
          setCurrentSec(target);
          setProgress(clamped * 100);
        }
      } catch {}
      return;
    }

    try {
      const sound = await ensureNativeSound();
      const status = await sound.getStatusAsync();
      if (status.isLoaded) {
        const durMs = status.durationMillis || totalSec * 1000;
        if (durMs > 0) {
          const targetMs = Math.round(clamped * durMs);
          await sound.setPositionAsync(targetMs);
          setCurrentSec(targetMs / 1000);
          setProgress(clamped * 100);
        }
      }
    } catch {}
  };

  seekByRatioRef.current = seekByRatio;

  const updateWaveBox = () => {
    waveViewRef.current?.measureInWindow((x, _y, width) => {
      if (width > 0) {
        waveBoxRef.current = { x, width };
        setWaveWidth(width);
      }
    });
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          updateWaveBox();
          const locX = evt.nativeEvent.locationX;
          if (typeof locX === 'number' && waveBoxRef.current.width > 0) {
            seekByRatioRef.current(locX / waveBoxRef.current.width);
          } else if (waveBoxRef.current.width > 0) {
            seekByRatioRef.current(
              (evt.nativeEvent.pageX - waveBoxRef.current.x) / waveBoxRef.current.width
            );
          }
        },
        onPanResponderMove: (evt) => {
          if (waveBoxRef.current.width > 0) {
            const ratio = (evt.nativeEvent.pageX - waveBoxRef.current.x) / waveBoxRef.current.width;
            seekByRatioRef.current(ratio);
          }
        },
      }),
    []
  );

  const cycleRate = async () => {
    const next: 1 | 1.5 | 2 = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1;
    setRate(next);
    if (Platform.OS === 'web' && webAudioRef.current) {
      webAudioRef.current.playbackRate = next;
    } else if (soundRef.current) {
      await soundRef.current.setRateAsync(next, true).catch(() => {});
    }
  };

  const rawBars = pointer?.waveform?.length ? pointer.waveform : DEFAULT_MOBILE_WAVEFORM;
  const bars = useMemo(() => {
    const target = 24;
    return Array.from({ length: target }, (_, i) => {
      const srcIdx = Math.floor((i / target) * rawBars.length);
      return rawBars[srcIdx] ?? 45;
    });
  }, [rawBars]);

  const textColor = isMe ? palette.bubbleOutText : palette.textPrimary;
  const mutedColor = isMe ? palette.bubbleOutMuted : palette.textSecondary;
  const activeColor = isMe ? '#ffffff' : palette.primaryColor.primaryLight;
  const inactiveColor = isMe ? 'rgba(255,255,255,0.35)' : 'rgba(134,150,160,0.4)';
  const displayFileName = fileName || pointer?.fileName;

  return (
    <View
      style={{
        paddingVertical: 6,
        paddingHorizontal: 8,
        borderRadius: 12,
        backgroundColor: 'rgba(0,0,0,0.14)',
        minWidth: 235,
        maxWidth: 285,
      }}
    >
      {isAudioFile && displayFileName && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            paddingBottom: 5,
            marginBottom: 5,
            borderBottomWidth: 0.5,
            borderBottomColor: 'rgba(255,255,255,0.12)',
          }}
        >
          <TouchableOpacity
            onPress={() => onOpenViewer?.()}
            disabled={!onOpenViewer}
            style={{ flex: 1 }}
            activeOpacity={0.7}
          >
            <Text style={{ color: textColor, fontSize: 11, fontWeight: '600' }} numberOfLines={1}>
              🎵 {displayFileName}
            </Text>
          </TouchableOpacity>
          {resolvedUri && (
            <TouchableOpacity onPress={() => Linking.openURL(resolvedUri).catch(() => {})} hitSlop={6}>
              <Download color={palette.primaryColor.primaryLight} size={14} />
            </TouchableOpacity>
          )}
        </View>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <TouchableOpacity
        onPress={togglePlay}
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          backgroundColor: palette.primaryColor.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {loading ? (
          <ActivityIndicator size="small" color="#ffffff" />
        ) : playing ? (
          <Pause color="#ffffff" size={16} />
        ) : (
          <Play color="#ffffff" size={16} />
        )}
      </TouchableOpacity>

      <View style={{ flex: 1 }}>
        <View
          ref={waveViewRef}
          onLayout={(e) => {
            const w = Math.max(80, e.nativeEvent.layout.width);
            if (Math.abs(w - waveBoxRef.current.width) > 1) {
              waveBoxRef.current.width = w;
              setWaveWidth(w);
            }
            updateWaveBox();
          }}
          {...panResponder.panHandlers}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            height: 28,
            gap: 2,
            marginBottom: 4,
            position: 'relative',
          }}
        >
          {bars.map((h, idx) => {
            const threshold = ((idx + 0.5) / bars.length) * 100;
            const filled = threshold <= progress;
            return (
              <View
                key={idx}
                style={{
                  flex: 1,
                  height: `${Math.max(22, Math.min(100, h))}%`,
                  borderRadius: 999,
                  backgroundColor: filled ? activeColor : inactiveColor,
                }}
              />
            );
          })}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: `${Math.max(2, Math.min(98, progress))}%`,
              top: '50%',
              marginTop: -6,
              marginLeft: -6,
              width: 12,
              height: 12,
              borderRadius: 6,
              backgroundColor: palette.primaryColor.primaryLight,
              borderWidth: 2,
              borderColor: '#ffffff',
            }}
          />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ color: mutedColor, fontSize: 10, fontFamily: 'monospace' }}>
            {playing || currentSec > 0
              ? formatAudioDuration(currentSec)
              : formatAudioDuration(totalSec)}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <TouchableOpacity
              onPress={cycleRate}
              style={{
                paddingHorizontal: 7,
                paddingVertical: 2,
                borderRadius: 10,
                backgroundColor: 'rgba(0,0,0,0.2)',
              }}
            >
              <Text style={{ color: textColor, fontSize: 10, fontWeight: '700' }}>{rate}x</Text>
            </TouchableOpacity>
            {onOpenViewer ? (
              <TouchableOpacity
                onPress={onOpenViewer}
                style={{
                  padding: 3,
                  borderRadius: 6,
                  backgroundColor: 'rgba(0,0,0,0.2)',
                }}
                hitSlop={6}
              >
                <Maximize2 color={textColor} size={11} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </View>
      </View>
    </View>
  );
};

const MobileVideoCard: React.FC<{
  uri: string;
  fileName: string;
  palette: ThemePalette;
  isMe: boolean;
  onOpenViewer?: () => void;
}> = ({ uri, fileName, palette, isMe, onOpenViewer }) => {
  const textColor = isMe ? palette.bubbleOutText : palette.textPrimary;
  return (
    <View
      style={{
        borderRadius: 10,
        overflow: 'hidden',
        marginBottom: 4,
        backgroundColor: 'rgba(0,0,0,0.3)',
        width: 240,
      }}
    >
      {Platform.OS === 'web' ? (
        React.createElement('video', {
          src: uri,
          controls: true,
          playsInline: true,
          style: { width: '100%', maxHeight: 185, backgroundColor: '#000', display: 'block' },
        })
      ) : (
        <View style={{ position: 'relative' }}>
          <Video
            source={{ uri }}
            useNativeControls
            resizeMode={ResizeMode.CONTAIN}
            style={{ width: 240, height: 170, backgroundColor: '#000' }}
          />
          {onOpenViewer ? (
            <TouchableOpacity
              onPress={onOpenViewer}
              activeOpacity={0.8}
              style={{
                position: 'absolute',
                top: 8,
                right: 8,
                width: 30,
                height: 30,
                borderRadius: 15,
                backgroundColor: 'rgba(0,0,0,0.65)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Maximize2 color="#ffffff" size={14} />
            </TouchableOpacity>
          ) : null}
        </View>
      )}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 8,
          paddingVertical: 6,
          backgroundColor: 'rgba(0,0,0,0.35)',
          gap: 8,
        }}
      >
        <TouchableOpacity
          onPress={() => onOpenViewer?.()}
          disabled={!onOpenViewer}
          style={{ flex: 1 }}
          activeOpacity={0.7}
        >
          <Text style={{ color: textColor, fontSize: 11 }} numberOfLines={1}>
            🎬 {fileName}
          </Text>
        </TouchableOpacity>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {onOpenViewer ? (
            <TouchableOpacity onPress={onOpenViewer} hitSlop={6}>
              <Maximize2 color={palette.primaryColor.primaryLight} size={15} />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity onPress={() => Linking.openURL(uri).catch(() => {})} hitSlop={6}>
            <Download color={palette.primaryColor.primaryLight} size={15} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const MobileEncryptedMediaCard: React.FC<{
  pointer: DecryptedMediaPointer;
  apiBaseUrl: string;
  palette: ThemePalette;
  isMe: boolean;
  onOpenViewer?: () => void;
}> = ({ pointer, apiBaseUrl, palette, isMe, onOpenViewer }) => {
  const [uri, setUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const effectiveMime = inferMimeType(pointer.fileName, pointer.mimeType);
  const isImage = effectiveMime.startsWith('image/');
  const isVideo = effectiveMime.startsWith('video/');
  const isAudio = effectiveMime.startsWith('audio/');
  const textColor = isMe ? palette.bubbleOutText : palette.textPrimary;
  const mutedColor = isMe ? palette.bubbleOutMuted : palette.textSecondary;

  const loadDecrypted = async () => {
    setLoading(true);
    setError(null);
    try {
      const decUri = await mobileE2ee.fetchAndDecryptMediaUri(apiBaseUrl, pointer);
      setUri(decUri);
    } catch {
      setError('Decryption failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if ((isImage || isVideo) && !uri && !loading) {
      loadDecrypted();
    }
  }, [pointer.url]);

  if (isAudio) {
    return (
      <MobileVoicePlayer
        pointer={pointer}
        fileName={pointer.fileName}
        isAudioFile={!pointer.durationSeconds}
        apiBaseUrl={apiBaseUrl}
        durationSeconds={pointer.durationSeconds}
        palette={palette}
        isMe={isMe}
        onOpenViewer={onOpenViewer}
      />
    );
  }

  if (isVideo && uri) {
    return (
      <MobileVideoCard
        uri={uri}
        fileName={pointer.fileName}
        palette={palette}
        isMe={isMe}
        onOpenViewer={onOpenViewer}
      />
    );
  }

  if (isImage && uri) {
    return (
      <TouchableOpacity
        onPress={() => (onOpenViewer ? onOpenViewer() : Linking.openURL(uri).catch(() => {}))}
        activeOpacity={0.85}
      >
        <Image
          source={{ uri }}
          style={{ width: 220, height: 180, borderRadius: 8, marginBottom: 4, backgroundColor: 'rgba(0,0,0,0.15)' }}
          resizeMode="cover"
        />
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      onPress={() => (onOpenViewer ? onOpenViewer() : uri ? Linking.openURL(uri).catch(() => {}) : loadDecrypted())}
      activeOpacity={0.75}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 8,
        backgroundColor: 'rgba(0,0,0,0.14)',
        marginBottom: 4,
        minWidth: 205,
      }}
    >
      <FileText color={palette.primaryColor.primary} size={20} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: textColor, fontSize: 13, fontWeight: '600' }} numberOfLines={1}>
          {pointer.fileName}
        </Text>
        <Text style={{ color: mutedColor, fontSize: 11, marginTop: 1 }}>
          {formatMobileFileSize(pointer.fileSize)} • AES-256-GCM
          {loading ? ' • Decrypting...' : error ? ` • ${error}` : ''}
        </Text>
      </View>
      {loading ? (
        <ActivityIndicator size="small" color={palette.primaryColor.primary} />
      ) : (
        <Download color={palette.primaryColor.primary} size={18} />
      )}
    </TouchableOpacity>
  );
};

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, E2eeEnvelopePayload>>({});
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [typingActivity, setTypingActivity] = useState('typing...');
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [chatError, setChatError] = useState<string | null>(null);
  const [decryptTick, setDecryptTick] = useState(0);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [showUnlockBackup, setShowUnlockBackup] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState('');
  const [unlockLoading, setUnlockLoading] = useState(false);
  const autoSyncedMsgsRef = useRef<Set<string>>(new Set());

  // Rich interactive states
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [replyingTo, setReplyingTo] = useState<{ msg: Message; text: string } | null>(null);
  const [editingMessage, setEditingMessage] = useState<Message | null>(null);
  const [actionTarget, setActionTarget] = useState<{
    msg: Message;
    displayText: string;
    mediaPointer?: DecryptedMediaPointer | null;
    canEdit: boolean;
    canDeleteForEveryone: boolean;
  } | null>(null);
  const [deletingTarget, setDeletingTarget] = useState<{
    msg: Message;
    canDeleteForEveryone: boolean;
  } | null>(null);
  const [forwardingPayload, setForwardingPayload] = useState<{
    payload: E2eeEnvelopePayload;
    source: Message;
  } | null>(null);
  const [showSafetyModal, setShowSafetyModal] = useState(false);
  const [safetyNumber, setSafetyNumber] = useState<string | null>(null);
  const [showContactProfile, setShowContactProfile] = useState(false);
  const [showAttachSheet, setShowAttachSheet] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  // Voice recording states (Native expo-av + Web MediaRecorder)
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const nativeRecordingRef = useRef<Audio.Recording | null>(null);
  const webMediaRecorderRef = useRef<MediaRecorder | null>(null);
  const webChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [relActionLoading, setRelActionLoading] = useState(false);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remoteTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { user, refreshUser } = useAuth();
  const router = useRouter();
  const { startGroupCall, startOutgoingCall } = useMobileCall();
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);
  const apiBaseUrl = (apiClient.http.defaults.baseURL as string) || '';

  const viewerGallery = useMemo<MobileViewerMediaItem[]>(() => {
    const items: MobileViewerMediaItem[] = [];
    for (const m of [...messages].reverse()) {
      if (m.isDeletedForEveryone) continue;
      const dec = decryptedMap[m.id];
      const senderName =
        m.senderId === user?.id ? 'You' : m.sender?.profile?.displayName || 'Contact';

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
  }, [messages, decryptedMap, user?.id]);

  const openMediaViewerById = (itemId: string) => {
    const idx = viewerGallery.findIndex((i) => i.id === itemId);
    if (idx !== -1) setViewerIndex(idx);
  };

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
    if (!user) return;
    let cancelled = false;
    (async () => {
      const next = await mobileE2ee.decryptConversationMessages(user.id, messages);
      if (!cancelled) setDecryptedMap(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [messages, user?.id, decryptTick]);

  const lockedMessageIds = useMemo(() => {
    const lockedTexts = new Set([
      '🔒 Encrypted for another device',
      '🔒 Sent from another device',
      '🔒 Unable to decrypt on this device',
    ]);
    return messages
      .filter((m) => !m.isDeletedForEveryone && m.isEncrypted && lockedTexts.has(decryptedMap[m.id]?.text || ''))
      .map((m) => m.id);
  }, [messages, decryptedMap]);

  const triggerLiveKeySync = async (explicit = false) => {
    if (!user || !id || lockedMessageIds.length === 0) return;
    try {
      const bundle = await mobileE2ee.ensureDeviceRegistered(apiClient, user.id);
      socketManager.emit(SOCKET_EVENTS.E2EE_KEY_SYNC_REQUEST, {
        conversationId: id,
        targetDeviceId: bundle.deviceId,
        messageIds: lockedMessageIds.slice(0, 100),
      });
      if (explicit) {
        setSyncNotice('Key sync requested from connected devices.');
        setTimeout(() => setSyncNotice(null), 5000);
      }
    } catch {}
  };

  useEffect(() => {
    if (!user || !id || lockedMessageIds.length === 0) return;
    const unrequested = lockedMessageIds.filter((mid) => !autoSyncedMsgsRef.current.has(mid));
    if (unrequested.length === 0) return;
    unrequested.forEach((mid) => autoSyncedMsgsRef.current.add(mid));
    triggerLiveKeySync(false);
  }, [user?.id, id, lockedMessageIds.join(',')]);

  const handleUnlockBackup = async () => {
    if (!user || !unlockPassword.trim()) return;
    setUnlockLoading(true);
    try {
      const res = await mobileE2ee.restoreOrSyncWithPassword(apiClient, user.id, unlockPassword);
      setDecryptTick((t) => t + 1);
      await loadData();
      setShowUnlockBackup(false);
      setUnlockPassword('');
      setSyncNotice(
        res.restoredCount > 0
          ? 'Encrypted backup unlocked and messages restored.'
          : 'Vault checked. Tap Sync keys if another device is online.'
      );
      setTimeout(() => setSyncNotice(null), 5000);
    } catch {
      setChatError('Could not unlock backup with that password.');
    } finally {
      setUnlockLoading(false);
    }
  };

  const loadData = async () => {
    try {
      const [msgRes, convRes, listRes] = await Promise.all([
        apiClient.getMessages(id),
        apiClient.getConversation(id),
        apiClient.getConversations(false),
      ]);
      if (msgRes.success && msgRes.data) {
        setMessages(msgRes.data.messages);
        const latestIncoming = msgRes.data.messages.find((m) => m.senderId !== user?.id);
        if (latestIncoming) {
          socketManager.markRead(latestIncoming.id, id);
        }
      }
      if (convRes.success && convRes.data) {
        setConversation(convRes.data);
      }
      if (listRes.success && listRes.data) {
        setConversations(listRes.data);
      }
    } catch {} finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();

    socketManager.connect().then(() => {
      socketManager.joinConversation(id);
    }).catch(() => {});

    const unReconnect = socketManager.on('connect', () => {
      socketManager.joinConversation(id);
      loadData();
    });

    const unNewMsg = socketManager.on('message:new', (newMsg: Message) => {
      if (newMsg.conversationId === id) {
        if (newMsg.senderId !== user?.id) {
          setIsTyping(false);
          setTypingActivity('typing...');
        }
        if (user) {
          mobileE2ee
            .decryptMessagePayload(user.id, newMsg)
            .then((dec) => {
              setDecryptedMap((prev) => ({ ...prev, [newMsg.id]: dec }));
            })
            .catch(() => {});
        }
        setMessages((prev) => {
          if (prev.some((m) => m.id === newMsg.id || m.clientGeneratedId === newMsg.clientGeneratedId)) {
            return prev;
          }
          return [newMsg, ...prev];
        });
        if (newMsg.senderId !== user?.id) {
          socketManager.markDelivered(newMsg.id, id);
          socketManager.markRead(newMsg.id, id);
        }
      }
    });

    const unEditedMsg = socketManager.on('message:edited', (editedMsg: Message) => {
      if (editedMsg.conversationId === id) {
        setMessages((prev) => prev.map((m) => (m.id === editedMsg.id ? editedMsg : m)));
      }
    });

    const unDeletedMsg = socketManager.on('message:deleted', ({ messageId, deleteForEveryone }: any) => {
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
    });

    const unReaction = socketManager.on('message:reaction', ({ messageId, reactions }: any) => {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, reactions } : m)));
    });

    const unPinned = socketManager.on('message:pinned', ({ messageId, isPinned }: any) => {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, isPinned } : m)));
    });

    const updateReceipt = ({ messageId, userId: receiptUserId, status, timestamp }: any) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== messageId) return m;
          const existing = m.receipts || [];
          if (existing.some((r) => r.userId === receiptUserId && r.status === status)) return m;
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
    const unDelivered = socketManager.on('message:delivered', updateReceipt);
    const unRead = socketManager.on('message:read', updateReceipt);

    const updatePeerOnline = (peerUserId: string, online: boolean) => {
      setConversation((prev) =>
        prev
          ? {
              ...prev,
              participants: prev.participants.map((p) =>
                p.userId === peerUserId && p.user?.profile
                  ? { ...p, user: { ...p.user, profile: { ...p.user.profile, isOnline: online } } }
                  : p
              ),
            }
          : prev
      );
    };
    const unOnline = socketManager.on('user:online', ({ userId: peerId }: any) => {
      if (peerId) updatePeerOnline(peerId, true);
    });
    const unOffline = socketManager.on('user:offline', ({ userId: peerId }: any) => {
      if (peerId) updatePeerOnline(peerId, false);
    });

    const unTypingStart = socketManager.on('typing:start', ({ conversationId, userId: remoteUserId, activity }: any) => {
      if (conversationId === id && remoteUserId !== user?.id) {
        setIsTyping(true);
        setTypingActivity(activity || 'typing...');
        if (remoteTypingTimeoutRef.current) clearTimeout(remoteTypingTimeoutRef.current);
        remoteTypingTimeoutRef.current = setTimeout(() => {
          setIsTyping(false);
          setTypingActivity('typing...');
        }, 4000);
      }
    });

    const unTypingStop = socketManager.on('typing:stop', ({ conversationId, userId: remoteUserId }: any) => {
      if (conversationId === id && remoteUserId !== user?.id) {
        if (remoteTypingTimeoutRef.current) clearTimeout(remoteTypingTimeoutRef.current);
        setIsTyping(false);
        setTypingActivity('typing...');
      }
    });

    const unConvDeleted = socketManager.on(
      SOCKET_EVENTS.CONVERSATION_DELETED_PERMANENTLY,
      ({ conversationId }: { conversationId: string }) => {
        if (conversationId === id) {
          setMessages((prev) => {
            if (user?.id) {
              const keys: string[] = [];
              for (const m of prev) {
                keys.push(m.id);
                if (m.clientGeneratedId) keys.push(m.clientGeneratedId);
              }
              mobileE2ee.clearCachedDecryptedMessages(user.id, keys).catch(() => {});
            }
            return [];
          });
          setShowContactProfile(false);
          setShowSafetyModal(false);
          router.replace('/(tabs)');
        }
      }
    );

    const refreshRel = () => {
      loadData();
      refreshUser().catch(() => {});
    };
    const unRel1 = socketManager.on(SOCKET_EVENTS.FRIEND_REQUEST_ACCEPTED, refreshRel);
    const unRel2 = socketManager.on(SOCKET_EVENTS.FRIEND_REQUEST_REJECTED, refreshRel);
    const unRel3 = socketManager.on(SOCKET_EVENTS.FRIEND_REMOVED, refreshRel);
    const unRel4 = socketManager.on(SOCKET_EVENTS.USER_BLOCKED, refreshRel);
    const unRel5 = socketManager.on(SOCKET_EVENTS.USER_UNBLOCKED, refreshRel);
    const unRel6 = socketManager.on(SOCKET_EVENTS.USER_FRIEND_LIMIT_UPDATED, () => {
      refreshUser().catch(() => {});
    });
    const unKeySyncFulfilled = socketManager.on(
      SOCKET_EVENTS.E2EE_KEY_SYNC_FULFILLED,
      (payload: { conversationId: string }) => {
        if (payload?.conversationId === id) {
          setDecryptTick((t) => t + 1);
          loadData();
        }
      }
    );

    return () => {
      socketManager.leaveConversation(id);
      unReconnect();
      unNewMsg();
      unEditedMsg();
      unDeletedMsg();
      unReaction();
      unPinned();
      unDelivered();
      unRead();
      unOnline();
      unOffline();
      unTypingStart();
      unTypingStop();
      unConvDeleted();
      unRel1();
      unRel2();
      unRel3();
      unRel4();
      unRel5();
      unRel6();
      unKeySyncFulfilled();
      if (remoteTypingTimeoutRef.current) clearTimeout(remoteTypingTimeoutRef.current);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    };
  }, [id, user?.id]);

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
    ? conversation?.name || 'Group Chat'
    : otherParticipant?.user?.profile?.displayName || 'Friend';
  const isOnline = !isGroup && otherParticipant?.user?.profile?.isOnline;

  const pinnedMessages = useMemo(
    () => messages.filter((m) => m.isPinned && !m.isDeletedForEveryone),
    [messages]
  );

  const filteredMessages = useMemo(() => {
    if (!searchQuery.trim()) return messages;
    const q = searchQuery.toLowerCase();
    return messages.filter((m) => {
      const dec = decryptedMap[m.id];
      const msgText = dec?.text || m.content || '';
      const mediaName = dec?.media?.fileName || m.attachments?.[0]?.fileName || '';
      return msgText.toLowerCase().includes(q) || mediaName.toLowerCase().includes(q);
    });
  }, [messages, decryptedMap, searchQuery]);

  const handleCall = async (callType: 'AUDIO' | 'VIDEO' = 'AUDIO') => {
    if (isGroup) {
      try {
        await startGroupCall(id, title, callType as any);
      } catch (err: any) {
        setChatError(err?.message || 'Failed to start group call');
      }
      return;
    }
    if (!isAcceptedFriend) {
      setChatError('Accept the friend request to enable calling.');
      return;
    }
    if (!otherParticipant) {
      setChatError('Calling requires an active friend conversation.');
      return;
    }
    try {
      await startOutgoingCall({
        recipientId: otherParticipant.userId,
        conversationId: id,
        displayName: title,
        avatarUrl: otherParticipant.user?.profile?.avatarUrl || null,
        callType: callType as any,
      });
    } catch (err: any) {
      setChatError(err?.message || 'Failed to start call');
    }
  };

  const handleToggleArchive = async () => {
    if (!conversation) return;
    try {
      if (conversation.isArchived) {
        await apiClient.unarchiveConversation(id);
      } else {
        await apiClient.archiveConversation(id);
      }
      router.back();
    } catch (err: any) {
      setChatError(err?.message || 'Failed to toggle archive');
    }
  };

  const handleAcceptRequest = async () => {
    if (!conversation?.friendRequestId) return;
    setRelActionLoading(true);
    try {
      await apiClient.acceptFriendRequest(conversation.friendRequestId);
      await Promise.all([loadData(), refreshUser()]);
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
      await apiClient.rejectFriendRequest(conversation.friendRequestId);
      await loadData();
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
      await apiClient.cancelFriendRequest(conversation.friendRequestId);
      await loadData();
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
      await apiClient.blockUser(otherParticipant.userId);
      await Promise.all([loadData(), refreshUser()]);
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
      await apiClient.sendFriendRequest(otherParticipant.userId);
      await loadData();
    } catch (err: any) {
      setChatError(err?.message || 'Failed to send friend request');
    } finally {
      setRelActionLoading(false);
    }
  };

  const openSafetyVerification = async () => {
    if (!user || !otherParticipant) return;
    setShowSafetyModal(true);
    const code = await mobileE2ee.getSafetyNumber(apiClient, user.id, otherParticipant.userId);
    setSafetyNumber(code);
  };

  const handleTextChange = (val: string) => {
    setText(val);
    if (val.trim()) {
      socketManager.startTyping(id);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        socketManager.stopTyping(id);
        typingTimeoutRef.current = null;
      }, 2000);
    } else {
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
      socketManager.stopTyping(id);
    }
  };

  const sendPayloadMessage = async (options: {
    content: string;
    type?: MessageType;
    replyToId?: string | null;
    forwardedFromId?: string | null;
    media?: DecryptedMediaPointer | null;
    plainAttachment?: { url: string; fileName: string; fileSize: number; mimeType: string } | null;
    targetConversationId?: string;
  }) => {
    if (!user) return;
    const convId = options.targetConversationId || id;
    const convObj = conversations.find((c) => c.id === convId) || conversation;
    const clientGeneratedId = `mob_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const enc = await mobileE2ee.encryptMessageForConversation(
      apiClient,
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

    await mobileE2ee.setCachedDecrypted(user.id, clientGeneratedId, enc.localPayload, undefined, convId);
    const useEncrypted = enc.envelopes.length > 0;
    const attached = options.media || options.plainAttachment || null;

    const res = await apiClient.sendMessage({
      conversationId: convId,
      content: useEncrypted ? '[Encrypted Message]' : options.content,
      type: options.type || MessageType.TEXT,
      clientGeneratedId,
      replyToId: options.replyToId || null,
      forwardedFromId: options.forwardedFromId || null,
      isEncrypted: useEncrypted,
      senderDeviceId: enc.senderDeviceId,
      envelopes: enc.envelopes,
      mediaUrl: attached?.url || null,
      mediaFileName: attached?.fileName || null,
      mediaFileSize: attached?.fileSize || null,
      mediaMimeType: attached?.mimeType || null,
      mediaEncrypted: Boolean(options.media),
      mediaSha256: options.media?.ciphertextSha256B64 || null,
    });

    if (res.success && res.data) {
      await mobileE2ee.setCachedDecrypted(
        user.id,
        res.data.id,
        enc.localPayload,
        res.data.updatedAt,
        convId
      );
      if (convId === id) {
        setDecryptedMap((prev) => ({ ...prev, [res.data!.id]: enc.localPayload }));
        setMessages((prev) => {
          if (prev.some((m) => m.id === res.data!.id || m.clientGeneratedId === res.data!.clientGeneratedId)) {
            return prev;
          }
          return [res.data!, ...prev];
        });
      }
    }
  };

  const handleSend = async () => {
    if (!text.trim() || submitting) return;
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    socketManager.stopTyping(id);

    const sentText = text.trim();
    setShowEmojiPicker(false);
    setChatError(null);
    setSubmitting(true);

    try {
      if (editingMessage && user) {
        if (
          editingMessage.type !== MessageType.TEXT ||
          (editingMessage.attachments && editingMessage.attachments.length > 0)
        ) {
          throw new Error('Only text messages can be edited');
        }
        const original = decryptedMap[editingMessage.id]?.text || editingMessage.content;
        if (sentText === original) {
          setEditingMessage(null);
          setText('');
          return;
        }
        const enc = await mobileE2ee.encryptMessageForConversation(
          apiClient,
          user.id,
          id,
          conversation?.type || ConversationType.PRIVATE,
          { text: sentText }
        );
        const useEncrypted = enc.envelopes.length > 0;
        const res = await apiClient.editMessage(
          editingMessage.id,
          useEncrypted ? '[Encrypted Message]' : sentText,
          useEncrypted,
          enc.envelopes
        );
        if (res.success && res.data) {
          await mobileE2ee.setCachedDecrypted(
            user.id,
            editingMessage.id,
            enc.localPayload,
            res.data.updatedAt,
            id
          );
          setMessages((prev) => prev.map((m) => (m.id === editingMessage.id ? res.data! : m)));
        }
        setEditingMessage(null);
        setText('');
      } else {
        setText('');
        await sendPayloadMessage({
          content: sentText,
          type: MessageType.TEXT,
          replyToId: replyingTo?.msg.id || null,
        });
        setReplyingTo(null);
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to send message';
      setChatError(msg);
      if (editingMessage && /15 minutes|Only text messages|deleted message/i.test(msg)) {
        setEditingMessage(null);
        setText('');
      } else if (!editingMessage) {
        setText(sentText);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handlePickAttachment = async (mimeFilter: string = '*/*') => {
    if (!user) return;
    setShowAttachSheet(false);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: mimeFilter,
        copyToCacheDirectory: true,
        multiple: true,
      });
      if (result.canceled || !result.assets?.length) return;
      const canEncrypt = await mobileE2ee.hasRemotePeerDevices(apiClient, user.id, id);

      for (const asset of result.assets) {
        const mime = inferMimeType(asset.name, asset.mimeType);
        const picked: MobilePickedFile = {
          uri: asset.uri,
          file: (asset as any).file,
          name: asset.name || `file_${Date.now()}`,
          mimeType: mime,
          size: asset.size,
        };

        setUploadProgress(0);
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

        socketManager.startTyping(id, activity);
        const heartbeat = setInterval(() => {
          socketManager.startTyping(id, activity);
        }, 1800);

        try {
          if (canEncrypt) {
            const pointer = await mobileE2ee.encryptAndUploadMedia(
              apiClient,
              picked,
              (pct) => setUploadProgress(pct),
              id
            );
            await sendPayloadMessage({ content: picked.name, type: msgType, media: pointer });
          } else {
            const uploaded = await mobileE2ee.uploadPlainMedia(
              apiClient,
              picked,
              (pct) => setUploadProgress(pct),
              id
            );
            await sendPayloadMessage({
              content: picked.name,
              type: msgType,
              plainAttachment: uploaded,
            });
          }
        } finally {
          clearInterval(heartbeat);
          socketManager.stopTyping(id);
        }
      }
    } catch (err: any) {
      setChatError(err?.message || 'Failed to upload attachment');
    } finally {
      setUploadProgress(null);
    }
  };

  const startVoiceRecording = async () => {
    try {
      setRecordSeconds(0);
      if (Platform.OS === 'web') {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : 'audio/webm';
        const recorder = new MediaRecorder(stream, { mimeType });
        webChunksRef.current = [];
        recorder.ondataavailable = (evt) => {
          if (evt.data.size > 0) webChunksRef.current.push(evt.data);
        };
        recorder.start(200);
        webMediaRecorderRef.current = recorder;
      } else {
        const perm = await Audio.requestPermissionsAsync();
        if (!perm.granted) {
          setChatError('Microphone permission is required to record voice messages.');
          return;
        }
        await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
        const { recording } = await Audio.Recording.createAsync(
          Audio.RecordingOptionsPresets.HIGH_QUALITY
        );
        nativeRecordingRef.current = recording;
      }
      setIsRecording(true);
      recordTimerRef.current = setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setChatError('Unable to access microphone.');
    }
  };

  const cancelVoiceRecording = async () => {
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    setIsRecording(false);
    if (Platform.OS === 'web') {
      const rec = webMediaRecorderRef.current;
      if (rec && rec.state !== 'inactive') {
        rec.onstop = () => rec.stream.getTracks().forEach((t) => t.stop());
        rec.stop();
      }
      webMediaRecorderRef.current = null;
    } else if (nativeRecordingRef.current) {
      await nativeRecordingRef.current.stopAndUnloadAsync().catch(() => {});
      nativeRecordingRef.current = null;
    }
  };

  const sendVoiceRecording = async () => {
    if (!user) return;
    if (recordTimerRef.current) clearInterval(recordTimerRef.current);
    const dur = Math.max(1, recordSeconds);
    setIsRecording(false);

    try {
      let picked: MobilePickedFile;
      if (Platform.OS === 'web') {
        const rec = webMediaRecorderRef.current;
        if (!rec) return;
        const blob = await new Promise<Blob>((resolve) => {
          rec.onstop = () => {
            rec.stream.getTracks().forEach((t) => t.stop());
            resolve(new Blob(webChunksRef.current, { type: rec.mimeType || 'audio/webm' }));
          };
          rec.stop();
        });
        webMediaRecorderRef.current = null;
        picked = {
          file: blob,
          name: `voice_${Date.now()}.webm`,
          mimeType: blob.type || 'audio/webm',
          size: blob.size,
        };
      } else {
        const rec = nativeRecordingRef.current;
        if (!rec) return;
        await rec.stopAndUnloadAsync();
        const uri = rec.getURI();
        nativeRecordingRef.current = null;
        if (!uri) throw new Error('Recording failed');
        picked = {
          uri,
          name: `voice_${Date.now()}.m4a`,
          mimeType: 'audio/mp4',
        };
      }

      setUploadProgress(0);
      const canEncrypt = await mobileE2ee.hasRemotePeerDevices(apiClient, user.id, id);
      if (canEncrypt) {
        const pointer = await mobileE2ee.encryptAndUploadMedia(
          apiClient,
          picked,
          (pct) => setUploadProgress(pct),
          id
        );
        pointer.durationSeconds = dur;
        pointer.waveform = Array.from({ length: 24 }, () => Math.floor(25 + Math.random() * 70));
        await sendPayloadMessage({
          content: `Voice message (${dur}s)`,
          type: MessageType.VOICE,
          media: pointer,
        });
      } else {
        const uploaded = await mobileE2ee.uploadPlainMedia(
          apiClient,
          picked,
          (pct) => setUploadProgress(pct),
          id
        );
        await sendPayloadMessage({
          content: `Voice message (${dur}s)`,
          type: MessageType.VOICE,
          plainAttachment: uploaded,
        });
      }
    } catch (err: any) {
      setChatError(err?.message || 'Failed to send voice note');
    } finally {
      setUploadProgress(null);
    }
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    try {
      const res = await apiClient.toggleReaction(messageId, emoji);
      if (res.success && res.data) {
        setMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, reactions: res.data!.reactions } : m))
        );
      }
    } catch (err: any) {
      setChatError(err?.message || 'Failed to update reaction');
    }
  };

  const handlePinMessage = async (messageId: string, pinned: boolean) => {
    try {
      await apiClient.pinMessage(id, messageId, pinned);
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, isPinned: pinned } : m)));
    } catch (err: any) {
      setChatError(err?.message || 'Failed to pin message');
    }
  };

  const handleStarMessage = async (messageId: string, starred: boolean) => {
    try {
      await apiClient.starMessage(messageId, starred);
      setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, isStarred: starred } : m)));
    } catch (err: any) {
      setChatError(err?.message || 'Failed to star message');
    }
  };

  const handleDeleteMessage = async (messageId: string, deleteForEveryone: boolean) => {
    try {
      await apiClient.deleteMessage(messageId, deleteForEveryone);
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
    } catch (err: any) {
      setChatError(err?.message || 'Failed to delete message');
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* WhatsApp Style Custom Header */}
      <View style={[styles.header, { paddingTop: insets.top, height: 60 + insets.top }]}>
        <View style={styles.headerLeft}>
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} accessibilityLabel="Back">
            <ArrowLeft color={palette.textPrimary} size={22} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerProfileTouch}
            onPress={() => !isGroup && setShowContactProfile(true)}
            activeOpacity={0.7}
          >
            <View style={styles.avatar}>
              {!isGroup && otherParticipant?.user?.profile?.avatarUrl ? (
                <Image
                  source={{ uri: apiClient.resolveMediaUrl(otherParticipant.user.profile.avatarUrl) }}
                  style={{ width: '100%', height: '100%', borderRadius: 20 }}
                />
              ) : (
                <Text style={styles.avatarText}>{title[0]?.toUpperCase() || 'U'}</Text>
              )}
              {isOnline && <View style={styles.onlineBadge} />}
            </View>

            <View style={styles.headerInfo}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text style={styles.headerTitle} numberOfLines={1}>
                  {loading && !conversation ? 'Loading...' : title}
                </Text>
                <Lock color={palette.primaryColor.primary} size={12} />
              </View>
              <Text style={[styles.headerSubtitle, (isOnline || isTyping) && styles.onlineSubtitle]}>
                {loading && !conversation
                  ? 'fetching chat...'
                  : isTyping
                  ? typingActivity
                  : isGroup
                  ? `${conversation?.participants.length || 0} members`
                  : isPendingReceived
                  ? 'Friend request received'
                  : isPendingSent
                  ? 'Friend request pending'
                  : relationshipStatus === 'BLOCKED'
                  ? 'Blocked'
                  : relationshipStatus === 'REJECTED'
                  ? 'Request declined'
                  : isOnline
                  ? 'online'
                  : 'offline'}
              </Text>
            </View>
          </TouchableOpacity>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={[styles.headerIconBtn, !isAcceptedFriend && { opacity: 0.35 }]}
            onPress={() => void handleCall('VIDEO')}
            accessibilityLabel="Video Call"
          >
            <VideoIcon color={palette.primaryColor.primary} size={19} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.headerIconBtn, !isAcceptedFriend && { opacity: 0.35 }]}
            onPress={() => void handleCall('AUDIO')}
            accessibilityLabel="Audio Call"
          >
            {isGroup ? (
              <Users color={palette.primaryColor.primary} size={19} />
            ) : (
              <Phone color={palette.primaryColor.primary} size={19} />
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={() => {
              setShowSearch(!showSearch);
              setSearchQuery('');
            }}
            accessibilityLabel="Search in chat"
          >
            <Search color={showSearch ? palette.primaryColor.primary : palette.textSecondary} size={19} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerIconBtn}
            onPress={handleToggleArchive}
            accessibilityLabel="Archive chat"
          >
            <Archive
              color={conversation?.isArchived ? palette.primaryColor.primary : palette.textSecondary}
              size={19}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* In-Chat Search Bar */}
      {showSearch && (
        <View style={styles.searchBar}>
          <Search color={palette.textSecondary} size={15} />
          <TextInput
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search decrypted messages..."
            placeholderTextColor={palette.textSecondary}
            autoFocus
          />
          {searchQuery ? (
            <Text style={{ color: palette.textSecondary, fontSize: 11 }}>{filteredMessages.length}</Text>
          ) : null}
          <TouchableOpacity
            onPress={() => {
              setShowSearch(false);
              setSearchQuery('');
            }}
          >
            <X color={palette.textSecondary} size={16} />
          </TouchableOpacity>
        </View>
      )}

      {/* Pinned Message Banner */}
      {pinnedMessages.length > 0 && (
        <View style={styles.pinnedBanner}>
          <Pin color={palette.primaryColor.primary} size={14} />
          <Text style={styles.pinnedText} numberOfLines={1}>
            {decryptedMap[pinnedMessages[0].id]?.text || pinnedMessages[0].content}
          </Text>
          <TouchableOpacity onPress={() => handlePinMessage(pinnedMessages[0].id, false)}>
            <X color={palette.textSecondary} size={15} />
          </TouchableOpacity>
        </View>
      )}

      {/* Non-blocking Error Banner */}
      {chatError && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{chatError}</Text>
          <TouchableOpacity onPress={() => setChatError(null)}>
            <X color="#fecdd3" size={14} />
          </TouchableOpacity>
        </View>
      )}

      {/* Orphaned / Multi-device E2EE Recovery Banner */}
      {lockedMessageIds.length > 0 && (
        <View
          style={{
            marginHorizontal: 12,
            marginTop: 8,
            padding: 10,
            borderRadius: 12,
            backgroundColor: 'rgba(245, 158, 11, 0.12)',
            borderWidth: 1,
            borderColor: 'rgba(245, 158, 11, 0.3)',
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              <Lock color="#fbbf24" size={14} />
              <Text style={{ color: palette.textSecondary, fontSize: 11.5, flex: 1 }}>
                {lockedMessageIds.length} item{lockedMessageIds.length > 1 ? 's were' : ' was'} encrypted on another login.
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <TouchableOpacity
                onPress={() => triggerLiveKeySync(true)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  backgroundColor: `${palette.primaryColor.primary}25`,
                  paddingHorizontal: 9,
                  paddingVertical: 5,
                  borderRadius: 8,
                }}
              >
                <RefreshCw color={palette.primaryColor.primary} size={12} />
                <Text style={{ color: palette.primaryColor.primary, fontSize: 11, fontWeight: '600' }}>Sync</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setShowUnlockBackup((v) => !v)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 4,
                  backgroundColor: palette.bgHeader,
                  borderWidth: 0.5,
                  borderColor: palette.border,
                  paddingHorizontal: 9,
                  paddingVertical: 5,
                  borderRadius: 8,
                }}
              >
                <KeyRound color={palette.textPrimary} size={12} />
                <Text style={{ color: palette.textPrimary, fontSize: 11, fontWeight: '600' }}>Unlock</Text>
              </TouchableOpacity>
            </View>
          </View>
          {syncNotice && (
            <Text style={{ color: palette.primaryColor.primary, fontSize: 11, marginTop: 6 }}>{syncNotice}</Text>
          )}
          {showUnlockBackup && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
              <TextInput
                value={unlockPassword}
                onChangeText={setUnlockPassword}
                placeholder="Account password..."
                placeholderTextColor={palette.textSecondary}
                secureTextEntry
                style={{
                  flex: 1,
                  backgroundColor: palette.bgHeader,
                  borderWidth: 0.5,
                  borderColor: palette.border,
                  borderRadius: 8,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  color: palette.textPrimary,
                  fontSize: 12,
                }}
              />
              <TouchableOpacity
                onPress={handleUnlockBackup}
                disabled={unlockLoading || !unlockPassword.trim()}
                style={{
                  backgroundColor: palette.primaryColor.primary,
                  paddingHorizontal: 12,
                  paddingVertical: 7,
                  borderRadius: 8,
                  opacity: unlockLoading || !unlockPassword.trim() ? 0.5 : 1,
                }}
              >
                <Text style={{ color: '#000', fontSize: 11.5, fontWeight: '700' }}>
                  {unlockLoading ? '...' : 'Unlock'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}

      {/* Messages List */}
      {loading && messages.length === 0 ? (
        <ChatMessagesSkeleton palette={palette} />
      ) : (
      <FlatList
        data={filteredMessages}
        inverted
        contentContainerStyle={styles.messagesList}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          isTyping ? (
            <View
              style={{
                alignSelf: 'flex-start',
                backgroundColor: palette.bgHeader,
                borderWidth: 0.5,
                borderColor: palette.border,
                borderRadius: 12,
                paddingHorizontal: 12,
                paddingVertical: 6,
                marginVertical: 6,
              }}
            >
              <Text style={{ color: palette.primaryColor.primaryLight, fontSize: 12 }}>
                {title} is {typingActivity}
              </Text>
            </View>
          ) : null
        }
        ListFooterComponent={
          !isGroup ? (
            <TouchableOpacity style={styles.e2eeBanner} onPress={openSafetyVerification}>
              <Lock color="#eab308" size={12} />
              <Text style={styles.e2eeBannerText}>
                Messages and attachments are end-to-end encrypted. Tap to verify safety numbers.
              </Text>
            </TouchableOpacity>
          ) : null
        }
        renderItem={({ item }) => {
          const isMe = item.senderId === user?.id;
          const isDeleted = item.isDeletedForEveryone;
          const dec = decryptedMap[item.id];
          const displayText = isDeleted ? 'This message was deleted' : dec?.text ?? item.content;
          const mediaPointer = !isDeleted ? dec?.media : null;
          const attachments = !isDeleted ? item.attachments || [] : [];
          const attachmentNames = attachments.map((a) => a.fileName).filter(Boolean);
          const showText =
            isDeleted ||
            (Boolean(displayText) &&
              !(mediaPointer && displayText === mediaPointer.fileName) &&
              !(attachments.length > 0 && attachmentNames.includes(displayText)));

          const msgAgeMs = nowMs - new Date(item.createdAt).getTime();
          const canEdit =
            isMe &&
            !isDeleted &&
            item.type === MessageType.TEXT &&
            !mediaPointer &&
            attachments.length === 0 &&
            msgAgeMs <= MESSAGE_EDIT_WINDOW_MINUTES * 60 * 1000;
          const canDeleteForEveryone =
            isMe && !isDeleted && msgAgeMs <= MESSAGE_DELETE_EVERYONE_WINDOW_HOURS * 60 * 60 * 1000;

          const otherReceipts = (item.receipts || []).filter((r) => r.userId !== user?.id);
          const isReadByPeer = otherReceipts.some((r) => r.status === MessageStatus.READ);
          const isDeliveredToPeer =
            isReadByPeer || otherReceipts.some((r) => r.status === MessageStatus.DELIVERED);

          const groupedReactions: Record<string, number> = {};
          (item.reactions || []).forEach((r) => {
            groupedReactions[r.emoji] = (groupedReactions[r.emoji] || 0) + 1;
          });

          const openActions = () =>
            setActionTarget({
              msg: item,
              displayText,
              mediaPointer,
              canEdit,
              canDeleteForEveryone,
            });

          return (
            <View style={{ alignItems: isMe ? 'flex-end' : 'flex-start', marginVertical: 3 }}>
              <Pressable
                onLongPress={openActions}
                style={[styles.bubble, isMe ? styles.bubbleMe : styles.bubbleThem]}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ flexShrink: 1 }}>
                    {isGroup && !isMe && !isDeleted && (
                      <Text style={{ color: palette.primaryColor.primary, fontSize: 11, fontWeight: '600', marginBottom: 2 }}>
                        {item.sender?.profile?.displayName || 'Member'}
                      </Text>
                    )}

                    {item.forwardedFromId && !isDeleted && (
                      <Text style={{ color: isMe ? palette.bubbleOutMuted : palette.textSecondary, fontSize: 10, fontStyle: 'italic', marginBottom: 2 }}>
                        Forwarded
                      </Text>
                    )}

                    {item.replyTo && !isDeleted && (
                      <View style={styles.replyQuote}>
                        <Text style={{ color: palette.primaryColor.primary, fontSize: 11, fontWeight: '600' }}>
                          {item.replyTo.sender?.profile?.displayName || 'Replied message'}
                        </Text>
                        <Text
                          style={{ color: isMe ? palette.bubbleOutMuted : palette.textSecondary, fontSize: 12 }}
                          numberOfLines={1}
                        >
                          {decryptedMap[item.replyTo.id]?.text || item.replyTo.content}
                        </Text>
                      </View>
                    )}

                    {mediaPointer && (
                      <MobileEncryptedMediaCard
                        pointer={mediaPointer}
                        apiBaseUrl={apiBaseUrl}
                        palette={palette}
                        isMe={isMe}
                        onOpenViewer={() => openMediaViewerById(`${item.id}_enc`)}
                      />
                    )}

                    {!mediaPointer &&
                      attachments.map((att) => {
                        const uri = resolveMobileMediaUrl(att.url);
                        const fileName = att.fileName || 'Attachment';
                        const effMime = inferMimeType(fileName, att.mimeType);
                        const attId = att.id || `${item.id}_att`;
                        if (att.isEncrypted || att.url.endsWith('.enc')) {
                          return (
                            <TouchableOpacity
                              key={att.id}
                              style={styles.docCard}
                              onPress={() => triggerLiveKeySync(true)}
                              activeOpacity={0.75}
                            >
                              <Lock color={palette.primaryColor.primary} size={18} />
                              <View style={styles.docInfo}>
                                <Text style={[styles.docName, isMe && { color: palette.bubbleOutText }]} numberOfLines={1}>
                                  {fileName}
                                </Text>
                                <Text style={[styles.docMeta, isMe && { color: palette.bubbleOutMuted }]}>
                                  {formatMobileFileSize(att.fileSize)} • Encrypted on another device (tap to sync)
                                </Text>
                              </View>
                            </TouchableOpacity>
                          );
                        }
                        if (item.type === MessageType.IMAGE || effMime.startsWith('image/')) {
                          return (
                            <TouchableOpacity key={att.id} onPress={() => openMediaViewerById(attId)} activeOpacity={0.85}>
                              <Image source={{ uri }} style={styles.attachmentImage} resizeMode="cover" />
                            </TouchableOpacity>
                          );
                        }
                        if (item.type === MessageType.VIDEO || effMime.startsWith('video/')) {
                          return (
                            <MobileVideoCard
                              key={att.id}
                              uri={uri}
                              fileName={fileName}
                              palette={palette}
                              isMe={isMe}
                              onOpenViewer={() => openMediaViewerById(attId)}
                            />
                          );
                        }
                        if (
                          item.type === MessageType.VOICE ||
                          item.type === MessageType.AUDIO ||
                          effMime.startsWith('audio/')
                        ) {
                          return (
                            <MobileVoicePlayer
                              key={att.id}
                              uri={uri}
                              fileName={fileName}
                              isAudioFile={item.type !== MessageType.VOICE}
                              apiBaseUrl={apiBaseUrl}
                              palette={palette}
                              isMe={isMe}
                              onOpenViewer={() => openMediaViewerById(attId)}
                            />
                          );
                        }
                        return (
                          <TouchableOpacity
                            key={att.id}
                            style={styles.docCard}
                            onPress={() => openMediaViewerById(attId)}
                            activeOpacity={0.75}
                          >
                            <FileText color={palette.primaryColor.primary} size={20} />
                            <View style={styles.docInfo}>
                              <Text style={[styles.docName, isMe && { color: palette.bubbleOutText }]} numberOfLines={1}>
                                {fileName}
                              </Text>
                              <Text style={[styles.docMeta, isMe && { color: palette.bubbleOutMuted }]}>
                                {formatMobileFileSize(att.fileSize)}
                              </Text>
                            </View>
                            <Download color={palette.primaryColor.primary} size={18} />
                          </TouchableOpacity>
                        );
                      })}

                    {showText && (
                      <Text
                        style={[
                          styles.bubbleText,
                          isMe && { color: palette.bubbleOutText },
                          isDeleted && { fontStyle: 'italic', color: isMe ? palette.bubbleOutMuted : palette.textSecondary },
                        ]}
                      >
                        {displayText}
                      </Text>
                    )}
                  </View>

                  <TouchableOpacity onPress={openActions} style={{ paddingLeft: 4, paddingTop: 2 }} hitSlop={8}>
                    <MoreVertical color={isMe ? palette.bubbleOutMuted : palette.textSecondary} size={14} />
                  </TouchableOpacity>
                </View>

                <View style={styles.timeRow}>
                  {item.isPinned && !isDeleted && (
                    <Pin color={palette.primaryColor.primary} size={11} style={{ marginRight: 4 }} />
                  )}
                  {item.isStarred && !isDeleted && (
                    <Star color="#f59e0b" fill="#f59e0b" size={11} style={{ marginRight: 4 }} />
                  )}
                  {item.isEdited && !isDeleted && (
                    <Text
                      style={[
                        styles.bubbleTime,
                        { fontStyle: 'italic', marginRight: 4 },
                        isMe && { color: palette.bubbleOutMuted },
                      ]}
                    >
                      edited
                    </Text>
                  )}
                  <Text style={[styles.bubbleTime, isMe && { color: palette.bubbleOutMuted }]}>
                    {new Date(item.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: true,
                    })}
                  </Text>
                  {isMe && !isDeleted && (
                    isReadByPeer ? (
                      <CheckCheck color={palette.blueCheck} size={14} style={{ marginLeft: 4 }} />
                    ) : isDeliveredToPeer ? (
                      <CheckCheck color={palette.bubbleOutMuted} size={14} style={{ marginLeft: 4 }} />
                    ) : (
                      <Check color={palette.bubbleOutMuted} size={14} style={{ marginLeft: 4 }} />
                    )
                  )}
                </View>
              </Pressable>

              {Object.keys(groupedReactions).length > 0 && !isDeleted && (
                <View style={styles.reactionsRow}>
                  {Object.entries(groupedReactions).map(([emoji, count]) => (
                    <TouchableOpacity
                      key={emoji}
                      style={styles.reactionPill}
                      onPress={() => handleToggleReaction(item.id, emoji)}
                    >
                      <Text style={{ fontSize: 12 }}>
                        {emoji} {count > 1 ? count : ''}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          );
        }}
      />
      )}

      {/* Upload Progress */}
      {uploadProgress !== null && (
        <View style={styles.progressBanner}>
          <ActivityIndicator size="small" color={palette.primaryColor.primary} />
          <Text style={{ color: palette.textPrimary, fontSize: 12, marginLeft: 8 }}>
            Uploading attachment... {uploadProgress}%
          </Text>
        </View>
      )}

      {/* Reply / Edit Composer Banners */}
      {replyingTo && (
        <View style={styles.composerBanner}>
          <View style={styles.composerBannerInner}>
            <Text style={{ color: palette.primaryColor.primary, fontSize: 11, fontWeight: '600' }}>
              Replying to {replyingTo.msg.sender?.profile?.displayName || 'Message'}
            </Text>
            <Text style={{ color: palette.textSecondary, fontSize: 12 }} numberOfLines={1}>
              {replyingTo.text}
            </Text>
          </View>
          <TouchableOpacity onPress={() => setReplyingTo(null)}>
            <X color={palette.textSecondary} size={16} />
          </TouchableOpacity>
        </View>
      )}

      {editingMessage && (
        <View style={styles.composerBanner}>
          <View style={styles.composerBannerInner}>
            <Text style={{ color: palette.primaryColor.primary, fontSize: 11, fontWeight: '600' }}>
              {editingMessage.isEncrypted ? 'Editing Encrypted Message' : 'Editing Message'}
            </Text>
            <Text style={{ color: palette.textSecondary, fontSize: 12 }} numberOfLines={1}>
              {decryptedMap[editingMessage.id]?.text || editingMessage.content}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => {
              setEditingMessage(null);
              setText('');
            }}
          >
            <X color={palette.textSecondary} size={16} />
          </TouchableOpacity>
        </View>
      )}

      {/* Emoji Quick Picker */}
      {showEmojiPicker && (
        <View style={styles.emojiBar}>
          {QUICK_EMOJIS.map((emoji) => (
            <TouchableOpacity key={emoji} onPress={() => setText((prev) => `${prev}${emoji}`)} style={{ padding: 4 }}>
              <Text style={{ fontSize: 22 }}>{emoji}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* Outgoing Request Info Strip */}
      {isPendingSent && !isFriendLimitFull && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 14,
            paddingVertical: 8,
            backgroundColor: palette.bgHeader,
            borderTopWidth: 0.5,
            borderTopColor: palette.border,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
            <Clock color="#fbbf24" size={15} />
            <Text style={{ color: palette.textSecondary, fontSize: 12, flex: 1 }} numberOfLines={2}>
              Friend request sent to {title}. They can read your message(s) and reply once they accept.
            </Text>
          </View>
          {conversation?.friendRequestId ? (
            <TouchableOpacity
              disabled={relActionLoading}
              onPress={handleCancelPendingRequest}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 999,
                backgroundColor: palette.bgInput,
              }}
            >
              <Text style={{ color: '#f87171', fontSize: 11, fontWeight: '600' }}>Cancel</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}

      {/* Bottom Input Bar OR Friend Request Decision Banner */}
      {isPendingReceived ? (
        <View
          style={{
            backgroundColor: palette.bgHeader,
            borderTopWidth: 0.5,
            borderTopColor: palette.border,
            paddingHorizontal: 14,
            paddingTop: 14,
            paddingBottom: Math.max(insets.bottom, 14),
            gap: 10,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <UserPlus color={palette.primaryColor.primary} size={17} />
            <Text style={{ color: palette.textPrimary, fontSize: 14, fontWeight: '600', flex: 1 }}>
              {title} sent you a friend request
            </Text>
          </View>
          <Text style={{ color: palette.textSecondary, fontSize: 12, lineHeight: 17 }}>
            Accept this friend request to reply and unlock audio calling.
          </Text>
          {isFriendLimitFull && (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                backgroundColor: 'rgba(239,68,68,0.12)',
                borderRadius: 12,
                padding: 10,
              }}
            >
              <AlertTriangle color="#f87171" size={16} />
              <Text style={{ color: '#fca5a5', fontSize: 12, flex: 1 }}>
                Friend limit reached ({user?.friendCount || 0}/{userMaxFriends}). Remove a friend or ask an admin to increase your limit before accepting.
              </Text>
            </View>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <TouchableOpacity
              disabled={relActionLoading || isFriendLimitFull || !conversation?.friendRequestId}
              onPress={handleAcceptRequest}
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                backgroundColor: palette.primaryColor.primary,
                paddingVertical: 10,
                borderRadius: 999,
                opacity: relActionLoading || isFriendLimitFull || !conversation?.friendRequestId ? 0.45 : 1,
              }}
            >
              <Check color="#ffffff" size={16} />
              <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '700' }}>Accept</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={relActionLoading || !conversation?.friendRequestId}
              onPress={handleDeclineRequest}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 10,
                borderRadius: 999,
                backgroundColor: palette.bgInput,
              }}
            >
              <Text style={{ color: palette.textPrimary, fontSize: 13, fontWeight: '600' }}>Decline</Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={relActionLoading}
              onPress={handleBlockOtherUser}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: 999,
                backgroundColor: 'rgba(239,68,68,0.15)',
              }}
            >
              <Ban color="#f87171" size={14} />
              <Text style={{ color: '#f87171', fontSize: 13, fontWeight: '600' }}>Block</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : !canSendInChat ? (
        <View
          style={{
            backgroundColor: palette.bgHeader,
            borderTopWidth: 0.5,
            borderTopColor: palette.border,
            paddingHorizontal: 14,
            paddingTop: 12,
            paddingBottom: Math.max(insets.bottom, 12),
            gap: 10,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <AlertTriangle color="#f87171" size={16} />
            <Text style={{ color: '#fca5a5', fontSize: 12, flex: 1, lineHeight: 17 }}>
              {isPendingSent && isFriendLimitFull
                ? `Friend limit reached (${user?.friendCount || 0}/${userMaxFriends}). You cannot send messages to new people until you free a slot or an admin increases your limit.`
                : relationshipStatus === 'REJECTED'
                ? 'Friend request was declined. You cannot send messages in this chat.'
                : relationshipStatus === 'BLOCKED'
                ? 'Messaging is unavailable because one of you blocked the other.'
                : `You are not friends with ${title}.`}
            </Text>
          </View>
          {isPendingSent && isFriendLimitFull && conversation?.friendRequestId ? (
            <TouchableOpacity
              disabled={relActionLoading}
              onPress={handleCancelPendingRequest}
              style={{
                alignSelf: 'flex-start',
                paddingHorizontal: 14,
                paddingVertical: 8,
                borderRadius: 999,
                backgroundColor: palette.bgInput,
              }}
            >
              <Text style={{ color: '#f87171', fontSize: 12, fontWeight: '600' }}>Cancel Request</Text>
            </TouchableOpacity>
          ) : relationshipStatus === 'NONE' && !isFriendLimitFull ? (
            <TouchableOpacity
              disabled={relActionLoading}
              onPress={handleSendNewFriendRequest}
              style={{
                alignSelf: 'flex-start',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: 16,
                paddingVertical: 8,
                borderRadius: 999,
                backgroundColor: palette.primaryColor.primary,
              }}
            >
              <UserPlus color="#ffffff" size={15} />
              <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '700' }}>Add Friend</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : (
      <View style={[styles.inputContainer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        {isRecording ? (
          <View style={styles.recordingBar}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#ef4444' }} />
              <Text style={{ color: palette.textPrimary, fontSize: 14, fontWeight: '600' }}>
                Recording {Math.floor(recordSeconds / 60)}:{String(recordSeconds % 60).padStart(2, '0')}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <TouchableOpacity onPress={cancelVoiceRecording} style={styles.cancelRecBtn}>
                <Text style={{ color: '#f87171', fontSize: 12, fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={sendVoiceRecording} style={styles.sendBtn}>
                <Send color="#ffffff" size={18} />
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <>
            <TouchableOpacity
              onPress={() => setShowEmojiPicker(!showEmojiPicker)}
              style={styles.composerIconBtn}
              accessibilityLabel="Emojis"
            >
              <Smile color={showEmojiPicker ? palette.primaryColor.primary : palette.textSecondary} size={22} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setShowAttachSheet(true)}
              style={styles.composerIconBtn}
              accessibilityLabel="Attach file"
            >
              <Paperclip color={palette.textSecondary} size={21} />
            </TouchableOpacity>
            <View style={styles.inputWrapper}>
              <TextInput
                style={styles.input}
                value={text}
                onChangeText={handleTextChange}
                onSubmitEditing={handleSend}
                placeholder={editingMessage ? 'Edit your message...' : 'Message'}
                placeholderTextColor={palette.textSecondary}
              />
            </View>
            {text.trim() ? (
              <TouchableOpacity style={styles.sendBtn} onPress={handleSend} disabled={submitting}>
                <Send color="#ffffff" size={18} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.composerIconBtn} onPress={startVoiceRecording}>
                <Mic color={palette.primaryColor.primary} size={22} />
              </TouchableOpacity>
            )}
          </>
        )}
      </View>
      )}

      {/* Attachment Type Picker Modal (Audio, Video, Image, Document) */}
      <Modal
        visible={showAttachSheet}
        transparent
        animationType="fade"
        onRequestClose={() => setShowAttachSheet(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowAttachSheet(false)}>
          <Pressable style={styles.sheetCard} onPress={() => {}}>
            <Text style={styles.modalTitle}>Share Media or File</Text>
            <TouchableOpacity style={styles.sheetAction} onPress={() => handlePickAttachment('audio/*')}>
              <Music color={palette.primaryColor.primary} size={19} />
              <Text style={styles.sheetActionText}>Audio File (.mp3, .wav, .m4a...)</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.sheetAction} onPress={() => handlePickAttachment('video/*')}>
              <Film color={palette.primaryColor.primary} size={19} />
              <Text style={styles.sheetActionText}>Video File (.mp4, .mov, .webm...)</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.sheetAction} onPress={() => handlePickAttachment('image/*')}>
              <ImageIcon color={palette.primaryColor.primary} size={19} />
              <Text style={styles.sheetActionText}>Photo / Image</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.sheetAction} onPress={() => handlePickAttachment('*/*')}>
              <FileText color={palette.primaryColor.primary} size={19} />
              <Text style={styles.sheetActionText}>Document / Any File</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Message Actions Modal */}
      <Modal visible={Boolean(actionTarget)} transparent animationType="fade" onRequestClose={() => setActionTarget(null)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setActionTarget(null)}>
          <Pressable style={styles.sheetCard} onPress={() => {}}>
            {actionTarget && !actionTarget.msg.isDeletedForEveryone && (
              <>
                <View style={styles.sheetEmojiRow}>
                  {QUICK_EMOJIS.map((emoji) => (
                    <TouchableOpacity
                      key={emoji}
                      onPress={() => {
                        handleToggleReaction(actionTarget.msg.id, emoji);
                        setActionTarget(null);
                      }}
                    >
                      <Text style={{ fontSize: 22 }}>{emoji}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity
                  style={styles.sheetAction}
                  onPress={() => {
                    setEditingMessage(null);
                    setReplyingTo({ msg: actionTarget.msg, text: actionTarget.displayText });
                    setActionTarget(null);
                  }}
                >
                  <CornerUpLeft color={palette.textPrimary} size={18} />
                  <Text style={styles.sheetActionText}>Reply</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.sheetAction}
                  onPress={() => {
                    setForwardingPayload({
                      payload: decryptedMap[actionTarget.msg.id] || { v: 1, text: actionTarget.displayText },
                      source: actionTarget.msg,
                    });
                    setActionTarget(null);
                  }}
                >
                  <Forward color={palette.textPrimary} size={18} />
                  <Text style={styles.sheetActionText}>Forward</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.sheetAction}
                  onPress={() => {
                    handlePinMessage(actionTarget.msg.id, !actionTarget.msg.isPinned);
                    setActionTarget(null);
                  }}
                >
                  <Pin color={palette.primaryColor.primary} size={18} />
                  <Text style={styles.sheetActionText}>{actionTarget.msg.isPinned ? 'Unpin' : 'Pin'}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.sheetAction}
                  onPress={() => {
                    handleStarMessage(actionTarget.msg.id, !actionTarget.msg.isStarred);
                    setActionTarget(null);
                  }}
                >
                  <Star color="#f59e0b" size={18} />
                  <Text style={styles.sheetActionText}>{actionTarget.msg.isStarred ? 'Unstar' : 'Star'}</Text>
                </TouchableOpacity>

                {actionTarget.canEdit && (
                  <TouchableOpacity
                    style={styles.sheetAction}
                    onPress={() => {
                      setReplyingTo(null);
                      setEditingMessage(actionTarget.msg);
                      setText(actionTarget.displayText);
                      setActionTarget(null);
                    }}
                  >
                    <Edit2 color={palette.textPrimary} size={18} />
                    <Text style={styles.sheetActionText}>Edit</Text>
                  </TouchableOpacity>
                )}
              </>
            )}

            {actionTarget && (
              <TouchableOpacity
                style={styles.sheetAction}
                onPress={() => {
                  const target = actionTarget;
                  setActionTarget(null);
                  setDeletingTarget({
                    msg: target.msg,
                    canDeleteForEveryone: target.canDeleteForEveryone,
                  });
                }}
              >
                <Trash2 color="#f87171" size={18} />
                <Text style={[styles.sheetActionText, { color: '#f87171' }]}>Delete message</Text>
              </TouchableOpacity>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Unified WhatsApp-Style Delete Confirmation Modal */}
      <Modal
        visible={Boolean(deletingTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setDeletingTarget(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setDeletingTarget(null)}>
          <Pressable style={styles.sheetCard} onPress={() => {}}>
            <Text style={styles.modalTitle}>Delete message?</Text>
            <Text style={styles.modalDesc}>
              {deletingTarget?.canDeleteForEveryone
                ? 'Choose whether to remove this message for everyone or only from your view.'
                : 'This message will be permanently removed from your chat history.'}
            </Text>
            {deletingTarget?.canDeleteForEveryone && (
              <TouchableOpacity
                style={[styles.deleteOptionBtn, { backgroundColor: 'rgba(244,63,94,0.14)' }]}
                onPress={async () => {
                  const targetId = deletingTarget.msg.id;
                  setDeletingTarget(null);
                  await handleDeleteMessage(targetId, true);
                }}
              >
                <Text style={{ color: '#fb7185', fontWeight: '600', textAlign: 'right' }}>
                  Delete for everyone
                </Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[styles.deleteOptionBtn, { backgroundColor: palette.bgInput }]}
              onPress={async () => {
                if (!deletingTarget) return;
                const targetId = deletingTarget.msg.id;
                setDeletingTarget(null);
                await handleDeleteMessage(targetId, false);
              }}
            >
              <Text style={{ color: palette.primaryColor.primary, fontWeight: '600', textAlign: 'right' }}>
                Delete for me
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.deleteOptionBtn} onPress={() => setDeletingTarget(null)}>
              <Text style={{ color: palette.textSecondary, textAlign: 'right' }}>Cancel</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Forward Message Modal */}
      <Modal
        visible={Boolean(forwardingPayload)}
        transparent
        animationType="fade"
        onRequestClose={() => setForwardingPayload(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setForwardingPayload(null)}>
          <Pressable style={[styles.sheetCard, { maxHeight: 380 }]} onPress={() => {}}>
            <Text style={styles.modalTitle}>Forward Message To</Text>
            <FlatList
              data={conversations}
              keyExtractor={(c) => c.id}
              renderItem={({ item: c }) => {
                const label =
                  c.type === ConversationType.GROUP
                    ? c.name
                    : c.participants.find((p) => p.userId !== user?.id)?.user?.profile?.displayName || 'Chat';
                return (
                  <TouchableOpacity
                    style={styles.forwardItem}
                    onPress={async () => {
                      if (!forwardingPayload) return;
                      try {
                        const firstAtt = forwardingPayload.source.attachments?.[0];
                        const plainAtt =
                          !forwardingPayload.payload.media && firstAtt && !firstAtt.isEncrypted
                            ? {
                                url: firstAtt.url,
                                fileName: firstAtt.fileName || 'Attachment',
                                fileSize: firstAtt.fileSize || 0,
                                mimeType: firstAtt.mimeType || 'application/octet-stream',
                              }
                            : null;
                        await sendPayloadMessage({
                          targetConversationId: c.id,
                          content: forwardingPayload.payload.text,
                          type: forwardingPayload.source.type,
                          forwardedFromId: forwardingPayload.source.id,
                          media: forwardingPayload.payload.media || null,
                          plainAttachment: plainAtt,
                        });
                        setForwardingPayload(null);
                      } catch (err: any) {
                        setForwardingPayload(null);
                        setChatError(err?.message || 'Failed to forward message');
                      }
                    }}
                  >
                    <Text style={{ color: palette.textPrimary, fontSize: 14 }}>{label}</Text>
                  </TouchableOpacity>
                );
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Full-Screen Media & Document Viewer */}
      <MediaViewerModal
        visible={viewerIndex !== null}
        items={viewerGallery}
        initialIndex={viewerIndex ?? 0}
        onClose={() => setViewerIndex(null)}
      />

      {/* Contact Profile Sheet */}
      {!isGroup && otherParticipant ? (
        <ContactProfileModal
          visible={showContactProfile}
          onClose={() => setShowContactProfile(false)}
          targetUserId={otherParticipant.userId}
          conversation={conversation}
          messages={messages}
          decryptedMap={decryptedMap}
          onStartCall={() => void handleCall('AUDIO')}
          onStartVideoCall={() => void handleCall('VIDEO')}
          onSearchInChat={() => {
            setShowSearch(true);
            setSearchQuery('');
          }}
          onArchiveToggle={handleToggleArchive}
          onConversationDeleted={() => {
            setMessages([]);
            router.replace('/(tabs)');
          }}
        />
      ) : null}

      {/* Safety Number Verification Modal */}
      <Modal
        visible={showSafetyModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSafetyModal(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setShowSafetyModal(false)}>
          <Pressable style={[styles.sheetCard, { alignItems: 'center' }]} onPress={() => {}}>
            <ShieldCheck color={palette.primaryColor.primary} size={42} />
            <Text style={[styles.modalTitle, { marginTop: 10 }]}>Verify Security Code</Text>
            <Text style={[styles.modalDesc, { textAlign: 'center' }]}>
              Compare this 60-digit safety number with {title} to verify end-to-end encryption keys:
            </Text>
            <View style={styles.safetyBox}>
              <Text style={{ color: palette.primaryColor.primary, fontSize: 14, textAlign: 'center', letterSpacing: 2 }}>
                {safetyNumber || 'Peer has not registered an active E2EE device key yet.'}
              </Text>
            </View>
            <TouchableOpacity
              style={[styles.doneBtn, { backgroundColor: palette.primaryColor.primary }]}
              onPress={() => setShowSafetyModal(false)}
            >
              <Text style={{ color: '#ffffff', fontWeight: '600' }}>Done</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: palette.bgChat },
    header: {
      height: 60,
      backgroundColor: palette.bgHeader,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 8,
    },
    headerLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
    headerProfileTouch: { flexDirection: 'row', alignItems: 'center', flex: 1 },
    backBtn: { padding: 6, marginRight: 2 },
    avatar: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: '#6b7c85',
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 10,
      position: 'relative',
    },
    avatarText: { color: '#ffffff', fontSize: 16, fontWeight: 'bold' },
    onlineBadge: {
      position: 'absolute',
      bottom: -1,
      right: -1,
      width: 10,
      height: 10,
      borderRadius: 5,
      backgroundColor: palette.primaryColor.primaryLight,
      borderWidth: 1.5,
      borderColor: palette.bgHeader,
    },
    headerInfo: { flex: 1 },
    headerTitle: { color: palette.textPrimary, fontSize: 16, fontWeight: '500' },
    headerSubtitle: { color: palette.textSecondary, fontSize: 12 },
    onlineSubtitle: { color: palette.primaryColor.primary, fontWeight: '500' },
    headerActions: { flexDirection: 'row', alignItems: 'center' },
    headerIconBtn: { padding: 8 },
    searchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
      backgroundColor: palette.bgHeader,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    searchInput: { flex: 1, color: palette.textPrimary, fontSize: 13 },
    pinnedBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 14,
      paddingVertical: 8,
      backgroundColor: palette.bgHeader,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    pinnedText: { flex: 1, color: palette.textPrimary, fontSize: 12 },
    errorBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 8,
      backgroundColor: '#7f1d1d',
    },
    errorBannerText: { color: '#ffe4e6', fontSize: 12, flex: 1, marginRight: 8 },
    e2eeBanner: {
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: palette.bgHeader,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 999,
      paddingHorizontal: 14,
      paddingVertical: 7,
      marginVertical: 10,
      maxWidth: '90%',
    },
    e2eeBannerText: { color: '#ca8a04', fontSize: 11, textAlign: 'center', flexShrink: 1 },
    messagesList: { paddingHorizontal: 12, paddingVertical: 12 },
    bubble: {
      maxWidth: '84%',
      paddingHorizontal: 14,
      paddingTop: 10,
      paddingBottom: 8,
      borderRadius: 20,
    },
    bubbleMe: {
      backgroundColor: palette.bubbleOut,
      alignSelf: 'flex-end',
      borderTopRightRadius: 6,
    },
    bubbleThem: {
      backgroundColor: palette.bubbleIn,
      alignSelf: 'flex-start',
      borderTopLeftRadius: 6,
      borderWidth: 1,
      borderColor: palette.border,
    },
    replyQuote: {
      borderLeftWidth: 3,
      borderLeftColor: palette.primaryColor.primary,
      backgroundColor: 'rgba(0,0,0,0.12)',
      borderRadius: 6,
      paddingHorizontal: 8,
      paddingVertical: 4,
      marginBottom: 4,
    },
    bubbleText: { color: palette.textPrimary, fontSize: 15, lineHeight: 20 },
    attachmentImage: {
      width: 220,
      height: 180,
      borderRadius: 8,
      marginBottom: 4,
      backgroundColor: 'rgba(0,0,0,0.15)',
    },
    docCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: 8,
      backgroundColor: 'rgba(0,0,0,0.12)',
      marginBottom: 4,
      minWidth: 200,
    },
    docInfo: { flex: 1 },
    docName: { color: palette.textPrimary, fontSize: 13, fontWeight: '600' },
    docMeta: { color: palette.textSecondary, fontSize: 11, marginTop: 1 },
    timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginTop: 4 },
    bubbleTime: { color: palette.textSecondary, fontSize: 10 },
    reactionsRow: { flexDirection: 'row', gap: 4, marginTop: 2 },
    reactionPill: {
      backgroundColor: palette.bgHeader,
      borderWidth: 0.5,
      borderColor: palette.border,
      borderRadius: 12,
      paddingHorizontal: 6,
      paddingVertical: 2,
    },
    progressBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 8,
      backgroundColor: palette.bgHeader,
      borderTopWidth: 0.5,
      borderTopColor: palette.border,
    },
    composerBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 8,
      backgroundColor: palette.bgHeader,
      borderTopWidth: 0.5,
      borderTopColor: palette.border,
    },
    composerBannerInner: {
      borderLeftWidth: 3,
      borderLeftColor: palette.primaryColor.primary,
      paddingLeft: 10,
      flex: 1,
      marginRight: 8,
    },
    emojiBar: {
      flexDirection: 'row',
      justifyContent: 'space-around',
      paddingVertical: 8,
      paddingHorizontal: 10,
      backgroundColor: palette.bgHeader,
      borderTopWidth: 0.5,
      borderTopColor: palette.border,
    },
    inputContainer: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 10,
      paddingTop: 6,
      backgroundColor: palette.bgChat,
    },
    composerIconBtn: { padding: 8 },
    inputWrapper: {
      flex: 1,
      backgroundColor: palette.bgInput,
      borderRadius: 28,
      paddingHorizontal: 16,
      paddingVertical: 10,
      marginRight: 8,
    },
    input: { color: palette.textPrimary, fontSize: 15, maxHeight: 100 },
    sendBtn: {
      backgroundColor: palette.primaryColor.primary,
      width: 44,
      height: 44,
      borderRadius: 22,
      justifyContent: 'center',
      alignItems: 'center',
      elevation: 2,
    },
    recordingBar: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: palette.bgInput,
      borderRadius: 24,
      paddingHorizontal: 14,
      paddingVertical: 6,
    },
    cancelRecBtn: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 12,
      backgroundColor: 'rgba(0,0,0,0.2)',
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.65)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },
    sheetCard: {
      width: '100%',
      maxWidth: 340,
      backgroundColor: palette.bgHeader,
      borderRadius: 16,
      borderWidth: 0.5,
      borderColor: palette.border,
      padding: 16,
    },
    sheetEmojiRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingBottom: 12,
      marginBottom: 8,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    sheetAction: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 11,
    },
    sheetActionText: { color: palette.textPrimary, fontSize: 15 },
    modalTitle: { color: palette.textPrimary, fontSize: 16, fontWeight: '600', marginBottom: 6 },
    modalDesc: { color: palette.textSecondary, fontSize: 12, marginBottom: 14 },
    deleteOptionBtn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, marginTop: 6 },
    forwardItem: {
      paddingVertical: 12,
      paddingHorizontal: 12,
      borderRadius: 10,
      backgroundColor: palette.bgPanel,
      marginTop: 6,
    },
    safetyBox: {
      width: '100%',
      backgroundColor: palette.bgPanel,
      borderRadius: 12,
      padding: 14,
      borderWidth: 0.5,
      borderColor: palette.border,
      marginBottom: 14,
    },
    doneBtn: { width: '100%', paddingVertical: 11, borderRadius: 10, alignItems: 'center' },
  });

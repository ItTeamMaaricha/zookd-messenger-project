import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Audio, ResizeMode, Video } from 'expo-av';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DecryptedMediaPointer, ThemePalette } from '@messenger/shared';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Lock,
  Music,
  Pause,
  Play,
  Share2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react-native';
import { apiClient } from '../lib/app-services';
import { mobileE2ee } from '../lib/e2eeMobile';
import { useMobileTheme } from '../lib/theme';

export interface MobileViewerMediaItem {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize?: number | null;
  createdAt?: string;
  senderName?: string;
  plainUrl?: string;
  pointer?: DecryptedMediaPointer;
  preResolvedUri?: string;
}

interface MediaViewerModalProps {
  visible: boolean;
  items: MobileViewerMediaItem[];
  initialIndex?: number;
  onClose: () => void;
}

const formatFileSize = (bytes?: number | null): string => {
  if (!bytes || bytes <= 0) return 'File';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const formatDuration = (secs: number): string => {
  const safe = Math.max(0, Math.round(secs));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
};

const inferViewerMime = (fileName?: string | null, mimeType?: string | null): string => {
  if (mimeType && mimeType !== 'application/octet-stream') return mimeType;
  const ext = (fileName || '').split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    mkv: 'video/x-matroska',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    ogg: 'audio/ogg',
    aac: 'audio/aac',
    flac: 'audio/flac',
    opus: 'audio/opus',
    pdf: 'application/pdf',
    txt: 'text/plain',
    md: 'text/markdown',
    csv: 'text/csv',
    json: 'application/json',
    xml: 'application/xml',
    log: 'text/plain',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    xls: 'application/vnd.ms-excel',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    zip: 'application/zip',
  };
  return map[ext] || mimeType || 'application/octet-stream';
};

const isTextLikeDocument = (fileName: string, mime: string): boolean => {
  if (mime.startsWith('text/')) return true;
  if (mime === 'application/json' || mime === 'application/xml') return true;
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  return ['txt', 'md', 'csv', 'json', 'xml', 'log', 'yaml', 'yml', 'ini'].includes(ext);
};

export const MediaViewerModal: React.FC<MediaViewerModalProps> = ({
  visible,
  items,
  initialIndex = 0,
  onClose,
}) => {
  const { palette } = useMobileTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(palette), [palette]);
  const apiBaseUrl = (apiClient.http.defaults.baseURL as string) || '';

  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [resolvedUri, setResolvedUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const [zoomed, setZoomed] = useState(false);

  // In-viewer audio player state
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioRate, setAudioRate] = useState<1 | 1.5 | 2>(1);
  const [audioPosSec, setAudioPosSec] = useState(0);
  const [audioDurSec, setAudioDurSec] = useState(0);
  const soundRef = useRef<Audio.Sound | null>(null);
  const webAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (visible) {
      const safeIdx = Math.max(0, Math.min(initialIndex, Math.max(0, items.length - 1)));
      setCurrentIndex(safeIdx);
    }
  }, [visible, initialIndex, items.length]);

  const currentItem = items[currentIndex] || null;
  const effectiveMime = useMemo(
    () => (currentItem ? inferViewerMime(currentItem.fileName, currentItem.mimeType) : ''),
    [currentItem]
  );

  const isImage = effectiveMime.startsWith('image/');
  const isVideo = effectiveMime.startsWith('video/');
  const isAudio = effectiveMime.startsWith('audio/');
  const isPdf = effectiveMime === 'application/pdf';
  const isTextDoc = currentItem ? isTextLikeDocument(currentItem.fileName, effectiveMime) : false;

  const stopAudioCleanup = () => {
    if (soundRef.current) {
      soundRef.current.unloadAsync().catch(() => {});
      soundRef.current = null;
    }
    if (webAudioRef.current) {
      try {
        webAudioRef.current.pause();
        webAudioRef.current.src = '';
      } catch {}
      webAudioRef.current = null;
    }
    setAudioPlaying(false);
    setAudioPosSec(0);
    setAudioDurSec(0);
  };

  useEffect(() => {
    stopAudioCleanup();
    setZoomed(false);
    setError(null);
    setTextPreview(null);

    if (!visible || !currentItem) {
      setResolvedUri(null);
      return;
    }

    let cancelled = false;
    if (currentItem.preResolvedUri) {
      setResolvedUri(currentItem.preResolvedUri);
      setLoading(false);
      return;
    }

    if (currentItem.plainUrl) {
      setResolvedUri(apiClient.resolveMediaUrl(currentItem.plainUrl));
      setLoading(false);
      return;
    }

    if (currentItem.pointer) {
      setResolvedUri(null);
      setLoading(true);
      mobileE2ee
        .fetchAndDecryptMediaUri(apiBaseUrl, currentItem.pointer)
        .then((uri) => {
          if (!cancelled) setResolvedUri(uri);
        })
        .catch((err: any) => {
          if (!cancelled) setError(err?.message || 'Unable to decrypt media');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else {
      setResolvedUri(null);
      setError('Media source unavailable');
    }

    return () => {
      cancelled = true;
    };
  }, [visible, currentItem, apiBaseUrl]);

  useEffect(() => {
    if (!visible || !resolvedUri || !isTextDoc) return;
    let active = true;
    const readText = async () => {
      try {
        const resp = await fetch(resolvedUri);
        if (!resp.ok) throw new Error('Unable to load text file');
        const txt = await resp.text();
        if (active) {
          setTextPreview(
            txt.length > 100000 ? `${txt.slice(0, 100000)}\n\n... [Truncated preview]` : txt
          );
        }
      } catch {
        if (active) setTextPreview(null);
      }
    };
    readText();
    return () => {
      active = false;
    };
  }, [visible, resolvedUri, isTextDoc]);

  useEffect(() => {
    return () => stopAudioCleanup();
  }, []);

  if (!visible || !currentItem) return null;

  const extBadge = currentItem.fileName.includes('.')
    ? currentItem.fileName.split('.').pop()?.toUpperCase().slice(0, 8)
    : 'FILE';

  const handleToggleAudio = async () => {
    if (!resolvedUri) return;
    if (Platform.OS === 'web') {
      try {
        if (!webAudioRef.current) {
          const audio = new window.Audio(resolvedUri);
          audio.playbackRate = audioRate;
          audio.onloadedmetadata = () => {
            if (isFinite(audio.duration)) setAudioDurSec(audio.duration);
          };
          audio.ontimeupdate = () => {
            setAudioPosSec(audio.currentTime || 0);
          };
          audio.onended = () => {
            setAudioPlaying(false);
            setAudioPosSec(0);
          };
          webAudioRef.current = audio;
        }
        if (audioPlaying) {
          webAudioRef.current.pause();
          setAudioPlaying(false);
        } else {
          webAudioRef.current.playbackRate = audioRate;
          await webAudioRef.current.play();
          setAudioPlaying(true);
        }
      } catch {}
      return;
    }

    try {
      if (!soundRef.current) {
        const { sound } = await Audio.Sound.createAsync(
          { uri: resolvedUri },
          { shouldPlay: false, rate: audioRate, shouldCorrectPitch: true, progressUpdateIntervalMillis: 150 }
        );
        sound.setOnPlaybackStatusUpdate((status) => {
          if (!status.isLoaded) return;
          if (status.durationMillis) setAudioDurSec(status.durationMillis / 1000);
          if (status.positionMillis != null) setAudioPosSec(status.positionMillis / 1000);
          if (status.didJustFinish) {
            setAudioPlaying(false);
            setAudioPosSec(0);
          }
        });
        soundRef.current = sound;
      }

      if (audioPlaying) {
        await soundRef.current.pauseAsync();
        setAudioPlaying(false);
      } else {
        await soundRef.current.setRateAsync(audioRate, true);
        await soundRef.current.playAsync();
        setAudioPlaying(true);
      }
    } catch {}
  };

  const handleCycleAudioRate = async () => {
    const next: 1 | 1.5 | 2 = audioRate === 1 ? 1.5 : audioRate === 1.5 ? 2 : 1;
    setAudioRate(next);
    if (webAudioRef.current) webAudioRef.current.playbackRate = next;
    if (soundRef.current) {
      soundRef.current.setRateAsync(next, true).catch(() => {});
    }
  };

  const handleShareOrOpen = async () => {
    if (!resolvedUri) return;
    if (Platform.OS === 'web') {
      const a = document.createElement('a');
      a.href = resolvedUri;
      a.download = currentItem.fileName;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
      return;
    }
    if (resolvedUri.startsWith('http://') || resolvedUri.startsWith('https://')) {
      Linking.openURL(resolvedUri).catch(() => {
        Share.share({ url: resolvedUri, message: currentItem.fileName }).catch(() => {});
      });
    } else {
      Share.share({ url: resolvedUri, title: currentItem.fileName }).catch(() => {});
    }
  };

  const audioRatio = audioDurSec > 0 ? Math.min(1, audioPosSec / audioDurSec) : 0;

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={[styles.container, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        {/* Top Bar */}
        <View style={styles.topBar}>
          <View style={styles.topLeft}>
            <View style={[styles.typeBadge, { backgroundColor: `${palette.primaryColor.primary}22` }]}>
              {isImage ? (
                <ImageIcon color={palette.primaryColor.primary} size={18} />
              ) : isVideo ? (
                <Film color={palette.primaryColor.primary} size={18} />
              ) : isAudio ? (
                <Music color={palette.primaryColor.primary} size={18} />
              ) : (
                <FileText color={palette.primaryColor.primary} size={18} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={styles.fileTitle} numberOfLines={1}>
                  {currentItem.fileName}
                </Text>
                {currentItem.pointer ? (
                  <Lock color={palette.primaryColor.primary} size={12} />
                ) : null}
              </View>
              <Text style={styles.fileMeta} numberOfLines={1}>
                {formatFileSize(currentItem.fileSize)} • {extBadge}
                {currentItem.senderName ? ` • ${currentItem.senderName}` : ''}
              </Text>
            </View>
          </View>

          <View style={styles.topActions}>
            {isImage && resolvedUri ? (
              <TouchableOpacity
                onPress={() => setZoomed((z) => !z)}
                style={styles.iconBtn}
                accessibilityLabel="Toggle zoom"
              >
                {zoomed ? (
                  <ZoomOut color="#e9edef" size={20} />
                ) : (
                  <ZoomIn color="#e9edef" size={20} />
                )}
              </TouchableOpacity>
            ) : null}

            {resolvedUri ? (
              <TouchableOpacity
                onPress={handleShareOrOpen}
                style={styles.iconBtn}
                accessibilityLabel="Share or save file"
              >
                <Share2 color="#e9edef" size={20} />
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity onPress={onClose} style={styles.iconBtn} accessibilityLabel="Close viewer">
              <X color="#e9edef" size={22} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Body */}
        <View style={styles.body}>
          {loading ? (
            <View style={styles.centerCard}>
              <ActivityIndicator color={palette.primaryColor.primary} size="large" />
              <Text style={styles.centerCardTitle}>Decrypting file...</Text>
            </View>
          ) : error ? (
            <View style={styles.centerCard}>
              <Text style={{ color: '#fb7185', fontSize: 14, textAlign: 'center' }}>{error}</Text>
            </View>
          ) : !resolvedUri ? null : isImage ? (
            <ScrollView
              contentContainerStyle={styles.imageScroll}
              maximumZoomScale={4}
              minimumZoomScale={1}
              centerContent
            >
              <TouchableOpacity activeOpacity={0.95} onPress={() => setZoomed((z) => !z)}>
                <Image
                  source={{ uri: resolvedUri }}
                  style={zoomed ? styles.imageZoomed : styles.imageFit}
                  resizeMode="contain"
                />
              </TouchableOpacity>
            </ScrollView>
          ) : isVideo ? (
            Platform.OS === 'web' ? (
              React.createElement('video', {
                key: resolvedUri,
                src: resolvedUri,
                controls: true,
                autoPlay: true,
                playsInline: true,
                style: { maxWidth: '100%', maxHeight: '100%', borderRadius: 12, backgroundColor: '#000' },
              })
            ) : (
              <Video
                source={{ uri: resolvedUri }}
                useNativeControls
                shouldPlay
                resizeMode={ResizeMode.CONTAIN}
                style={styles.videoPlayer}
              />
            )
          ) : isAudio ? (
            <View style={styles.audioCard}>
              <View style={[styles.audioArtwork, { backgroundColor: `${palette.primaryColor.primary}22` }]}>
                <Music color={palette.primaryColor.primary} size={36} />
              </View>
              <Text style={styles.centerCardTitle} numberOfLines={2}>
                {currentItem.fileName}
              </Text>
              <Text style={styles.centerCardSub}>
                {formatFileSize(currentItem.fileSize)} • {effectiveMime}
              </Text>

              <View style={styles.progressTrack}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${audioRatio * 100}%`, backgroundColor: palette.primaryColor.primary },
                  ]}
                />
              </View>
              <View style={styles.audioMetaRow}>
                <Text style={styles.audioTime}>{formatDuration(audioPosSec)}</Text>
                <Text style={styles.audioTime}>
                  {audioDurSec > 0 ? formatDuration(audioDurSec) : '--:--'}
                </Text>
              </View>

              <View style={styles.audioControls}>
                <TouchableOpacity
                  onPress={handleCycleAudioRate}
                  style={styles.rateBtn}
                >
                  <Text style={styles.rateText}>{audioRate}x</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleToggleAudio}
                  style={[styles.playCircle, { backgroundColor: palette.primaryColor.primary }]}
                >
                  {audioPlaying ? (
                    <Pause color="#ffffff" size={24} />
                  ) : (
                    <Play color="#ffffff" size={24} />
                  )}
                </TouchableOpacity>
                <View style={{ width: 42 }} />
              </View>
            </View>
          ) : isPdf && Platform.OS === 'web' ? (
            React.createElement('iframe', {
              src: resolvedUri,
              title: currentItem.fileName,
              style: { width: '100%', height: '100%', border: 'none', borderRadius: 12, backgroundColor: '#ffffff' },
            })
          ) : isTextDoc && textPreview !== null ? (
            <ScrollView style={styles.textDocWrap} contentContainerStyle={{ padding: 16 }}>
              <Text style={styles.textDocContent} selectable>
                {textPreview}
              </Text>
            </ScrollView>
          ) : (
            <View style={styles.centerCard}>
              <View style={[styles.docHeroBadge, { backgroundColor: `${palette.primaryColor.primary}22` }]}>
                <FileText color={palette.primaryColor.primary} size={32} />
                <Text style={[styles.docHeroExt, { color: palette.primaryColor.primary }]}>
                  {extBadge}
                </Text>
              </View>
              <Text style={styles.centerCardTitle} numberOfLines={2}>
                {currentItem.fileName}
              </Text>
              <Text style={styles.centerCardSub}>
                {formatFileSize(currentItem.fileSize)} • {effectiveMime}
              </Text>
              <TouchableOpacity
                onPress={handleShareOrOpen}
                style={[styles.primaryActionBtn, { backgroundColor: palette.primaryColor.primary }]}
              >
                <ExternalLink color="#ffffff" size={16} />
                <Text style={styles.primaryActionText}>Open / Share Document</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Bottom Gallery Controls */}
        {items.length > 1 ? (
          <View style={styles.bottomBar}>
            <TouchableOpacity
              disabled={currentIndex <= 0}
              onPress={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              style={[styles.navBtn, currentIndex <= 0 && { opacity: 0.35 }]}
            >
              <ChevronLeft color="#e9edef" size={20} />
              <Text style={styles.navBtnText}>Prev</Text>
            </TouchableOpacity>

            <Text style={styles.counterText}>
              {currentIndex + 1} / {items.length}
            </Text>

            <TouchableOpacity
              disabled={currentIndex >= items.length - 1}
              onPress={() => setCurrentIndex((i) => Math.min(items.length - 1, i + 1))}
              style={[styles.navBtn, currentIndex >= items.length - 1 && { opacity: 0.35 }]}
            >
              <Text style={styles.navBtnText}>Next</Text>
              <ChevronRight color="#e9edef" size={20} />
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    </Modal>
  );
};

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: '#080d11' },
    topBar: {
      minHeight: 58,
      backgroundColor: '#111b21',
      borderBottomWidth: 1,
      borderBottomColor: '#243139',
      paddingHorizontal: 12,
      paddingVertical: 8,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
    },
    topLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
    typeBadge: {
      width: 36,
      height: 36,
      borderRadius: 10,
      alignItems: 'center',
      justifyContent: 'center',
    },
    fileTitle: { color: '#e9edef', fontSize: 14, fontWeight: '600', flexShrink: 1 },
    fileMeta: { color: '#8696a0', fontSize: 11, marginTop: 1 },
    topActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    iconBtn: { padding: 8, borderRadius: 10 },
    body: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 14 },
    imageScroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', width: '100%' },
    imageFit: { width: 340, height: 520, maxWidth: '100%' },
    imageZoomed: { width: 640, height: 860 },
    videoPlayer: { width: '100%', height: 340, backgroundColor: '#000000', borderRadius: 12 },
    centerCard: {
      width: '100%',
      maxWidth: 340,
      backgroundColor: '#111b21',
      borderRadius: 16,
      borderWidth: 1,
      borderColor: '#243139',
      padding: 24,
      alignItems: 'center',
      gap: 10,
    },
    centerCardTitle: { color: '#e9edef', fontSize: 15, fontWeight: '600', textAlign: 'center' },
    centerCardSub: { color: '#8696a0', fontSize: 12, textAlign: 'center' },
    audioCard: {
      width: '100%',
      maxWidth: 340,
      backgroundColor: '#111b21',
      borderRadius: 16,
      borderWidth: 1,
      borderColor: '#243139',
      padding: 24,
      alignItems: 'center',
      gap: 10,
    },
    audioArtwork: {
      width: 72,
      height: 72,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    progressTrack: {
      width: '100%',
      height: 5,
      backgroundColor: '#243139',
      borderRadius: 999,
      overflow: 'hidden',
      marginTop: 8,
    },
    progressFill: { height: '100%', borderRadius: 999 },
    audioMetaRow: { width: '100%', flexDirection: 'row', justifyContent: 'space-between' },
    audioTime: { color: '#8696a0', fontSize: 11, fontFamily: 'monospace' },
    audioControls: {
      width: '100%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: 6,
    },
    rateBtn: {
      width: 42,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: '#202c33',
      borderWidth: 1,
      borderColor: '#2a3942',
      alignItems: 'center',
    },
    rateText: { color: '#e9edef', fontSize: 12, fontWeight: '600' },
    playCircle: {
      width: 54,
      height: 54,
      borderRadius: 27,
      alignItems: 'center',
      justifyContent: 'center',
    },
    textDocWrap: {
      flex: 1,
      width: '100%',
      backgroundColor: '#111b21',
      borderRadius: 14,
      borderWidth: 1,
      borderColor: '#243139',
    },
    textDocContent: {
      color: '#e9edef',
      fontSize: 13,
      fontFamily: 'monospace',
      lineHeight: 20,
    },
    docHeroBadge: {
      width: 68,
      height: 68,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    docHeroExt: { fontSize: 10, fontWeight: '700', marginTop: 2 },
    primaryActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 11,
      borderRadius: 12,
      marginTop: 8,
    },
    primaryActionText: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
    bottomBar: {
      height: 52,
      backgroundColor: '#111b21',
      borderTopWidth: 1,
      borderTopColor: '#243139',
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    navBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 6 },
    navBtnText: { color: '#e9edef', fontSize: 13, fontWeight: '500' },
    counterText: { color: '#8696a0', fontSize: 12, fontFamily: 'monospace' },
  });

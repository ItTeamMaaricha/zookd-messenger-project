import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Audio, ResizeMode, Video } from 'expo-av';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DecryptedMediaPointer, ThemePalette } from '@messenger/shared';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Film,
  Image as ImageIcon,
  Lock,
  Maximize,
  Music,
  Pause,
  Play,
  RotateCw,
  Search,
  Share2,
  Table,
  Volume2,
  VolumeX,
  WrapText,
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
  caption?: string;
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

interface PdfInspectionInfo {
  version: string;
  pageCount: number | null;
  title?: string;
  snippet?: string;
}

const WAVEFORM_BARS = [
  32, 58, 46, 84, 54, 92, 64, 38, 76, 88, 50, 68, 94, 56,
  44, 78, 62, 86, 48, 72, 90, 54, 40, 74, 60, 82, 52, 66,
];

const formatFileSize = (bytes?: number | null): string => {
  if (!bytes || bytes <= 0) return 'File';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const formatDuration = (secs: number): string => {
  if (!isFinite(secs) || secs < 0) return '0:00';
  const safe = Math.floor(secs);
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
    bmp: 'image/bmp',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    mkv: 'video/x-matroska',
    m4v: 'video/mp4',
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
    tsv: 'text/tab-separated-values',
    json: 'application/json',
    xml: 'application/xml',
    log: 'text/plain',
    yaml: 'text/yaml',
    yml: 'text/yaml',
    ini: 'text/plain',
    js: 'text/javascript',
    ts: 'text/typescript',
    tsx: 'text/typescript',
    jsx: 'text/javascript',
    py: 'text/x-python',
    html: 'text/html',
    css: 'text/css',
    sql: 'text/plain',
    sh: 'text/plain',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    doc: 'application/msword',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    xls: 'application/vnd.ms-excel',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    zip: 'application/zip',
    rar: 'application/vnd.rar',
    '7z': 'application/x-7z-compressed',
  };
  return map[ext] || mimeType || 'application/octet-stream';
};

const decodeDataUriBytes = (uri: string): Uint8Array | null => {
  if (!uri.startsWith('data:')) return null;
  const commaIdx = uri.indexOf(',');
  if (commaIdx === -1) return null;
  const meta = uri.slice(5, commaIdx);
  const payload = uri.slice(commaIdx + 1);
  try {
    if (meta.includes(';base64')) {
      const bin = atob(payload);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return bytes;
    }
    const decoded = decodeURIComponent(payload);
    const bytes = new Uint8Array(decoded.length);
    for (let i = 0; i < decoded.length; i++) {
      bytes[i] = decoded.charCodeAt(i) & 0xff;
    }
    return bytes;
  } catch {
    return null;
  }
};

const bytesToUtf8 = (bytes: Uint8Array): string => {
  if (typeof TextDecoder !== 'undefined') {
    try {
      return new TextDecoder('utf-8').decode(bytes);
    } catch {}
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
};

const isTextLikeDocument = (fileName: string, mime: string): boolean => {
  if (mime.startsWith('text/')) return true;
  if (mime === 'application/json' || mime === 'application/xml') return true;
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  return [
    'txt', 'md', 'csv', 'tsv', 'json', 'xml', 'log', 'yaml', 'yml',
    'ini', 'js', 'ts', 'tsx', 'jsx', 'py', 'html', 'css', 'sql', 'sh', 'env',
  ].includes(ext);
};

const parseDelimitedRows = (raw: string, delimiter: string): string[][] => {
  const rows: string[][] = [];
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 120);
  for (const line of lines) {
    const cells: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur);
    rows.push(cells);
  }
  return rows;
};

const getDocAccentColor = (ext: string): string => {
  if (ext === 'PDF') return '#f43f5e';
  if (['DOC', 'DOCX', 'RTF'].includes(ext)) return '#3b82f6';
  if (['XLS', 'XLSX', 'CSV', 'TSV'].includes(ext)) return '#10b981';
  if (['PPT', 'PPTX'].includes(ext)) return '#f97316';
  if (['ZIP', 'RAR', '7Z', 'TAR', 'GZ'].includes(ext)) return '#eab308';
  return '#00a884';
};

const inspectPdfBytes = (bytes: Uint8Array): PdfInspectionInfo | null => {
  try {
    const sample = bytes.subarray(0, Math.min(bytes.length, 262144));
    let ascii = '';
    for (let i = 0; i < sample.length; i++) {
      const c = sample[i];
      ascii += (c >= 32 && c <= 126) || c === 10 || c === 13 ? String.fromCharCode(c) : ' ';
    }
    const verMatch = ascii.match(/%PDF-(\d\.\d)/);
    const version = verMatch ? verMatch[1] : '1.x';
    const countMatches = [...ascii.matchAll(/\/Count\s+(\d+)/g)].map((m) => Number(m[1]));
    const pageTagMatches = ascii.match(/\/Type\s*\/Page\b/g)?.length || 0;
    const pageCount =
      countMatches.length > 0
        ? Math.max(...countMatches)
        : pageTagMatches > 0
          ? pageTagMatches
          : null;
    const titleMatch = ascii.match(/\/Title\s*\(([^)]{1,80})\)/);
    const literalRuns = [...ascii.matchAll(/\(([A-Za-z0-9 ,.:;!?'"/-]{4,100})\)\s*(?:Tj|TJ)/g)]
      .map((m) => m[1].trim())
      .filter(Boolean)
      .slice(0, 12);
    return {
      version,
      pageCount,
      title: titleMatch?.[1]?.trim(),
      snippet: literalRuns.length > 0 ? literalRuns.join(' ') : undefined,
    };
  } catch {
    return null;
  }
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
  const [pdfInfo, setPdfInfo] = useState<PdfInspectionInfo | null>(null);
  const [wrapText, setWrapText] = useState(true);
  const [tableViewMode, setTableViewMode] = useState(true);
  const [copiedText, setCopiedText] = useState(false);

  // Image interactive pinch/pan/zoom/rotate controls
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const [docSearch, setDocSearch] = useState('');
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const gestureRef = useRef({
    pinching: false,
    startDist: 0,
    startZoom: 1,
    panning: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
    lastTap: 0,
  });

  const clampPan = (x: number, y: number, scale: number) => {
    if (scale <= 1) return { x: 0, y: 0 };
    const maxX = Math.max(80, ((winWidth * 0.9) * (scale - 1)) / 2 + 40);
    const maxY = Math.max(80, ((winHeight * 0.65) * (scale - 1)) / 2 + 40);
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  const applyZoom = (nextZoom: number) => {
    const clamped = Math.max(1, Math.min(5, Number(nextZoom.toFixed(2))));
    zoomRef.current = clamped;
    setZoom(clamped);
    if (clamped <= 1.02) {
      panRef.current = { x: 0, y: 0 };
      setPan({ x: 0, y: 0 });
    } else {
      const nextPan = clampPan(panRef.current.x, panRef.current.y, clamped);
      panRef.current = nextPan;
      setPan(nextPan);
    }
  };

  const imagePanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_evt, g) =>
          Math.abs(g.dx) > 2 || Math.abs(g.dy) > 2 || zoomRef.current > 1,
        onPanResponderGrant: (evt) => {
          const touches = evt.nativeEvent.touches || [];
          if (touches.length >= 2) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            gestureRef.current.pinching = true;
            gestureRef.current.panning = false;
            gestureRef.current.startDist = Math.hypot(dx, dy);
            gestureRef.current.startZoom = zoomRef.current;
          } else {
            const now = Date.now();
            if (now - gestureRef.current.lastTap < 280) {
              gestureRef.current.lastTap = 0;
              applyZoom(zoomRef.current > 1.1 ? 1 : 2.5);
              return;
            }
            gestureRef.current.lastTap = now;
            if (zoomRef.current > 1 && touches[0]) {
              gestureRef.current.panning = true;
              gestureRef.current.startX = touches[0].pageX;
              gestureRef.current.startY = touches[0].pageY;
              gestureRef.current.origX = panRef.current.x;
              gestureRef.current.origY = panRef.current.y;
            }
          }
        },
        onPanResponderMove: (evt, gestureState) => {
          const touches = evt.nativeEvent.touches || [];
          if (touches.length >= 2) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            const dist = Math.hypot(dx, dy);
            if (!gestureRef.current.pinching || gestureRef.current.startDist <= 0) {
              gestureRef.current.pinching = true;
              gestureRef.current.startDist = dist;
              gestureRef.current.startZoom = zoomRef.current;
              return;
            }
            applyZoom(gestureRef.current.startZoom * (dist / gestureRef.current.startDist));
          } else if (zoomRef.current > 1) {
            const nextX =
              touches[0] && gestureRef.current.panning
                ? gestureRef.current.origX + (touches[0].pageX - gestureRef.current.startX)
                : gestureRef.current.origX + gestureState.dx;
            const nextY =
              touches[0] && gestureRef.current.panning
                ? gestureRef.current.origY + (touches[0].pageY - gestureRef.current.startY)
                : gestureRef.current.origY + gestureState.dy;
            const clamped = clampPan(nextX, nextY, zoomRef.current);
            panRef.current = clamped;
            setPan(clamped);
          }
        },
        onPanResponderRelease: () => {
          gestureRef.current.pinching = false;
          gestureRef.current.panning = false;
        },
        onPanResponderTerminate: () => {
          gestureRef.current.pinching = false;
          gestureRef.current.panning = false;
        },
      }),
    [winWidth, winHeight]
  );

  // Custom Audio player state
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioRate, setAudioRate] = useState<1 | 1.5 | 2>(1);
  const [audioPosSec, setAudioPosSec] = useState(0);
  const [audioDurSec, setAudioDurSec] = useState(0);
  const soundRef = useRef<Audio.Sound | null>(null);
  const webAudioRef = useRef<HTMLAudioElement | null>(null);

  // Custom Video player state
  const videoRef = useRef<Video | null>(null);
  const webVideoRef = useRef<HTMLVideoElement | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(true);
  const [videoMuted, setVideoMuted] = useState(false);
  const [videoRate, setVideoRate] = useState<1 | 1.5 | 2>(1);
  const [videoPosSec, setVideoPosSec] = useState(0);
  const [videoDurSec, setVideoDurSec] = useState(0);
  const [videoTrackWidth, setVideoTrackWidth] = useState(260);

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

  const extLower = currentItem?.fileName.includes('.')
    ? currentItem.fileName.split('.').pop()?.toLowerCase() || ''
    : '';
  const extBadge = extLower ? extLower.toUpperCase().slice(0, 8) : 'FILE';
  const docAccent = getDocAccentColor(extBadge);

  const isImage = effectiveMime.startsWith('image/');
  const isVideo = effectiveMime.startsWith('video/');
  const isAudio = effectiveMime.startsWith('audio/');
  const isPdf = effectiveMime === 'application/pdf';
  const isCsv =
    extLower === 'csv' ||
    extLower === 'tsv' ||
    effectiveMime === 'text/csv' ||
    effectiveMime === 'text/comma-separated-values';
  const isJson = extLower === 'json' || effectiveMime === 'application/json';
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
    zoomRef.current = 1;
    panRef.current = { x: 0, y: 0 };
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setRotation(0);
    setDocSearch('');
    setError(null);
    setTextPreview(null);
    setPdfInfo(null);
    setTableViewMode(true);
    setVideoPlaying(true);
    setVideoMuted(false);
    setVideoRate(1);
    setVideoPosSec(0);
    setVideoDurSec(0);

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
    if (!visible || !resolvedUri) return;
    let active = true;

    if (isTextDoc) {
      const applyText = (txt: string) => {
        if (!active) return;
        let formatted = txt;
        if (isJson) {
          try {
            formatted = JSON.stringify(JSON.parse(txt), null, 2);
          } catch {}
        }
        setTextPreview(
          formatted.length > 100000
            ? `${formatted.slice(0, 100000)}\n\n... [Truncated preview]`
            : formatted
        );
      };

      const dataBytes = decodeDataUriBytes(resolvedUri);
      if (dataBytes) {
        applyText(bytesToUtf8(dataBytes));
      } else {
        fetch(resolvedUri)
          .then((resp) => (resp.ok ? resp.text() : Promise.reject(new Error('Unable to load text'))))
          .then(applyText)
          .catch(() => {
            if (active) setTextPreview(null);
          });
      }
    } else if (isPdf && Platform.OS !== 'web') {
      const dataBytes = decodeDataUriBytes(resolvedUri);
      if (dataBytes) {
        if (active) setPdfInfo(inspectPdfBytes(dataBytes));
      } else {
        fetch(resolvedUri)
          .then((resp) => (resp.ok ? resp.arrayBuffer() : Promise.reject(new Error('PDF read failed'))))
          .then((buf) => {
            if (active) setPdfInfo(inspectPdfBytes(new Uint8Array(buf)));
          })
          .catch(() => {
            if (active) setPdfInfo(null);
          });
      }
    }

    return () => {
      active = false;
    };
  }, [visible, resolvedUri, isTextDoc, isJson, isPdf]);

  useEffect(() => {
    return () => stopAudioCleanup();
  }, []);

  const csvRows = useMemo(() => {
    if (!isCsv || !textPreview) return [];
    const delim = extLower === 'tsv' ? '\t' : ',';
    return parseDelimitedRows(textPreview, delim);
  }, [isCsv, textPreview, extLower]);

  if (!visible || !currentItem) return null;

  const senderInitial = (currentItem.senderName || 'M').trim().charAt(0).toUpperCase();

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

  const handleSeekAudioRatio = async (ratio: number) => {
    const safeRatio = Math.max(0, Math.min(1, ratio));
    const targetSec = audioDurSec > 0 ? safeRatio * audioDurSec : 0;
    setAudioPosSec(targetSec);
    if (Platform.OS === 'web' && webAudioRef.current && audioDurSec > 0) {
      webAudioRef.current.currentTime = targetSec;
      return;
    }
    if (soundRef.current && audioDurSec > 0) {
      await soundRef.current.setPositionAsync(Math.floor(targetSec * 1000)).catch(() => {});
    }
  };

  const handleSkipAudio = async (deltaSec: number) => {
    const nextSec = Math.max(0, Math.min(audioDurSec || 9999, audioPosSec + deltaSec));
    setAudioPosSec(nextSec);
    if (Platform.OS === 'web' && webAudioRef.current) {
      webAudioRef.current.currentTime = nextSec;
      return;
    }
    if (soundRef.current) {
      await soundRef.current.setPositionAsync(Math.floor(nextSec * 1000)).catch(() => {});
    }
  };

  const handleCycleAudioRate = async () => {
    const next: 1 | 1.5 | 2 = audioRate === 1 ? 1.5 : audioRate === 1.5 ? 2 : 1;
    setAudioRate(next);
    if (webAudioRef.current) webAudioRef.current.playbackRate = next;
    if (soundRef.current) {
      soundRef.current.setRateAsync(next, true).catch(() => {});
    }
  };

  const handleToggleVideoPlay = async () => {
    if (Platform.OS === 'web' && webVideoRef.current) {
      if (videoPlaying) {
        webVideoRef.current.pause();
        setVideoPlaying(false);
      } else {
        webVideoRef.current.play().catch(() => {});
        setVideoPlaying(true);
      }
      return;
    }
    if (videoRef.current) {
      if (videoPlaying) {
        await videoRef.current.pauseAsync().catch(() => {});
        setVideoPlaying(false);
      } else {
        await videoRef.current.playAsync().catch(() => {});
        setVideoPlaying(true);
      }
    }
  };

  const handleToggleVideoMute = async () => {
    const next = !videoMuted;
    setVideoMuted(next);
    if (Platform.OS === 'web' && webVideoRef.current) {
      webVideoRef.current.muted = next;
      return;
    }
    if (videoRef.current) {
      await videoRef.current.setIsMutedAsync(next).catch(() => {});
    }
  };

  const handleCycleVideoRate = async () => {
    const next: 1 | 1.5 | 2 = videoRate === 1 ? 1.5 : videoRate === 1.5 ? 2 : 1;
    setVideoRate(next);
    if (Platform.OS === 'web' && webVideoRef.current) {
      webVideoRef.current.playbackRate = next;
      return;
    }
    if (videoRef.current) {
      await videoRef.current.setRateAsync(next, true).catch(() => {});
    }
  };

  const handleSeekVideoRatio = async (ratio: number) => {
    if (videoDurSec <= 0) return;
    const safeRatio = Math.max(0, Math.min(1, ratio));
    const targetSec = safeRatio * videoDurSec;
    setVideoPosSec(targetSec);
    if (Platform.OS === 'web' && webVideoRef.current) {
      webVideoRef.current.currentTime = targetSec;
      return;
    }
    if (videoRef.current) {
      await videoRef.current.setPositionAsync(Math.floor(targetSec * 1000)).catch(() => {});
    }
  };

  const handleCopyOrShareText = async () => {
    if (!textPreview) return;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(textPreview);
        setCopiedText(true);
        setTimeout(() => setCopiedText(false), 1500);
        return;
      } catch {}
    }
    Share.share({ message: textPreview, title: currentItem.fileName }).catch(() => {});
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
    } else if (resolvedUri.startsWith('data:') && textPreview !== null) {
      Share.share({ message: textPreview, title: currentItem.fileName }).catch(() => {});
    } else {
      Share.share({ url: resolvedUri, message: currentItem.fileName, title: currentItem.fileName }).catch(() => {});
    }
  };

  const audioRatio = audioDurSec > 0 ? Math.min(1, audioPosSec / audioDurSec) : 0;
  const videoRatio = videoDurSec > 0 ? Math.min(1, videoPosSec / videoDurSec) : 0;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        {/* Floating Top WhatsApp/Telegram Header */}
        <View style={styles.topBar}>
          <View style={styles.topLeft}>
            <TouchableOpacity onPress={onClose} style={styles.iconBtn} accessibilityLabel="Back">
              <ArrowLeft color="#e9edef" size={22} />
            </TouchableOpacity>
            <View style={[styles.senderAvatar, { backgroundColor: `${palette.primaryColor.primary}28`, borderColor: `${palette.primaryColor.primary}66` }]}>
              <Text style={[styles.senderAvatarText, { color: palette.primaryColor.primary }]}>
                {senderInitial}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={styles.fileTitle} numberOfLines={1}>
                  {currentItem.senderName || currentItem.fileName}
                </Text>
                <View style={styles.extPill}>
                  <Text style={styles.extPillText}>{extBadge}</Text>
                </View>
                {currentItem.pointer ? (
                  <Lock color={palette.primaryColor.primary} size={12} />
                ) : null}
              </View>
              <Text style={styles.fileMeta} numberOfLines={1}>
                {currentItem.fileName} • {formatFileSize(currentItem.fileSize)}
                {currentItem.createdAt
                  ? ` • ${new Date(currentItem.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : ''}
              </Text>
            </View>
          </View>

          <View style={styles.topActions}>
            {isImage && resolvedUri ? (
              <>
                <TouchableOpacity
                  onPress={() => applyZoom(zoom - 0.5)}
                  style={styles.iconBtn}
                  accessibilityLabel="Zoom out"
                >
                  <ZoomOut color="#e9edef" size={18} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    applyZoom(1);
                    setRotation(0);
                  }}
                  style={styles.zoomPctPill}
                  accessibilityLabel="Reset zoom"
                >
                  <Text style={styles.zoomPctText}>{Math.round(zoom * 100)}%</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => applyZoom(zoom + 0.5)}
                  style={styles.iconBtn}
                  accessibilityLabel="Zoom in"
                >
                  <ZoomIn color="#e9edef" size={18} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setRotation((r) => (r + 90) % 360)}
                  style={styles.iconBtn}
                  accessibilityLabel="Rotate 90 degrees"
                >
                  <RotateCw color="#e9edef" size={18} />
                </TouchableOpacity>
              </>
            ) : null}

            {resolvedUri ? (
              <TouchableOpacity
                onPress={handleShareOrOpen}
                style={[styles.saveChip, { backgroundColor: palette.primaryColor.primary }]}
                accessibilityLabel="Save or share file"
              >
                {Platform.OS === 'web' ? (
                  <Download color="#ffffff" size={15} />
                ) : (
                  <Share2 color="#ffffff" size={15} />
                )}
                <Text style={styles.saveChipText}>{Platform.OS === 'web' ? 'Save' : 'Share'}</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* Center Modal Dialog Stage */}
        <Pressable style={styles.stage} onPress={onClose}>
          {items.length > 1 && currentIndex > 0 ? (
            <TouchableOpacity
              onPress={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              style={[styles.floatingArrow, { left: 10 }]}
              accessibilityLabel="Previous item"
            >
              <ChevronLeft color="#ffffff" size={22} />
            </TouchableOpacity>
          ) : null}

          {items.length > 1 && currentIndex < items.length - 1 ? (
            <TouchableOpacity
              onPress={() => setCurrentIndex((i) => Math.min(items.length - 1, i + 1))}
              style={[styles.floatingArrow, { right: 10 }]}
              accessibilityLabel="Next item"
            >
              <ChevronRight color="#ffffff" size={22} />
            </TouchableOpacity>
          ) : null}

          {loading ? (
            <Pressable onPress={() => {}} style={styles.dialogCard}>
              <ActivityIndicator color={palette.primaryColor.primary} size="large" />
              <Text style={styles.dialogTitle}>Decrypting file...</Text>
              <Text style={styles.dialogSub}>AES-256-GCM verification in progress</Text>
            </Pressable>
          ) : error ? (
            <Pressable onPress={() => {}} style={[styles.dialogCard, { borderColor: '#fb718555' }]}>
              <Text style={{ color: '#fb7185', fontSize: 14, textAlign: 'center' }}>{error}</Text>
            </Pressable>
          ) : !resolvedUri ? null : isImage ? (
            <View
              style={styles.imageStage}
              {...imagePanResponder.panHandlers}
              {...(Platform.OS === 'web'
                ? ({
                    onWheel: (e: any) => {
                      e.preventDefault?.();
                      const delta = e.deltaY < 0 ? 0.3 : -0.3;
                      applyZoom(zoomRef.current + delta);
                    },
                  } as any)
                : {})}
            >
              <Image
                source={{ uri: resolvedUri }}
                style={[
                  {
                    width: Math.min(winWidth * 0.9, 520),
                    height: Math.min(winHeight * 0.65, 620),
                    transform: [
                      { translateX: pan.x },
                      { translateY: pan.y },
                      { scale: zoom },
                      { rotate: `${rotation}deg` },
                    ],
                  },
                ]}
                resizeMode="contain"
              />
              {zoom <= 1.05 ? (
                <Text style={styles.gestureHint}>Pinch or double-tap to zoom • Drag when zoomed</Text>
              ) : null}
            </View>
          ) : isVideo ? (
            <Pressable onPress={() => {}} style={styles.videoDialogCard}>
              <View style={styles.videoFrame}>
                {Platform.OS === 'web' ? (
                  React.createElement('video', {
                    ref: webVideoRef,
                    key: resolvedUri,
                    src: resolvedUri,
                    autoPlay: true,
                    playsInline: true,
                    muted: videoMuted,
                    onClick: handleToggleVideoPlay,
                    onPlay: () => setVideoPlaying(true),
                    onPause: () => setVideoPlaying(false),
                    onEnded: () => setVideoPlaying(false),
                    onLoadedMetadata: (e: any) => {
                      if (isFinite(e.currentTarget.duration)) setVideoDurSec(e.currentTarget.duration);
                    },
                    onTimeUpdate: (e: any) => setVideoPosSec(e.currentTarget.currentTime || 0),
                    style: { width: '100%', maxHeight: 360, backgroundColor: '#000', display: 'block' },
                  })
                ) : (
                  <Video
                    ref={videoRef}
                    source={{ uri: resolvedUri }}
                    useNativeControls={false}
                    shouldPlay
                    isMuted={videoMuted}
                    rate={videoRate}
                    resizeMode={ResizeMode.CONTAIN}
                    progressUpdateIntervalMillis={200}
                    onPlaybackStatusUpdate={(st) => {
                      if (!st.isLoaded) return;
                      if (st.durationMillis) setVideoDurSec(st.durationMillis / 1000);
                      if (st.positionMillis != null) setVideoPosSec(st.positionMillis / 1000);
                      setVideoPlaying(st.isPlaying);
                      if (st.didJustFinish) {
                        setVideoPlaying(false);
                        setVideoPosSec(0);
                      }
                    }}
                    style={styles.videoPlayer}
                  />
                )}

                {!videoPlaying ? (
                  <TouchableOpacity
                    onPress={handleToggleVideoPlay}
                    style={[styles.videoCenterPlay, { backgroundColor: `${palette.primaryColor.primary}e6` }]}
                  >
                    <Play color="#ffffff" size={28} />
                  </TouchableOpacity>
                ) : null}
              </View>

              {/* Custom Video Control Footer inside Modal Dialog */}
              <View style={styles.videoControlsBar}>
                <View
                  onLayout={(e) => {
                    const nextW = Math.max(120, e.nativeEvent.layout.width);
                    setVideoTrackWidth((prev) => (Math.abs(prev - nextW) > 1 ? nextW : prev));
                  }}
                  onStartShouldSetResponder={() => true}
                  onMoveShouldSetResponder={() => true}
                  onResponderGrant={(e) => {
                    const ratio = (e.nativeEvent.locationX || 0) / Math.max(1, videoTrackWidth);
                    handleSeekVideoRatio(ratio);
                  }}
                  onResponderMove={(e) => {
                    const ratio = (e.nativeEvent.locationX || 0) / Math.max(1, videoTrackWidth);
                    handleSeekVideoRatio(ratio);
                  }}
                  style={styles.videoScrubWrap}
                >
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${videoRatio * 100}%`, backgroundColor: palette.primaryColor.primary },
                      ]}
                    />
                  </View>
                </View>

                <View style={styles.videoActionsRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <TouchableOpacity onPress={handleToggleVideoPlay} style={styles.miniControlBtn}>
                      {videoPlaying ? (
                        <Pause color="#ffffff" size={16} />
                      ) : (
                        <Play color="#ffffff" size={16} />
                      )}
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        const target = Math.max(0, videoPosSec - 10);
                        handleSeekVideoRatio(videoDurSec > 0 ? target / videoDurSec : 0);
                      }}
                      style={styles.skipBtn}
                    >
                      <Text style={styles.skipBtnText}>-10s</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        const target = Math.min(videoDurSec || 0, videoPosSec + 10);
                        handleSeekVideoRatio(videoDurSec > 0 ? target / videoDurSec : 0);
                      }}
                      style={styles.skipBtn}
                    >
                      <Text style={styles.skipBtnText}>+10s</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={handleToggleVideoMute} style={styles.miniControlBtn}>
                      {videoMuted ? (
                        <VolumeX color="#fb7185" size={16} />
                      ) : (
                        <Volume2 color="#ffffff" size={16} />
                      )}
                    </TouchableOpacity>
                    <Text style={styles.audioTime}>
                      {formatDuration(videoPosSec)} / {videoDurSec > 0 ? formatDuration(videoDurSec) : '--:--'}
                    </Text>
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <TouchableOpacity
                      onPress={handleCycleVideoRate}
                      style={[styles.rateBtn, { borderColor: `${palette.primaryColor.primary}66` }]}
                    >
                      <Text style={styles.rateText}>{videoRate}x</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => {
                        if (Platform.OS === 'web') {
                          webVideoRef.current?.requestFullscreen?.().catch(() => {});
                        } else {
                          (videoRef.current as any)?.presentFullscreenPlayer?.().catch?.(() => {});
                        }
                      }}
                      style={styles.miniControlBtn}
                    >
                      <Maximize color="#ffffff" size={15} />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            </Pressable>
          ) : isAudio ? (
            <Pressable onPress={() => {}} style={styles.dialogCard}>
              <View style={[styles.audioArtwork, { backgroundColor: `${palette.primaryColor.primary}22`, borderColor: `${palette.primaryColor.primary}55` }]}>
                <Music color={palette.primaryColor.primary} size={34} />
              </View>
              <Text style={styles.dialogTitle} numberOfLines={2}>
                {currentItem.fileName}
              </Text>
              <Text style={styles.dialogSub}>
                {formatFileSize(currentItem.fileSize)} • {effectiveMime}
              </Text>

              {/* Interactive Waveform Scrubber */}
              <View style={styles.waveformBox}>
                <View style={styles.waveformRow}>
                  {WAVEFORM_BARS.map((heightPct, idx) => {
                    const barRatio = (idx + 0.5) / WAVEFORM_BARS.length;
                    const active = barRatio <= audioRatio;
                    return (
                      <TouchableOpacity
                        key={idx}
                        onPress={() => handleSeekAudioRatio(idx / WAVEFORM_BARS.length)}
                        style={{ flex: 1, height: 48, justifyContent: 'flex-end', alignItems: 'center' }}
                      >
                        <View
                          style={{
                            width: 4,
                            height: `${heightPct}%`,
                            borderRadius: 3,
                            backgroundColor: active ? palette.primaryColor.primary : '#3a4b55',
                          }}
                        />
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <View style={styles.audioMetaRow}>
                  <Text style={styles.audioTime}>{formatDuration(audioPosSec)}</Text>
                  <Text style={styles.audioTime}>
                    {audioDurSec > 0 ? formatDuration(audioDurSec) : '--:--'}
                  </Text>
                </View>
              </View>

              <View style={styles.audioControls}>
                <TouchableOpacity onPress={handleCycleAudioRate} style={styles.rateBtn}>
                  <Text style={styles.rateText}>{audioRate}x</Text>
                </TouchableOpacity>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <TouchableOpacity onPress={() => handleSkipAudio(-10)} style={styles.skipBtn}>
                    <Text style={styles.skipBtnText}>-10s</Text>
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
                  <TouchableOpacity onPress={() => handleSkipAudio(10)} style={styles.skipBtn}>
                    <Text style={styles.skipBtnText}>+10s</Text>
                  </TouchableOpacity>
                </View>
                <View style={{ width: 42 }} />
              </View>
            </Pressable>
          ) : isPdf && Platform.OS === 'web' ? (
            <Pressable onPress={() => {}} style={styles.docDialogBox}>
              <View style={styles.docDialogHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                  <View style={[styles.docBadgePill, { backgroundColor: '#f43f5e25' }]}>
                    <Text style={[styles.docBadgePillText, { color: '#f43f5e' }]}>PDF</Text>
                  </View>
                  <Text style={styles.docHeaderName} numberOfLines={1}>
                    {currentItem.fileName}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={styles.fileMeta}>{formatFileSize(currentItem.fileSize)}</Text>
                  <TouchableOpacity onPress={handleShareOrOpen} style={styles.docToolBtn}>
                    <ExternalLink color="#e9edef" size={14} />
                    <Text style={styles.docToolBtnText}>Open</Text>
                  </TouchableOpacity>
                </View>
              </View>
              {React.createElement('iframe', {
                src: resolvedUri,
                title: currentItem.fileName,
                style: { width: '100%', flex: 1, height: '100%', border: 'none', backgroundColor: '#ffffff' },
              })}
            </Pressable>
          ) : isTextDoc && textPreview !== null ? (
            <Pressable onPress={() => {}} style={styles.docDialogBox}>
              <View style={styles.docDialogHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                  <View style={[styles.docBadgePill, { backgroundColor: `${docAccent}25` }]}>
                    <Text style={[styles.docBadgePillText, { color: docAccent }]}>{extBadge}</Text>
                  </View>
                  <Text style={styles.docHeaderName} numberOfLines={1}>
                    {currentItem.fileName}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {isCsv && csvRows.length > 0 ? (
                    <TouchableOpacity
                      onPress={() => setTableViewMode((v) => !v)}
                      style={[
                        styles.docToolBtn,
                        tableViewMode && { borderColor: palette.primaryColor.primary, backgroundColor: `${palette.primaryColor.primary}22` },
                      ]}
                    >
                      <Table color={tableViewMode ? palette.primaryColor.primary : '#e9edef'} size={14} />
                      <Text style={styles.docToolBtnText}>{tableViewMode ? 'Table' : 'Raw'}</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      onPress={() => setWrapText((w) => !w)}
                      style={[
                        styles.docToolBtn,
                        wrapText && { borderColor: palette.primaryColor.primary, backgroundColor: `${palette.primaryColor.primary}22` },
                      ]}
                    >
                      <WrapText color={wrapText ? palette.primaryColor.primary : '#e9edef'} size={14} />
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity onPress={handleCopyOrShareText} style={styles.docToolBtn}>
                    {copiedText ? (
                      <Check color={palette.primaryColor.primary} size={14} />
                    ) : (
                      <Copy color="#e9edef" size={14} />
                    )}
                    <Text style={styles.docToolBtnText}>{copiedText ? 'Copied' : 'Copy'}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.docSearchBar}>
                <Search color="#8696a0" size={14} />
                <TextInput
                  value={docSearch}
                  onChangeText={setDocSearch}
                  placeholder="Find in document..."
                  placeholderTextColor="#8696a0"
                  style={styles.docSearchInput}
                />
              </View>

              {isCsv && tableViewMode && csvRows.length > 0 ? (
                <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 10 }}>
                  <ScrollView horizontal showsHorizontalScrollIndicator>
                    <View>
                      <View style={styles.tableHeaderRow}>
                        {csvRows[0].map((col, idx) => (
                          <View key={idx} style={styles.tableHeaderCell}>
                            <Text style={[styles.tableHeaderText, { color: palette.primaryColor.primary }]} numberOfLines={1}>
                              {col || `Col ${idx + 1}`}
                            </Text>
                          </View>
                        ))}
                      </View>
                      {csvRows.slice(1).map((row, rIdx) => (
                        <View key={rIdx} style={[styles.tableRow, rIdx % 2 === 0 && { backgroundColor: '#18242b' }]}>
                          {csvRows[0].map((_, cIdx) => (
                            <View key={cIdx} style={styles.tableCell}>
                              <Text style={styles.tableCellText} selectable>
                                {row[cIdx] ?? ''}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ))}
                    </View>
                  </ScrollView>
                </ScrollView>
              ) : (
                <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12 }}>
                  <ScrollView horizontal={!wrapText}>
                    <View style={{ minWidth: '100%' }}>
                      {textPreview.split(/\r?\n/).map((line, i) => {
                        const q = docSearch.trim().toLowerCase();
                        const isMatch = q.length > 0 && line.toLowerCase().includes(q);
                        return (
                          <View
                            key={i}
                            style={[
                              styles.codeLineRow,
                              isMatch && { backgroundColor: `${palette.primaryColor.primary}25`, borderRadius: 4 },
                            ]}
                          >
                            <Text style={styles.lineNumText}>{i + 1}</Text>
                            <Text style={styles.textDocContent} selectable>
                              {line || ' '}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  </ScrollView>
                </ScrollView>
              )}
            </Pressable>
          ) : (
            <Pressable onPress={() => {}} style={styles.dialogCard}>
              <View style={[styles.docHeroBadge, { backgroundColor: `${docAccent}22`, borderColor: `${docAccent}55` }]}>
                {['XLS', 'XLSX'].includes(extBadge) ? (
                  <FileSpreadsheet color={docAccent} size={32} />
                ) : ['ZIP', 'RAR', '7Z'].includes(extBadge) ? (
                  <FileArchive color={docAccent} size={32} />
                ) : (
                  <FileText color={docAccent} size={32} />
                )}
                <Text style={[styles.docHeroExt, { color: docAccent }]}>{extBadge}</Text>
              </View>
              <Text style={styles.dialogTitle} numberOfLines={2}>
                {currentItem.fileName}
              </Text>
              <Text style={styles.dialogSub}>
                {formatFileSize(currentItem.fileSize)} • {effectiveMime}
              </Text>

              {isPdf && pdfInfo ? (
                <View style={styles.pdfMetaCard}>
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Format</Text>
                    <Text style={styles.metaValue}>PDF v{pdfInfo.version}</Text>
                  </View>
                  {pdfInfo.pageCount ? (
                    <View style={styles.metaRow}>
                      <Text style={styles.metaLabel}>Pages</Text>
                      <Text style={styles.metaValue}>{pdfInfo.pageCount}</Text>
                    </View>
                  ) : null}
                  {pdfInfo.title ? (
                    <View style={styles.metaRow}>
                      <Text style={styles.metaLabel}>Title</Text>
                      <Text style={styles.metaValue} numberOfLines={1}>{pdfInfo.title}</Text>
                    </View>
                  ) : null}
                  {pdfInfo.snippet ? (
                    <View style={styles.pdfSnippetBox}>
                      <Text style={styles.pdfSnippetText} numberOfLines={4} selectable>
                        {pdfInfo.snippet}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : (
                <View style={styles.pdfMetaCard}>
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Shared by</Text>
                    <Text style={styles.metaValue}>{currentItem.senderName || 'Contact'}</Text>
                  </View>
                  <View style={styles.metaRow}>
                    <Text style={styles.metaLabel}>Encryption</Text>
                    <Text style={[styles.metaValue, { color: palette.primaryColor.primary }]}>
                      {currentItem.pointer ? 'AES-256-GCM E2EE' : 'Standard Transfer'}
                    </Text>
                  </View>
                </View>
              )}

              <TouchableOpacity
                onPress={handleShareOrOpen}
                style={[styles.primaryActionBtn, { backgroundColor: palette.primaryColor.primary }]}
              >
                <ExternalLink color="#ffffff" size={16} />
                <Text style={styles.primaryActionText}>Open / Save Document</Text>
              </TouchableOpacity>
            </Pressable>
          )}
        </Pressable>

        {/* Bottom Caption & WhatsApp/Telegram Thumbnail Gallery Strip */}
        {currentItem.caption || items.length > 1 ? (
          <View style={styles.bottomBar}>
            {currentItem.caption ? (
              <Text style={styles.captionText} numberOfLines={2}>
                {currentItem.caption}
              </Text>
            ) : null}

            {items.length > 1 ? (
              <View style={styles.galleryRow}>
                <Text style={styles.counterText}>
                  {currentIndex + 1}/{items.length}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.thumbStrip}
                >
                  {items.map((item, idx) => {
                    const active = idx === currentIndex;
                    const m = inferViewerMime(item.fileName, item.mimeType);
                    const thumbUri = item.preResolvedUri
                      ? item.preResolvedUri
                      : item.plainUrl
                        ? apiClient.resolveMediaUrl(item.plainUrl)
                        : null;
                    return (
                      <TouchableOpacity
                        key={item.id}
                        onPress={() => setCurrentIndex(idx)}
                        style={[
                          styles.thumbTile,
                          active && {
                            borderColor: palette.primaryColor.primary,
                            borderWidth: 2,
                            opacity: 1,
                          },
                        ]}
                      >
                        {m.startsWith('image/') && thumbUri ? (
                          <Image source={{ uri: thumbUri }} style={styles.thumbImg} resizeMode="cover" />
                        ) : m.startsWith('image/') ? (
                          <ImageIcon color={palette.primaryColor.primary} size={16} />
                        ) : m.startsWith('video/') ? (
                          <Film color="#38bdf8" size={16} />
                        ) : m.startsWith('audio/') ? (
                          <Music color={palette.primaryColor.primary} size={16} />
                        ) : (
                          <FileText color="#f59e0b" size={16} />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </Modal>
  );
};

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: 'rgba(5, 9, 13, 0.95)' },
    topBar: {
      minHeight: 58,
      backgroundColor: 'rgba(17, 27, 33, 0.92)',
      borderBottomWidth: 1,
      borderBottomColor: 'rgba(255,255,255,0.08)',
      paddingHorizontal: 10,
      paddingVertical: 8,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    topLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
    senderAvatar: {
      width: 34,
      height: 34,
      borderRadius: 17,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    senderAvatarText: { fontSize: 13, fontWeight: '700' },
    fileTitle: { color: '#e9edef', fontSize: 14, fontWeight: '600', flexShrink: 1 },
    extPill: {
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: 5,
      backgroundColor: 'rgba(255,255,255,0.1)',
    },
    extPillText: { color: '#cbd5e1', fontSize: 9, fontWeight: '700' },
    fileMeta: { color: '#8696a0', fontSize: 11, marginTop: 1 },
    topActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    iconBtn: { padding: 7, borderRadius: 10 },
    saveChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 10,
    },
    saveChipText: { color: '#ffffff', fontSize: 12, fontWeight: '600' },
    stage: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 14 },
    floatingArrow: {
      position: 'absolute',
      zIndex: 20,
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: 'rgba(0,0,0,0.6)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.18)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    imageStage: { flex: 1, width: '100%', justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
    zoomPctPill: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 8,
      backgroundColor: 'rgba(255,255,255,0.08)',
    },
    zoomPctText: { color: '#e9edef', fontSize: 11, fontFamily: 'monospace', fontWeight: '600' },
    gestureHint: {
      position: 'absolute',
      bottom: 8,
      backgroundColor: 'rgba(0,0,0,0.55)',
      color: '#cbd5e1',
      fontSize: 11,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      overflow: 'hidden',
    },
    docSearchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 7,
      backgroundColor: '#0f181e',
      borderBottomWidth: 1,
      borderBottomColor: 'rgba(255,255,255,0.06)',
    },
    docSearchInput: { flex: 1, color: '#e9edef', fontSize: 12, paddingVertical: 2 },
    videoDialogCard: {
      width: '100%',
      maxWidth: 480,
      backgroundColor: '#0d1419',
      borderRadius: 18,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.12)',
      overflow: 'hidden',
    },
    videoFrame: {
      width: '100%',
      backgroundColor: '#000000',
      justifyContent: 'center',
      alignItems: 'center',
      position: 'relative',
    },
    videoPlayer: { width: '100%', height: 320, backgroundColor: '#000000' },
    videoCenterPlay: {
      position: 'absolute',
      width: 60,
      height: 60,
      borderRadius: 30,
      alignItems: 'center',
      justifyContent: 'center',
    },
    videoControlsBar: {
      backgroundColor: '#111b21',
      borderTopWidth: 1,
      borderTopColor: 'rgba(255,255,255,0.08)',
      paddingHorizontal: 14,
      paddingVertical: 10,
      gap: 8,
    },
    videoScrubWrap: { paddingVertical: 6 },
    videoActionsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    miniControlBtn: {
      padding: 6,
      borderRadius: 8,
      backgroundColor: 'rgba(255,255,255,0.08)',
    },
    dialogCard: {
      width: '100%',
      maxWidth: 360,
      backgroundColor: '#111b21',
      borderRadius: 20,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.12)',
      padding: 22,
      alignItems: 'center',
      gap: 10,
    },
    dialogTitle: { color: '#e9edef', fontSize: 15, fontWeight: '600', textAlign: 'center' },
    dialogSub: { color: '#8696a0', fontSize: 12, textAlign: 'center' },
    audioArtwork: {
      width: 68,
      height: 68,
      borderRadius: 20,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    waveformBox: {
      width: '100%',
      backgroundColor: '#0b141a',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
      borderRadius: 14,
      padding: 12,
      gap: 8,
      marginTop: 4,
    },
    waveformRow: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      gap: 3,
      height: 50,
    },
    progressTrack: {
      width: '100%',
      height: 5,
      backgroundColor: '#243139',
      borderRadius: 999,
      overflow: 'hidden',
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
      minWidth: 42,
      paddingHorizontal: 8,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: '#202c33',
      borderWidth: 1,
      borderColor: '#2a3942',
      alignItems: 'center',
    },
    rateText: { color: '#e9edef', fontSize: 12, fontWeight: '600' },
    skipBtn: {
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 9,
      backgroundColor: 'rgba(255,255,255,0.07)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.1)',
    },
    skipBtnText: { color: '#e9edef', fontSize: 11, fontWeight: '600' },
    playCircle: {
      width: 54,
      height: 54,
      borderRadius: 27,
      alignItems: 'center',
      justifyContent: 'center',
    },
    docDialogBox: {
      width: '100%',
      maxWidth: 680,
      height: '86%',
      backgroundColor: '#111b21',
      borderRadius: 18,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.12)',
      overflow: 'hidden',
    },
    docDialogHeader: {
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: '#0b141a',
      borderBottomWidth: 1,
      borderBottomColor: 'rgba(255,255,255,0.08)',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    docBadgePill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6 },
    docBadgePillText: { fontSize: 10, fontWeight: '700' },
    docHeaderName: { color: '#e9edef', fontSize: 13, fontWeight: '600', flex: 1 },
    docToolBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 8,
      backgroundColor: 'rgba(255,255,255,0.06)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.12)',
    },
    docToolBtnText: { color: '#e9edef', fontSize: 11, fontWeight: '600' },
    codeLineRow: { flexDirection: 'row', gap: 10, paddingVertical: 1 },
    lineNumText: { width: 32, textAlign: 'right', color: '#5c6e78', fontSize: 11, fontFamily: 'monospace' },
    textDocContent: {
      color: '#e9edef',
      fontSize: 12,
      fontFamily: 'monospace',
      lineHeight: 19,
      flex: 1,
    },
    tableHeaderRow: {
      flexDirection: 'row',
      backgroundColor: '#1a262e',
      borderBottomWidth: 1,
      borderBottomColor: '#2a3942',
    },
    tableHeaderCell: {
      minWidth: 110,
      maxWidth: 200,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRightWidth: 1,
      borderRightColor: '#243139',
    },
    tableHeaderText: { fontSize: 12, fontWeight: '700' },
    tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#202c33' },
    tableCell: {
      minWidth: 110,
      maxWidth: 200,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRightWidth: 1,
      borderRightColor: '#202c33',
    },
    tableCellText: { color: '#e9edef', fontSize: 12 },
    docHeroBadge: {
      width: 72,
      height: 72,
      borderRadius: 20,
      borderWidth: 1,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    docHeroExt: { fontSize: 10, fontWeight: '700', marginTop: 2 },
    pdfMetaCard: {
      width: '100%',
      backgroundColor: '#0b141a',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
      borderRadius: 12,
      padding: 12,
      gap: 6,
      marginTop: 4,
    },
    metaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
    metaLabel: { color: '#8696a0', fontSize: 12 },
    metaValue: { color: '#e9edef', fontSize: 12, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
    pdfSnippetBox: {
      marginTop: 6,
      paddingTop: 6,
      borderTopWidth: 1,
      borderTopColor: 'rgba(255,255,255,0.08)',
    },
    pdfSnippetText: { color: '#cbd5e1', fontSize: 11, lineHeight: 16 },
    primaryActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 18,
      paddingVertical: 11,
      borderRadius: 12,
      marginTop: 6,
    },
    primaryActionText: { color: '#ffffff', fontSize: 13, fontWeight: '600' },
    bottomBar: {
      backgroundColor: 'rgba(17, 27, 33, 0.94)',
      borderTopWidth: 1,
      borderTopColor: 'rgba(255,255,255,0.08)',
      paddingHorizontal: 12,
      paddingVertical: 8,
      gap: 6,
    },
    captionText: { color: '#e9edef', fontSize: 13, textAlign: 'center' },
    galleryRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    counterText: { color: '#8696a0', fontSize: 11, fontFamily: 'monospace' },
    thumbStrip: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    thumbTile: {
      width: 44,
      height: 44,
      borderRadius: 8,
      overflow: 'hidden',
      backgroundColor: '#202c33',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.14)',
      alignItems: 'center',
      justifyContent: 'center',
      opacity: 0.65,
    },
    thumbImg: { width: '100%', height: '100%' },
  });

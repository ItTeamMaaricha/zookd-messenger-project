import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DecryptedMediaPointer } from '@messenger/shared';
import { useAuth } from '../../context/AuthContext';
import { webE2ee } from '../../lib/e2eeClient';
import {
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
  RotateCcw,
  RotateCw,
  Search,
  Table,
  Volume2,
  VolumeX,
  WrapText,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';

export interface WebViewerMediaItem {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize?: number | null;
  createdAt?: string;
  senderName?: string;
  caption?: string;
  plainUrl?: string;
  pointer?: DecryptedMediaPointer;
  preResolvedUrl?: string;
}

interface MediaViewerModalProps {
  isOpen: boolean;
  items: WebViewerMediaItem[];
  initialIndex?: number;
  onClose: () => void;
}

const WAVEFORM_BARS = [
  34, 62, 48, 82, 54, 92, 66, 40, 74, 88, 52, 68, 95, 58, 44, 78,
  64, 86, 46, 72, 90, 56, 42, 76, 62, 84, 50, 68, 78, 48, 64, 38,
];

const formatFileSize = (bytes?: number | null): string => {
  if (!bytes || bytes <= 0) return 'File';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const formatMediaTime = (secs: number): string => {
  if (!isFinite(secs) || secs < 0) return '0:00';
  const safe = Math.floor(secs);
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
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
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0).slice(0, 200);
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

export const MediaViewerModal: React.FC<MediaViewerModalProps> = ({
  isOpen,
  items,
  initialIndex = 0,
  onClose,
}) => {
  const { api } = useAuth();
  const apiBaseUrl = (api.http.defaults.baseURL as string) || '';
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  const [decryptProgress, setDecryptProgress] = useState<number>(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const [copiedText, setCopiedText] = useState(false);
  const [wrapText, setWrapText] = useState(true);
  const [tableViewMode, setTableViewMode] = useState(true);
  const [docSearch, setDocSearch] = useState('');

  // Image transform state
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });
  const touchRef = useRef<{
    pinching: boolean;
    startDist: number;
    startZoom: number;
    panning: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    lastTap: number;
  }>({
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
    const maxOffset = Math.max(120, (scale - 1) * 320);
    return {
      x: Math.max(-maxOffset, Math.min(maxOffset, x)),
      y: Math.max(-maxOffset, Math.min(maxOffset, y)),
    };
  };

  // Custom Audio player state
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioRate, setAudioRate] = useState<1 | 1.5 | 2>(1);
  const [audioPos, setAudioPos] = useState(0);
  const [audioDur, setAudioDur] = useState(0);

  // Custom Video player state
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);
  const [videoRate, setVideoRate] = useState<1 | 1.5 | 2>(1);
  const [videoPos, setVideoPos] = useState(0);
  const [videoDur, setVideoDur] = useState(0);
  const [videoBuffering, setVideoBuffering] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (isOpen) {
      const safeIdx = Math.max(0, Math.min(initialIndex, Math.max(0, items.length - 1)));
      setCurrentIndex(safeIdx);
    }
  }, [isOpen, initialIndex, items.length]);

  const currentItem = items[currentIndex] || null;
  const effectiveMime = useMemo(
    () => (currentItem ? inferViewerMime(currentItem.fileName, currentItem.mimeType) : ''),
    [currentItem]
  );

  const extLower = currentItem?.fileName.includes('.')
    ? currentItem.fileName.split('.').pop()?.toLowerCase() || ''
    : '';
  const extBadge = extLower ? extLower.toUpperCase().slice(0, 8) : 'FILE';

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

  useEffect(() => {
    if (!isOpen || !currentItem) return;
    setZoom(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
    setAudioPlaying(false);
    setAudioPos(0);
    setAudioDur(0);
    setAudioRate(1);
    setVideoPlaying(false);
    setVideoPos(0);
    setVideoDur(0);
    setVideoRate(1);
    setVideoMuted(false);
    setVideoBuffering(false);
    setDocSearch('');
    setError(null);
    setTextPreview(null);
    setDecryptProgress(0);
    setTableViewMode(true);

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (currentItem.preResolvedUrl) {
      setResolvedUrl(currentItem.preResolvedUrl);
      setLoading(false);
      return;
    }

    if (currentItem.plainUrl) {
      setResolvedUrl(api.resolveMediaUrl(currentItem.plainUrl));
      setLoading(false);
      return;
    }

    if (currentItem.pointer) {
      setResolvedUrl(null);
      setLoading(true);
      webE2ee
        .fetchAndDecryptMediaUrl(
          apiBaseUrl,
          currentItem.pointer,
          (pct) => setDecryptProgress(pct),
          controller.signal
        )
        .then((url) => {
          if (!controller.signal.aborted) {
            setResolvedUrl(url);
          }
        })
        .catch((err: any) => {
          if (err?.name !== 'AbortError') {
            setError(err?.message || 'Unable to decrypt or load file.');
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        });
    } else {
      setResolvedUrl(null);
      setError('Media source unavailable.');
    }

    return () => {
      controller.abort();
    };
  }, [isOpen, currentItem, api, apiBaseUrl]);

  useEffect(() => {
    if (!isOpen || !resolvedUrl || !isTextDoc) return;
    let active = true;
    fetch(resolvedUrl)
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error('Failed to load preview'))))
      .then((txt) => {
        if (!active) return;
        let finalTxt = txt;
        if (isJson) {
          try {
            finalTxt = JSON.stringify(JSON.parse(txt), null, 2);
          } catch {}
        }
        setTextPreview(
          finalTxt.length > 250000 ? `${finalTxt.slice(0, 250000)}\n\n... [Truncated preview]` : finalTxt
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, resolvedUrl, isTextDoc, isJson]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && currentIndex > 0) setCurrentIndex((i) => i - 1);
      if (e.key === 'ArrowRight' && currentIndex < items.length - 1) setCurrentIndex((i) => i + 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, currentIndex, items.length, onClose]);

  useEffect(() => {
    if (audioElRef.current) audioElRef.current.playbackRate = audioRate;
  }, [audioRate]);

  useEffect(() => {
    if (videoElRef.current) videoElRef.current.playbackRate = videoRate;
  }, [videoRate]);

  const csvRows = useMemo(() => {
    if (!isCsv || !textPreview) return [];
    const delim = extLower === 'tsv' ? '\t' : ',';
    return parseDelimitedRows(textPreview, delim);
  }, [isCsv, textPreview, extLower]);

  if (!isOpen || !currentItem) return null;

  const docAccent = getDocAccentColor(extBadge);
  const senderInitial = (currentItem.senderName || 'U').trim().charAt(0).toUpperCase();

  const handleDownload = () => {
    if (!resolvedUrl) return;
    const a = document.createElement('a');
    a.href = resolvedUrl;
    a.download = currentItem.fileName;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  const toggleAudioPlay = () => {
    const el = audioElRef.current;
    if (!el) return;
    if (audioPlaying) {
      el.pause();
    } else {
      el.playbackRate = audioRate;
      el.play().catch(() => {});
    }
  };

  const seekAudioByRatio = (ratio: number) => {
    const el = audioElRef.current;
    if (!el || !audioDur) return;
    const target = Math.max(0, Math.min(audioDur, ratio * audioDur));
    el.currentTime = target;
    setAudioPos(target);
  };

  const toggleVideoPlay = () => {
    const el = videoElRef.current;
    if (!el) return;
    if (videoPlaying) el.pause();
    else el.play().catch(() => {});
  };

  const seekVideoByClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = videoElRef.current;
    if (!el || !videoDur) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const nextTime = ratio * videoDur;
    el.currentTime = nextTime;
    setVideoPos(nextTime);
  };

  const handleImageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!isImage) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.2 : -0.2;
    setZoom((z) => {
      const next = Math.max(0.5, Math.min(4, Number((z + delta).toFixed(2))));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const audioProgressRatio = audioDur > 0 ? Math.min(1, audioPos / audioDur) : 0;
  const videoProgressRatio = videoDur > 0 ? Math.min(1, videoPos / videoDur) : 0;

  return (
    <div
      className="fixed inset-0 bg-[#060a0e]/92 backdrop-blur-md z-[80] flex flex-col select-none animate-fadeIn"
      onClick={onClose}
    >
      {/* Floating WhatsApp / Telegram Top Dialog Bar */}
      <div
        className="h-16 px-4 md:px-6 bg-[#0d1419]/90 border-b border-white/10 flex items-center justify-between gap-4 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-full bg-wa-green/20 border border-wa-green/40 text-wa-green font-semibold text-sm flex items-center justify-center shrink-0">
            {senderInitial}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-white truncate max-w-[40vw]">
                {currentItem.senderName || 'Media'}
              </p>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/80 font-mono uppercase shrink-0">
                {extBadge}
              </span>
              {currentItem.pointer && (
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-wa-green/15 text-wa-green border border-wa-green/30 shrink-0">
                  <Lock className="w-2.5 h-2.5" /> E2EE
                </span>
              )}
            </div>
            <p className="text-[11px] text-white/60 truncate">
              {currentItem.fileName} • {formatFileSize(currentItem.fileSize)}
              {currentItem.createdAt
                ? ` • ${new Date(currentItem.createdAt).toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isImage && resolvedUrl && (
            <div className="hidden sm:flex items-center gap-1 mr-1 px-2 py-1 rounded-xl bg-white/5 border border-white/10">
              <button
                type="button"
                onClick={() => {
                  setZoom((z) => {
                    const next = Math.max(0.5, Number((z - 0.25).toFixed(2)));
                    if (next <= 1) setPan({ x: 0, y: 0 });
                    return next;
                  });
                }}
                className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10"
                title="Zoom out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono text-white/90 min-w-[44px] text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
                className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10"
                title="Zoom in"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10"
                title="Rotate 90°"
              >
                <RotateCw className="w-4 h-4" />
              </button>
              {(zoom !== 1 || rotation !== 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setRotation(0);
                    setPan({ x: 0, y: 0 });
                  }}
                  className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10"
                  title="Reset view"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {resolvedUrl && (
            <>
              <a
                href={resolvedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 rounded-xl text-white/75 hover:text-white hover:bg-white/10 transition-colors"
                title="Open in new tab"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={handleDownload}
                className="px-3 py-1.5 rounded-xl bg-wa-green hover:bg-wa-green-dark text-white text-xs font-medium flex items-center gap-1.5 transition-colors"
                title="Save file"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Save</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-white/75 hover:text-white hover:bg-white/10 transition-colors"
            title="Close viewer (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Centered Modal Dialog Stage */}
      <div className="flex-1 min-h-0 relative flex items-center justify-center p-4 md:p-8 overflow-hidden">
        {items.length > 1 && currentIndex > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setCurrentIndex((i) => Math.max(0, i - 1));
            }}
            className="absolute left-3 md:left-6 z-20 p-3 rounded-full bg-black/60 border border-white/15 text-white hover:border-wa-green hover:bg-black/80 transition-colors"
            title="Previous (Left Arrow)"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {items.length > 1 && currentIndex < items.length - 1 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setCurrentIndex((i) => Math.min(items.length - 1, i + 1));
            }}
            className="absolute right-3 md:right-6 z-20 p-3 rounded-full bg-black/60 border border-white/15 text-white hover:border-wa-green hover:bg-black/80 transition-colors"
            title="Next (Right Arrow)"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}

        {loading ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111b21] border border-white/10 rounded-2xl p-8 text-center space-y-3 max-w-xs w-full shadow-2xl"
          >
            <div className="w-9 h-9 border-2 border-wa-green border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm font-medium text-white">Decrypting media...</p>
            <p className="text-xs text-white/60 font-mono">{decryptProgress}%</p>
          </div>
        ) : error ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111b21] border border-rose-500/40 rounded-2xl p-6 text-center max-w-sm w-full space-y-3 shadow-2xl"
          >
            <p className="text-sm font-medium text-rose-400">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white/10 text-xs text-white"
            >
              Close
            </button>
          </div>
        ) : !resolvedUrl ? null : isImage ? (
          <div
            onClick={(e) => e.stopPropagation()}
            onWheel={handleImageWheel}
            onMouseDown={(e) => {
              if (zoom <= 1) return;
              setIsDraggingImage(true);
              dragRef.current = {
                active: true,
                startX: e.clientX,
                startY: e.clientY,
                origX: pan.x,
                origY: pan.y,
              };
            }}
            onMouseMove={(e) => {
              if (!dragRef.current.active) return;
              setPan(
                clampPan(
                  dragRef.current.origX + (e.clientX - dragRef.current.startX),
                  dragRef.current.origY + (e.clientY - dragRef.current.startY),
                  zoom
                )
              );
            }}
            onMouseUp={() => {
              dragRef.current.active = false;
              setIsDraggingImage(false);
            }}
            onMouseLeave={() => {
              dragRef.current.active = false;
              setIsDraggingImage(false);
            }}
            onTouchStart={(e) => {
              if (e.touches.length === 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                touchRef.current.pinching = true;
                touchRef.current.panning = false;
                touchRef.current.startDist = Math.hypot(dx, dy);
                touchRef.current.startZoom = zoom;
              } else if (e.touches.length === 1) {
                const now = Date.now();
                if (now - touchRef.current.lastTap < 280) {
                  touchRef.current.lastTap = 0;
                  setZoom((z) => {
                    const next = z > 1.1 ? 1 : 2.5;
                    if (next === 1) setPan({ x: 0, y: 0 });
                    return next;
                  });
                  return;
                }
                touchRef.current.lastTap = now;
                if (zoom > 1) {
                  setIsDraggingImage(true);
                  touchRef.current.panning = true;
                  touchRef.current.startX = e.touches[0].clientX;
                  touchRef.current.startY = e.touches[0].clientY;
                  touchRef.current.origX = pan.x;
                  touchRef.current.origY = pan.y;
                }
              }
            }}
            onTouchMove={(e) => {
              if (touchRef.current.pinching && e.touches.length === 2) {
                const dx = e.touches[0].clientX - e.touches[1].clientX;
                const dy = e.touches[0].clientY - e.touches[1].clientY;
                const dist = Math.hypot(dx, dy);
                if (touchRef.current.startDist > 0) {
                  const nextZoom = Math.max(1, Math.min(5, touchRef.current.startZoom * (dist / touchRef.current.startDist)));
                  setZoom(Number(nextZoom.toFixed(2)));
                  if (nextZoom <= 1.02) setPan({ x: 0, y: 0 });
                }
              } else if (touchRef.current.panning && e.touches.length === 1 && zoom > 1) {
                setPan(
                  clampPan(
                    touchRef.current.origX + (e.touches[0].clientX - touchRef.current.startX),
                    touchRef.current.origY + (e.touches[0].clientY - touchRef.current.startY),
                    zoom
                  )
                );
              }
            }}
            onTouchEnd={() => {
              touchRef.current.pinching = false;
              touchRef.current.panning = false;
              setIsDraggingImage(false);
            }}
            className="w-full h-full flex items-center justify-center overflow-hidden touch-none select-none"
          >
            <img
              src={resolvedUrl}
              alt={currentItem.fileName}
              draggable={false}
              onDoubleClick={() => {
                setZoom((z) => {
                  const next = z > 1.1 ? 1 : 2.5;
                  if (next === 1) setPan({ x: 0, y: 0 });
                  return next;
                });
              }}
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom}) rotate(${rotation}deg)`,
                transition: isDraggingImage ? 'none' : 'transform 140ms ease',
              }}
              className={`max-h-full max-w-full object-contain rounded-xl shadow-2xl ${
                zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'
              }`}
            />
          </div>
        ) : isVideo ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl w-full max-h-full rounded-2xl overflow-hidden bg-black border border-white/15 shadow-2xl flex flex-col"
          >
            <div className="relative flex-1 min-h-0 flex items-center justify-center bg-black">
              <video
                ref={videoElRef}
                key={resolvedUrl}
                src={resolvedUrl}
                autoPlay
                playsInline
                muted={videoMuted}
                onClick={toggleVideoPlay}
                onPlay={() => {
                  setVideoPlaying(true);
                  setVideoBuffering(false);
                }}
                onPause={() => setVideoPlaying(false)}
                onEnded={() => setVideoPlaying(false)}
                onWaiting={() => setVideoBuffering(true)}
                onCanPlay={() => setVideoBuffering(false)}
                onPlaying={() => setVideoBuffering(false)}
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  if (isFinite(d)) setVideoDur(d);
                  setVideoBuffering(false);
                }}
                onTimeUpdate={(e) => setVideoPos(e.currentTarget.currentTime)}
                className="max-h-[68vh] w-full object-contain cursor-pointer"
              />
              {videoBuffering && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-10 h-10 border-2 border-wa-green border-t-transparent rounded-full animate-spin bg-black/50 p-1" />
                </div>
              )}
              {!videoPlaying && !videoBuffering && (
                <button
                  type="button"
                  onClick={toggleVideoPlay}
                  className="absolute w-16 h-16 rounded-full bg-wa-green/95 hover:bg-wa-green text-white flex items-center justify-center shadow-xl transition-transform hover:scale-105"
                  title="Play video"
                >
                  <Play className="w-7 h-7 ml-1 fill-white" />
                </button>
              )}
            </div>

            {/* Custom WhatsApp/Telegram Video Control Bar */}
            <div className="bg-[#0d1419]/95 border-t border-white/10 px-4 py-3 space-y-2">
              <input
                type="range"
                min={0}
                max={videoDur > 0 ? videoDur : 100}
                step={0.1}
                value={Math.min(videoPos, videoDur > 0 ? videoDur : 100)}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  if (videoElRef.current && videoDur > 0) {
                    videoElRef.current.currentTime = next;
                    setVideoPos(next);
                  }
                }}
                className="w-full h-1.5 accent-[#00a884] cursor-pointer"
                title="Scrub video"
              />
              <div className="flex items-center justify-between gap-3 text-xs text-white">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleVideoPlay}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
                    title={videoPlaying ? 'Pause' : 'Play'}
                  >
                    {videoPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (videoElRef.current) {
                        videoElRef.current.currentTime = Math.max(0, videoElRef.current.currentTime - 10);
                      }
                    }}
                    className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-medium"
                    title="Back 10s"
                  >
                    -10s
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (videoElRef.current) {
                        videoElRef.current.currentTime = Math.min(videoDur || Infinity, videoElRef.current.currentTime + 10);
                      }
                    }}
                    className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-medium"
                    title="Forward 10s"
                  >
                    +10s
                  </button>
                  <button
                    type="button"
                    onClick={() => setVideoMuted((m) => !m)}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20"
                    title={videoMuted ? 'Unmute' : 'Mute'}
                  >
                    {videoMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <span className="font-mono text-white/75">
                    {formatMediaTime(videoPos)} / {formatMediaTime(videoDur)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {([1, 1.5, 2] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setVideoRate(r)}
                      className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors ${
                        videoRate === r
                          ? 'bg-wa-green text-white'
                          : 'bg-white/10 text-white/70 hover:text-white'
                      }`}
                    >
                      {r}x
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => videoElRef.current?.requestFullscreen?.().catch(() => {})}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 ml-1"
                    title="Fullscreen"
                  >
                    <Maximize className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : isAudio ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111b21] border border-white/15 rounded-2xl p-6 md:p-8 max-w-md w-full space-y-5 shadow-2xl"
          >
            <audio
              ref={audioElRef}
              key={resolvedUrl}
              src={resolvedUrl}
              autoPlay
              onPlay={() => setAudioPlaying(true)}
              onPause={() => setAudioPlaying(false)}
              onEnded={() => {
                setAudioPlaying(false);
                setAudioPos(0);
              }}
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (isFinite(d)) setAudioDur(d);
              }}
              onTimeUpdate={(e) => setAudioPos(e.currentTarget.currentTime)}
              className="hidden"
            />

            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-wa-green/15 border border-wa-green/30 text-wa-green flex items-center justify-center shrink-0">
                <Music className="w-7 h-7" />
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-base font-semibold text-white truncate">
                  {currentItem.fileName}
                </h4>
                <p className="text-xs text-white/60 mt-0.5">
                  {formatFileSize(currentItem.fileSize)} • {effectiveMime}
                </p>
              </div>
            </div>

            {/* Interactive 32-Bar Waveform Scrubber */}
            <div className="bg-[#0b141a] border border-white/10 rounded-xl p-4 space-y-2.5">
              <div className="flex items-end justify-between gap-[3px] h-14">
                {WAVEFORM_BARS.map((heightPct, idx) => {
                  const barRatio = (idx + 0.5) / WAVEFORM_BARS.length;
                  const activeBar = barRatio <= audioProgressRatio;
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => seekAudioByRatio(idx / WAVEFORM_BARS.length)}
                      title={`Seek to ${Math.round((idx / WAVEFORM_BARS.length) * 100)}%`}
                      className={`flex-1 rounded-full transition-colors ${
                        activeBar ? 'bg-wa-green' : 'bg-white/20 hover:bg-white/35'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  );
                })}
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-white/60">
                <span>{formatMediaTime(audioPos)}</span>
                <span>{audioDur > 0 ? formatMediaTime(audioDur) : '--:--'}</span>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1">
                {([1, 1.5, 2] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setAudioRate(r)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                      audioRate === r
                        ? 'bg-wa-green text-white border-wa-green'
                        : 'bg-white/5 text-white/70 border-white/10 hover:text-white'
                    }`}
                  >
                    {r}x
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (audioElRef.current) {
                      audioElRef.current.currentTime = Math.max(0, audioElRef.current.currentTime - 10);
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs text-white/80 hover:bg-white/10"
                >
                  -10s
                </button>
                <button
                  type="button"
                  onClick={toggleAudioPlay}
                  className="w-12 h-12 rounded-full bg-wa-green hover:bg-wa-green-dark text-white flex items-center justify-center shadow-lg transition-transform hover:scale-105"
                >
                  {audioPlaying ? (
                    <Pause className="w-5 h-5 fill-white" />
                  ) : (
                    <Play className="w-5 h-5 ml-0.5 fill-white" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (audioElRef.current) {
                      audioElRef.current.currentTime = Math.min(
                        audioDur || Infinity,
                        audioElRef.current.currentTime + 10
                      );
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white/5 border border-white/10 text-xs text-white/80 hover:bg-white/10"
                >
                  +10s
                </button>
              </div>
            </div>
          </div>
        ) : isPdf ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full h-full max-w-5xl bg-[#111b21] border border-white/15 rounded-2xl overflow-hidden flex flex-col shadow-2xl"
          >
            <div className="px-4 py-2.5 bg-[#0d1419] border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-400 text-[10px] font-bold">
                  PDF
                </span>
                <span className="text-xs text-white/80 truncate max-w-[50vw]">
                  {currentItem.fileName}
                </span>
              </div>
              <span className="text-[11px] text-white/50">{formatFileSize(currentItem.fileSize)}</span>
            </div>
            <iframe
              src={resolvedUrl}
              title={currentItem.fileName}
              className="w-full flex-1 bg-white"
            />
          </div>
        ) : isTextDoc && textPreview !== null ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full h-full max-w-5xl bg-[#111b21] border border-white/15 rounded-2xl overflow-hidden flex flex-col shadow-2xl"
          >
            <div className="px-4 py-2.5 bg-[#0d1419] border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="px-2 py-0.5 rounded text-[10px] font-bold"
                  style={{ backgroundColor: `${docAccent}25`, color: docAccent }}
                >
                  {extBadge}
                </span>
                <span className="text-xs font-medium text-white truncate">
                  {currentItem.fileName}
                </span>
                <span className="text-[11px] text-white/50 hidden sm:inline">
                  {isCsv && tableViewMode
                    ? `${csvRows.length} rows`
                    : `${textPreview.split(/\r?\n/).length} lines`}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="relative hidden md:flex items-center">
                  <Search className="w-3.5 h-3.5 text-white/40 absolute left-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={docSearch}
                    onChange={(e) => setDocSearch(e.target.value)}
                    placeholder="Find in file..."
                    className="pl-7 pr-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-white placeholder-white/40 focus:border-wa-green/60 focus:outline-none w-36"
                  />
                </div>
                {isCsv && csvRows.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setTableViewMode((v) => !v)}
                    className={`px-2.5 py-1 rounded-lg border text-xs flex items-center gap-1.5 ${
                      tableViewMode
                        ? 'bg-wa-green/20 border-wa-green/40 text-wa-green'
                        : 'bg-white/5 border-white/10 text-white/80'
                    }`}
                  >
                    <Table className="w-3.5 h-3.5" />
                    <span>{tableViewMode ? 'Table' : 'Raw'}</span>
                  </button>
                )}
                {(!isCsv || !tableViewMode) && (
                  <button
                    type="button"
                    onClick={() => setWrapText((w) => !w)}
                    className={`px-2.5 py-1 rounded-lg border text-xs flex items-center gap-1.5 ${
                      wrapText
                        ? 'bg-wa-green/20 border-wa-green/40 text-wa-green'
                        : 'bg-white/5 border-white/10 text-white/80'
                    }`}
                    title="Toggle word wrap"
                  >
                    <WrapText className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Wrap</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(textPreview);
                    setCopiedText(true);
                    setTimeout(() => setCopiedText(false), 1500);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-white flex items-center gap-1.5 hover:border-wa-green/60"
                >
                  {copiedText ? (
                    <Check className="w-3.5 h-3.5 text-wa-green" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedText ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>

            {isCsv && tableViewMode && csvRows.length > 0 ? (
              <div className="flex-1 overflow-auto p-4">
                <table className="w-full border-collapse text-xs text-left text-white/90">
                  <thead className="sticky top-0 bg-[#1a262e]">
                    <tr>
                      <th className="px-3 py-2 border border-white/10 text-white/40 font-mono w-10">#</th>
                      {csvRows[0].map((header, idx) => (
                        <th key={idx} className="px-3 py-2 border border-white/10 font-semibold text-wa-green">
                          {header || `Col ${idx + 1}`}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {csvRows.slice(1).map((row, rIdx) => (
                      <tr key={rIdx} className={rIdx % 2 === 0 ? 'bg-white/[0.02]' : 'bg-transparent'}>
                        <td className="px-3 py-1.5 border border-white/10 text-white/40 font-mono">
                          {rIdx + 1}
                        </td>
                        {csvRows[0].map((_, cIdx) => (
                          <td key={cIdx} className="px-3 py-1.5 border border-white/10">
                            {row[cIdx] ?? ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="flex-1 overflow-auto p-4 font-mono text-xs md:text-[13px] leading-relaxed select-text">
                {textPreview.split(/\r?\n/).map((line, i) => {
                  const q = docSearch.trim().toLowerCase();
                  const isMatch = q.length > 0 && line.toLowerCase().includes(q);
                  return (
                    <div
                      key={i}
                      className={`flex gap-4 px-1 rounded ${
                        isMatch ? 'bg-wa-green/20 border-l-2 border-wa-green' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <span className="w-10 text-right text-white/30 select-none shrink-0">{i + 1}</span>
                      <span
                        className={`text-white/90 flex-1 ${
                          wrapText ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
                        }`}
                      >
                        {line || ' '}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#111b21] border border-white/15 rounded-2xl p-8 max-w-md w-full text-center space-y-5 shadow-2xl"
          >
            <div
              className="w-20 h-20 rounded-2xl flex flex-col items-center justify-center mx-auto border"
              style={{
                backgroundColor: `${docAccent}20`,
                borderColor: `${docAccent}45`,
                color: docAccent,
              }}
            >
              {['XLS', 'XLSX'].includes(extBadge) ? (
                <FileSpreadsheet className="w-8 h-8" />
              ) : ['ZIP', 'RAR', '7Z'].includes(extBadge) ? (
                <FileArchive className="w-8 h-8" />
              ) : (
                <FileText className="w-8 h-8" />
              )}
              <span className="text-[10px] font-bold mt-1">{extBadge}</span>
            </div>
            <div>
              <h4 className="text-base font-semibold text-white break-words">
                {currentItem.fileName}
              </h4>
              <p className="text-xs text-white/60 mt-1">
                {formatFileSize(currentItem.fileSize)} • {effectiveMime}
              </p>
            </div>
            <div className="bg-[#0b141a] border border-white/10 rounded-xl p-3 text-left text-xs space-y-1.5 text-white/70">
              <div className="flex justify-between">
                <span className="text-white/45">Shared by</span>
                <span className="text-white">{currentItem.senderName || 'Contact'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/45">Security</span>
                <span className="text-wa-green">
                  {currentItem.pointer ? 'End-to-End Encrypted (AES-256-GCM)' : 'Standard Transfer'}
                </span>
              </div>
            </div>
            <div className="flex items-center justify-center gap-2.5 pt-1">
              <a
                href={resolvedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl bg-white/5 border border-white/15 text-xs font-medium text-white hover:border-wa-green flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open</span>
              </a>
              <button
                type="button"
                onClick={handleDownload}
                className="px-5 py-2.5 rounded-xl bg-wa-green hover:bg-wa-green-dark text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download File</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Caption & WhatsApp/Telegram Gallery Thumbnail Strip */}
      {(currentItem.caption || items.length > 1) && (
        <div
          className="bg-[#0d1419]/95 border-t border-white/10 px-4 py-2.5 shrink-0 space-y-2"
          onClick={(e) => e.stopPropagation()}
        >
          {currentItem.caption && (
            <p className="text-xs md:text-sm text-white/90 text-center max-w-2xl mx-auto truncate">
              {currentItem.caption}
            </p>
          )}
          {items.length > 1 && (
            <div className="flex items-center justify-center gap-2">
              <span className="text-[11px] font-mono text-white/50 shrink-0 mr-1">
                {currentIndex + 1}/{items.length}
              </span>
              <div className="flex items-center gap-1.5 overflow-x-auto max-w-full py-0.5">
                {items.map((item, idx) => {
                  const active = idx === currentIndex;
                  const m = inferViewerMime(item.fileName, item.mimeType);
                  const thumbUrl = item.preResolvedUrl
                    ? item.preResolvedUrl
                    : item.plainUrl
                      ? api.resolveMediaUrl(item.plainUrl)
                      : null;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCurrentIndex(idx)}
                      title={item.fileName}
                      className={`w-11 h-11 rounded-lg overflow-hidden shrink-0 border-2 flex items-center justify-center transition-all ${
                        active
                          ? 'border-wa-green scale-105 bg-wa-green/15'
                          : 'border-white/15 opacity-60 hover:opacity-100 bg-white/5'
                      }`}
                    >
                      {m.startsWith('image/') && thumbUrl ? (
                        <img src={thumbUrl} alt="" className="w-full h-full object-cover" />
                      ) : m.startsWith('image/') ? (
                        <ImageIcon className="w-4 h-4 text-wa-green" />
                      ) : m.startsWith('video/') ? (
                        <Film className="w-4 h-4 text-sky-400" />
                      ) : m.startsWith('audio/') ? (
                        <Music className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <FileText className="w-4 h-4 text-amber-400" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

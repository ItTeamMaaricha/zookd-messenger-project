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
  FileText,
  Film,
  Image as ImageIcon,
  Lock,
  Music,
  RotateCw,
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

const formatFileSize = (bytes?: number | null): string => {
  if (!bytes || bytes <= 0) return 'File';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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

  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [audioRate, setAudioRate] = useState<1 | 1.5 | 2>(1);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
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

  const isImage = effectiveMime.startsWith('image/');
  const isVideo = effectiveMime.startsWith('video/');
  const isAudio = effectiveMime.startsWith('audio/');
  const isPdf = effectiveMime === 'application/pdf';
  const isTextDoc = currentItem ? isTextLikeDocument(currentItem.fileName, effectiveMime) : false;

  useEffect(() => {
    if (!isOpen || !currentItem) return;
    setZoom(1);
    setRotation(0);
    setAudioRate(1);
    setError(null);
    setTextPreview(null);
    setDecryptProgress(0);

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
        if (active) {
          setTextPreview(txt.length > 200000 ? `${txt.slice(0, 200000)}\n\n... [Truncated preview]` : txt);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isOpen, resolvedUrl, isTextDoc]);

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
    if (audioElRef.current) {
      audioElRef.current.playbackRate = audioRate;
    }
  }, [audioRate]);

  if (!isOpen || !currentItem) return null;

  const extBadge = currentItem.fileName.includes('.')
    ? currentItem.fileName.split('.').pop()?.toUpperCase().slice(0, 8)
    : 'FILE';

  const handleDownload = () => {
    if (!resolvedUrl) return;
    const a = document.createElement('a');
    a.href = resolvedUrl;
    a.download = currentItem.fileName;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  return (
    <div
      className="fixed inset-0 bg-[#080d11]/95 z-[80] flex flex-col select-none"
      onClick={onClose}
    >
      {/* Top Bar */}
      <div
        className="h-16 px-4 bg-wa-bg-header border-b border-wa-border flex items-center justify-between gap-4 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-wa-green/15 text-wa-green flex items-center justify-center shrink-0">
            {isImage ? (
              <ImageIcon className="w-4 h-4" />
            ) : isVideo ? (
              <Film className="w-4 h-4" />
            ) : isAudio ? (
              <Music className="w-4 h-4" />
            ) : (
              <FileText className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-sm font-medium text-wa-text-primary truncate max-w-[45vw]">
                {currentItem.fileName}
              </p>
              {currentItem.pointer && (
                <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-wa-green/15 text-wa-green border border-wa-green/30 shrink-0">
                  <Lock className="w-2.5 h-2.5" /> E2EE
                </span>
              )}
            </div>
            <p className="text-[11px] text-wa-text-secondary truncate">
              {formatFileSize(currentItem.fileSize)} • {extBadge}
              {currentItem.senderName ? ` • ${currentItem.senderName}` : ''}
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
            <div className="hidden sm:flex items-center gap-1 mr-2 px-2 py-1 rounded-xl bg-wa-bg-panel border border-wa-border">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                className="p-1.5 rounded-lg text-wa-text-secondary hover:text-wa-text-primary hover:bg-wa-bg-active"
                title="Zoom out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono text-wa-text-primary min-w-[42px] text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                className="p-1.5 rounded-lg text-wa-text-secondary hover:text-wa-text-primary hover:bg-wa-bg-active"
                title="Zoom in"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="p-1.5 rounded-lg text-wa-text-secondary hover:text-wa-text-primary hover:bg-wa-bg-active"
                title="Rotate 90°"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>
          )}

          {resolvedUrl && (
            <>
              <a
                href={resolvedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 rounded-xl text-wa-text-secondary hover:text-wa-text-primary hover:bg-wa-bg-active transition-colors"
                title="Open in new tab"
              >
                <ExternalLink className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={handleDownload}
                className="px-3 py-1.5 rounded-xl bg-wa-green hover:bg-wa-green-dark text-white text-xs font-medium flex items-center gap-1.5 transition-colors"
                title="Download file"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Download</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-wa-text-secondary hover:text-wa-text-primary hover:bg-wa-bg-active transition-colors"
            title="Close viewer (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Viewer Canvas */}
      <div
        className="flex-1 min-h-0 relative flex items-center justify-center p-4 md:p-8 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {items.length > 1 && currentIndex > 0 && (
          <button
            type="button"
            onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
            className="absolute left-3 md:left-5 z-20 p-2.5 rounded-full bg-wa-bg-header border border-wa-border text-wa-text-primary hover:border-wa-green transition-colors"
            title="Previous item"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {items.length > 1 && currentIndex < items.length - 1 && (
          <button
            type="button"
            onClick={() => setCurrentIndex((i) => Math.min(items.length - 1, i + 1))}
            className="absolute right-3 md:right-5 z-20 p-2.5 rounded-full bg-wa-bg-header border border-wa-border text-wa-text-primary hover:border-wa-green transition-colors"
            title="Next item"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}

        {loading ? (
          <div className="bg-wa-bg-header border border-wa-border rounded-2xl p-8 text-center space-y-3 max-w-xs w-full">
            <div className="w-9 h-9 border-2 border-wa-green border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm font-medium text-wa-text-primary">Decrypting media...</p>
            <p className="text-xs text-wa-text-secondary font-mono">{decryptProgress}%</p>
          </div>
        ) : error ? (
          <div className="bg-wa-bg-header border border-rose-500/40 rounded-2xl p-6 text-center max-w-sm w-full space-y-3">
            <p className="text-sm font-medium text-rose-400">{error}</p>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-wa-bg-panel border border-wa-border text-xs text-wa-text-primary"
            >
              Close
            </button>
          </div>
        ) : !resolvedUrl ? null : isImage ? (
          <div className="w-full h-full flex items-center justify-center overflow-auto">
            <img
              src={resolvedUrl}
              alt={currentItem.fileName}
              onClick={() => setZoom((z) => (z === 1 ? 1.75 : 1))}
              style={{
                transform: `scale(${zoom}) rotate(${rotation}deg)`,
                transition: 'transform 150ms ease',
              }}
              className="max-h-full max-w-full object-contain rounded-lg cursor-zoom-in"
            />
          </div>
        ) : isVideo ? (
          <video
            key={resolvedUrl}
            src={resolvedUrl}
            controls
            autoPlay
            playsInline
            className="max-h-full max-w-full rounded-xl bg-black border border-wa-border"
          />
        ) : isAudio ? (
          <div className="bg-wa-bg-header border border-wa-border rounded-2xl p-6 md:p-8 max-w-md w-full space-y-5 text-center">
            <div className="w-16 h-16 rounded-2xl bg-wa-green/15 text-wa-green flex items-center justify-center mx-auto">
              <Music className="w-8 h-8" />
            </div>
            <div>
              <h4 className="text-base font-semibold text-wa-text-primary truncate">
                {currentItem.fileName}
              </h4>
              <p className="text-xs text-wa-text-secondary mt-1">
                {formatFileSize(currentItem.fileSize)} • {effectiveMime}
              </p>
            </div>
            <audio
              ref={audioElRef}
              key={resolvedUrl}
              src={resolvedUrl}
              controls
              autoPlay
              className="w-full"
            />
            <div className="flex items-center justify-center gap-2">
              {([1, 1.5, 2] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setAudioRate(r)}
                  className={`px-3 py-1 rounded-lg text-xs font-medium border transition-colors ${
                    audioRate === r
                      ? 'bg-wa-green text-white border-wa-green'
                      : 'bg-wa-bg-panel text-wa-text-secondary border-wa-border hover:text-wa-text-primary'
                  }`}
                >
                  {r}x
                </button>
              ))}
            </div>
          </div>
        ) : isPdf ? (
          <div className="w-full h-full max-w-5xl bg-wa-bg-header border border-wa-border rounded-2xl overflow-hidden flex flex-col">
            <iframe
              src={resolvedUrl}
              title={currentItem.fileName}
              className="w-full flex-1 bg-white"
            />
          </div>
        ) : isTextDoc && textPreview !== null ? (
          <div className="w-full h-full max-w-4xl bg-wa-bg-header border border-wa-border rounded-2xl overflow-hidden flex flex-col">
            <div className="px-4 py-2.5 bg-wa-bg-panel border-b border-wa-border flex items-center justify-between">
              <span className="text-xs font-medium text-wa-text-secondary">Document Text Preview</span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(textPreview);
                  setCopiedText(true);
                  setTimeout(() => setCopiedText(false), 1500);
                }}
                className="px-2.5 py-1 rounded-lg bg-wa-bg-header border border-wa-border text-xs text-wa-text-primary flex items-center gap-1.5 hover:border-wa-green/60"
              >
                {copiedText ? <Check className="w-3.5 h-3.5 text-wa-green" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedText ? 'Copied' : 'Copy text'}</span>
              </button>
            </div>
            <pre className="flex-1 overflow-auto p-5 text-xs md:text-sm font-mono text-wa-text-primary whitespace-pre-wrap break-words select-text leading-relaxed">
              {textPreview}
            </pre>
          </div>
        ) : (
          <div className="bg-wa-bg-header border border-wa-border rounded-2xl p-8 max-w-md w-full text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-wa-green/15 text-wa-green flex flex-col items-center justify-center mx-auto">
              <FileText className="w-7 h-7" />
              <span className="text-[10px] font-bold mt-0.5">{extBadge}</span>
            </div>
            <div>
              <h4 className="text-base font-semibold text-wa-text-primary break-words">
                {currentItem.fileName}
              </h4>
              <p className="text-xs text-wa-text-secondary mt-1">
                {formatFileSize(currentItem.fileSize)} • {effectiveMime}
              </p>
            </div>
            <p className="text-xs text-wa-text-muted">
              Preview unavailable for this binary document format. Download or open it externally.
            </p>
            <div className="flex items-center justify-center gap-2.5 pt-2">
              <a
                href={resolvedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-xl bg-wa-bg-panel border border-wa-border text-xs font-medium text-wa-text-primary hover:border-wa-green flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>Open</span>
              </a>
              <button
                type="button"
                onClick={handleDownload}
                className="px-4 py-2 rounded-xl bg-wa-green hover:bg-wa-green-dark text-white text-xs font-medium flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Gallery Footer Counter */}
      {items.length > 1 && (
        <div
          className="h-12 px-4 bg-wa-bg-header border-t border-wa-border flex items-center justify-center gap-3 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <span className="text-xs text-wa-text-secondary font-mono">
            {currentIndex + 1} / {items.length}
          </span>
        </div>
      )}
    </div>
  );
};

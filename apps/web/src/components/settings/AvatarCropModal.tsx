import React, { useState, useRef, useEffect } from 'react';
import { X, ZoomIn, ZoomOut, Move, Check } from 'lucide-react';

interface AvatarCropModalProps {
  imageSrc: string;
  onCancel: () => void;
  onSave: (croppedBlob: Blob) => Promise<void>;
}

const CROP_SIZE = 240;
const OUTPUT_SIZE = 512;

export const AvatarCropModal: React.FC<AvatarCropModalProps> = ({
  imageSrc,
  onCancel,
  onSave,
}) => {
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);

  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    };
    img.src = imageSrc;
  }, [imageSrc]);

  const baseScale = naturalSize
    ? Math.max(CROP_SIZE / naturalSize.w, CROP_SIZE / naturalSize.h)
    : 1;
  const effectiveScale = baseScale * zoom;
  const renderedW = naturalSize ? naturalSize.w * effectiveScale : CROP_SIZE;
  const renderedH = naturalSize ? naturalSize.h * effectiveScale : CROP_SIZE;

  const clampOffset = (nx: number, ny: number, w: number, h: number) => {
    const maxX = Math.max(0, (w - CROP_SIZE) / 2);
    const maxY = Math.max(0, (h - CROP_SIZE) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    };
  };

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = Math.max(1, Math.min(3, nextZoom));
    setZoom(clampedZoom);
    if (naturalSize) {
      const nextScale = baseScale * clampedZoom;
      setOffset((prev) =>
        clampOffset(prev.x, prev.y, naturalSize.w * nextScale, naturalSize.h * nextScale)
      );
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset(clampOffset(dragRef.current.origX + dx, dragRef.current.origY + dy, renderedW, renderedH));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleConfirm = async () => {
    if (!imgRef.current || !naturalSize) return;
    setSaving(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');

      // Map the 240x240 crop viewport back to natural image coordinates
      const imgLeftInCrop = CROP_SIZE / 2 + offset.x - renderedW / 2;
      const imgTopInCrop = CROP_SIZE / 2 + offset.y - renderedH / 2;
      const sx = -imgLeftInCrop / effectiveScale;
      const sy = -imgTopInCrop / effectiveScale;
      const sSize = CROP_SIZE / effectiveScale;

      ctx.fillStyle = '#111b21';
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      ctx.drawImage(
        imgRef.current,
        sx,
        sy,
        sSize,
        sSize,
        0,
        0,
        OUTPUT_SIZE,
        OUTPUT_SIZE
      );

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('Failed to export cropped image'))),
          'image/jpeg',
          0.9
        );
      });
      await onSave(blob);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[70] flex items-center justify-center p-4 select-none">
      <div className="bg-wa-bg-header border border-wa-border rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-wa-border flex items-center justify-between">
          <h3 className="text-sm font-semibold text-wa-text-primary">Adjust Profile Photo</h3>
          <button
            type="button"
            onClick={onCancel}
            className="p-1 text-wa-text-secondary hover:text-wa-text-primary rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col items-center gap-4 bg-wa-bg-panel">
          <div className="relative w-[260px] h-[260px] rounded-2xl bg-[#0b141a] flex items-center justify-center overflow-hidden">
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="relative rounded-full overflow-hidden ring-2 ring-wa-green cursor-grab active:cursor-grabbing touch-none"
              style={{ width: CROP_SIZE, height: CROP_SIZE }}
            >
              {naturalSize && (
                <img
                  src={imageSrc}
                  alt="Crop preview"
                  draggable={false}
                  style={{
                    position: 'absolute',
                    left: CROP_SIZE / 2 + offset.x - renderedW / 2,
                    top: CROP_SIZE / 2 + offset.y - renderedH / 2,
                    width: renderedW,
                    height: renderedH,
                    maxWidth: 'none',
                    pointerEvents: 'none',
                  }}
                />
              )}
            </div>
          </div>

          <p className="text-[11px] text-wa-text-secondary flex items-center gap-1.5">
            <Move className="w-3.5 h-3.5 text-wa-green" />
            Drag photo to reposition • Slide to zoom
          </p>

          <div className="w-full flex items-center gap-3 px-2">
            <button
              type="button"
              onClick={() => handleZoomChange(zoom - 0.15)}
              className="p-1.5 rounded-lg bg-wa-bg-header border border-wa-border text-wa-text-secondary hover:text-wa-text-primary"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
              className="flex-1 accent-wa-green"
            />
            <button
              type="button"
              onClick={() => handleZoomChange(zoom + 0.15)}
              className="p-1.5 rounded-lg bg-wa-bg-header border border-wa-border text-wa-text-secondary hover:text-wa-text-primary"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>

          <div className="w-full flex gap-3 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 py-2.5 bg-wa-bg-header border border-wa-border text-wa-text-primary rounded-xl text-xs font-medium hover:bg-wa-bg-active"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || !naturalSize}
              onClick={handleConfirm}
              className="flex-1 py-2.5 bg-wa-green hover:bg-wa-green-dark text-white rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Check className="w-4 h-4" />
              {saving ? 'Uploading...' : 'Save Photo'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

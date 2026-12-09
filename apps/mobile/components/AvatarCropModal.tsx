import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  Image,
  StyleSheet,
  PanResponder,
  ActivityIndicator,
} from 'react-native';
import * as ImageManipulator from 'expo-image-manipulator';
import { ThemePalette } from '@messenger/shared';
import { Check, Move, X, ZoomIn, ZoomOut } from 'lucide-react-native';

interface AvatarCropModalProps {
  visible: boolean;
  imageUri: string;
  imageWidth: number;
  imageHeight: number;
  palette: ThemePalette;
  onCancel: () => void;
  onSave: (croppedUri: string) => Promise<void>;
}

const CROP_SIZE = 240;
const OUTPUT_SIZE = 512;

export const AvatarCropModal: React.FC<AvatarCropModalProps> = ({
  visible,
  imageUri,
  imageWidth,
  imageHeight,
  palette,
  onCancel,
  onSave,
}) => {
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);

  const offsetRef = useRef({ x: 0, y: 0 });
  const startOffsetRef = useRef({ x: 0, y: 0 });
  const zoomRef = useRef(1);

  const safeW = imageWidth > 0 ? imageWidth : CROP_SIZE;
  const safeH = imageHeight > 0 ? imageHeight : CROP_SIZE;
  const baseScale = Math.max(CROP_SIZE / safeW, CROP_SIZE / safeH);

  useEffect(() => {
    if (visible) {
      setZoom(1);
      zoomRef.current = 1;
      setOffset({ x: 0, y: 0 });
      offsetRef.current = { x: 0, y: 0 };
    }
  }, [visible, imageUri]);

  const clampOffset = (nx: number, ny: number, z: number) => {
    const scale = baseScale * z;
    const rw = safeW * scale;
    const rh = safeH * scale;
    const maxX = Math.max(0, (rw - CROP_SIZE) / 2);
    const maxY = Math.max(0, (rh - CROP_SIZE) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    };
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          startOffsetRef.current = { ...offsetRef.current };
        },
        onPanResponderMove: (_evt, gesture) => {
          const next = clampOffset(
            startOffsetRef.current.x + gesture.dx,
            startOffsetRef.current.y + gesture.dy,
            zoomRef.current
          );
          offsetRef.current = next;
          setOffset(next);
        },
      }),
    [safeW, safeH]
  );

  const handleZoom = (delta: number) => {
    const nextZoom = Math.max(1, Math.min(3, Number((zoom + delta).toFixed(2))));
    zoomRef.current = nextZoom;
    setZoom(nextZoom);
    const clamped = clampOffset(offsetRef.current.x, offsetRef.current.y, nextZoom);
    offsetRef.current = clamped;
    setOffset(clamped);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const effectiveScale = baseScale * zoom;
      const renderedW = safeW * effectiveScale;
      const renderedH = safeH * effectiveScale;

      const imgLeftInCrop = CROP_SIZE / 2 + offset.x - renderedW / 2;
      const imgTopInCrop = CROP_SIZE / 2 + offset.y - renderedH / 2;

      const rawOriginX = Math.round(-imgLeftInCrop / effectiveScale);
      const rawOriginY = Math.round(-imgTopInCrop / effectiveScale);
      const cropSizeOrig = Math.round(CROP_SIZE / effectiveScale);

      const width = Math.max(1, Math.min(safeW, cropSizeOrig));
      const height = Math.max(1, Math.min(safeH, cropSizeOrig));
      const originX = Math.max(0, Math.min(safeW - width, rawOriginX));
      const originY = Math.max(0, Math.min(safeH - height, rawOriginY));

      const result = await ImageManipulator.manipulateAsync(
        imageUri,
        [
          { crop: { originX, originY, width, height } },
          { resize: { width: OUTPUT_SIZE, height: OUTPUT_SIZE } },
        ],
        { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG }
      );
      await onSave(result.uri);
    } finally {
      setSaving(false);
    }
  };

  const effectiveScale = baseScale * zoom;
  const renderedW = safeW * effectiveScale;
  const renderedH = safeH * effectiveScale;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.overlay}>
        <View style={[styles.card, { backgroundColor: palette.bgHeader, borderColor: palette.border }]}>
          <View style={[styles.header, { borderBottomColor: palette.border }]}>
            <Text style={[styles.title, { color: palette.textPrimary }]}>Adjust Profile Photo</Text>
            <TouchableOpacity onPress={onCancel}>
              <X color={palette.textSecondary} size={20} />
            </TouchableOpacity>
          </View>

          <View style={[styles.stageWrap, { backgroundColor: '#0b141a' }]}>
            <View
              {...panResponder.panHandlers}
              style={[
                styles.cropCircle,
                { borderColor: palette.primaryColor.primary },
              ]}
            >
              {Boolean(imageUri) && (
                <Image
                  source={{ uri: imageUri }}
                  style={{
                    position: 'absolute',
                    left: CROP_SIZE / 2 + offset.x - renderedW / 2,
                    top: CROP_SIZE / 2 + offset.y - renderedH / 2,
                    width: renderedW,
                    height: renderedH,
                  }}
                />
              )}
            </View>
          </View>

          <View style={styles.hintRow}>
            <Move color={palette.primaryColor.primary} size={14} />
            <Text style={[styles.hintText, { color: palette.textSecondary }]}>
              Drag photo to reposition • Zoom {zoom.toFixed(1)}x
            </Text>
          </View>

          <View style={styles.zoomRow}>
            <TouchableOpacity
              style={[styles.zoomBtn, { backgroundColor: palette.bgPanel, borderColor: palette.border }]}
              onPress={() => handleZoom(-0.2)}
            >
              <ZoomOut color={palette.textPrimary} size={18} />
            </TouchableOpacity>
            <View style={[styles.zoomBarBg, { backgroundColor: palette.bgPanel }]}>
              <View
                style={[
                  styles.zoomBarFill,
                  {
                    backgroundColor: palette.primaryColor.primary,
                    width: `${((zoom - 1) / 2) * 100}%`,
                  },
                ]}
              />
            </View>
            <TouchableOpacity
              style={[styles.zoomBtn, { backgroundColor: palette.bgPanel, borderColor: palette.border }]}
              onPress={() => handleZoom(0.2)}
            >
              <ZoomIn color={palette.textPrimary} size={18} />
            </TouchableOpacity>
          </View>

          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: palette.bgPanel, borderColor: palette.border }]}
              onPress={onCancel}
              disabled={saving}
            >
              <Text style={[styles.cancelText, { color: palette.textPrimary }]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: palette.primaryColor.primary, borderColor: palette.primaryColor.primary }]}
              onPress={handleSave}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#ffffff" size="small" />
              ) : (
                <>
                  <Check color="#ffffff" size={16} />
                  <Text style={styles.saveText}>Save Photo</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    borderWidth: 0.5,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 0.5,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
  },
  stageWrap: {
    height: 270,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cropCircle: {
    width: CROP_SIZE,
    height: CROP_SIZE,
    borderRadius: CROP_SIZE / 2,
    borderWidth: 2,
    overflow: 'hidden',
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 12,
  },
  hintText: {
    fontSize: 12,
  },
  zoomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  zoomBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 0.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  zoomBarBg: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  zoomBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  actions: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  actionBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 0.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  cancelText: {
    fontSize: 13,
    fontWeight: '600',
  },
  saveText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '600',
  },
});

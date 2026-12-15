import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react-native';
import { DialogButton, DialogPayload, registerDialogHandler } from '../lib/alert';
import { useMobileTheme } from '../lib/theme';

function resolveTone(title: string): 'success' | 'error' | 'warning' | 'info' {
  const lower = title.toLowerCase();
  if (
    lower.includes('error') ||
    lower.includes('fail') ||
    lower.includes('destroyed') ||
    lower.includes('blocked')
  ) {
    return 'error';
  }
  if (
    lower.includes('success') ||
    lower.includes('saved') ||
    lower.includes('updated') ||
    lower.includes('removed') ||
    lower.includes('copied')
  ) {
    return 'success';
  }
  if (lower.includes('limit') || lower.includes('permission') || lower.includes('warning')) {
    return 'warning';
  }
  return 'info';
}

export const CustomDialogHost: React.FC = () => {
  const { palette } = useMobileTheme();
  const [dialog, setDialog] = useState<DialogPayload | null>(null);

  useEffect(() => {
    registerDialogHandler((payload) => {
      setDialog(payload);
    });
    return () => registerDialogHandler(null);
  }, []);

  if (!dialog) return null;

  const tone = resolveTone(dialog.title);
  const buttons: DialogButton[] =
    dialog.buttons && dialog.buttons.length > 0
      ? dialog.buttons
      : [{ text: 'OK', style: 'default' }];

  const toneColor =
    tone === 'error'
      ? '#ef4444'
      : tone === 'success'
        ? '#10b981'
        : tone === 'warning'
          ? '#f59e0b'
          : palette.primaryColor.primary;

  const IconComp =
    tone === 'error'
      ? XCircle
      : tone === 'success'
        ? CheckCircle2
        : tone === 'warning'
          ? AlertTriangle
          : Info;

  const closeAndRun = (btn?: DialogButton) => {
    setDialog(null);
    if (btn?.onPress) {
      setTimeout(() => btn.onPress?.(), 10);
    }
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => closeAndRun(buttons.find((b) => b.style === 'cancel'))}
    >
      <Pressable
        style={styles.backdrop}
        onPress={() => {
          if (buttons.length === 1) closeAndRun(buttons[0]);
        }}
      >
        <Pressable
          style={[
            styles.card,
            {
              backgroundColor: palette.bgHeader,
              borderColor: palette.border,
            },
          ]}
          onPress={() => {}}
        >
          <View style={[styles.iconBadge, { backgroundColor: `${toneColor}1E` }]}>
            <IconComp color={toneColor} size={24} />
          </View>

          <Text style={[styles.title, { color: palette.textPrimary }]}>{dialog.title}</Text>

          {dialog.message ? (
            <Text style={[styles.message, { color: palette.textSecondary }]}>
              {dialog.message}
            </Text>
          ) : null}

          <View style={styles.actions}>
            {buttons.map((btn, idx) => {
              const isCancel = btn.style === 'cancel';
              const isDestructive = btn.style === 'destructive';
              const bg = isCancel
                ? palette.bgInput
                : isDestructive
                  ? '#ef4444'
                  : palette.primaryColor.primary;
              const txtColor = isCancel ? palette.textPrimary : '#ffffff';

              return (
                <TouchableOpacity
                  key={`${btn.text}-${idx}`}
                  onPress={() => closeAndRun(btn)}
                  activeOpacity={0.85}
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: bg,
                      borderWidth: isCancel ? 0.5 : 0,
                      borderColor: palette.border,
                    },
                  ]}
                >
                  <Text style={[styles.actionText, { color: txtColor }]}>{btn.text}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 28,
    borderWidth: 0.5,
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 18,
    alignItems: 'center',
  },
  iconBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 6,
  },
  message: {
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 20,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    width: '100%',
    marginTop: 4,
  },
  actionBtn: {
    flex: 1,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    fontSize: 14,
    fontWeight: '600',
  },
});

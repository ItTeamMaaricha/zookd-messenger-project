import React, { useState, useEffect, useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { PhoneOff, Mic, MicOff, Volume2 } from 'lucide-react-native';
import { socketManager } from '../_layout';
import { SOCKET_EVENTS, ThemePalette } from '@messenger/shared';
import { useMobileTheme } from '../../lib/theme';

export default function CallScreen() {
  const { id, recipientId, name } = useLocalSearchParams<{ id: string; recipientId?: string; name?: string }>();
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const router = useRouter();
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);

  const displayName = name || 'Audio Call';

  useEffect(() => {
    const timer = setInterval(() => {
      setCallDuration((prev) => prev + 1);
    }, 1000);

    const unEnd = socketManager.on(SOCKET_EVENTS.CALL_END, () => {
      router.back();
    });

    return () => {
      clearInterval(timer);
      unEnd();
    };
  }, []);

  const handleEndCall = () => {
    if (recipientId) {
      socketManager.emit(SOCKET_EVENTS.CALL_END, {
        callId: id,
        targetUserId: recipientId,
        durationSeconds: callDuration,
      });
    }
    router.back();
  };

  const formatDuration = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <View style={styles.container}>
      <View style={styles.topInfo}>
        <View style={styles.avatarContainer}>
          <Text style={styles.avatarText}>{displayName[0]?.toUpperCase() || 'U'}</Text>
        </View>
        <Text style={styles.callingText}>{displayName}</Text>
        <Text style={styles.statusText}>Zookd audio call • {formatDuration(callDuration)}</Text>
        <Text style={styles.subText}>End-to-end encrypted WebRTC audio</Text>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.actionBtn, muted && styles.actionBtnActive]}
          onPress={() => setMuted(!muted)}
        >
          {muted ? <MicOff color={palette.textPrimary} size={24} /> : <Mic color={palette.textPrimary} size={24} />}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, speaker && styles.actionBtnActive]}
          onPress={() => setSpeaker(!speaker)}
        >
          <Volume2 color={palette.textPrimary} size={24} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.endBtn} onPress={handleEndCall}>
          <PhoneOff color="#ffffff" size={24} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: palette.bgPanel,
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 80,
      paddingHorizontal: 20,
    },
    topInfo: {
      alignItems: 'center',
    },
    avatarContainer: {
      width: 100,
      height: 100,
      borderRadius: 50,
      backgroundColor: '#6b7c85',
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 20,
      borderWidth: 2,
      borderColor: palette.primaryColor.primary,
    },
    avatarText: {
      color: '#ffffff',
      fontSize: 40,
      fontWeight: 'bold',
    },
    callingText: {
      color: palette.textPrimary,
      fontSize: 22,
      fontWeight: '500',
      marginBottom: 8,
    },
    statusText: {
      color: palette.primaryColor.primary,
      fontSize: 14,
      marginBottom: 6,
    },
    subText: {
      color: palette.textSecondary,
      fontSize: 12,
    },
    actions: {
      flexDirection: 'row',
      gap: 24,
      alignItems: 'center',
    },
    actionBtn: {
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: palette.bgHeader,
      justifyContent: 'center',
      alignItems: 'center',
    },
    actionBtnActive: {
      backgroundColor: palette.bgActive,
    },
    endBtn: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: '#ef4444',
      justifyContent: 'center',
      alignItems: 'center',
      elevation: 4,
    },
  });

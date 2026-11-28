import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { PhoneOff, Mic, MicOff, Volume2 } from 'lucide-react-native';

export default function CallScreen() {
  const { id, recipientId, name } = useLocalSearchParams<{ id: string; recipientId?: string; name?: string }>();
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const router = useRouter();

  const displayName = name || 'Audio Call';

  return (
    <View style={styles.container}>
      <View style={styles.topInfo}>
        <View style={styles.avatarContainer}>
          <Text style={styles.avatarText}>{displayName[0]?.toUpperCase() || 'U'}</Text>
        </View>
        <Text style={styles.callingText}>{displayName}</Text>
        <Text style={styles.statusText}>WhatsApp audio call...</Text>
        <Text style={styles.subText}>End-to-end encrypted WebRTC audio</Text>
      </View>

      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.actionBtn, muted && styles.actionBtnActive]}
          onPress={() => setMuted(!muted)}
        >
          {muted ? <MicOff color="#ffffff" size={24} /> : <Mic color="#ffffff" size={24} />}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, speaker && styles.actionBtnActive]}
          onPress={() => setSpeaker(!speaker)}
        >
          <Volume2 color="#ffffff" size={24} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.endBtn} onPress={() => router.back()}>
          <PhoneOff color="#ffffff" size={24} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#111b21',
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
    borderColor: '#00a884',
  },
  avatarText: {
    color: '#ffffff',
    fontSize: 40,
    fontWeight: 'bold',
  },
  callingText: {
    color: '#e9edef',
    fontSize: 22,
    fontWeight: '500',
    marginBottom: 8,
  },
  statusText: {
    color: '#00a884',
    fontSize: 14,
    marginBottom: 6,
  },
  subText: {
    color: '#8696a0',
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
    backgroundColor: '#202c33',
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionBtnActive: {
    backgroundColor: '#374248',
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

import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { PhoneOff, Mic, MicOff } from 'lucide-react-native';

export default function CallScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [muted, setMuted] = useState(false);
  const router = useRouter();

  return (
    <View style={styles.container}>
      <Text style={styles.callingText}>Audio Call (WebRTC)</Text>
      <Text style={styles.statusText}>Connecting...</Text>

      <View style={styles.actions}>
        <TouchableOpacity style={styles.actionBtn} onPress={() => setMuted(!muted)}>
          {muted ? <MicOff color="#fff" size={24} /> : <Mic color="#fff" size={24} />}
        </TouchableOpacity>
        <TouchableOpacity style={styles.endBtn} onPress={() => router.back()}>
          <PhoneOff color="#fff" size={24} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#020617',
    justifyContent: 'center',
    alignItems: 'center',
  },
  callingText: { color: '#ffffff', fontSize: 20, fontWeight: 'bold' },
  statusText: { color: '#facc15', fontSize: 14, marginTop: 8 },
  actions: { flexDirection: 'row', gap: 24, marginTop: 48 },
  actionBtn: {
    backgroundColor: '#1e293b',
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
  },
  endBtn: {
    backgroundColor: '#e11d48',
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: 'center',
    alignItems: 'center',
  },
});


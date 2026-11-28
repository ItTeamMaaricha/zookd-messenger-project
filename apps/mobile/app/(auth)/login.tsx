import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../_layout';

export default function LoginScreen() {
  const [phone, setPhone] = useState('+1');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { sendOtp } = useAuth();
  const router = useRouter();

  const handleSendOtp = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await sendOtp(phone.trim());
      router.push({
        pathname: '/(auth)/otp',
        params: { phoneNumber: phone.trim(), devOtp: res.devOtp || '' },
      });
    } catch (err: any) {
      setError(err.message || 'Failed to send OTP');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <View style={styles.logoBadge}>
          <Text style={styles.logoText}>💬</Text>
        </View>
        <Text style={styles.title}>WhatsApp</Text>
        <Text style={styles.subtitle}>Enter your phone number to sign in or register</Text>

        {error && <Text style={styles.errorText}>{error}</Text>}

        <Text style={styles.label}>PHONE NUMBER</Text>
        <TextInput
          style={styles.input}
          value={phone}
          onChangeText={setPhone}
          placeholder="+1234567890"
          placeholderTextColor="#8696a0"
          keyboardType="phone-pad"
          autoFocus
        />
        <Text style={styles.hint}>Include international dial code (e.g., +1, +44, +91)</Text>

        <TouchableOpacity
          style={[styles.button, loading && styles.buttonDisabled]}
          onPress={handleSendOtp}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>Next</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#111b21',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#1f2c34',
    borderRadius: 20,
    padding: 24,
    borderWidth: 0.5,
    borderColor: '#222e35',
  },
  logoBadge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(0, 168, 132, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'center',
    marginBottom: 16,
  },
  logoText: {
    fontSize: 28,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#e9edef',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: '#8696a0',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 24,
  },
  label: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#8696a0',
    marginBottom: 8,
    letterSpacing: 0.5,
  },
  input: {
    backgroundColor: '#111b21',
    borderWidth: 0.5,
    borderColor: '#222e35',
    borderRadius: 12,
    padding: 14,
    color: '#e9edef',
    fontSize: 16,
    fontFamily: 'monospace',
  },
  hint: {
    fontSize: 11,
    color: '#8696a0',
    marginTop: 6,
    marginBottom: 20,
  },
  errorText: {
    color: '#f43f5e',
    backgroundColor: 'rgba(244, 63, 94, 0.1)',
    padding: 10,
    borderRadius: 10,
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 14,
  },
  button: {
    backgroundColor: '#00a884',
    paddingVertical: 14,
    borderRadius: 24,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 15,
  },
});

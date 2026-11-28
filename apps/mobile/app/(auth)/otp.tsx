import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useAuth } from '../_layout';
import { BrandLogo } from '../../components/BrandLogo';

export default function OtpScreen() {
  const { phoneNumber, devOtp } = useLocalSearchParams<{ phoneNumber: string; devOtp?: string }>();
  const [otp, setOtp] = useState(devOtp || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { verifyOtp } = useAuth();

  const handleVerify = async () => {
    setError(null);
    setLoading(true);
    try {
      await verifyOtp(phoneNumber, otp.trim());
    } catch (err: any) {
      setError(err.message || 'Invalid verification code');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <View style={{ alignItems: 'center', marginBottom: 16 }}>
          <BrandLogo variant="icon" size={48} />
        </View>
        <Text style={styles.title}>Verifying your number</Text>
        <Text style={styles.subtitle}>Enter the 6-digit code sent to {phoneNumber}</Text>

        {error && <Text style={styles.errorText}>{error}</Text>}

        {devOtp ? (
          <View style={styles.devBanner}>
            <Text style={styles.devBannerText}>Dev Mode OTP: {devOtp}</Text>
          </View>
        ) : null}

        <TextInput
          style={styles.otpInput}
          value={otp}
          onChangeText={setOtp}
          placeholder="123456"
          placeholderTextColor="#8696a0"
          keyboardType="number-pad"
          maxLength={6}
          autoFocus
        />

        <TouchableOpacity
          style={[styles.button, (loading || otp.length !== 6) && styles.buttonDisabled]}
          onPress={handleVerify}
          disabled={loading || otp.length !== 6}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>Verify</Text>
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
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#e9edef',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: '#8696a0',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 20,
  },
  devBanner: {
    backgroundColor: 'rgba(0, 168, 132, 0.1)',
    borderColor: 'rgba(0, 168, 132, 0.3)',
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    marginBottom: 16,
  },
  devBannerText: {
    color: '#00a884',
    fontSize: 12,
    textAlign: 'center',
    fontWeight: 'bold',
  },
  otpInput: {
    backgroundColor: '#111b21',
    borderWidth: 0.5,
    borderColor: '#222e35',
    borderRadius: 12,
    padding: 16,
    color: '#e9edef',
    fontSize: 24,
    textAlign: 'center',
    letterSpacing: 8,
    fontFamily: 'monospace',
    fontWeight: 'bold',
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

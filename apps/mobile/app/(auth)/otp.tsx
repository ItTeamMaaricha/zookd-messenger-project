import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '../../lib/app-context';
import { BrandLogo } from '../../components/BrandLogo';
import { Eye, EyeOff, ShieldCheck, KeyRound, ArrowLeft } from 'lucide-react-native';
import { ThemePalette } from '@messenger/shared';
import { useMobileTheme } from '../../lib/theme';
import { apiClient } from '../../lib/app-services';
import {
  clearPendingFirebaseConfirmation,
  getPendingFirebaseConfirmation,
} from '../../lib/firebaseMobile';

export default function OtpScreen() {
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);
  const { phoneNumber, mode = 'SIGNUP', devOtp, provider } = useLocalSearchParams<{
    phoneNumber: string;
    mode?: string;
    devOtp?: string;
    provider?: string;
  }>();

  const [otp, setOtp] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { registerWithPassword, resetPassword, loginWithPassword, verifyOtp, refreshUser } = useAuth();
  const router = useRouter();

  const isSignup = mode === 'SIGNUP';
  const isReset = mode === 'RESET';

  const handleSubmit = async () => {
    setError(null);

    if (otp.trim().length !== 6) {
      setError('Please enter the 6-digit verification code');
      return;
    }

    if (isSignup || isReset) {
      if (password.length < 6) {
        setError('Password must be at least 6 characters');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match');
        return;
      }
    }

    setLoading(true);
    try {
      const fbConf = provider === 'firebase' ? getPendingFirebaseConfirmation() : null;
      if (fbConf) {
        const idToken = await fbConf.confirm(otp.trim());
        clearPendingFirebaseConfirmation();
        if (isReset) {
          await apiClient.verifyFirebaseToken(idToken, phoneNumber, password);
          await loginWithPassword(phoneNumber, password);
        } else {
          await apiClient.verifyFirebaseToken(idToken, phoneNumber, password);
          if (displayName.trim()) {
            await apiClient.updateProfile({ displayName: displayName.trim() }).catch(() => {});
          }
          await refreshUser();
        }
        return;
      }

      if (isSignup) {
        await registerWithPassword({
          phoneNumber,
          otp: otp.trim(),
          password,
          displayName: displayName.trim() || undefined,
        });
      } else if (isReset) {
        await resetPassword(phoneNumber, otp.trim(), password);
        await loginWithPassword(phoneNumber, password);
      } else {
        await verifyOtp(phoneNumber, otp.trim());
      }
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || 'Operation failed. Please verify the code and try again';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <ArrowLeft color={palette.textSecondary} size={20} />
            <Text style={styles.backBtnText}>Back</Text>
          </TouchableOpacity>

          <View style={styles.brandWrapper}>
            <BrandLogo variant="stacked" size={48} showTagline={false} />
          </View>

          <Text style={styles.title}>
            {isSignup
              ? 'Complete Registration'
              : isReset
              ? 'Reset Password'
              : 'Verifying your number'}
          </Text>
          <Text style={styles.subtitle}>
            Enter the 6-digit code sent to{' '}
            <Text style={styles.phoneNumberHighlight}>{phoneNumber}</Text>
          </Text>

          {devOtp ? (
            <TouchableOpacity
              style={styles.devBanner}
              activeOpacity={0.8}
              onPress={() => setOtp(devOtp)}
            >
              <Text style={styles.devBannerText}>
                Demo OTP Code: <Text style={{ color: '#ffffff', fontWeight: 'bold' }}>{devOtp}</Text> (Tap to autofill)
              </Text>
            </TouchableOpacity>
          ) : null}

          {error && <Text style={styles.errorText}>{error}</Text>}

          {/* 6-Digit OTP */}
          <Text style={styles.inputLabel}>VERIFICATION CODE</Text>
          <TextInput
            style={styles.otpInput}
            value={otp}
            onChangeText={(text) => setOtp(text.replace(/[^\d]/g, ''))}
            placeholder="------"
            placeholderTextColor={palette.textSecondary}
            keyboardType="number-pad"
            maxLength={6}
            autoFocus
          />

          {/* Optional Display Name for Sign Up */}
          {isSignup && (
            <View style={styles.fieldWrapper}>
              <Text style={styles.inputLabel}>
                YOUR NAME <Text style={styles.optionalText}>(OPTIONAL)</Text>
              </Text>
              <TextInput
                style={styles.textInput}
                value={displayName}
                onChangeText={setDisplayName}
                placeholder="e.g. Alex Carter"
                placeholderTextColor={palette.textSecondary}
              />
            </View>
          )}

          {/* Password fields for Sign Up or Reset */}
          {(isSignup || isReset) && (
            <>
              <View style={styles.fieldWrapper}>
                <Text style={styles.inputLabel}>
                  {isReset ? 'NEW PASSWORD' : 'CREATE PASSWORD'}
                </Text>
                <View style={styles.passwordRow}>
                  <TextInput
                    style={styles.passwordInput}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="At least 6 characters"
                    placeholderTextColor={palette.textSecondary}
                    secureTextEntry={!showPassword}
                  />
                  <TouchableOpacity
                    onPress={() => setShowPassword(!showPassword)}
                    style={styles.eyeBtn}
                  >
                    {showPassword ? (
                      <EyeOff color={palette.textSecondary} size={20} />
                    ) : (
                      <Eye color={palette.textSecondary} size={20} />
                    )}
                  </TouchableOpacity>
                </View>
              </View>

              <View style={styles.fieldWrapper}>
                <Text style={styles.inputLabel}>CONFIRM PASSWORD</Text>
                <View style={styles.passwordRow}>
                  <TextInput
                    style={styles.passwordInput}
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    placeholder="Re-enter password"
                    placeholderTextColor={palette.textSecondary}
                    secureTextEntry={!showConfirmPassword}
                  />
                  <TouchableOpacity
                    onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                    style={styles.eyeBtn}
                  >
                    {showConfirmPassword ? (
                      <EyeOff color={palette.textSecondary} size={20} />
                    ) : (
                      <Eye color={palette.textSecondary} size={20} />
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            </>
          )}

          <TouchableOpacity
            style={[
              styles.button,
              (loading ||
                otp.length !== 6 ||
                ((isSignup || isReset) && (password.length < 6 || !confirmPassword))) &&
                styles.buttonDisabled,
            ]}
            onPress={handleSubmit}
            disabled={
              loading ||
              otp.length !== 6 ||
              ((isSignup || isReset) && (password.length < 6 || !confirmPassword))
            }
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <View style={styles.btnInner}>
                {isReset ? (
                  <KeyRound color="#fff" size={18} />
                ) : (
                  <ShieldCheck color="#fff" size={18} />
                )}
                <Text style={styles.buttonText}>
                  {isSignup
                    ? 'Create Account & Sign In'
                    : isReset
                    ? 'Reset Password & Sign In'
                    : 'Verify & Continue'}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: palette.bgPanel,
    },
    scrollContainer: {
      flexGrow: 1,
      justifyContent: 'center',
      padding: 16,
    },
    card: {
      backgroundColor: palette.bgHeader,
      borderRadius: 20,
      padding: 24,
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    backBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: 16,
      gap: 4,
    },
    backBtnText: {
      color: palette.textSecondary,
      fontSize: 14,
    },
    brandWrapper: {
      alignItems: 'center',
      marginBottom: 12,
    },
    title: {
      fontSize: 20,
      fontWeight: 'bold',
      color: palette.textPrimary,
      textAlign: 'center',
    },
    subtitle: {
      fontSize: 13,
      color: palette.textSecondary,
      textAlign: 'center',
      marginTop: 6,
      marginBottom: 16,
      lineHeight: 18,
    },
    phoneNumberHighlight: {
      color: palette.primaryColor.primary,
      fontWeight: '600',
    },
    devBanner: {
      backgroundColor: `${palette.primaryColor.primary}1A`,
      borderColor: `${palette.primaryColor.primary}4D`,
      borderWidth: 1,
      borderRadius: 8,
      padding: 10,
      marginBottom: 16,
    },
    devBannerText: {
      color: palette.primaryColor.primary,
      fontSize: 12,
      textAlign: 'center',
      fontWeight: '500',
    },
    inputLabel: {
      fontSize: 11,
      fontWeight: 'bold',
      color: palette.textSecondary,
      marginBottom: 6,
      letterSpacing: 0.5,
    },
    optionalText: {
      fontWeight: 'normal',
      color: palette.textSecondary,
    },
    otpInput: {
      backgroundColor: palette.bgPanel,
      borderWidth: 0.5,
      borderColor: palette.border,
      borderRadius: 12,
      paddingVertical: 12,
      paddingHorizontal: 16,
      color: palette.textPrimary,
      fontSize: 22,
      textAlign: 'center',
      letterSpacing: 8,
      fontFamily: 'monospace',
      fontWeight: 'bold',
      marginBottom: 16,
    },
    fieldWrapper: {
      marginBottom: 14,
    },
    textInput: {
      backgroundColor: palette.bgPanel,
      borderWidth: 0.5,
      borderColor: palette.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      color: palette.textPrimary,
      fontSize: 15,
    },
    passwordRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: palette.bgPanel,
      borderWidth: 0.5,
      borderColor: palette.border,
      borderRadius: 12,
      overflow: 'hidden',
    },
    passwordInput: {
      flex: 1,
      paddingHorizontal: 14,
      paddingVertical: 12,
      color: palette.textPrimary,
      fontSize: 15,
    },
    eyeBtn: {
      paddingHorizontal: 14,
      paddingVertical: 12,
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
      backgroundColor: palette.primaryColor.primary,
      paddingVertical: 14,
      borderRadius: 24,
      alignItems: 'center',
      marginTop: 16,
    },
    btnInner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    buttonDisabled: {
      opacity: 0.45,
    },
    buttonText: {
      color: '#ffffff',
      fontWeight: 'bold',
      fontSize: 15,
    },
  });

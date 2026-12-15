import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Modal,
  FlatList,
  SafeAreaView,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../../lib/app-context';
import { BrandLogo } from '../../components/BrandLogo';
import {
  COUNTRIES,
  Country,
  DEFAULT_COUNTRY,
  ThemePalette,
  formatToE164,
} from '@messenger/shared';
import { ChevronDown, Search, X, Eye, EyeOff, Lock, LogIn, UserPlus } from 'lucide-react-native';
import { useMobileTheme } from '../../lib/theme';
import {
  sendMobileFirebaseOtp,
  setPendingFirebaseConfirmation,
} from '../../lib/firebaseMobile';

type MobileAuthMode = 'LOGIN' | 'SIGNUP' | 'FORGOT';

export default function LoginScreen() {
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [mode, setMode] = useState<MobileAuthMode>('LOGIN');
  const [selectedCountry, setSelectedCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [nationalNumber, setNationalNumber] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCountryModal, setShowCountryModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const { loginWithPassword, sendOtp } = useAuth();
  const router = useRouter();

  // Filter countries by search query
  const filteredCountries = useMemo(() => {
    if (!searchQuery.trim()) return COUNTRIES;
    const q = searchQuery.toLowerCase().trim();
    return COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.dialCode.includes(q) ||
        c.code.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const fullPhoneNumber = useMemo(() => {
    return formatToE164(selectedCountry.dialCode, nationalNumber);
  }, [selectedCountry.dialCode, nationalNumber]);

  const handleModeChange = (newMode: MobileAuthMode) => {
    setError(null);
    setPassword('');
    setMode(newMode);
  };

  // 1. Password Login
  const handleLogin = async () => {
    setError(null);
    const cleanDigits = nationalNumber.replace(/[^\d]/g, '');
    if (cleanDigits.length < 4) {
      setError('Please enter a valid phone number');
      return;
    }
    if (!password) {
      setError('Please enter your password');
      return;
    }

    setLoading(true);
    try {
      await loginWithPassword(fullPhoneNumber, password);
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || 'Invalid phone number or password';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  // 2. Request OTP for Signup
  const handleSendSignupOtp = async () => {
    setError(null);
    const cleanDigits = nationalNumber.replace(/[^\d]/g, '');
    if (cleanDigits.length < 4) {
      setError('Please enter a valid phone number');
      return;
    }

    setLoading(true);
    try {
      const fbConf = await sendMobileFirebaseOtp(fullPhoneNumber);
      if (fbConf) {
        setPendingFirebaseConfirmation(fbConf);
        router.push({
          pathname: '/(auth)/otp',
          params: {
            phoneNumber: fullPhoneNumber,
            mode: 'SIGNUP',
            provider: 'firebase',
            devOtp: '',
          },
        });
        return;
      }

      const res = await sendOtp(fullPhoneNumber);
      router.push({
        pathname: '/(auth)/otp',
        params: {
          phoneNumber: fullPhoneNumber,
          mode: 'SIGNUP',
          devOtp: res.devOtp || '',
        },
      });
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || 'Failed to send OTP';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  // 3. Request OTP for Forgot Password
  const handleSendForgotOtp = async () => {
    setError(null);
    const cleanDigits = nationalNumber.replace(/[^\d]/g, '');
    if (cleanDigits.length < 4) {
      setError('Please enter a valid phone number');
      return;
    }

    setLoading(true);
    try {
      const fbConf = await sendMobileFirebaseOtp(fullPhoneNumber);
      if (fbConf) {
        setPendingFirebaseConfirmation(fbConf);
        router.push({
          pathname: '/(auth)/otp',
          params: {
            phoneNumber: fullPhoneNumber,
            mode: 'RESET',
            provider: 'firebase',
            devOtp: '',
          },
        });
        return;
      }

      const res = await sendOtp(fullPhoneNumber, 'RESET_PASSWORD');
      router.push({
        pathname: '/(auth)/otp',
        params: {
          phoneNumber: fullPhoneNumber,
          mode: 'RESET',
          devOtp: res.devOtp || '',
        },
      });
    } catch (err: any) {
      const msg = err.response?.data?.message || err.message || 'Failed to send reset code';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContainer}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.card}>
            <View style={styles.brandWrapper}>
              <BrandLogo variant="stacked" size={56} showTagline={true} />
            </View>

            {mode === 'LOGIN' && (
              <Text style={styles.subtitle}>
                Sign in to your Zookd Messenger account with phone number and password
              </Text>
            )}
            {mode === 'SIGNUP' && (
              <Text style={styles.subtitle}>
                Create a new Zookd Messenger account with SMS verification
              </Text>
            )}
            {mode === 'FORGOT' && (
              <Text style={styles.subtitle}>
                Reset your password with an SMS verification code sent to your number
              </Text>
            )}

            {error && <Text style={styles.errorText}>{error}</Text>}

            {/* 1. Country Selection Button */}
            <Text style={styles.label}>CHOOSE A COUNTRY</Text>
            <TouchableOpacity
              style={styles.countryBtn}
              onPress={() => {
                setSearchQuery('');
                setShowCountryModal(true);
              }}
              activeOpacity={0.7}
            >
              <View style={styles.countryLeft}>
                <Text style={styles.flagEmoji}>{selectedCountry.flag}</Text>
                <Text style={styles.countryName} numberOfLines={1}>
                  {selectedCountry.name}
                </Text>
              </View>
              <View style={styles.countryRight}>
                <Text style={styles.countryDialCode}>{selectedCountry.dialCode}</Text>
                <ChevronDown color={palette.primaryColor.primary} size={18} />
              </View>
            </TouchableOpacity>

            {/* 2. Phone Number Input with Dial Code Prefix */}
            <Text style={styles.label}>PHONE NUMBER</Text>
            <View style={styles.phoneInputRow}>
              <View style={styles.dialCodeBox}>
                <Text style={styles.dialCodeText}>{selectedCountry.dialCode}</Text>
              </View>
              <TextInput
                style={styles.input}
                value={nationalNumber}
                onChangeText={setNationalNumber}
                placeholder={selectedCountry.format || '9876543210'}
                placeholderTextColor={palette.textSecondary}
                keyboardType="phone-pad"
                autoFocus
              />
            </View>

            {/* 3. Password Input (Only in LOGIN mode) */}
            {mode === 'LOGIN' && (
              <>
                <View style={styles.passwordHeaderRow}>
                  <Text style={styles.label}>PASSWORD</Text>
                  <TouchableOpacity
                    onPress={() => handleModeChange('FORGOT')}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.forgotText}>Forgot password?</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.passwordInputRow}>
                  <TextInput
                    style={styles.input}
                    value={password}
                    onChangeText={setPassword}
                    placeholder="Enter your password"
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
              </>
            )}

            {/* 4. Action Buttons */}
            {mode === 'LOGIN' && (
              <>
                <TouchableOpacity
                  style={[
                    styles.button,
                    (loading || nationalNumber.trim().length < 4 || !password) &&
                      styles.buttonDisabled,
                  ]}
                  onPress={handleLogin}
                  disabled={loading || nationalNumber.trim().length < 4 || !password}
                >
                  {loading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <View style={styles.btnInner}>
                      <LogIn color="#fff" size={18} />
                      <Text style={styles.buttonText}>Sign In</Text>
                    </View>
                  )}
                </TouchableOpacity>

                <View style={styles.toggleRow}>
                  <Text style={styles.toggleText}>Don't have an account?</Text>
                  <TouchableOpacity onPress={() => handleModeChange('SIGNUP')}>
                    <Text style={styles.toggleLink}>Sign Up</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {mode === 'SIGNUP' && (
              <>
                <Text style={styles.hint}>
                  Zookd will send an SMS verification code to this phone number.
                </Text>
                <TouchableOpacity
                  style={[
                    styles.button,
                    (loading || nationalNumber.trim().length < 4) && styles.buttonDisabled,
                  ]}
                  onPress={handleSendSignupOtp}
                  disabled={loading || nationalNumber.trim().length < 4}
                >
                  {loading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <View style={styles.btnInner}>
                      <UserPlus color="#fff" size={18} />
                      <Text style={styles.buttonText}>Send Verification Code</Text>
                    </View>
                  )}
                </TouchableOpacity>

                <View style={styles.toggleRow}>
                  <Text style={styles.toggleText}>Already have an account?</Text>
                  <TouchableOpacity onPress={() => handleModeChange('LOGIN')}>
                    <Text style={styles.toggleLink}>Sign In</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {mode === 'FORGOT' && (
              <>
                <Text style={styles.hint}>
                  Enter your registered phone number to receive a password reset code.
                </Text>
                <TouchableOpacity
                  style={[
                    styles.button,
                    (loading || nationalNumber.trim().length < 4) && styles.buttonDisabled,
                  ]}
                  onPress={handleSendForgotOtp}
                  disabled={loading || nationalNumber.trim().length < 4}
                >
                  {loading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.buttonText}>Send Reset Code</Text>
                  )}
                </TouchableOpacity>

                <View style={styles.toggleRow}>
                  <Text style={styles.toggleText}>Remember your password?</Text>
                  <TouchableOpacity onPress={() => handleModeChange('LOGIN')}>
                    <Text style={styles.toggleLink}>Sign In</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Country Selection Modal */}
      <Modal
        visible={showCountryModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowCountryModal(false)}
      >
        <View style={styles.modalOverlay}>
          <SafeAreaView style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Choose a country</Text>
              <TouchableOpacity
                onPress={() => setShowCountryModal(false)}
                style={styles.closeBtn}
              >
                <X color={palette.textSecondary} size={22} />
              </TouchableOpacity>
            </View>

            <View style={styles.searchRow}>
              <Search color={palette.textSecondary} size={18} style={{ marginRight: 8 }} />
              <TextInput
                style={styles.searchInput}
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search country or code..."
                placeholderTextColor={palette.textSecondary}
                autoFocus
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <X color={palette.textSecondary} size={16} />
                </TouchableOpacity>
              )}
            </View>

            <FlatList
              data={filteredCountries}
              keyExtractor={(item) => item.code}
              ItemSeparatorComponent={() => <View style={styles.separator} />}
              renderItem={({ item }) => {
                const isSelected = selectedCountry.code === item.code;
                return (
                  <TouchableOpacity
                    style={[styles.countryItem, isSelected && styles.countryItemSelected]}
                    onPress={() => {
                      setSelectedCountry(item);
                      setShowCountryModal(false);
                    }}
                  >
                    <View style={styles.countryItemLeft}>
                      <Text style={styles.itemFlag}>{item.flag}</Text>
                      <Text
                        style={[
                          styles.itemName,
                          isSelected && { color: palette.primaryColor.primary, fontWeight: 'bold' },
                        ]}
                      >
                        {item.name}
                      </Text>
                    </View>
                    <Text style={styles.itemDialCode}>{item.dialCode}</Text>
                  </TouchableOpacity>
                );
              }}
            />
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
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
    brandWrapper: {
      alignItems: 'center',
      marginBottom: 16,
    },
    subtitle: {
      fontSize: 13,
      color: palette.textSecondary,
      textAlign: 'center',
      marginBottom: 20,
      lineHeight: 18,
    },
    label: {
      fontSize: 11,
      fontWeight: 'bold',
      color: palette.textSecondary,
      marginBottom: 8,
      letterSpacing: 0.5,
    },
    passwordHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 14,
    },
    forgotText: {
      color: palette.primaryColor.primary,
      fontSize: 12,
      fontWeight: '500',
    },
    countryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: palette.bgPanel,
      borderWidth: 0.5,
      borderColor: palette.border,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 13,
      marginBottom: 16,
    },
    countryLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      marginRight: 8,
    },
    flagEmoji: {
      fontSize: 22,
      marginRight: 10,
    },
    countryName: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: '500',
      flex: 1,
    },
    countryRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    countryDialCode: {
      color: palette.primaryColor.primary,
      fontSize: 15,
      fontWeight: '600',
      marginRight: 4,
    },
    phoneInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: palette.bgPanel,
      borderWidth: 0.5,
      borderColor: palette.border,
      borderRadius: 12,
      overflow: 'hidden',
    },
    passwordInputRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: palette.bgPanel,
      borderWidth: 0.5,
      borderColor: palette.border,
      borderRadius: 12,
      overflow: 'hidden',
    },
    dialCodeBox: {
      paddingHorizontal: 12,
      paddingVertical: 14,
      borderRightWidth: 0.5,
      borderRightColor: palette.border,
      backgroundColor: palette.bgHeader,
    },
    dialCodeText: {
      color: palette.primaryColor.primary,
      fontSize: 16,
      fontWeight: '600',
    },
    input: {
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
    hint: {
      fontSize: 11,
      color: palette.textSecondary,
      marginTop: 10,
      marginBottom: 16,
      lineHeight: 16,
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
      marginTop: 20,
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
    toggleRow: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: 18,
      gap: 6,
    },
    toggleText: {
      color: palette.textSecondary,
      fontSize: 13,
    },
    toggleLink: {
      color: palette.primaryColor.primary,
      fontSize: 13,
      fontWeight: '600',
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.7)',
      justifyContent: 'flex-end',
    },
    modalContent: {
      backgroundColor: palette.bgHeader,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      maxHeight: '85%',
      flex: 1,
    },
    modalHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingVertical: 16,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    modalTitle: {
      color: palette.textPrimary,
      fontSize: 17,
      fontWeight: 'bold',
    },
    closeBtn: {
      padding: 4,
    },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: palette.bgPanel,
      marginHorizontal: 16,
      marginVertical: 12,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    searchInput: {
      flex: 1,
      color: palette.textPrimary,
      fontSize: 15,
    },
    separator: {
      height: 0.5,
      backgroundColor: palette.border,
      marginLeft: 54,
    },
    countryItem: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 18,
      paddingVertical: 14,
    },
    countryItemSelected: {
      backgroundColor: `${palette.primaryColor.primary}1A`,
    },
    countryItemLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      marginRight: 10,
    },
    itemFlag: {
      fontSize: 24,
      marginRight: 14,
    },
    itemName: {
      color: palette.textPrimary,
      fontSize: 15,
      fontWeight: '500',
      flex: 1,
    },
    itemDialCode: {
      color: palette.primaryColor.primary,
      fontSize: 15,
      fontWeight: '600',
    },
  });

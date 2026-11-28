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
} from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../_layout';
import { BrandLogo } from '../../components/BrandLogo';
import {
  COUNTRIES,
  Country,
  DEFAULT_COUNTRY,
  formatToE164,
} from '@messenger/shared';
import { ChevronDown, Search, X } from 'lucide-react-native';

export default function LoginScreen() {
  const [selectedCountry, setSelectedCountry] = useState<Country>(DEFAULT_COUNTRY);
  const [nationalNumber, setNationalNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showCountryModal, setShowCountryModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const { sendOtp } = useAuth();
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

  const handleSendOtp = async () => {
    setError(null);
    const cleanDigits = nationalNumber.replace(/[^\d]/g, '');
    if (cleanDigits.length < 4) {
      setError('Please enter a valid phone number');
      return;
    }

    setLoading(true);
    try {
      const res = await sendOtp(fullPhoneNumber);
      router.push({
        pathname: '/(auth)/otp',
        params: { phoneNumber: fullPhoneNumber, devOtp: res.devOtp || '' },
      });
    } catch (err: any) {
      setError(err.message || 'Failed to send OTP');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.card}>
        <View style={styles.brandWrapper}>
          <BrandLogo variant="stacked" size={56} showTagline={true} />
        </View>

        <Text style={styles.subtitle}>
          Sign up or log in to Zookd Messenger with your phone number via SMS OTP
        </Text>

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
            <ChevronDown color="#00a884" size={18} />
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
            placeholderTextColor="#8696a0"
            keyboardType="phone-pad"
            autoFocus
          />
        </View>

        <Text style={styles.hint}>
          Zookd will send an SMS to verify your number. Carrier SMS rates may apply.
        </Text>

        <TouchableOpacity
          style={[
            styles.button,
            (loading || nationalNumber.trim().length < 4) && styles.buttonDisabled,
          ]}
          onPress={handleSendOtp}
          disabled={loading || nationalNumber.trim().length < 4}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>Next</Text>
          )}
        </TouchableOpacity>
      </View>

      {/* Country Selection Modal */}
      <Modal
        visible={showCountryModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowCountryModal(false)}
      >
        <View style={styles.modalOverlay}>
          <SafeAreaView style={styles.modalContent}>
            {/* Modal Header */}
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Choose a country</Text>
              <TouchableOpacity
                onPress={() => setShowCountryModal(false)}
                style={styles.closeBtn}
              >
                <X color="#8696a0" size={22} />
              </TouchableOpacity>
            </View>

            {/* Search Input */}
            <View style={styles.searchRow}>
              <Search color="#8696a0" size={18} style={{ marginRight: 8 }} />
              <TextInput
                style={styles.searchInput}
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search country or code..."
                placeholderTextColor="#8696a0"
                autoFocus
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <X color="#8696a0" size={16} />
                </TouchableOpacity>
              )}
            </View>

            {/* Country List */}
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
                          isSelected && { color: '#00a884', fontWeight: 'bold' },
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#111b21',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    backgroundColor: '#1f2c34',
    borderRadius: 20,
    padding: 24,
    borderWidth: 0.5,
    borderColor: '#222e35',
  },
  brandWrapper: {
    alignItems: 'center',
    marginBottom: 16,
  },
  subtitle: {
    fontSize: 13,
    color: '#8696a0',
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 18,
  },
  label: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#8696a0',
    marginBottom: 8,
    letterSpacing: 0.5,
  },
  countryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#111b21',
    borderWidth: 0.5,
    borderColor: '#222e35',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 18,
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
    color: '#e9edef',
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
    color: '#00a884',
    fontSize: 15,
    fontWeight: '600',
    marginRight: 4,
  },
  phoneInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111b21',
    borderWidth: 0.5,
    borderColor: '#222e35',
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 6,
  },
  dialCodeBox: {
    paddingHorizontal: 12,
    paddingVertical: 14,
    borderRightWidth: 0.5,
    borderRightColor: '#222e35',
    backgroundColor: 'rgba(32, 44, 51, 0.5)',
  },
  dialCodeText: {
    color: '#00a884',
    fontSize: 16,
    fontWeight: '600',
  },
  input: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#e9edef',
    fontSize: 16,
  },
  hint: {
    fontSize: 11,
    color: '#8696a0',
    marginTop: 4,
    marginBottom: 20,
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
    backgroundColor: '#00a884',
    paddingVertical: 14,
    borderRadius: 24,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  buttonText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 15,
  },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#1f2c34',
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
    borderBottomColor: '#222e35',
  },
  modalTitle: {
    color: '#e9edef',
    fontSize: 17,
    fontWeight: 'bold',
  },
  closeBtn: {
    padding: 4,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#111b21',
    marginHorizontal: 16,
    marginVertical: 12,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  searchInput: {
    flex: 1,
    color: '#e9edef',
    fontSize: 15,
  },
  separator: {
    height: 0.5,
    backgroundColor: '#222e35',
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
    backgroundColor: 'rgba(0, 168, 132, 0.1)',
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
    color: '#e9edef',
    fontSize: 15,
    fontWeight: '500',
    flex: 1,
  },
  itemDialCode: {
    color: '#00a884',
    fontSize: 15,
    fontWeight: '600',
  },
});

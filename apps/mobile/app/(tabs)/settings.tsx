import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  TextInput,
  Modal,
  ScrollView,
} from 'react-native';
import { useAuth, apiClient } from '../_layout';
import {
  ACCOUNT_DELETION_CONFIRM_PHRASE,
  MAX_FRIENDS_LIMIT,
} from '@messenger/shared';
import { AlertOctagon, Trash2 } from 'lucide-react-native';

export default function SettingsScreen() {
  const { user, logout } = useAuth();
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletionOtp, setDeletionOtp] = useState('');
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleRequestDeletion = async () => {
    try {
      const res = await apiClient.requestAccountDeletion();
      if (res.data?.devOtp) {
        setDevOtp(res.data.devOtp);
      }
      setShowDeleteModal(true);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to request deletion code');
    }
  };

  const handleExecuteDeletion = async () => {
    if (confirmPhrase !== ACCOUNT_DELETION_CONFIRM_PHRASE) {
      Alert.alert('Error', `You must exactly type "${ACCOUNT_DELETION_CONFIRM_PHRASE}"`);
      return;
    }

    setLoading(true);
    try {
      await apiClient.confirmAccountDeletion(deletionOtp.trim(), confirmPhrase);
      Alert.alert('Account Destroyed', 'Your account has been permanently and irreversibly deleted.');
      setShowDeleteModal(false);
      await logout();
    } catch (err: any) {
      Alert.alert('Deletion Failed', err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container}>
      {/* Profile Card */}
      <View style={styles.card}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{user?.profile?.displayName?.[0]?.toUpperCase() || 'U'}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{user?.profile?.displayName}</Text>
          <Text style={styles.username}>@{user?.profile?.username}</Text>
          <Text style={styles.phone}>{user?.phoneNumber}</Text>
        </View>
      </View>

      {/* Friends Limit */}
      <View style={styles.card}>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle}>CONTACTS LIMIT</Text>
          <Text style={styles.cardValue}>
            {user?.friendCount || 0} / {MAX_FRIENDS_LIMIT} Friends
          </Text>
        </View>
      </View>

      {/* Logout */}
      <TouchableOpacity style={styles.logoutBtn} onPress={logout}>
        <Text style={styles.logoutBtnText}>Log out</Text>
      </TouchableOpacity>

      {/* MASTER ACCOUNT DELETION BUTTON */}
      <View style={styles.dangerZone}>
        <Text style={styles.dangerTitle}>DELETE ACCOUNT</Text>
        <Text style={styles.dangerDesc}>
          Permanently erase all messages, friendships, sessions, media, and records. Data cannot be
          recovered.
        </Text>
        <TouchableOpacity style={styles.deleteBtn} onPress={handleRequestDeletion}>
          <Text style={styles.deleteBtnText}>Delete My Account</Text>
        </TouchableOpacity>
      </View>

      {/* Master Deletion Modal */}
      <Modal visible={showDeleteModal} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Confirm Account Deletion</Text>
            <Text style={styles.modalSubtitle}>
              Enter 6-digit code sent to {user?.phoneNumber} and exact confirmation phrase.
            </Text>

            {devOtp && (
              <View style={styles.devOtpBanner}>
                <Text style={styles.devOtpText}>Dev OTP: {devOtp}</Text>
              </View>
            )}

            <TextInput
              style={styles.modalInput}
              value={deletionOtp}
              onChangeText={setDeletionOtp}
              placeholder="6-Digit OTP"
              placeholderTextColor="#8696a0"
              keyboardType="number-pad"
            />

            <Text style={styles.phraseLabel}>Type: {ACCOUNT_DELETION_CONFIRM_PHRASE}</Text>
            <TextInput
              style={styles.modalInput}
              value={confirmPhrase}
              onChangeText={setConfirmPhrase}
              placeholder={ACCOUNT_DELETION_CONFIRM_PHRASE}
              placeholderTextColor="#8696a0"
            />

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setShowDeleteModal(false)}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmDeleteBtn}
                disabled={loading}
                onPress={handleExecuteDeletion}
              >
                <Text style={styles.confirmDeleteText}>
                  {loading ? 'Deleting...' : 'Confirm'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#111b21', padding: 16 },
  card: {
    backgroundColor: '#1f2c34',
    padding: 16,
    borderRadius: 14,
    borderWidth: 0.5,
    borderColor: '#222e35',
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#6b7c85',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#ffffff',
    fontSize: 22,
    fontWeight: 'bold',
  },
  name: { color: '#e9edef', fontSize: 17, fontWeight: '500' },
  username: { color: '#8696a0', fontSize: 13, marginTop: 1 },
  phone: { color: '#00a884', fontSize: 13, fontFamily: 'monospace', marginTop: 3 },
  cardTitle: { color: '#8696a0', fontSize: 11, fontWeight: 'bold', letterSpacing: 0.5 },
  cardValue: { color: '#e9edef', fontSize: 15, fontWeight: '500', marginTop: 4 },
  logoutBtn: {
    backgroundColor: '#1f2c34',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 24,
    borderWidth: 0.5,
    borderColor: '#222e35',
  },
  logoutBtnText: { color: '#ef4444', fontWeight: '600', fontSize: 15 },
  dangerZone: {
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
    borderColor: 'rgba(239, 68, 68, 0.25)',
    borderWidth: 0.5,
    padding: 16,
    borderRadius: 14,
    marginBottom: 40,
  },
  dangerTitle: { color: '#ef4444', fontSize: 11, fontWeight: 'bold', letterSpacing: 0.5 },
  dangerDesc: { color: '#8696a0', fontSize: 12, marginTop: 4, marginBottom: 14, lineHeight: 18 },
  deleteBtn: {
    backgroundColor: '#ef4444',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  deleteBtnText: { color: '#ffffff', fontWeight: 'bold', fontSize: 13 },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.85)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#1f2c34',
    padding: 20,
    borderRadius: 16,
    borderWidth: 0.5,
    borderColor: '#222e35',
  },
  modalTitle: { color: '#e9edef', fontSize: 17, fontWeight: '600', textAlign: 'center' },
  modalSubtitle: { color: '#8696a0', fontSize: 12, textAlign: 'center', marginVertical: 8 },
  devOtpBanner: {
    backgroundColor: 'rgba(0, 168, 132, 0.1)',
    padding: 8,
    borderRadius: 8,
    marginBottom: 10,
  },
  devOtpText: { color: '#00a884', fontSize: 12, textAlign: 'center', fontWeight: 'bold' },
  modalInput: {
    backgroundColor: '#111b21',
    borderWidth: 0.5,
    borderColor: '#222e35',
    borderRadius: 8,
    padding: 12,
    color: '#e9edef',
    marginBottom: 12,
  },
  phraseLabel: { color: '#ef4444', fontSize: 11, marginBottom: 4, fontWeight: 'bold' },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  cancelBtn: {
    flex: 1,
    backgroundColor: '#202c33',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  cancelBtnText: { color: '#8696a0', fontWeight: '600', fontSize: 13 },
  confirmDeleteBtn: {
    flex: 1,
    backgroundColor: '#ef4444',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  confirmDeleteText: { color: '#ffffff', fontWeight: 'bold', fontSize: 13 },
});

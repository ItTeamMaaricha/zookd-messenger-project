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
        <Text style={styles.name}>{user?.profile?.displayName}</Text>
        <Text style={styles.username}>@{user?.profile?.username}</Text>
        <Text style={styles.phone}>{user?.phoneNumber}</Text>
      </View>

      {/* Friends Limit */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>STRICT 100-FRIEND LIMIT</Text>
        <Text style={styles.cardValue}>
          {user?.friendCount || 0} / {MAX_FRIENDS_LIMIT} Friends
        </Text>
      </View>

      {/* Logout */}
      <TouchableOpacity style={styles.logoutBtn} onPress={logout}>
        <Text style={styles.logoutBtnText}>Log Out</Text>
      </TouchableOpacity>

      {/* MASTER ACCOUNT DELETION BUTTON */}
      <View style={styles.dangerZone}>
        <Text style={styles.dangerTitle}>PERMANENT ACCOUNT DELETION</Text>
        <Text style={styles.dangerDesc}>
          Permanently erase all messages, friendships, sessions, media, and records. Data cannot be
          recovered by anyone.
        </Text>
        <TouchableOpacity style={styles.deleteBtn} onPress={handleRequestDeletion}>
          <Text style={styles.deleteBtnText}>Permanently Delete My Account</Text>
        </TouchableOpacity>
      </View>

      {/* Master Deletion Modal */}
      <Modal visible={showDeleteModal} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Confirm Permanent Deletion</Text>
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
              placeholderTextColor="#64748b"
              keyboardType="number-pad"
            />

            <Text style={styles.phraseLabel}>Type: {ACCOUNT_DELETION_CONFIRM_PHRASE}</Text>
            <TextInput
              style={styles.modalInput}
              value={confirmPhrase}
              onChangeText={setConfirmPhrase}
              placeholder={ACCOUNT_DELETION_CONFIRM_PHRASE}
              placeholderTextColor="#64748b"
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
                  {loading ? 'Destroying...' : 'Confirm Destruction'}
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
  container: { flex: 1, backgroundColor: '#020617', padding: 16 },
  card: {
    backgroundColor: '#0f172a',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginBottom: 16,
  },
  name: { color: '#ffffff', fontSize: 18, fontWeight: 'bold' },
  username: { color: '#94a3b8', fontSize: 13, marginTop: 2 },
  phone: { color: '#22c55e', fontSize: 13, fontFamily: 'monospace', marginTop: 4 },
  cardTitle: { color: '#64748b', fontSize: 11, fontWeight: 'bold', letterSpacing: 1 },
  cardValue: { color: '#ffffff', fontSize: 15, fontWeight: '600', marginTop: 4 },
  logoutBtn: {
    backgroundColor: '#1e293b',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 24,
  },
  logoutBtnText: { color: '#ffffff', fontWeight: 'bold' },
  dangerZone: {
    backgroundColor: 'rgba(244, 63, 94, 0.08)',
    borderColor: 'rgba(244, 63, 94, 0.25)',
    borderWidth: 1,
    padding: 16,
    borderRadius: 16,
    marginBottom: 40,
  },
  dangerTitle: { color: '#f43f5e', fontSize: 12, fontWeight: 'bold', letterSpacing: 1 },
  dangerDesc: { color: '#cbd5e1', fontSize: 12, marginTop: 4, marginBottom: 16, lineHeight: 18 },
  deleteBtn: {
    backgroundColor: '#e11d48',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  deleteBtnText: { color: '#ffffff', fontWeight: 'bold', fontSize: 14 },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#0f172a',
    padding: 20,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#334155',
  },
  modalTitle: { color: '#ffffff', fontSize: 18, fontWeight: 'bold', textAlign: 'center' },
  modalSubtitle: { color: '#94a3b8', fontSize: 12, textAlign: 'center', marginVertical: 8 },
  devOtpBanner: {
    backgroundColor: 'rgba(34, 197, 94, 0.1)',
    padding: 8,
    borderRadius: 8,
    marginBottom: 10,
  },
  devOtpText: { color: '#4ade80', fontSize: 12, textAlign: 'center', fontWeight: 'bold' },
  modalInput: {
    backgroundColor: '#020617',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    padding: 12,
    color: '#ffffff',
    marginBottom: 12,
  },
  phraseLabel: { color: '#f43f5e', fontSize: 11, marginBottom: 4, fontWeight: 'bold' },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 8 },
  cancelBtn: {
    flex: 1,
    backgroundColor: '#1e293b',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  cancelBtnText: { color: '#ffffff', fontWeight: 'bold', fontSize: 13 },
  confirmDeleteBtn: {
    flex: 1,
    backgroundColor: '#e11d48',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  confirmDeleteText: { color: '#ffffff', fontWeight: 'bold', fontSize: 13 },
});


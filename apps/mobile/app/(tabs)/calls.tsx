import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ArrowDownLeft, ArrowUpRight, Phone, PhoneMissed, Users, Video } from 'lucide-react-native';
import { CallMode, CallRecord, CallStatus, CallType, ThemePalette } from '@messenger/shared';
import { useAuth } from '../../lib/app-context';
import { useMobileCall } from '../../lib/call-manager';
import { apiClient } from '../../lib/app-services';
import { useMobileTheme } from '../../lib/theme';
import { ContactListSkeleton } from '../../components/LoadingSkeleton';

function formatCallDate(value: string) {
  const date = new Date(value);
  return `${date.toLocaleDateString()} · ${date.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
}

function formatDuration(seconds?: number | null) {
  if (!seconds) return 'No answer';
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
}

export default function CallsScreen() {
  const { user } = useAuth();
  const { startOutgoingCall } = useMobileCall();
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCalls = useCallback(async () => {
    try {
      setError(null);
      const response = await apiClient.getCallHistory();
      if (!response.success || !response.data) {
        throw new Error(response.message || 'Unable to load call history');
      }
      setCalls(response.data);
    } catch (err: any) {
      setError(err?.message || 'Unable to load call history');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadCalls();
    }, [loadCalls])
  );

  const callBack = async (item: CallRecord, requestedType: CallType = CallType.AUDIO) => {
    const peer = item.callerId === user?.id ? item.recipient : item.caller;
    const peerId = item.callerId === user?.id ? item.recipientId : item.callerId;
    if (!peerId) return;
    try {
      await startOutgoingCall({
        recipientId: peerId,
        conversationId: item.conversationId || undefined,
        displayName: peer?.profile?.displayName || 'Friend',
        avatarUrl: peer?.profile?.avatarUrl || null,
        callType: requestedType,
      });
    } catch (err: any) {
      setError(err?.message || 'Unable to call this contact');
    }
  };

  const renderCall = ({ item }: { item: CallRecord }) => {
    const isOutgoing = item.callerId === user?.id;
    const peer = isOutgoing ? item.recipient : item.caller;
    const isVideoCall = item.callType === CallType.VIDEO;
    const peerName =
      item.mode === CallMode.SFU_GROUP
        ? `Group ${isVideoCall ? 'video' : 'audio'} call`
        : peer?.profile?.displayName || 'Unknown contact';
    const missed = item.status === CallStatus.MISSED || item.status === CallStatus.REJECTED;
    const Icon =
      item.mode === CallMode.SFU_GROUP
        ? Users
        : isVideoCall && !missed
          ? Video
          : missed
            ? PhoneMissed
            : isOutgoing
              ? ArrowUpRight
              : ArrowDownLeft;

    return (
      <View style={styles.row}>
        <View
          style={[
            styles.callIcon,
            { backgroundColor: missed ? '#ef444420' : palette.bgActive },
          ]}
        >
          <Icon color={missed ? '#ef4444' : palette.primaryColor.primary} size={19} />
        </View>
        <View style={styles.details}>
          <Text style={styles.name} numberOfLines={1}>
            {peerName} {isVideoCall ? '• Video' : ''}
          </Text>
          <Text style={styles.metadata} numberOfLines={1}>
            {isOutgoing ? 'Outgoing' : 'Incoming'} · {item.status.toLowerCase()} ·{' '}
            {formatCallDate(item.createdAt)}
          </Text>
          <Text style={styles.duration}>{formatDuration(item.durationSeconds)}</Text>
        </View>
        {item.mode !== CallMode.SFU_GROUP && (
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={`Video call ${peerName}`}
              onPress={() => void callBack(item, CallType.VIDEO)}
              style={styles.callBack}
            >
              <Video color={palette.primaryColor.primary} size={18} />
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={`Call ${peerName}`}
              onPress={() => void callBack(item, CallType.AUDIO)}
              style={styles.callBack}
            >
              <Phone color={palette.primaryColor.primary} size={18} />
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.heading}>
        <Text style={styles.title}>Recent calls</Text>
        <Text style={styles.subtitle}>Your voice call activity across devices</Text>
      </View>
      {error && <Text style={styles.error}>{error}</Text>}
      {loading ? (
        <View style={{ paddingHorizontal: 16 }}>
          <ContactListSkeleton palette={palette} label="Loading call history..." />
        </View>
      ) : (
        <FlatList
          data={calls}
          keyExtractor={(item) => item.id}
          renderItem={renderCall}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadCalls();
              }}
              tintColor={palette.primaryColor.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Phone color={palette.textSecondary} size={34} />
              <Text style={styles.emptyTitle}>No calls yet</Text>
              <Text style={styles.subtitle}>Calls you make or receive will appear here.</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: palette.bgPanel },
    heading: {
      paddingHorizontal: 18,
      paddingTop: 16,
      paddingBottom: 12,
      backgroundColor: palette.bgHeader,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
    },
    title: { color: palette.textPrimary, fontSize: 20, fontWeight: '700' },
    subtitle: { color: palette.textSecondary, fontSize: 12, marginTop: 4 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingVertical: 13,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
      gap: 12,
    },
    callIcon: {
      width: 42,
      height: 42,
      borderRadius: 21,
      alignItems: 'center',
      justifyContent: 'center',
    },
    details: { flex: 1, minWidth: 0 },
    name: { color: palette.textPrimary, fontSize: 14, fontWeight: '600' },
    metadata: { color: palette.textSecondary, fontSize: 11, marginTop: 3 },
    duration: { color: palette.textSecondary, fontSize: 11, marginTop: 2 },
    callBack: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: palette.bgHeader,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: palette.border,
    },
    error: { color: '#ef4444', fontSize: 12, paddingHorizontal: 16, paddingTop: 10 },
    loading: { marginTop: 32 },
    empty: { alignItems: 'center', paddingHorizontal: 28, paddingTop: 72, gap: 8 },
    emptyTitle: { color: palette.textPrimary, fontSize: 16, fontWeight: '600' },
  });

import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { Lock, Clock, ShieldAlert, Sparkles, RefreshCw, LogOut } from 'lucide-react-native';
import type { MessengerApiClient } from '@messenger/api-client';
import type { User } from '@messenger/shared';
import { useMobileTheme } from '../lib/theme';

interface SubscriptionGateProps {
  user: User;
  apiClient: MessengerApiClient;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

export function SubscriptionGate({ user, apiClient, refreshUser, logout }: SubscriptionGateProps) {
  const { palette } = useMobileTheme();
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!user) return null;

  const status = user.subscriptionStatus || 'NONE';
  const isRequested = status === 'REQUESTED';
  const isDisabled = status === 'DISABLED';
  const isExpired = status === 'EXPIRED';

  const handleRequest = async () => {
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiClient.requestSubscription();
      setFeedback(
        res.message ||
          `Request sent! Our team will contact you for the subscription process over your number (${user.phoneNumber}).`
      );
      await refreshUser();
    } catch (err: any) {
      setError(err.message || 'Failed to send subscription request');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      await refreshUser();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: palette.bgPanel }]}>
      <View style={[styles.card, { backgroundColor: palette.bgHeader, borderColor: palette.border }]}>
        <View style={[styles.badge, { backgroundColor: palette.bgInput, borderColor: palette.border }]}>
          <Lock size={14} color={palette.primaryColor.primary} />
          <Text style={[styles.badgeText, { color: palette.textSecondary }]}>Zookd Subscription Required</Text>
        </View>

        <Text style={[styles.title, { color: palette.textPrimary }]}>
          {isRequested
            ? 'Subscription Request Sent'
            : isDisabled
            ? 'Subscription Disabled'
            : isExpired
            ? 'Subscription Expired'
            : 'Activate Messenger Access'}
        </Text>

        <Text style={[styles.desc, { color: palette.textSecondary }]}>
          {isRequested
            ? `Request sent! Our team will contact you for the subscription process over your registered number (${user.phoneNumber}).`
            : isDisabled
            ? `Your subscription has been disabled by an administrator.${
                user.subscriptionDisabledReason ? `\nReason: ${user.subscriptionDisabledReason}` : ''
              }`
            : isExpired
            ? 'Your subscription has expired. Request renewal below to restore access to your chats and calls.'
            : 'To open Zookd Messenger, view conversations, and start encrypted chats or voice calls, request a subscription below.'}
        </Text>

        {isRequested && (
          <View style={styles.infoBox}>
            <Clock size={16} color="#34d399" />
            <Text style={styles.infoText}>
              Once our team verifies your payment and activates your plan, your messenger will unlock automatically.
            </Text>
          </View>
        )}

        {isDisabled && (
          <View style={styles.warnBox}>
            <ShieldAlert size={16} color="#fb7185" />
            <Text style={styles.warnText}>
              Messages and chats are locked while your subscription is disabled.
            </Text>
          </View>
        )}

        {feedback && <Text style={styles.successText}>{feedback}</Text>}
        {error && <Text style={styles.errorText}>{error}</Text>}

        {!isRequested && (
          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: palette.primaryColor.primary }]}
            onPress={handleRequest}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#0f172a" size="small" />
            ) : (
              <>
                <Sparkles size={16} color="#0f172a" />
                <Text style={styles.primaryBtnText}>
                  {isExpired || isDisabled ? 'Request Reactivation' : 'Request Subscription'}
                </Text>
              </>
            )}
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.secondaryBtn, { backgroundColor: palette.bgInput, borderColor: palette.border }]}
          onPress={handleRefresh}
          disabled={refreshing}
        >
          <RefreshCw size={15} color={palette.textPrimary} />
          <Text style={[styles.secondaryBtnText, { color: palette.textPrimary }]}>
            {refreshing ? 'Checking Status...' : 'Check Subscription Status'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.logoutBtn} onPress={logout}>
          <LogOut size={14} color="#fb7185" />
          <Text style={styles.logoutText}>Sign Out ({user.phoneNumber})</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 1000,
    elevation: 20,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: { width: '100%', maxWidth: 420, borderRadius: 20, borderWidth: 1, padding: 24, gap: 14 },
  badge: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeText: { fontSize: 12, fontWeight: '600' },
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  desc: { fontSize: 14, lineHeight: 20, textAlign: 'center' },
  infoBox: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderColor: 'rgba(16,185,129,0.35)',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    alignItems: 'flex-start',
  },
  infoText: { flex: 1, fontSize: 12, color: '#a7f3d0', lineHeight: 17 },
  warnBox: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: 'rgba(244,63,94,0.12)',
    borderColor: 'rgba(244,63,94,0.35)',
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    alignItems: 'flex-start',
  },
  warnText: { flex: 1, fontSize: 12, color: '#fecdd3', lineHeight: 17 },
  successText: { fontSize: 12, color: '#34d399', textAlign: 'center' },
  errorText: { fontSize: 12, color: '#fb7185', textAlign: 'center' },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
  },
  primaryBtnText: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  secondaryBtnText: { fontSize: 13, fontWeight: '600' },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  logoutText: { fontSize: 12, color: '#fb7185', fontWeight: '600' },
});

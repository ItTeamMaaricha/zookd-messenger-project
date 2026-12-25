import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Phone, PhoneOff, Video, Users } from 'lucide-react-native';
import { useMobileCall } from '../lib/call-manager';
import { useMobileTheme } from '../lib/theme';
import { RESOLVED_API_URL } from '../lib/app-services';

function resolveAvatar(avatarUrl?: string | null): string | null {
  if (!avatarUrl) return null;
  if (/^https?:\/\//i.test(avatarUrl) || avatarUrl.startsWith('data:')) return avatarUrl;
  const base = RESOLVED_API_URL.replace(/\/api\/v1\/?$/, '');
  return `${base}${avatarUrl.startsWith('/') ? '' : '/'}${avatarUrl}`;
}

export const IncomingCallBanner: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { palette } = useMobileTheme();
  const { incomingCall, acceptIncomingCall, rejectIncomingCall } = useMobileCall();

  if (!incomingCall) return null;

  const isVideo = incomingCall.callType === 'VIDEO';
  const avatarUri = resolveAvatar(incomingCall.callerAvatarUrl);
  const subtitle = incomingCall.isGroupInvite
    ? isVideo
      ? 'Incoming group video call'
      : 'Incoming group voice call'
    : isVideo
      ? 'Incoming encrypted video call'
      : 'Incoming encrypted voice call';

  const cardBg = palette.isDark ? '#1f2c33' : '#ffffff';
  const titleColor = palette.isDark ? '#e9edef' : '#111b21';
  const subColor = palette.isDark ? '#8696a0' : '#54656f';

  return (
    <View
      style={[
        styles.wrapper,
        {
          top: Math.max(insets.top + 8, 42),
        },
      ]}
    >
      <View
        style={[
          styles.card,
          {
            backgroundColor: cardBg,
            borderColor: palette.isDark ? 'rgba(0,168,132,0.45)' : 'rgba(17,27,33,0.12)',
          },
        ]}
      >
        <View style={styles.headerRow}>
          <View style={styles.avatarWrap}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
            ) : (
              <View style={styles.avatarCircle}>
                {incomingCall.isGroupInvite ? (
                  <Users color="#ffffff" size={20} />
                ) : (
                  <Text style={styles.avatarInitial}>
                    {incomingCall.callerName?.[0]?.toUpperCase() || 'Z'}
                  </Text>
                )}
              </View>
            )}
            <View style={styles.badge}>
              {isVideo ? <Video color="#ffffff" size={10} /> : <Phone color="#ffffff" size={10} />}
            </View>
          </View>

          <View style={styles.meta}>
            <Text style={[styles.name, { color: titleColor }]} numberOfLines={1}>
              {incomingCall.callerName} <Text style={[styles.brandTag, { color: subColor }]}>• Zookd Messenger</Text>
            </Text>
            <Text style={[styles.subtitle, { color: '#00a884' }]} numberOfLines={1}>
              {subtitle}
            </Text>
          </View>
        </View>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            activeOpacity={0.85}
            style={[styles.pillBtn, styles.declineBtn]}
            onPress={() => void rejectIncomingCall()}
            accessibilityRole="button"
            accessibilityLabel="Decline call"
          >
            <PhoneOff color="#ffffff" size={15} />
            <Text style={styles.pillText}>Decline</Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.85}
            style={[styles.pillBtn, styles.answerBtn]}
            onPress={() => void acceptIncomingCall()}
            accessibilityRole="button"
            accessibilityLabel="Answer call"
          >
            {isVideo ? <Video color="#ffffff" size={16} /> : <Phone color="#ffffff" size={15} />}
            <Text style={styles.pillText}>Answer</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 999,
  },
  card: {
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarWrap: {
    width: 44,
    height: 44,
    position: 'relative',
  },
  avatarImg: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#0d4f40',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarInitial: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '700',
  },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#00a884',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  meta: {
    flex: 1,
  },
  name: {
    fontSize: 15,
    fontWeight: '700',
  },
  brandTag: {
    fontSize: 12,
    fontWeight: '400',
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 2,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  pillBtn: {
    flex: 1,
    height: 40,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  declineBtn: {
    backgroundColor: '#d93025',
  },
  answerBtn: {
    backgroundColor: '#00a884',
  },
  pillText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
});

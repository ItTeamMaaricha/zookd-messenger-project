import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Bell,
  Download,
  MessageSquare,
  PhoneMissed,
  UserPlus,
  Users,
  ShieldAlert,
  X,
} from 'lucide-react-native';
import { NotificationCategory, NotificationType } from '@messenger/shared';
import { useMobileNotifications } from '../lib/notification-context';
import { useMobileTheme } from '../lib/theme';
import { RESOLVED_API_URL } from '../lib/app-services';

function resolveAvatar(avatarUrl?: string | null): string | null {
  if (!avatarUrl) return null;
  if (/^https?:\/\//i.test(avatarUrl) || avatarUrl.startsWith('data:')) return avatarUrl;
  const base = RESOLVED_API_URL.replace(/\/api\/v1\/?$/, '');
  return `${base}${avatarUrl.startsWith('/') ? '' : '/'}${avatarUrl}`;
}

export const InAppNotificationBanner: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { palette } = useMobileTheme();
  const { bannerNotification, dismissBanner, openNotification } = useMobileNotifications();

  if (!bannerNotification) return null;

  const avatarUri = resolveAvatar(bannerNotification.sender?.profile?.avatarUrl);
  const initial =
    bannerNotification.sender?.profile?.displayName?.[0]?.toUpperCase() ||
    bannerNotification.title?.[0]?.toUpperCase() ||
    'Z';
  const cardBg = palette.isDark ? '#1f2c33' : '#ffffff';
  const titleColor = palette.isDark ? '#e9edef' : '#111b21';
  const bodyColor = palette.isDark ? '#aebac1' : '#54656f';

  const getBadgeBg = () => {
    if (bannerNotification.type === NotificationType.APP_UPDATE) return '#00a884';
    if (bannerNotification.category === NotificationCategory.MISSED_CALLS) return '#ef4444';
    if (bannerNotification.category === NotificationCategory.SECURITY) return '#e11d48';
    return '#00a884';
  };

  const renderBadgeIcon = () => {
    if (bannerNotification.type === NotificationType.APP_UPDATE) {
      return <Download color="#ffffff" size={10} />;
    }
    switch (bannerNotification.category) {
      case NotificationCategory.MESSAGES:
        return <MessageSquare color="#ffffff" size={10} />;
      case NotificationCategory.GROUPS:
        return <Users color="#ffffff" size={10} />;
      case NotificationCategory.FRIENDS:
        return <UserPlus color="#ffffff" size={10} />;
      case NotificationCategory.MISSED_CALLS:
      case NotificationCategory.CALLS:
        return <PhoneMissed color="#ffffff" size={10} />;
      case NotificationCategory.SECURITY:
        return <ShieldAlert color="#ffffff" size={10} />;
      default:
        return <Bell color="#ffffff" size={10} />;
    }
  };

  return (
    <TouchableOpacity
      activeOpacity={0.94}
      onPress={() => void openNotification(bannerNotification)}
      style={[
        styles.container,
        {
          top: Math.max(insets.top + 8, 44),
          backgroundColor: cardBg,
          borderColor: palette.isDark ? 'rgba(255,255,255,0.12)' : 'rgba(17,27,33,0.12)',
        },
      ]}
    >
      <View style={styles.avatarWrap}>
        {avatarUri ? (
          <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
        ) : (
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarText}>{initial}</Text>
          </View>
        )}
        <View style={[styles.badge, { backgroundColor: getBadgeBg() }]}>{renderBadgeIcon()}</View>
      </View>

      <View style={styles.content}>
        <Text style={[styles.title, { color: titleColor }]} numberOfLines={1}>
          {bannerNotification.title}{' '}
          <Text style={[styles.brandTag, { color: bodyColor }]}>• Zookd Messenger</Text>
        </Text>
        <Text style={[styles.body, { color: bodyColor }]} numberOfLines={2}>
          {bannerNotification.body}
        </Text>
      </View>

      <TouchableOpacity
        onPress={(e) => {
          e.stopPropagation();
          dismissBanner();
        }}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        style={styles.closeBtn}
      >
        <X color={bodyColor} size={16} />
      </TouchableOpacity>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 12,
    right: 12,
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    zIndex: 995,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 10,
  },
  avatarWrap: {
    width: 42,
    height: 42,
    position: 'relative',
  },
  avatarImg: {
    width: 42,
    height: 42,
    borderRadius: 21,
  },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#0d4f40',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: '#ffffff',
    fontSize: 17,
    fontWeight: '700',
  },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#ffffff',
  },
  content: {
    flex: 1,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
  },
  brandTag: {
    fontSize: 11,
    fontWeight: '400',
  },
  body: {
    fontSize: 13,
    marginTop: 2,
    lineHeight: 17,
  },
  closeBtn: {
    padding: 4,
  },
});

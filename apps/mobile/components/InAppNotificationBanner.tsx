import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Bell,
  MessageSquare,
  PhoneMissed,
  UserPlus,
  Users,
  ShieldAlert,
  X,
} from 'lucide-react-native';
import { NotificationCategory } from '@messenger/shared';
import { useMobileNotifications } from '../lib/notification-context';
import { useMobileTheme } from '../lib/theme';

export const InAppNotificationBanner: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { palette } = useMobileTheme();
  const { bannerNotification, dismissBanner, openNotification } = useMobileNotifications();

  if (!bannerNotification) return null;

  const renderIcon = () => {
    const color = palette.primaryColor.primary;
    switch (bannerNotification.category) {
      case NotificationCategory.MESSAGES:
        return <MessageSquare color={color} size={18} />;
      case NotificationCategory.GROUPS:
        return <Users color={color} size={18} />;
      case NotificationCategory.FRIENDS:
        return <UserPlus color={color} size={18} />;
      case NotificationCategory.MISSED_CALLS:
      case NotificationCategory.CALLS:
        return <PhoneMissed color="#f59e0b" size={18} />;
      case NotificationCategory.SECURITY:
        return <ShieldAlert color="#f43f5e" size={18} />;
      default:
        return <Bell color={color} size={18} />;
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
          backgroundColor: palette.bgHeader,
          borderColor: palette.border,
        },
      ]}
    >
      <View style={[styles.iconBox, { backgroundColor: palette.bgActive }]}>
        {renderIcon()}
      </View>
      <View style={styles.content}>
        <Text style={[styles.title, { color: palette.textPrimary }]} numberOfLines={1}>
          {bannerNotification.title}
        </Text>
        <Text style={[styles.body, { color: palette.textSecondary }]} numberOfLines={2}>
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
        <X color={palette.textSecondary} size={16} />
      </TouchableOpacity>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 14,
    right: 14,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    zIndex: 995,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
    elevation: 8,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    flex: 1,
  },
  title: {
    fontSize: 13,
    fontWeight: '600',
  },
  body: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    padding: 4,
  },
});

import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Image,
} from 'react-native';
import { showAlert } from '../lib/alert';
import { Stack } from 'expo-router';
import {
  Bell,
  CheckCheck,
  Trash2,
  MessageSquare,
  Phone,
  PhoneMissed,
  UserPlus,
  Users,
  ShieldAlert,
  Megaphone,
  Download,
} from 'lucide-react-native';
import {
  NotificationCategory,
  NotificationRecord,
  NotificationType,
  ThemePalette,
} from '@messenger/shared';
import { useMobileNotifications } from '../lib/notification-context';
import { useMobileTheme } from '../lib/theme';
import { RESOLVED_API_URL } from '../lib/app-services';
import { ContactListSkeleton } from '../components/LoadingSkeleton';

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(iso).toLocaleDateString();
}

function resolveAvatar(avatarUrl?: string | null): string | null {
  if (!avatarUrl) return null;
  if (/^https?:\/\//i.test(avatarUrl) || avatarUrl.startsWith('data:')) return avatarUrl;
  const base = RESOLVED_API_URL.replace(/\/api\/v1\/?$/, '');
  return `${base}${avatarUrl.startsWith('/') ? '' : '/'}${avatarUrl}`;
}

export default function NotificationsScreen() {
  const { palette } = useMobileTheme();
  const styles = useMemo(() => createStyles(palette), [palette]);
  const {
    notifications,
    unreadCount,
    loading,
    nextCursor,
    refreshNotifications,
    loadMoreNotifications,
    markAllRead,
    deleteNotification,
    clearAllNotifications,
    openNotification,
  } = useMobileNotifications();

  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const visibleItems = useMemo(
    () => (filter === 'unread' ? notifications.filter((n) => !n.isRead) : notifications),
    [notifications, filter]
  );

  const renderCategoryIcon = (category: string, type?: string) => {
    if (type === NotificationType.APP_UPDATE) {
      return <Download color="#10b981" size={15} />;
    }
    const color = palette.primaryColor.primary;
    switch (category) {
      case NotificationCategory.MESSAGES:
        return <MessageSquare color={color} size={15} />;
      case NotificationCategory.GROUPS:
        return <Users color={color} size={15} />;
      case NotificationCategory.FRIENDS:
        return <UserPlus color={color} size={15} />;
      case NotificationCategory.CALLS:
        return <Phone color={color} size={15} />;
      case NotificationCategory.MISSED_CALLS:
        return <PhoneMissed color="#f59e0b" size={15} />;
      case NotificationCategory.SECURITY:
        return <ShieldAlert color="#f43f5e" size={15} />;
      case NotificationCategory.SYSTEM:
        return <Megaphone color={color} size={15} />;
      default:
        return <Bell color={color} size={15} />;
    }
  };

  const confirmClearAll = () => {
    showAlert('Clear Notifications', 'Remove all notification history from your account?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Clear All', style: 'destructive', onPress: () => void clearAllNotifications() },
    ]);
  };

  const renderItem = ({ item }: { item: NotificationRecord }) => {
    const avatarUri = resolveAvatar(item.sender?.profile?.avatarUrl);
    const initial =
      item.sender?.profile?.displayName?.[0]?.toUpperCase() || item.title?.[0]?.toUpperCase() || 'Z';

    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() => void openNotification(item)}
        style={[
          styles.row,
          !item.isRead && { backgroundColor: palette.bgActive },
        ]}
      >
        <View style={styles.avatarWrap}>
          {avatarUri ? (
            <Image source={{ uri: avatarUri }} style={styles.avatarImg} />
          ) : (
            <View style={[styles.avatarFallback, { backgroundColor: palette.primaryColor.primary }]}>
              <Text style={styles.avatarText}>{initial}</Text>
            </View>
          )}
          <View style={[styles.catBadge, { backgroundColor: palette.bgHeader }]}>
            {renderCategoryIcon(item.category, item.type)}
          </View>
        </View>

        <View style={styles.rowBody}>
          <View style={styles.rowTop}>
            <Text style={[styles.title, !item.isRead && styles.titleUnread]} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={styles.time}>{formatRelativeTime(item.createdAt)}</Text>
          </View>
          <Text style={styles.bodyText} numberOfLines={2}>
            {item.body}
          </Text>
        </View>

        <View style={styles.rowActions}>
          {!item.isRead && <View style={styles.unreadDot} />}
          <TouchableOpacity
            onPress={() => void deleteNotification(item.id)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Trash2 color={palette.textSecondary} size={16} />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <Stack.Screen
        options={{
          title: unreadCount > 0 ? `Notifications (${unreadCount})` : 'Notifications',
          headerShown: true,
        }}
      />

      <View style={styles.toolbar}>
        <View style={styles.filterGroup}>
          <TouchableOpacity
            onPress={() => setFilter('all')}
            style={[styles.filterChip, filter === 'all' && styles.filterChipActive]}
          >
            <Text style={[styles.filterText, filter === 'all' && styles.filterTextActive]}>
              All
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setFilter('unread')}
            style={[styles.filterChip, filter === 'unread' && styles.filterChipActive]}
          >
            <Text style={[styles.filterText, filter === 'unread' && styles.filterTextActive]}>
              Unread ({unreadCount})
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.toolbarActions}>
          {unreadCount > 0 && (
            <TouchableOpacity onPress={() => void markAllRead()} style={styles.toolBtn}>
              <CheckCheck color={palette.primaryColor.primary} size={17} />
              <Text style={[styles.toolBtnText, { color: palette.primaryColor.primary }]}>Read all</Text>
            </TouchableOpacity>
          )}
          {notifications.length > 0 && (
            <TouchableOpacity onPress={confirmClearAll} style={styles.toolBtn}>
              <Trash2 color="#ef4444" size={16} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <FlatList
        data={visibleItems}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void refreshNotifications({ unreadOnly: filter === 'unread' })}
            tintColor={palette.primaryColor.primary}
          />
        }
        onEndReached={() => {
          if (nextCursor) {
            void loadMoreNotifications({ unreadOnly: filter === 'unread' });
          }
        }}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={
          loading && visibleItems.length === 0 ? (
            <View style={{ paddingHorizontal: 14 }}>
              <ContactListSkeleton palette={palette} label="Loading notifications..." />
            </View>
          ) : (
          <View style={styles.emptyWrap}>
            <Bell color={palette.textSecondary} size={40} />
            <Text style={styles.emptyTitle}>
              {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            </Text>
            <Text style={styles.emptySub}>
              Calls, messages, friend requests, and account security alerts will appear here.
            </Text>
          </View>
          )
        }
      />
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: palette.bgPanel,
    },
    toolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 14,
      paddingVertical: 10,
      backgroundColor: palette.bgHeader,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    filterGroup: {
      flexDirection: 'row',
      gap: 8,
    },
    filterChip: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: palette.bgPanel,
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    filterChipActive: {
      backgroundColor: palette.primaryColor.primary,
      borderColor: palette.primaryColor.primary,
    },
    filterText: {
      fontSize: 12,
      fontWeight: '600',
      color: palette.textSecondary,
    },
    filterTextActive: {
      color: '#ffffff',
    },
    toolbarActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
    },
    toolBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingVertical: 4,
      paddingHorizontal: 6,
    },
    toolBtnText: {
      fontSize: 12,
      fontWeight: '600',
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderBottomWidth: 0.5,
      borderBottomColor: palette.border,
    },
    avatarWrap: {
      position: 'relative',
      width: 46,
      height: 46,
    },
    avatarImg: {
      width: 46,
      height: 46,
      borderRadius: 23,
    },
    avatarFallback: {
      width: 46,
      height: 46,
      borderRadius: 23,
      justifyContent: 'center',
      alignItems: 'center',
    },
    avatarText: {
      color: '#ffffff',
      fontSize: 18,
      fontWeight: '700',
    },
    catBadge: {
      position: 'absolute',
      right: -2,
      bottom: -2,
      width: 22,
      height: 22,
      borderRadius: 11,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: palette.border,
    },
    rowBody: {
      flex: 1,
    },
    rowTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 8,
    },
    title: {
      fontSize: 14,
      fontWeight: '500',
      color: palette.textPrimary,
      flex: 1,
    },
    titleUnread: {
      fontWeight: '700',
    },
    time: {
      fontSize: 11,
      color: palette.textSecondary,
    },
    bodyText: {
      fontSize: 12.5,
      color: palette.textSecondary,
      marginTop: 2,
      lineHeight: 17,
    },
    rowActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    unreadDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: palette.primaryColor.primary,
    },
    emptyWrap: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 32,
      paddingTop: 80,
      gap: 8,
    },
    emptyTitle: {
      color: palette.textPrimary,
      fontSize: 16,
      fontWeight: '600',
      marginTop: 8,
    },
    emptySub: {
      color: palette.textSecondary,
      fontSize: 13,
      textAlign: 'center',
      lineHeight: 19,
    },
  });

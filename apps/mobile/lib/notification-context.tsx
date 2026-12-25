import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, NativeModules, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import {
  NotificationCategory,
  NotificationPreferenceItem,
  NotificationRecord,
  NotificationType,
  SOCKET_EVENTS,
  User,
} from '@messenger/shared';
import { apiClient, socketManager } from './app-services';
import {
  NotificationNavigationService,
  NotificationPermissionService,
  OsPermissionState,
  PushNotificationService,
} from './notifications';
import { useMobileCall } from './call-manager';

interface NotificationContextValue {
  notifications: NotificationRecord[];
  unreadCount: number;
  loading: boolean;
  nextCursor: string | null;
  preferences: NotificationPreferenceItem[];
  osPermission: OsPermissionState;
  bannerNotification: NotificationRecord | null;
  refreshNotifications: (opts?: { unreadOnly?: boolean; category?: string }) => Promise<void>;
  loadMoreNotifications: (opts?: { unreadOnly?: boolean; category?: string }) => Promise<void>;
  refreshPreferences: () => Promise<void>;
  updatePreferences: (
    updates: Array<Partial<NotificationPreferenceItem> & { category: string }>
  ) => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  clearAllNotifications: () => Promise<void>;
  dismissBanner: () => void;
  requestOsPermission: () => Promise<OsPermissionState>;
  openOsSettings: () => void;
  openNotification: (item: NotificationRecord) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

export const MobileNotificationProvider: React.FC<{
  user: User | null;
  children: React.ReactNode;
}> = ({ user, children }) => {
  const router = useRouter();
  const { setIncomingFromExternal } = useMobileCall();
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<NotificationPreferenceItem[]>([]);
  const [osPermission, setOsPermission] = useState<OsPermissionState>('undetermined');
  const [bannerNotification, setBannerNotification] = useState<NotificationRecord | null>(null);

  const bannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const routerRef = useRef(router);
  routerRef.current = router;

  const syncOsPermission = useCallback(async () => {
    const status = await NotificationPermissionService.getPermissionStatus();
    setOsPermission(status);
    return status;
  }, []);

  const refreshNotifications = useCallback(
    async (opts?: { unreadOnly?: boolean; category?: string }) => {
      if (!user) return;
      setLoading(true);
      try {
        const res = await apiClient.getNotifications({ limit: 30, ...opts });
        if (res.success && res.data) {
          setNotifications(res.data.items);
          setUnreadCount(res.data.unreadCount);
          setNextCursor(res.data.nextCursor ?? null);
        }
      } catch {
      } finally {
        setLoading(false);
      }
    },
    [user]
  );

  const loadMoreNotifications = useCallback(
    async (opts?: { unreadOnly?: boolean; category?: string }) => {
      if (!user || !nextCursor || loading) return;
      try {
        const res = await apiClient.getNotifications({
          cursor: nextCursor,
          limit: 30,
          ...opts,
        });
        if (res.success && res.data) {
          setNotifications((prev) => {
            const seen = new Set(prev.map((n) => n.id));
            return [...prev, ...res.data!.items.filter((n) => !seen.has(n.id))];
          });
          setUnreadCount(res.data.unreadCount);
          setNextCursor(res.data.nextCursor ?? null);
        }
      } catch {}
    },
    [user, nextCursor, loading]
  );

  const refreshPreferences = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiClient.getNotificationPreferences();
      if (res.success && res.data) {
        setPreferences(res.data);
      }
    } catch {}
  }, [user]);

  const updatePreferences = useCallback(
    async (updates: Array<Partial<NotificationPreferenceItem> & { category: string }>) => {
      const res = await apiClient.updateNotificationPreferences(updates);
      if (res.success && res.data) {
        setPreferences(res.data);
      } else {
        throw new Error(res.message || 'Failed to update notification preferences');
      }
    },
    []
  );

  const showInAppBanner = useCallback((item: NotificationRecord) => {
    if (
      item.type === NotificationType.CALL_INCOMING ||
      item.type === NotificationType.CALL_GROUP_INVITE
    ) {
      // Dedicated incoming-call banner handles active call ringing UI
      return;
    }
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    setBannerNotification(item);
    bannerTimerRef.current = setTimeout(() => {
      setBannerNotification(null);
    }, 4500);
  }, []);

  const dismissBanner = useCallback(() => {
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    setBannerNotification(null);
  }, []);

  const markRead = useCallback(async (id: string) => {
    setNotifications((prev) =>
      prev.map((n) =>
        n.id === id ? { ...n, isRead: true, readAt: n.readAt || new Date().toISOString() } : n
      )
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    await apiClient.markNotificationRead(id).catch(() => {});
  }, []);

  const markAllRead = useCallback(async () => {
    setNotifications((prev) =>
      prev.map((n) => ({ ...n, isRead: true, readAt: n.readAt || new Date().toISOString() }))
    );
    setUnreadCount(0);
    await apiClient.markAllNotificationsRead().catch(() => {});
  }, []);

  const deleteNotification = useCallback(async (id: string) => {
    setNotifications((prev) => {
      const target = prev.find((n) => n.id === id);
      if (target && !target.isRead) {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
      return prev.filter((n) => n.id !== id);
    });
    await apiClient.deleteNotification(id).catch(() => {});
  }, []);

  const clearAllNotifications = useCallback(async () => {
    setNotifications([]);
    setUnreadCount(0);
    setNextCursor(null);
    await apiClient.clearNotifications().catch(() => {});
  }, []);

  const requestOsPermission = useCallback(async () => {
    const status = await NotificationPermissionService.requestPermissions();
    setOsPermission(status);
    if (status === 'granted' && user) {
      await PushNotificationService.registerDevicePushToken();
    }
    return status;
  }, [user]);

  const openOsSettings = useCallback(() => {
    NotificationPermissionService.openSystemSettings();
  }, []);

  const openNotification = useCallback(
    async (item: NotificationRecord) => {
      dismissBanner();
      if (!item.isRead) {
        void markRead(item.id);
      }
      await NotificationNavigationService.handleResponse(
        {
          ...(item.data || {}),
          notificationId: item.id,
          type: item.type,
          referenceId: item.referenceId,
        },
        undefined,
        routerRef.current
      );
    },
    [dismissBanner, markRead]
  );

  // Initial setup + token registration + AppState permission sync
  useEffect(() => {
    void syncOsPermission();
    void PushNotificationService.configureChannelsAndCategories();

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void syncOsPermission();
        if (user) {
          void refreshNotifications();
        }
      }
    });
    return () => sub.remove();
  }, [syncOsPermission, user, refreshNotifications]);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      setPreferences([]);
      setBannerNotification(null);
      return;
    }

    void refreshNotifications();
    void refreshPreferences();
    void (async () => {
      const status = await NotificationPermissionService.getPermissionStatus();
      setOsPermission(status);
      if (status === 'granted') {
        await PushNotificationService.registerDevicePushToken();
      } else if (status === 'undetermined') {
        const requested = await NotificationPermissionService.requestPermissions();
        setOsPermission(requested);
        if (requested === 'granted') {
          await PushNotificationService.registerDevicePushToken();
        }
      }
    })();

    const unNew = socketManager.on(SOCKET_EVENTS.NOTIFICATION_NEW, (item: NotificationRecord) => {
      setNotifications((prev) => {
        if (prev.some((p) => p.id === item.id)) return prev;
        return [item, ...prev];
      });
      if (!item.isRead) {
        setUnreadCount((c) => c + 1);
      }
      if (AppState.currentState === 'active') {
        showInAppBanner(item);
      }
      if (
        Platform.OS === 'android' &&
        NativeModules?.CallAudioBridge?.showAppNotification &&
        item.type !== NotificationType.CALL_INCOMING &&
        item.type !== NotificationType.CALL_GROUP_INVITE
      ) {
        void NativeModules.CallAudioBridge.showAppNotification(
          item.id,
          item.type,
          item.category,
          item.title,
          item.body,
          item.sender?.profile?.displayName || item.title,
          item.sender?.profile?.avatarUrl || '',
          String(item.data?.conversationId || '')
        ).catch(() => {});
      }
      apiClient.ackNotificationDelivery(item.id, 'DELIVERED').catch(() => {});
    });

    const unRead = socketManager.on(
      SOCKET_EVENTS.NOTIFICATION_READ,
      ({ id, readAll }: { id?: string; readAll?: boolean }) => {
        if (readAll) {
          setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
          setUnreadCount(0);
        } else if (id) {
          setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
        }
      }
    );

    const unDeleted = socketManager.on(
      SOCKET_EVENTS.NOTIFICATION_DELETED,
      ({ id, clearAll }: { id?: string; clearAll?: boolean }) => {
        if (clearAll) {
          setNotifications([]);
          setUnreadCount(0);
        } else if (id) {
          setNotifications((prev) => prev.filter((n) => n.id !== id));
        }
      }
    );

    const unPrefs = socketManager.on(
      SOCKET_EVENTS.NOTIFICATION_PREFERENCES_UPDATED,
      ({ preferences: nextPrefs }: { preferences: NotificationPreferenceItem[] }) => {
        if (Array.isArray(nextPrefs)) setPreferences(nextPrefs);
      }
    );

    return () => {
      unNew();
      unRead();
      unDeleted();
      unPrefs();
    };
  }, [user?.id, refreshNotifications, refreshPreferences, showInAppBanner]);

  // Background / locked / killed push notification listeners (mobile native)
  useEffect(() => {
    if (!user || Platform.OS === 'web') return;

    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      const data = (notification.request.content.data || {}) as Record<string, any>;
      if (data?.type === 'CALL_DISMISS') {
        Notifications.dismissNotificationAsync(notification.request.identifier).catch(() => {});
      }
    });

    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = (response.notification.request.content.data || {}) as Record<string, any>;
      void NotificationNavigationService.handleResponse(
        data,
        response.actionIdentifier,
        routerRef.current,
        {
          responseKey: response.notification.request.identifier,
          notificationIdentifier: response.notification.request.identifier,
          onRejectIncomingCall: () => setIncomingFromExternal(null),
        }
      );
    });

    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) {
          const data = (response.notification.request.content.data || {}) as Record<string, any>;
          void NotificationNavigationService.handleResponse(
            data,
            response.actionIdentifier,
            routerRef.current,
            {
              responseKey: `cold-${response.notification.request.identifier}`,
              notificationIdentifier: response.notification.request.identifier,
              onRejectIncomingCall: () => setIncomingFromExternal(null),
            }
          );
        }
      })
      .catch(() => {});

    return () => {
      receivedSub.remove();
      responseSub.remove();
    };
  }, [user?.id, setIncomingFromExternal]);

  const contextValue = useMemo(
    () => ({
      notifications,
      unreadCount,
      loading,
      nextCursor,
      preferences,
      osPermission,
      bannerNotification,
      refreshNotifications,
      loadMoreNotifications,
      refreshPreferences,
      updatePreferences,
      markRead,
      markAllRead,
      deleteNotification,
      clearAllNotifications,
      dismissBanner,
      requestOsPermission,
      openOsSettings,
      openNotification,
    }),
    [
      notifications,
      unreadCount,
      loading,
      nextCursor,
      preferences,
      osPermission,
      bannerNotification,
      refreshNotifications,
      loadMoreNotifications,
      refreshPreferences,
      updatePreferences,
      markRead,
      markAllRead,
      deleteNotification,
      clearAllNotifications,
      dismissBanner,
      requestOsPermission,
      openOsSettings,
      openNotification,
    ]
  );

  return (
    <NotificationContext.Provider value={contextValue}>
      {children}
    </NotificationContext.Provider>
  );
};

export const useMobileNotifications = (): NotificationContextValue => {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useMobileNotifications must be used within MobileNotificationProvider');
  }
  return ctx;
};

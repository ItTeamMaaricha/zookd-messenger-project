import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  NotificationCategory,
  NotificationPreferenceItem,
  NotificationRecord,
  NotificationType,
  SOCKET_EVENTS,
} from '@messenger/shared';
import { useAuth } from './AuthContext';
import { useSocket } from './SocketContext';

export type WebBrowserNotifPermission = 'granted' | 'denied' | 'default' | 'unsupported';

interface WebNotificationContextType {
  notifications: NotificationRecord[];
  unreadCount: number;
  loading: boolean;
  nextCursor: string | null;
  preferences: NotificationPreferenceItem[];
  browserPermission: WebBrowserNotifPermission;
  toastNotification: NotificationRecord | null;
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
  requestBrowserPermission: () => Promise<WebBrowserNotifPermission>;
  dismissToast: () => void;
}

const NotificationContext = createContext<WebNotificationContextType | null>(null);

function readBrowserPermission(): WebBrowserNotifPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return window.Notification.permission as WebBrowserNotifPermission;
}

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, api } = useAuth();
  const { socket, incomingCall, acceptCall } = useSocket();

  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [preferences, setPreferences] = useState<NotificationPreferenceItem[]>([]);
  const [browserPermission, setBrowserPermission] = useState<WebBrowserNotifPermission>(() =>
    readBrowserPermission()
  );
  const [toastNotification, setToastNotification] = useState<NotificationRecord | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const incomingCallRef = useRef(incomingCall);
  const acceptCallRef = useRef(acceptCall);

  useEffect(() => {
    incomingCallRef.current = incomingCall;
    acceptCallRef.current = acceptCall;
  }, [incomingCall, acceptCall]);

  const refreshNotifications = useCallback(
    async (opts?: { unreadOnly?: boolean; category?: string }) => {
      if (!user) return;
      setLoading(true);
      try {
        const res = await api.getNotifications({ limit: 30, ...opts });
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
    [user, api]
  );

  const loadMoreNotifications = useCallback(
    async (opts?: { unreadOnly?: boolean; category?: string }) => {
      if (!user || !nextCursor || loading) return;
      try {
        const res = await api.getNotifications({ cursor: nextCursor, limit: 30, ...opts });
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
    [user, api, nextCursor, loading]
  );

  const refreshPreferences = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.getNotificationPreferences();
      if (res.success && res.data) setPreferences(res.data);
    } catch {}
  }, [user, api]);

  const updatePreferences = useCallback(
    async (updates: Array<Partial<NotificationPreferenceItem> & { category: string }>) => {
      const res = await api.updateNotificationPreferences(updates);
      if (res.success && res.data) {
        setPreferences(res.data);
      } else {
        throw new Error(res.message || 'Failed to update notification preferences');
      }
    },
    [api]
  );

  const markRead = useCallback(
    async (id: string) => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      await api.markNotificationRead(id).catch(() => {});
    },
    [api]
  );

  const markAllRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    await api.markAllNotificationsRead().catch(() => {});
  }, [api]);

  const deleteNotification = useCallback(
    async (id: string) => {
      setNotifications((prev) => {
        const target = prev.find((n) => n.id === id);
        if (target && !target.isRead) setUnreadCount((c) => Math.max(0, c - 1));
        return prev.filter((n) => n.id !== id);
      });
      await api.deleteNotification(id).catch(() => {});
    },
    [api]
  );

  const clearAllNotifications = useCallback(async () => {
    setNotifications([]);
    setUnreadCount(0);
    setNextCursor(null);
    await api.clearNotifications().catch(() => {});
  }, [api]);

  const requestBrowserPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPermission('unsupported');
      return 'unsupported';
    }
    const perm = (await window.Notification.requestPermission()) as WebBrowserNotifPermission;
    setBrowserPermission(perm);
    return perm;
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastNotification(null);
  }, []);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      setPreferences([]);
      setToastNotification(null);
      return;
    }
    setBrowserPermission(readBrowserPermission());
    void refreshNotifications();
    void refreshPreferences();
  }, [user?.id, refreshNotifications, refreshPreferences]);

  useEffect(() => {
    if (!user || !socket) return;

    const unNew = socket.on(SOCKET_EVENTS.NOTIFICATION_NEW, (item: NotificationRecord) => {
      setNotifications((prev) => {
        if (prev.some((p) => p.id === item.id)) return prev;
        return [item, ...prev];
      });
      if (!item.isRead) setUnreadCount((c) => c + 1);
      api.ackNotificationDelivery(item.id, 'DELIVERED').catch(() => {});

      // Show native browser notification only when tab is backgrounded
      if (
        typeof document !== 'undefined' &&
        document.visibilityState !== 'visible' &&
        typeof window !== 'undefined' &&
        'Notification' in window &&
        window.Notification.permission === 'granted'
      ) {
        try {
          const nativeNotif = new window.Notification(item.title, {
            body: item.body,
            tag: item.id,
          });
          nativeNotif.onclick = () => {
            window.focus();
            nativeNotif.close();
            const callId = item.data?.callId;
            if (
              (item.type === NotificationType.CALL_INCOMING ||
                item.type === NotificationType.CALL_GROUP_INVITE) &&
              typeof callId === 'string' &&
              incomingCallRef.current?.callId === callId
            ) {
              void acceptCallRef.current();
            }
          };
        } catch {}
      } else if (
        item.type !== NotificationType.CALL_INCOMING &&
        item.type !== NotificationType.CALL_GROUP_INVITE
      ) {
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        setToastNotification(item);
        toastTimerRef.current = setTimeout(() => setToastNotification(null), 4500);
      }
    });

    const unRead = socket.on(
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

    const unDeleted = socket.on(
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

    const unPrefs = socket.on(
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
  }, [user?.id, socket, api]);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        nextCursor,
        preferences,
        browserPermission,
        toastNotification,
        refreshNotifications,
        loadMoreNotifications,
        refreshPreferences,
        updatePreferences,
        markRead,
        markAllRead,
        deleteNotification,
        clearAllNotifications,
        requestBrowserPermission,
        dismissToast,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used within NotificationProvider');
  return ctx;
};

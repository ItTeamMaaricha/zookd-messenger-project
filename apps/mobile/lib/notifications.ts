import { AppState, Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { NotificationType } from '@messenger/shared';
import { apiClient } from './app-services';

export type OsPermissionState = 'granted' | 'denied' | 'undetermined';

let registeredPushTokenCache: { token: string; deviceId?: string } | null = null;
const handledNotificationResponseKeys = new Set<string>();

function getDeviceIdentifier(): string {
  const name = Device.deviceName || Device.modelName || Platform.OS;
  return `${Platform.OS}-${name}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
}

export const NotificationPermissionService = {
  async getPermissionStatus(): Promise<OsPermissionState> {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        const p = window.Notification.permission;
        if (p === 'granted') return 'granted';
        if (p === 'denied') return 'denied';
      }
      return 'undetermined';
    }
    try {
      const settings = await Notifications.getPermissionsAsync();
      if (settings.granted || settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) {
        return 'granted';
      }
      return settings.canAskAgain === false ? 'denied' : 'undetermined';
    } catch {
      return 'undetermined';
    }
  },

  async requestPermissions(): Promise<OsPermissionState> {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        try {
          const res = await window.Notification.requestPermission();
          return res === 'granted' ? 'granted' : res === 'denied' ? 'denied' : 'undetermined';
        } catch {
          return 'denied';
        }
      }
      return 'undetermined';
    }
    try {
      const current = await Notifications.getPermissionsAsync();
      if (current.granted) return 'granted';
      const req = await Notifications.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: true,
          allowSound: true,
        },
      });
      if (req.granted) return 'granted';
      return req.canAskAgain === false ? 'denied' : 'undetermined';
    } catch {
      return 'denied';
    }
  },

  openSystemSettings(): void {
    Linking.openSettings().catch(() => {});
  },
};

export const PushNotificationService = {
  configured: false,

  async configureChannelsAndCategories(): Promise<void> {
    if (Platform.OS === 'web' || this.configured) return;
    this.configured = true;

    Notifications.setNotificationHandler({
      handleNotification: async (notification) => {
        const data = (notification.request.content.data || {}) as Record<string, any>;
        if (data?.type === 'CALL_DISMISS') {
          return { shouldShowAlert: false, shouldPlaySound: false, shouldSetBadge: false };
        }
        // Prevent duplicate system popups while app is active in foreground
        const inForeground = AppState.currentState === 'active';
        if (inForeground) {
          return {
            shouldShowAlert: false,
            shouldPlaySound: false,
            shouldSetBadge: false,
          };
        }
        return {
          shouldShowAlert: true,
          shouldPlaySound: true,
          shouldSetBadge: true,
        };
      },
    });

    if (Platform.OS === 'android') {
      await Promise.all([
        Notifications.setNotificationChannelAsync('zookd_calls_incoming_v3', {
          name: 'Incoming Voice & Video Calls',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 900, 450, 900],
          lightColor: '#00a884',
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
          sound: 'default',
        }),
        Notifications.setNotificationChannelAsync('zookd_calls_missed_v2', {
          name: 'Missed Voice & Video Calls',
          importance: Notifications.AndroidImportance.HIGH,
          sound: 'default',
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        }),
        Notifications.setNotificationChannelAsync('zookd_messages_v2', {
          name: 'Messages & Replies',
          importance: Notifications.AndroidImportance.HIGH,
          sound: 'default',
          vibrationPattern: [0, 180, 120, 180],
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        }),
        Notifications.setNotificationChannelAsync('zookd_groups_friends_v2', {
          name: 'Groups & Friends',
          importance: Notifications.AndroidImportance.HIGH,
          sound: 'default',
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        }),
        Notifications.setNotificationChannelAsync('zookd_security_system_v2', {
          name: 'Security & Account Alerts',
          importance: Notifications.AndroidImportance.HIGH,
          sound: 'default',
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        }),
        Notifications.setNotificationChannelAsync('zookd_app_updates_v2', {
          name: 'App Updates',
          importance: Notifications.AndroidImportance.HIGH,
          sound: 'default',
          lightColor: '#00a884',
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        }),
      ]).catch(() => {});
    }

    await Notifications.setNotificationCategoryAsync('CALL_INCOMING', [
      {
        identifier: 'ACCEPT',
        buttonTitle: 'Answer',
        options: { opensAppToForeground: true },
      },
      {
        identifier: 'DECLINE',
        buttonTitle: 'Hang up',
        options: { isDestructive: true, opensAppToForeground: false },
      },
    ]).catch(() => {});
  },

  async registerDevicePushToken(): Promise<string | null> {
    if (Platform.OS === 'web') return null;

    await this.configureChannelsAndCategories();

    const perm = await NotificationPermissionService.getPermissionStatus();
    if (perm !== 'granted') return null;

    const deviceId = getDeviceIdentifier();
    const deviceName = Device.deviceName || Device.modelName || `${Platform.OS} Device`;

    try {
      const projectId =
        Constants?.expoConfig?.extra?.eas?.projectId ||
        Constants?.easConfig?.projectId ||
        undefined;

      if (Device.isDevice && Platform.OS === 'android') {
        try {
          const nativeRes = await Notifications.getDevicePushTokenAsync();
          if (nativeRes?.data && typeof nativeRes.data === 'string') {
            await apiClient.registerPushToken(nativeRes.data, 'fcm', {
              deviceId,
              deviceName,
              notificationProvider: 'fcm',
            });
            registeredPushTokenCache = { token: nativeRes.data, deviceId };
            return nativeRes.data;
          }
          console.warn('Android push registration returned no FCM token');
        } catch (error) {
          console.warn('Android FCM token registration failed', error);
        }
      }

      if (projectId) {
        try {
          const expoRes = await Notifications.getExpoPushTokenAsync({ projectId });
          if (expoRes?.data) {
            await apiClient.registerPushToken(expoRes.data, 'expo', {
              deviceId,
              deviceName,
              notificationProvider: 'expo',
            });
            registeredPushTokenCache = { token: expoRes.data, deviceId };
            return expoRes.data;
          }
        } catch (error) {
          console.warn('Expo push token registration failed', error);
        }
      }
    } catch (error) {
      console.warn('Push token registration failed', error);
    }
    return null;
  },

  async unregisterOnLogout(): Promise<void> {
    const deviceId = registeredPushTokenCache?.deviceId || getDeviceIdentifier();
    const token = registeredPushTokenCache?.token;
    registeredPushTokenCache = null;
    try {
      await apiClient.unregisterPushToken(token, deviceId);
    } catch {}
  },
};

export const NotificationNavigationService = {
  async handleResponse(
    data: Record<string, any> | undefined,
    actionIdentifier: string | undefined,
    router: any,
    options?: {
      responseKey?: string;
      notificationIdentifier?: string;
      onRejectIncomingCall?: (callId: string, callerId: string) => void;
    }
  ): Promise<void> {
    if (!data) return;

    const dedupeId = options?.responseKey || `${data.type || 'notif'}:${data.notificationId || data.callId || ''}:${actionIdentifier || 'tap'}`;
    if (handledNotificationResponseKeys.has(dedupeId)) return;
    handledNotificationResponseKeys.add(dedupeId);

    const notifId = typeof data.notificationId === 'string' ? data.notificationId : null;
    if (notifId) {
      apiClient.ackNotificationDelivery(notifId, 'OPENED').catch(() => {});
    }

    if (options?.notificationIdentifier && Platform.OS !== 'web') {
      Notifications.dismissNotificationAsync(options.notificationIdentifier).catch(() => {});
    }

    const type = String(data.type || '');

    if (
      type === NotificationType.CALL_INCOMING ||
      type === NotificationType.CALL_GROUP_INVITE ||
      type === 'CALL_INCOMING' ||
      type === 'CALL_INVITE'
    ) {
      const callId = String(data.callId || '');
      const callerId = String(data.callerId || data.inviterId || '');
      if (!callId) return;

      if (actionIdentifier === 'DECLINE') {
        if (type === NotificationType.CALL_GROUP_INVITE || type === 'CALL_INVITE') {
          await apiClient
            .respondToGroupCallInvite(String(data.callSessionId || callId), 'REJECT')
            .catch(() => {});
        } else {
          await apiClient.respondToCall(callId, 'REJECT').catch(() => {});
        }
        options?.onRejectIncomingCall?.(callId, callerId);
        return;
      }

      router.push({
        pathname: '/call/[id]',
        params: {
          id: callId,
          callAction: actionIdentifier === 'ACCEPT' ? 'answer' : 'ring',
          ...(data.callSessionId ? { callSessionId: String(data.callSessionId) } : {}),
          recipientId: callerId,
          name: String(data.callerName || 'Zookd Call'),
          avatarUrl: data.callerAvatarUrl ? String(data.callerAvatarUrl) : '',
          conversationId: data.conversationId ? String(data.conversationId) : '',
          isGroup: type === NotificationType.CALL_GROUP_INVITE || type === 'CALL_INVITE' ? 'true' : 'false',
          callType: data.callType === 'VIDEO' ? 'VIDEO' : 'AUDIO',
          direction: 'incoming',
        },
      });
      return;
    }

    if (
      type === NotificationType.MESSAGE_DIRECT ||
      type === NotificationType.MESSAGE_GROUP ||
      type === NotificationType.MESSAGE_REPLY ||
      type === NotificationType.MESSAGE_MENTION ||
      type === NotificationType.MESSAGE_REACTION ||
      type === NotificationType.GROUP_ADDED ||
      type === NotificationType.GROUP_INVITE ||
      type === NotificationType.GROUP_UPDATED ||
      type === NotificationType.GROUP_ADMIN_CHANGED ||
      type === NotificationType.CALL_MISSED ||
      type === NotificationType.CALL_REJECTED
    ) {
      if (data.conversationId) {
        router.push(`/chat/${data.conversationId}`);
        return;
      }
      router.push('/notifications');
      return;
    }

    if (
      type === NotificationType.FRIEND_REQUEST ||
      type === NotificationType.FRIEND_ACCEPTED ||
      type === NotificationType.FRIEND_REJECTED
    ) {
      router.push('/(tabs)/friends');
      return;
    }

    if (type === NotificationType.APP_UPDATE) {
      router.push({ pathname: '/(tabs)/settings', params: { page: 'updates' } } as any);
      return;
    }

    router.push('/notifications');
  },
};

import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { MessengerApiClient, MessengerSocketManager, StorageAdapter } from '@messenger/api-client';
import type { User } from '@messenger/shared';

const resolveHostUrl = (url: string): string => {
  if (Platform.OS === 'android' && url.includes('localhost')) {
    return url.replace('localhost', '10.0.2.2');
  }
  return url;
};

const CACHED_USER_KEY = 'messenger_cached_user';

const createPersistentStorage = (): StorageAdapter => {
  if (Platform.OS === 'web') {
    return {
      getItem: (key: string) => {
        try {
          return typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem(key) : null;
        } catch {
          return null;
        }
      },
      setItem: (key: string, value: string) => {
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(key, value);
          }
        } catch {}
      },
      removeItem: (key: string) => {
        try {
          if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.removeItem(key);
          }
        } catch {}
      },
    };
  }

  return {
    getItem: async (key: string) => {
      try {
        return await SecureStore.getItemAsync(key);
      } catch {
        return null;
      }
    },
    setItem: async (key: string, value: string) => {
      try {
        await SecureStore.setItemAsync(key, value);
      } catch {}
    },
    removeItem: async (key: string) => {
      try {
        await SecureStore.deleteItemAsync(key);
      } catch {}
    },
  };
};

export const persistentStorage = createPersistentStorage();

export const saveCachedUser = async (user: User | null): Promise<void> => {
  if (!user) {
    await persistentStorage.removeItem(CACHED_USER_KEY);
    return;
  }
  await persistentStorage.setItem(CACHED_USER_KEY, JSON.stringify(user));
};

export const getCachedUser = async (): Promise<User | null> => {
  try {
    const raw = await persistentStorage.getItem(CACHED_USER_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
};

const RAW_API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
const RAW_SOCKET_URL = process.env.EXPO_PUBLIC_SOCKET_URL || 'http://localhost:4000';

export const RESOLVED_API_URL = resolveHostUrl(RAW_API_URL);
export const apiClient = new MessengerApiClient(RESOLVED_API_URL, persistentStorage);

export const socketManager = new MessengerSocketManager({
  url: resolveHostUrl(RAW_SOCKET_URL),
  getAccessToken: () => apiClient.getAccessToken(),
});

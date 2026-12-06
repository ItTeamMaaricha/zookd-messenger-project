import { Platform } from 'react-native';
import { MessengerApiClient, MessengerSocketManager } from '@messenger/api-client';

const resolveHostUrl = (url: string): string => {
  if (Platform.OS === 'android' && url.includes('localhost')) {
    return url.replace('localhost', '10.0.2.2');
  }
  return url;
};

const RAW_API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
const RAW_SOCKET_URL = process.env.EXPO_PUBLIC_SOCKET_URL || 'http://localhost:4000';

export const apiClient = new MessengerApiClient(resolveHostUrl(RAW_API_URL));

export const socketManager = new MessengerSocketManager({
  url: resolveHostUrl(RAW_SOCKET_URL),
  getAccessToken: () => apiClient.getAccessToken(),
});

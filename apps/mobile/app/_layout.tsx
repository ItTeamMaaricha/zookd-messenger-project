import React, { createContext, useContext, useState, useEffect } from 'react';
import { Platform } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { MessengerApiClient, MessengerSocketManager } from '@messenger/api-client';
import { User } from '@messenger/shared';
import { mobileE2ee } from '../lib/e2eeMobile';
import { MobileThemeProvider, useMobileTheme } from '../lib/theme';

const resolveHostUrl = (url: string): string => {
  if (Platform.OS === 'android' && url.includes('localhost')) {
    return url.replace('localhost', '10.0.2.2');
  }
  return url;
};

const RAW_API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000/api/v1';
const RAW_SOCKET_URL = process.env.EXPO_PUBLIC_SOCKET_URL || 'http://localhost:4000';

const API_BASE_URL = resolveHostUrl(RAW_API_URL);
export const apiClient = new MessengerApiClient(API_BASE_URL);

const SOCKET_BASE_URL = resolveHostUrl(RAW_SOCKET_URL);
export const socketManager = new MessengerSocketManager({
  url: SOCKET_BASE_URL,
  getAccessToken: () => apiClient.getAccessToken(),
});

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  loginWithPassword: (phone: string, password: string) => Promise<void>;
  registerWithPassword: (data: { phoneNumber: string; otp: string; password: string; displayName?: string }) => Promise<void>;
  resetPassword: (phoneNumber: string, otp: string, newPassword: string) => Promise<void>;
  verifyFirebaseToken: (idToken: string, phoneNumber: string, password?: string) => Promise<void>;
  sendOtp: (phone: string, purpose?: string) => Promise<{ message: string; cooldownSeconds: number; devOtp?: string }>;
  verifyOtp: (phone: string, otp: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | null>(null);

function AppStack() {
  const { palette } = useMobileTheme();
  return (
    <>
      <StatusBar style={palette.isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: palette.bgHeader },
          headerTintColor: palette.textPrimary,
          contentStyle: { backgroundColor: palette.bgPanel },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)/login" options={{ headerShown: false }} />
        <Stack.Screen name="(auth)/otp" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="chat/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="call/[id]" options={{ title: 'Audio Call', headerShown: false }} />
        <Stack.Screen name="group/new" options={{ title: 'New Group' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const segments = useSegments();

  const refreshUser = async () => {
    try {
      const res = await apiClient.getMe();
      if (res.success && res.data) {
        setUser(res.data);
        mobileE2ee.ensureDeviceRegistered(apiClient, res.data.id).catch(() => {});
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    }
  };

  useEffect(() => {
    const init = async () => {
      const token = await apiClient.getAccessToken();
      if (token) {
        await refreshUser();
      }
      setIsLoading(false);
    };
    init();
  }, []);

  // Navigation protection based on auth status
  useEffect(() => {
    if (isLoading) return;
    const inAuthGroup = segments[0] === '(auth)';

    if (!user && !inAuthGroup) {
      router.replace('/(auth)/login');
    } else if (user && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [user, segments, isLoading]);

  const loginWithPassword = async (phoneNumber: string, password: string) => {
    const res = await apiClient.loginWithPassword(phoneNumber, password, { platform: 'android' });
    if (!res.success || !res.data) throw new Error(res.message || 'Login failed');
    setUser(res.data.user);
    mobileE2ee.ensureDeviceRegistered(apiClient, res.data.user.id).catch(() => {});
  };

  const registerWithPassword = async (data: { phoneNumber: string; otp: string; password: string; displayName?: string }) => {
    const res = await apiClient.registerWithPassword({
      ...data,
      deviceInfo: { platform: 'android' },
    });
    if (!res.success || !res.data) throw new Error(res.message || 'Registration failed');
    setUser(res.data.user);
    mobileE2ee.ensureDeviceRegistered(apiClient, res.data.user.id).catch(() => {});
  };

  const resetPassword = async (phoneNumber: string, otp: string, newPassword: string) => {
    const res = await apiClient.resetPassword({ phoneNumber, otp, newPassword });
    if (!res.success) throw new Error(res.message || 'Password reset failed');
  };

  const verifyFirebaseToken = async (idToken: string, phoneNumber: string, password?: string) => {
    const res = await apiClient.verifyFirebaseToken(idToken, phoneNumber, password, { platform: 'android' });
    if (!res.success || !res.data) throw new Error(res.message || 'Firebase verification failed');
    setUser(res.data.user);
  };

  const sendOtp = async (phoneNumber: string, purpose?: string) => {
    const res = await apiClient.sendOtp(phoneNumber, purpose);
    if (!res.success || !res.data) throw new Error(res.message || 'Failed to send OTP');
    return res.data;
  };

  const verifyOtp = async (phoneNumber: string, otp: string) => {
    const res = await apiClient.verifyOtp(phoneNumber, otp, { platform: 'android' });
    if (!res.success || !res.data) throw new Error(res.message || 'Invalid code');
    setUser(res.data.user);
  };

  const logout = async () => {
    try {
      await apiClient.logout();
    } catch {}
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, loginWithPassword, registerWithPassword, resetPassword, verifyFirebaseToken, sendOtp, verifyOtp, logout, refreshUser }}>
      <MobileThemeProvider user={user} apiClient={apiClient} refreshUser={refreshUser}>
        <AppStack />
      </MobileThemeProvider>
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within RootLayout');
  return context;
};


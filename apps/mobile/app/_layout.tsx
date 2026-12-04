import React, { createContext, useContext, useState, useEffect } from 'react';
import { Platform, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { MessengerApiClient, MessengerSocketManager } from '@messenger/api-client';
import { SOCKET_EVENTS, User } from '@messenger/shared';
import { mobileE2ee } from '../lib/e2eeMobile';
import { MobileThemeProvider, useMobileTheme } from '../lib/theme';
import { SubscriptionGate } from '../components/SubscriptionGate';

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
  const [incomingCall, setIncomingCall] = useState<{
    callId: string;
    callerId: string;
    callerName: string;
  } | null>(null);
  const router = useRouter();
  const segments = useSegments();

  const refreshUser = async () => {
    try {
      const res = await apiClient.getMe();
      if (res.success && res.data) {
        setUser(res.data);
        if (res.data.subscriptionStatus === 'ACTIVE') {
          mobileE2ee.ensureDeviceRegistered(apiClient, res.data.id).catch(() => {});
        }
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

  useEffect(() => {
    if (!user) return;
    socketManager.connect().catch(() => {});

    const unIncoming = socketManager.on(SOCKET_EVENTS.CALL_INCOMING, (call: any) => {
      const callId = call.id || call.callId;
      setIncomingCall((prev) => {
        if (prev?.callId === callId) return prev;
        return {
          callId,
          callerId: call.callerId,
          callerName: call.caller?.profile?.displayName || call.callerName || 'Friend',
        };
      });
      socketManager.emit(SOCKET_EVENTS.CALL_RINGING, {
        callId,
        targetUserId: call.callerId,
      });
    });

    const unGroupInvite = socketManager.on(SOCKET_EVENTS.CALL_PARTICIPANT_INVITED, (payload: any) => {
      setIncomingCall((prev) => {
        if (prev?.callId === payload.callId) return prev;
        return {
          callId: payload.callId,
          callerId: payload.inviterId,
          callerName: 'Group Audio Call',
        };
      });
    });

    const unCancel = socketManager.on(SOCKET_EVENTS.CALL_CANCEL, () => setIncomingCall(null));
    const unEnd = socketManager.on(SOCKET_EVENTS.CALL_END, () => setIncomingCall(null));
    const unDeleted = socketManager.on(SOCKET_EVENTS.ACCOUNT_DELETED, () => {
      setUser(null);
      router.replace('/(auth)/login');
    });
    const unSubUpdated = socketManager.on(SOCKET_EVENTS.SUBSCRIPTION_UPDATED, () => {
      refreshUser();
    });

    return () => {
      unIncoming();
      unGroupInvite();
      unCancel();
      unEnd();
      unDeleted();
      unSubUpdated();
      socketManager.disconnect();
    };
  }, [user?.id]);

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
    await refreshUser();
  };

  const registerWithPassword = async (data: { phoneNumber: string; otp: string; password: string; displayName?: string }) => {
    const res = await apiClient.registerWithPassword({
      ...data,
      deviceInfo: { platform: 'android' },
    });
    if (!res.success || !res.data) throw new Error(res.message || 'Registration failed');
    setUser(res.data.user);
    await refreshUser();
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
    socketManager.disconnect();
    setIncomingCall(null);
    setUser(null);
  };

  const isSubscribed =
    Boolean(user) &&
    user?.subscriptionStatus === 'ACTIVE' &&
    (!user?.subscriptionExpiresAt || new Date(user.subscriptionExpiresAt) > new Date());

  return (
    <AuthContext.Provider value={{ user, isLoading, loginWithPassword, registerWithPassword, resetPassword, verifyFirebaseToken, sendOtp, verifyOtp, logout, refreshUser }}>
      <MobileThemeProvider user={user} apiClient={apiClient} refreshUser={refreshUser}>
        {user && !isSubscribed ? <SubscriptionGate /> : <AppStack />}
        {incomingCall && (
          <View style={incomingStyles.banner}>
            <View style={{ flex: 1 }}>
              <Text style={incomingStyles.title}>Incoming Audio Call</Text>
              <Text style={incomingStyles.caller}>{incomingCall.callerName}</Text>
            </View>
            <TouchableOpacity
              style={[incomingStyles.btn, { backgroundColor: '#ef4444' }]}
              onPress={() => {
                socketManager.rejectCall(incomingCall.callId, incomingCall.callerId);
                setIncomingCall(null);
              }}
            >
              <Text style={incomingStyles.btnText}>Decline</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[incomingStyles.btn, { backgroundColor: '#00a884' }]}
              onPress={async () => {
                const call = incomingCall;
                setIncomingCall(null);
                try {
                  const sock = await socketManager.connect();
                  sock.emit(SOCKET_EVENTS.CALL_ACCEPT, {
                    callId: call.callId,
                    targetUserId: call.callerId,
                  });
                } catch {}
                router.push({
                  pathname: '/call/[id]',
                  params: {
                    id: call.callId,
                    recipientId: call.callerId,
                    name: call.callerName,
                    direction: 'incoming',
                  },
                });
              }}
            >
              <Text style={incomingStyles.btnText}>Answer</Text>
            </TouchableOpacity>
          </View>
        )}
      </MobileThemeProvider>
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within RootLayout');
  return context;
};

const incomingStyles = StyleSheet.create({
  banner: {
    position: 'absolute',
    top: 44,
    left: 14,
    right: 14,
    backgroundColor: '#1f2c33',
    borderRadius: 14,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#00a884',
    zIndex: 999,
    elevation: 10,
  },
  title: { color: '#00a884', fontSize: 11, fontWeight: '700' },
  caller: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  btn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  btnText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
});


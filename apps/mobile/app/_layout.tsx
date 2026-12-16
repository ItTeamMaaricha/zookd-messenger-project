import '../lib/webrtc-polyfills';
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Platform, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack, useRouter, useSegments, useRootNavigationState } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SOCKET_EVENTS, User } from '@messenger/shared';
import { mobileE2ee } from '../lib/e2eeMobile';
import { MobileThemeProvider, useMobileTheme } from '../lib/theme';
import { SubscriptionGate } from '../components/SubscriptionGate';
import { AuthContext } from '../lib/app-context';
import { apiClient, socketManager, getCachedUser, saveCachedUser, RESOLVED_API_URL } from '../lib/app-services';
import { MobileCallProvider, useMobileCall } from '../lib/call-manager';
import { MobileNotificationProvider } from '../lib/notification-context';
import { AppUpdateProvider } from '../lib/app-updater';
import { PushNotificationService } from '../lib/notifications';
import { MiniCallCard } from '../components/MiniCallCard';
import { InAppNotificationBanner } from '../components/InAppNotificationBanner';
import { CustomDialogHost } from '../components/CustomDialog';

export { AuthContext, useAuth } from '../lib/app-context';
export { apiClient, socketManager } from '../lib/app-services';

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
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="group/new" options={{ title: 'New Group' }} />
      </Stack>
    </>
  );
}

function IncomingCallOverlay() {
  const { incomingCall, acceptIncomingCall, rejectIncomingCall } = useMobileCall();
  if (!incomingCall) return null;
  return (
    <View style={incomingStyles.banner}>
      <View style={{ flex: 1 }}>
        <Text style={incomingStyles.title}>
          {incomingCall.isGroupInvite ? 'Incoming Group Audio Call' : 'Incoming Audio Call'}
        </Text>
        <Text style={incomingStyles.caller}>{incomingCall.callerName}</Text>
      </View>
      <TouchableOpacity
        style={[incomingStyles.btn, { backgroundColor: '#ef4444' }]}
        onPress={() => void rejectIncomingCall()}
      >
        <Text style={incomingStyles.btnText}>Decline</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[incomingStyles.btn, { backgroundColor: '#00a884' }]}
        onPress={() => void acceptIncomingCall()}
      >
        <Text style={incomingStyles.btnText}>Answer</Text>
      </TouchableOpacity>
    </View>
  );
}

class MobileErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected application error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={errorStyles.container}>
          <Text style={errorStyles.title}>Something went wrong</Text>
          <Text style={errorStyles.message}>{this.state.message}</Text>
          <TouchableOpacity
            style={errorStyles.btn}
            onPress={() => this.setState({ hasError: false, message: '' })}
          >
            <Text style={errorStyles.btnText}>Recover</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function RootLayout() {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const segments = useSegments();
  const rootNavigationState = useRootNavigationState();

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiClient.getMe();
      if (res.success && res.data) {
        setUser(res.data);
        await saveCachedUser(res.data);
        if (res.data.subscriptionStatus === 'ACTIVE') {
          mobileE2ee.ensureDeviceRegistered(apiClient, res.data.id).catch(() => {});
        }
      } else {
        const [access, refresh] = await Promise.all([
          apiClient.getAccessToken(),
          apiClient.getRefreshToken(),
        ]);
        if (!access && !refresh) {
          setUser(null);
          await saveCachedUser(null);
        }
      }
    } catch {
      const [access, refresh] = await Promise.all([
        apiClient.getAccessToken(),
        apiClient.getRefreshToken(),
      ]);
      if (!access && !refresh) {
        setUser(null);
        await saveCachedUser(null);
      }
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      const [token, refreshToken, cached] = await Promise.all([
        apiClient.getAccessToken(),
        apiClient.getRefreshToken(),
        getCachedUser(),
      ]);
      if (token || refreshToken) {
        if (cached) {
          // Unblock initial render immediately from secure local snapshot while syncing fresh profile
          setUser(cached);
          setIsLoading(false);
          refreshUser().catch(() => {});
          return;
        }
        await refreshUser();
      } else {
        // Pre-warm hosted backend/DB while user is on the sign-in screen
        fetch(`${RESOLVED_API_URL.replace(/\/api\/v1\/?$/, '')}/health`).catch(() => {});
      }
      setIsLoading(false);
    };
    init();
  }, []);

  useEffect(() => {
    if (!user) return;
    socketManager.connect().catch(() => {});

    const unDeleted = socketManager.on(SOCKET_EVENTS.ACCOUNT_DELETED, () => {
      apiClient.clearTokens().catch(() => {});
      saveCachedUser(null).catch(() => {});
      setUser(null);
    });
    const unSubUpdated = socketManager.on(SOCKET_EVENTS.SUBSCRIPTION_UPDATED, () => {
      refreshUser();
    });
    const unKeySyncReq = socketManager.on(SOCKET_EVENTS.E2EE_KEY_SYNC_REQUEST, (req: any) => {
      if (!req?.conversationId || !req?.targetBundle || !Array.isArray(req?.messageIds)) return;
      mobileE2ee.fulfillKeySyncRequest(apiClient, user.id, req).catch(() => {});
    });

    return () => {
      unDeleted();
      unSubUpdated();
      unKeySyncReq();
      socketManager.disconnect();
    };
  }, [user?.id]);

  const isSubscribed =
    Boolean(user) &&
    user?.subscriptionStatus === 'ACTIVE' &&
    (!user?.subscriptionExpiresAt || new Date(user.subscriptionExpiresAt) > new Date());

  // Navigation protection based on auth status (wait until Root Layout navigator mounts)
  useEffect(() => {
    if (isLoading || !rootNavigationState?.key) return;
    if (user && !isSubscribed) return;

    const inAuthGroup = segments[0] === '(auth)';
    const timer = setTimeout(() => {
      if (!user && !inAuthGroup) {
        router.replace('/(auth)/login');
      } else if (user && isSubscribed && inAuthGroup) {
        router.replace('/(tabs)');
      }
    }, 0);

    return () => clearTimeout(timer);
  }, [user, isSubscribed, segments, isLoading, rootNavigationState?.key]);

  const runtimePlatform = Platform.OS === 'web' ? 'web' : Platform.OS === 'ios' ? 'ios' : 'android';

  const loginWithPassword = useCallback(async (phoneNumber: string, password: string) => {
    const res = await apiClient.loginWithPassword(phoneNumber, password, { platform: runtimePlatform });
    if (!res.success || !res.data) throw new Error(res.message || 'Login failed');
    if (res.data.user.subscriptionStatus === 'ACTIVE') {
      await mobileE2ee.restoreOrSyncWithPassword(apiClient, res.data.user.id, password).catch(() => {});
    }
    setUser(res.data.user);
    await refreshUser();
  }, [refreshUser, runtimePlatform]);

  const registerWithPassword = useCallback(async (data: { phoneNumber: string; otp: string; password: string; displayName?: string }) => {
    const res = await apiClient.registerWithPassword({
      ...data,
      deviceInfo: { platform: runtimePlatform },
    });
    if (!res.success || !res.data) throw new Error(res.message || 'Registration failed');
    if (res.data.user.subscriptionStatus === 'ACTIVE') {
      await mobileE2ee.restoreOrSyncWithPassword(apiClient, res.data.user.id, data.password).catch(() => {});
    }
    setUser(res.data.user);
    await refreshUser();
  }, [refreshUser, runtimePlatform]);

  const resetPassword = useCallback(async (phoneNumber: string, otp: string, newPassword: string) => {
    const res = await apiClient.resetPassword({ phoneNumber, otp, newPassword });
    if (!res.success) throw new Error(res.message || 'Password reset failed');
  }, []);

  const verifyFirebaseToken = useCallback(async (idToken: string, phoneNumber: string, password?: string) => {
    const res = await apiClient.verifyFirebaseToken(idToken, phoneNumber, password, { platform: runtimePlatform });
    if (!res.success || !res.data) throw new Error(res.message || 'Firebase verification failed');
    if (password && res.data.user.subscriptionStatus === 'ACTIVE') {
      await mobileE2ee.restoreOrSyncWithPassword(apiClient, res.data.user.id, password).catch(() => {});
    }
    setUser(res.data.user);
    await refreshUser();
  }, [refreshUser, runtimePlatform]);

  const sendOtp = useCallback(async (phoneNumber: string, purpose?: string) => {
    const res = await apiClient.sendOtp(phoneNumber, purpose);
    if (!res.success || !res.data) throw new Error(res.message || 'Failed to send OTP');
    return res.data;
  }, []);

  const verifyOtp = useCallback(async (phoneNumber: string, otp: string) => {
    const res = await apiClient.verifyOtp(phoneNumber, otp, { platform: runtimePlatform });
    if (!res.success || !res.data) throw new Error(res.message || 'Invalid code');
    setUser(res.data.user);
    await refreshUser();
  }, [refreshUser, runtimePlatform]);

  const logout = useCallback(async () => {
    try {
      await PushNotificationService.unregisterOnLogout();
    } catch {}
    try {
      await apiClient.logout();
    } catch {}
    await apiClient.clearTokens();
    await saveCachedUser(null);
    socketManager.disconnect();
    setUser(null);
  }, []);

  const authValue = useMemo(
    () => ({
      user,
      isLoading,
      loginWithPassword,
      registerWithPassword,
      resetPassword,
      verifyFirebaseToken,
      sendOtp,
      verifyOtp,
      logout,
      refreshUser,
    }),
    [
      user,
      isLoading,
      loginWithPassword,
      registerWithPassword,
      resetPassword,
      verifyFirebaseToken,
      sendOtp,
      verifyOtp,
      logout,
      refreshUser,
    ]
  );

  return (
    <SafeAreaProvider>
      <MobileErrorBoundary>
        <AuthContext.Provider value={authValue}>
          <MobileThemeProvider user={user} apiClient={apiClient} refreshUser={refreshUser}>
            <MobileCallProvider user={user}>
              <MobileNotificationProvider user={user}>
                <AppUpdateProvider user={user}>
                  <AppStack />
                  <MiniCallCard />
                  <InAppNotificationBanner />
                  <IncomingCallOverlay />
                  <CustomDialogHost />
                  {user && !isSubscribed && (
                    <SubscriptionGate
                      user={user}
                      apiClient={apiClient}
                      refreshUser={refreshUser}
                      logout={logout}
                    />
                  )}
                </AppUpdateProvider>
              </MobileNotificationProvider>
            </MobileCallProvider>
          </MobileThemeProvider>
        </AuthContext.Provider>
      </MobileErrorBoundary>
    </SafeAreaProvider>
  );
}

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
  },
  title: { color: '#00a884', fontSize: 11, fontWeight: '700' },
  caller: { color: '#ffffff', fontSize: 15, fontWeight: '600' },
  btn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  btnText: { color: '#ffffff', fontSize: 12, fontWeight: '700' },
});

const errorStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#111b21',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  title: { color: '#e9edef', fontSize: 18, fontWeight: '700', marginBottom: 8 },
  message: { color: '#8696a0', fontSize: 13, textAlign: 'center', marginBottom: 20 },
  btn: {
    backgroundColor: '#00a884',
    paddingHorizontal: 22,
    paddingVertical: 11,
    borderRadius: 10,
  },
  btnText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
});


import React, { createContext, useContext, useState, useEffect } from 'react';
import { MessengerApiClient } from '@messenger/api-client';
import { User, UserProfile } from '@messenger/shared';
import { webE2ee } from '../lib/e2eeClient';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  api: MessengerApiClient;
  loginWithPassword: (phone: string, password: string) => Promise<void>;
  registerWithPassword: (data: { phoneNumber: string; otp: string; password: string; displayName?: string }) => Promise<void>;
  resetPassword: (phoneNumber: string, otp: string, newPassword: string) => Promise<void>;
  verifyFirebaseToken: (idToken: string, phoneNumber: string, password?: string) => Promise<void>;
  sendOtp: (phone: string, purpose?: string) => Promise<{ message: string; cooldownSeconds: number; devOtp?: string }>;
  verifyOtp: (phone: string, otp: string) => Promise<void>;
  updateProfile: (profile: Partial<UserProfile>) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const API_BASE_URL = import.meta.env.VITE_API_URL || 'https://zookd-messenger-api.onrender.com/api/v1';
const HEALTH_URL = `${API_BASE_URL.replace(/\/api\/v1\/?$/, '')}/health`;
const apiClient = new MessengerApiClient(API_BASE_URL);

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const ensureDeviceAsync = (u: User) => {
    if (u.subscriptionStatus === 'ACTIVE') {
      webE2ee.ensureDeviceRegistered(apiClient, u.id).catch((err) => {
        console.warn('Device E2EE registration notice:', err?.message);
      });
    }
  };

  const refreshUser = async () => {
    try {
      const res = await apiClient.getMe();
      if (res.success && res.data) {
        setUser(res.data);
        ensureDeviceAsync(res.data);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    }
  };

  useEffect(() => {
    const initAuth = async () => {
      const token = await apiClient.getAccessToken();
      if (token) {
        await refreshUser();
      } else {
        // Pre-warm hosted backend/DB while user is on the sign-in screen
        fetch(HEALTH_URL).catch(() => {});
      }
      setIsLoading(false);
    };
    initAuth();
  }, []);

  const loginWithPassword = async (phoneNumber: string, password: string) => {
    const res = await apiClient.loginWithPassword(phoneNumber, password, { platform: 'web' });
    if (!res.success || !res.data) {
      throw new Error(res.message || 'Login failed');
    }
    if (res.data.user.subscriptionStatus === 'ACTIVE') {
      await webE2ee.restoreOrSyncWithPassword(apiClient, res.data.user.id, password).catch(() => {});
    }
    setUser(res.data.user);
  };

  const registerWithPassword = async (data: { phoneNumber: string; otp: string; password: string; displayName?: string }) => {
    const res = await apiClient.registerWithPassword({
      ...data,
      deviceInfo: { platform: 'web' },
    });
    if (!res.success || !res.data) {
      throw new Error(res.message || 'Registration failed');
    }
    if (res.data.user.subscriptionStatus === 'ACTIVE') {
      await webE2ee.restoreOrSyncWithPassword(apiClient, res.data.user.id, data.password).catch(() => {});
    }
    setUser(res.data.user);
  };

  const resetPassword = async (phoneNumber: string, otp: string, newPassword: string) => {
    const res = await apiClient.resetPassword({ phoneNumber, otp, newPassword });
    if (!res.success) {
      throw new Error(res.message || 'Password reset failed');
    }
  };

  const verifyFirebaseToken = async (idToken: string, phoneNumber: string, password?: string) => {
    const res = await apiClient.verifyFirebaseToken(idToken, phoneNumber, password, { platform: 'web' });
    if (!res.success || !res.data) {
      throw new Error(res.message || 'Firebase verification failed');
    }
    if (password && res.data.user.subscriptionStatus === 'ACTIVE') {
      await webE2ee.restoreOrSyncWithPassword(apiClient, res.data.user.id, password).catch(() => {});
    } else {
      ensureDeviceAsync(res.data.user);
    }
    setUser(res.data.user);
  };

  const sendOtp = async (phoneNumber: string, purpose?: string) => {
    const res = await apiClient.sendOtp(phoneNumber, purpose);
    if (!res.success || !res.data) {
      throw new Error(res.message || 'Failed to send OTP');
    }
    return res.data;
  };

  const verifyOtp = async (phoneNumber: string, otp: string) => {
    const res = await apiClient.verifyOtp(phoneNumber, otp, { platform: 'web' });
    if (!res.success || !res.data) {
      throw new Error(res.message || 'Failed to verify OTP');
    }
    ensureDeviceAsync(res.data.user);
    setUser(res.data.user);
  };

  const updateProfile = async (profileData: Partial<UserProfile>) => {
    const res = await apiClient.updateProfile(profileData);
    if (!res.success) {
      throw new Error(res.message || 'Failed to update profile');
    }
    await refreshUser();
  };

  const logout = async () => {
    try {
      await apiClient.logout();
    } catch {}
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        api: apiClient,
        loginWithPassword,
        registerWithPassword,
        resetPassword,
        verifyFirebaseToken,
        sendOtp,
        verifyOtp,
        updateProfile,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};


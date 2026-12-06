import { createContext, useContext } from 'react';
import type { User } from '@messenger/shared';

export interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  loginWithPassword: (phone: string, password: string) => Promise<void>;
  registerWithPassword: (data: {
    phoneNumber: string;
    otp: string;
    password: string;
    displayName?: string;
  }) => Promise<void>;
  resetPassword: (phoneNumber: string, otp: string, newPassword: string) => Promise<void>;
  verifyFirebaseToken: (idToken: string, phoneNumber: string, password?: string) => Promise<void>;
  sendOtp: (phone: string, purpose?: string) => Promise<{
    message: string;
    cooldownSeconds: number;
    devOtp?: string;
  }>;
  verifyOtp: (phone: string, otp: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | null>(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within RootLayout');
  return context;
};

'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AdminProfile, adminFetch, getAdminToken, setAdminToken } from '@/lib/api';

interface AdminAuthContextType {
  admin: AdminProfile | null;
  loading: boolean;
  hasPermission: (perm: string) => boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshAdmin: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextType>({
  admin: null,
  loading: true,
  hasPermission: () => false,
  login: async () => {},
  logout: () => {},
  refreshAdmin: async () => {},
});

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [admin, setAdmin] = useState<AdminProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  const refreshAdmin = async () => {
    const token = getAdminToken();
    if (!token) {
      setAdmin(null);
      setLoading(false);
      return;
    }
    try {
      const me = await adminFetch<AdminProfile>('/auth/me');
      setAdmin(me);
    } catch {
      setAdminToken(null);
      setAdmin(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshAdmin();
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!admin && pathname !== '/login') {
      router.replace('/login');
    } else if (admin && pathname === '/login') {
      router.replace('/');
    }
  }, [admin, loading, pathname, router]);

  const login = async (email: string, password: string) => {
    const data = await adminFetch<{ accessToken: string; admin: AdminProfile }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAdminToken(data.accessToken);
    setAdmin(data.admin);
    router.replace('/');
  };

  const logout = () => {
    setAdminToken(null);
    setAdmin(null);
    router.replace('/login');
  };

  const hasPermission = (perm: string) => {
    return Boolean(admin?.permissions?.includes(perm));
  };

  return (
    <AdminAuthContext.Provider value={{ admin, loading, hasPermission, login, logout, refreshAdmin }}>
      {children}
    </AdminAuthContext.Provider>
  );
}

export const useAdminAuth = () => useContext(AdminAuthContext);

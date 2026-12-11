'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  PRIMARY_COLOR_OPTIONS,
  PrimaryColorId,
  PrimaryColorOption,
  ResolvedThemeMode,
  THEME_PRIMARY_COLORS,
  ThemeMode,
  resolveThemeMode,
} from '@/config/theme';

const MODE_STORAGE_KEY = 'zookd_website_theme_mode';
const COLOR_STORAGE_KEY = 'zookd_website_primary_color';

interface WebsiteThemeContextValue {
  themeMode: ThemeMode;
  resolvedThemeMode: ResolvedThemeMode;
  primaryColor: PrimaryColorId;
  colorOptions: PrimaryColorOption[];
  setThemeMode: (mode: ThemeMode) => void;
  setPrimaryColor: (color: PrimaryColorId) => void;
}

const WebsiteThemeContext = createContext<WebsiteThemeContextValue | null>(null);

function applyWebsiteThemeToDom(resolved: ResolvedThemeMode, colorId: PrimaryColorId) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const option = THEME_PRIMARY_COLORS[colorId] || THEME_PRIMARY_COLORS.emerald;
  root.dataset.theme = resolved === 'DARK' ? 'dark' : 'light';
  root.classList.toggle('dark', resolved === 'DARK');
  root.classList.toggle('light', resolved === 'LIGHT');
  root.style.colorScheme = resolved === 'DARK' ? 'dark' : 'light';
  root.style.setProperty('--primary', option.primaryRgb);
}

export function WebsiteThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeMode, setThemeModeState] = useState<ThemeMode>('LIGHT');
  const [primaryColor, setPrimaryColorState] = useState<PrimaryColorId>('emerald');
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(false);

  useEffect(() => {
    try {
      const savedMode = localStorage.getItem(MODE_STORAGE_KEY) as ThemeMode | null;
      const savedColor = localStorage.getItem(COLOR_STORAGE_KEY) as PrimaryColorId | null;
      if (savedMode === 'DARK' || savedMode === 'LIGHT' || savedMode === 'SYSTEM') {
        setThemeModeState(savedMode);
      }
      if (savedColor && savedColor in THEME_PRIMARY_COLORS) {
        setPrimaryColorState(savedColor);
      }
    } catch {
      // Ignore storage access errors
    }

    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (mq) {
      setSystemPrefersDark(mq.matches);
      const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
  }, []);

  const resolvedThemeMode = resolveThemeMode(themeMode, systemPrefersDark);

  useEffect(() => {
    applyWebsiteThemeToDom(resolvedThemeMode, primaryColor);
  }, [resolvedThemeMode, primaryColor]);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const setPrimaryColor = useCallback((color: PrimaryColorId) => {
    setPrimaryColorState(color);
    try {
      localStorage.setItem(COLOR_STORAGE_KEY, color);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  return (
    <WebsiteThemeContext.Provider
      value={{
        themeMode,
        resolvedThemeMode,
        primaryColor,
        colorOptions: PRIMARY_COLOR_OPTIONS,
        setThemeMode,
        setPrimaryColor,
      }}
    >
      {children}
    </WebsiteThemeContext.Provider>
  );
}

export function useWebsiteTheme() {
  const ctx = useContext(WebsiteThemeContext);
  if (!ctx) {
    throw new Error('useWebsiteTheme must be used within WebsiteThemeProvider');
  }
  return ctx;
}

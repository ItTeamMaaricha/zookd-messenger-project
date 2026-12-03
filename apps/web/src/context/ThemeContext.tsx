import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  DEFAULT_PRIMARY_COLOR,
  DEFAULT_THEME_MODE,
  PrimaryColorId,
  PrimaryColorOption,
  ResolvedThemeMode,
  THEME_PRIMARY_COLORS,
  ThemeMode,
  ThemePalette,
  getPrimaryColorOption,
  getThemePalette,
  resolveThemeMode,
} from '@messenger/shared';
import { useAuth } from './AuthContext';

const THEME_MODE_STORAGE_KEY = 'zookd_theme_mode';
const PRIMARY_COLOR_STORAGE_KEY = 'zookd_primary_color';

interface ThemeContextType {
  themeMode: ThemeMode;
  resolvedThemeMode: ResolvedThemeMode;
  primaryColor: PrimaryColorId;
  primaryColorOption: PrimaryColorOption;
  palette: ThemePalette;
  colorOptions: PrimaryColorOption[];
  savingAppearance: boolean;
  setAppearance: (next: { themeMode?: ThemeMode; primaryColor?: PrimaryColorId }) => Promise<void>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setPrimaryColor: (color: PrimaryColorId) => Promise<void>;
}

const ThemeContext = createContext<ThemeContextType | null>(null);

const readStoredMode = (): ThemeMode => {
  try {
    const val = localStorage.getItem(THEME_MODE_STORAGE_KEY);
    if (val === 'LIGHT' || val === 'DARK' || val === 'SYSTEM') {
      return val;
    }
  } catch {}
  return DEFAULT_THEME_MODE;
};

const readStoredColor = (): PrimaryColorId => {
  try {
    const val = localStorage.getItem(PRIMARY_COLOR_STORAGE_KEY);
    if (THEME_PRIMARY_COLORS.some((c) => c.id === val)) {
      return val as PrimaryColorId;
    }
  } catch {}
  return DEFAULT_PRIMARY_COLOR;
};

const getSystemPrefersDark = (): boolean => {
  try {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
  } catch {}
  return true;
};

const applyThemeToDom = (resolvedMode: ResolvedThemeMode, colorId: PrimaryColorId) => {
  const root = document.documentElement;
  const color = getPrimaryColorOption(colorId);
  const isLight = resolvedMode === 'LIGHT';

  root.setAttribute('data-theme', isLight ? 'light' : 'dark');
  root.classList.toggle('dark', !isLight);
  root.classList.toggle('light', isLight);
  root.style.colorScheme = isLight ? 'light' : 'dark';

  root.style.setProperty('--wa-primary-rgb', color.primaryRgb);
  root.style.setProperty('--wa-primary-dark-rgb', color.primaryDarkRgb);
  root.style.setProperty('--wa-primary-light-rgb', color.primaryLightRgb);
  root.style.setProperty(
    '--wa-bubble-out-rgb',
    isLight ? color.bubbleOutLightRgb : color.bubbleOutDarkRgb
  );
};

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, api, refreshUser } = useAuth();
  const [themeMode, setThemeModeState] = useState<ThemeMode>(readStoredMode);
  const [primaryColor, setPrimaryColorState] = useState<PrimaryColorId>(readStoredColor);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(getSystemPrefersDark);
  const [savingAppearance, setSavingAppearance] = useState(false);

  // Reactively listen to OS / browser color scheme changes
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => {
      setSystemPrefersDark(e.matches);
    };
    setSystemPrefersDark(mq.matches);
    if (mq.addEventListener) {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    mq.addListener(handleChange);
    return () => mq.removeListener(handleChange);
  }, []);

  // Sync from authenticated backend user profile whenever user loads/switches
  useEffect(() => {
    if (user?.profile) {
      const rawMode = user.profile.themeMode;
      const serverMode: ThemeMode =
        rawMode === 'LIGHT' || rawMode === 'DARK' || rawMode === 'SYSTEM'
          ? rawMode
          : DEFAULT_THEME_MODE;
      const serverColor: PrimaryColorId = THEME_PRIMARY_COLORS.some(
        (c) => c.id === user.profile?.primaryColor
      )
        ? (user.profile.primaryColor as PrimaryColorId)
        : DEFAULT_PRIMARY_COLOR;

      setThemeModeState(serverMode);
      setPrimaryColorState(serverColor);
      try {
        localStorage.setItem(THEME_MODE_STORAGE_KEY, serverMode);
        localStorage.setItem(PRIMARY_COLOR_STORAGE_KEY, serverColor);
      } catch {}
    }
  }, [user?.id, user?.profile?.themeMode, user?.profile?.primaryColor]);

  const resolvedThemeMode = resolveThemeMode(themeMode, systemPrefersDark);

  // Apply CSS custom properties whenever resolved theme or primary color changes
  useEffect(() => {
    applyThemeToDom(resolvedThemeMode, primaryColor);
  }, [resolvedThemeMode, primaryColor]);

  const setAppearance = useCallback(
    async (next: { themeMode?: ThemeMode; primaryColor?: PrimaryColorId }) => {
      const nextMode = next.themeMode ?? themeMode;
      const nextColor = next.primaryColor ?? primaryColor;

      // Optimistic local update for zero-latency responsiveness
      setThemeModeState(nextMode);
      setPrimaryColorState(nextColor);
      try {
        localStorage.setItem(THEME_MODE_STORAGE_KEY, nextMode);
        localStorage.setItem(PRIMARY_COLOR_STORAGE_KEY, nextColor);
      } catch {}

      if (!user) return;

      setSavingAppearance(true);
      try {
        await api.updateAppearance({ themeMode: nextMode, primaryColor: nextColor });
        await refreshUser();
      } finally {
        setSavingAppearance(false);
      }
    },
    [themeMode, primaryColor, user, api, refreshUser]
  );

  const setThemeMode = useCallback(
    (mode: ThemeMode) => setAppearance({ themeMode: mode }),
    [setAppearance]
  );

  const setPrimaryColor = useCallback(
    (color: PrimaryColorId) => setAppearance({ primaryColor: color }),
    [setAppearance]
  );

  const primaryColorOption = getPrimaryColorOption(primaryColor);
  const palette = getThemePalette(themeMode, primaryColor, systemPrefersDark);

  return (
    <ThemeContext.Provider
      value={{
        themeMode,
        resolvedThemeMode,
        primaryColor,
        primaryColorOption,
        palette,
        colorOptions: THEME_PRIMARY_COLORS,
        savingAppearance,
        setAppearance,
        setThemeMode,
        setPrimaryColor,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextType => {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
};

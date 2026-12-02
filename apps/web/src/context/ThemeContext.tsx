import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  DEFAULT_PRIMARY_COLOR,
  DEFAULT_THEME_MODE,
  PrimaryColorId,
  PrimaryColorOption,
  THEME_PRIMARY_COLORS,
  ThemeMode,
  ThemePalette,
  getPrimaryColorOption,
  getThemePalette,
} from '@messenger/shared';
import { useAuth } from './AuthContext';

const THEME_MODE_STORAGE_KEY = 'zookd_theme_mode';
const PRIMARY_COLOR_STORAGE_KEY = 'zookd_primary_color';

interface ThemeContextType {
  themeMode: ThemeMode;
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
    return val === 'LIGHT' ? 'LIGHT' : DEFAULT_THEME_MODE;
  } catch {
    return DEFAULT_THEME_MODE;
  }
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

const applyThemeToDom = (mode: ThemeMode, colorId: PrimaryColorId) => {
  const root = document.documentElement;
  const color = getPrimaryColorOption(colorId);
  const isLight = mode === 'LIGHT';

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
  const [savingAppearance, setSavingAppearance] = useState(false);

  // Sync from authenticated backend user profile whenever user loads/switches
  useEffect(() => {
    if (user?.profile) {
      const serverMode: ThemeMode = user.profile.themeMode === 'LIGHT' ? 'LIGHT' : 'DARK';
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

  // Apply CSS custom properties whenever theme or primary color changes
  useEffect(() => {
    applyThemeToDom(themeMode, primaryColor);
  }, [themeMode, primaryColor]);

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
  const palette = getThemePalette(themeMode, primaryColor);

  return (
    <ThemeContext.Provider
      value={{
        themeMode,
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

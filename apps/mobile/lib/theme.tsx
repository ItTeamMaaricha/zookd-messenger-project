import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { Platform, useColorScheme } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { MessengerApiClient } from '@messenger/api-client';
import {
  DEFAULT_PRIMARY_COLOR,
  DEFAULT_THEME_MODE,
  PrimaryColorId,
  PrimaryColorOption,
  ResolvedThemeMode,
  THEME_PRIMARY_COLORS,
  ThemeMode,
  ThemePalette,
  User,
  getPrimaryColorOption,
  getThemePalette,
  resolveThemeMode,
} from '@messenger/shared';

const THEME_MODE_KEY = 'zookd_theme_mode';
const PRIMARY_COLOR_KEY = 'zookd_primary_color';

async function getStoredValue(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  }
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function setStoredValue(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
    } catch {}
    return;
  }
  try {
    await SecureStore.setItemAsync(key, value);
  } catch {}
}

export interface MobileThemeContextType {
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

const MobileThemeContext = createContext<MobileThemeContextType>({
  themeMode: DEFAULT_THEME_MODE,
  resolvedThemeMode: 'DARK',
  primaryColor: DEFAULT_PRIMARY_COLOR,
  primaryColorOption: getPrimaryColorOption(DEFAULT_PRIMARY_COLOR),
  palette: getThemePalette(DEFAULT_THEME_MODE, DEFAULT_PRIMARY_COLOR),
  colorOptions: THEME_PRIMARY_COLORS,
  savingAppearance: false,
  setAppearance: async () => {},
  setThemeMode: async () => {},
  setPrimaryColor: async () => {},
});

interface MobileThemeProviderProps {
  user: User | null;
  apiClient: MessengerApiClient;
  refreshUser: () => Promise<void>;
  children: React.ReactNode;
}

export const MobileThemeProvider: React.FC<MobileThemeProviderProps> = ({
  user,
  apiClient,
  refreshUser,
  children,
}) => {
  const systemScheme = useColorScheme();
  const systemPrefersDark = systemScheme !== 'light';

  const [themeMode, setThemeModeState] = useState<ThemeMode>(DEFAULT_THEME_MODE);
  const [primaryColor, setPrimaryColorState] = useState<PrimaryColorId>(DEFAULT_PRIMARY_COLOR);
  const [savingAppearance, setSavingAppearance] = useState(false);

  // Restore cached local appearance immediately on mount
  useEffect(() => {
    let active = true;
    (async () => {
      const [storedMode, storedColor] = await Promise.all([
        getStoredValue(THEME_MODE_KEY),
        getStoredValue(PRIMARY_COLOR_KEY),
      ]);
      if (!active) return;
      if (storedMode === 'LIGHT' || storedMode === 'DARK' || storedMode === 'SYSTEM') {
        setThemeModeState(storedMode);
      }
      if (storedColor && THEME_PRIMARY_COLORS.some((c) => c.id === storedColor)) {
        setPrimaryColorState(storedColor as PrimaryColorId);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Sync from authenticated backend user profile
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
      setStoredValue(THEME_MODE_KEY, serverMode);
      setStoredValue(PRIMARY_COLOR_KEY, serverColor);
    }
  }, [user?.id, user?.profile?.themeMode, user?.profile?.primaryColor]);

  const setAppearance = useCallback(
    async (next: { themeMode?: ThemeMode; primaryColor?: PrimaryColorId }) => {
      const nextMode = next.themeMode ?? themeMode;
      const nextColor = next.primaryColor ?? primaryColor;

      setThemeModeState(nextMode);
      setPrimaryColorState(nextColor);
      await Promise.all([
        setStoredValue(THEME_MODE_KEY, nextMode),
        setStoredValue(PRIMARY_COLOR_KEY, nextColor),
      ]);

      if (!user) return;
      setSavingAppearance(true);
      try {
        await apiClient.updateAppearance({ themeMode: nextMode, primaryColor: nextColor });
        await refreshUser();
      } finally {
        setSavingAppearance(false);
      }
    },
    [themeMode, primaryColor, user, apiClient, refreshUser]
  );

  const setThemeMode = useCallback(
    (mode: ThemeMode) => setAppearance({ themeMode: mode }),
    [setAppearance]
  );

  const setPrimaryColor = useCallback(
    (color: PrimaryColorId) => setAppearance({ primaryColor: color }),
    [setAppearance]
  );

  const resolvedThemeMode = resolveThemeMode(themeMode, systemPrefersDark);
  const primaryColorOption = useMemo(() => getPrimaryColorOption(primaryColor), [primaryColor]);
  const palette = useMemo(
    () => getThemePalette(themeMode, primaryColor, systemPrefersDark),
    [themeMode, primaryColor, systemPrefersDark]
  );

  const contextValue = useMemo(
    () => ({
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
    }),
    [
      themeMode,
      resolvedThemeMode,
      primaryColor,
      primaryColorOption,
      palette,
      savingAppearance,
      setAppearance,
      setThemeMode,
      setPrimaryColor,
    ]
  );

  return (
    <MobileThemeContext.Provider value={contextValue}>
      {children}
    </MobileThemeContext.Provider>
  );
};

export const useMobileTheme = () => useContext(MobileThemeContext);

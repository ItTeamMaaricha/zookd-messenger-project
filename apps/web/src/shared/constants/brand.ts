/**
 * Zookd Messenger - Master Brand Configuration
 *
 * This file serves as the single source of truth for the brand identity,
 * application name, logos, and styling across the entire monorepo
 * (Web App, Mobile App, Backend, and Shared Packages).
 */

export interface BrandConfig {
  /** Canonical name of the application */
  name: string;
  /** Capitalized / display title */
  displayName: string;
  /** Short abbreviation or wordmark */
  shortName: string;
  /** App tagline */
  tagline: string;
  /** Application version */
  version: string;
  /** Company / organization */
  company: string;
  /** Brand color tokens */
  colors: {
    primary: string;
    primaryDark: string;
    primaryLight: string;
    accent: string;
    backgroundDark: string;
    backgroundLight: string;
  };
  /** SVG Path definition for the brand logo icon (Stylized Zookd Messenger Bubble) */
  logoSvg: {
    viewBox: string;
    path: string;
  };
}

export const BRAND_CONFIG: BrandConfig = {
  name: 'zookd messenger',
  displayName: 'Zookd Messenger',
  shortName: 'Zookd',
  tagline: 'Simple. Reliable. Private messaging and calls.',
  version: '1.0.0',
  company: 'Zookd',
  colors: {
    primary: '#00a884',
    primaryDark: '#008069',
    primaryLight: '#25d366',
    accent: '#53bdeb',
    backgroundDark: '#111b21',
    backgroundLight: '#ffffff',
  },
  logoSvg: {
    viewBox: '0 0 100 100',
    // Elegant chat bubble with an embossed modern 'Z' lightning/messenger strike
    path: 'M50 8C26.8 8 8 25.9 8 48c0 7.9 2.4 15.3 6.6 21.6L8 92l23.4-6.1C37.2 89.2 43.4 90 50 90c23.2 0 42-17.9 42-40S73.2 8 50 8zm-8 25h26c1.1 0 2 .9 2 2 0 .5-.2 1-.6 1.4L48 57h20c1.1 0 2 .9 2 2s-.9 2-2 2H42c-1.1 0-2-.9-2-2 0-.5.2-1 .6-1.4L62 39H42c-1.1 0-2-.9-2-2s.9-2 2-2z',
  },
};

export type ThemeMode = 'DARK' | 'LIGHT' | 'SYSTEM';
export type ResolvedThemeMode = 'DARK' | 'LIGHT';

export const resolveThemeMode = (
  mode?: ThemeMode | string | null,
  systemPrefersDark = true
): ResolvedThemeMode => {
  if (mode === 'LIGHT') return 'LIGHT';
  if (mode === 'DARK') return 'DARK';
  if (mode === 'SYSTEM') return systemPrefersDark ? 'DARK' : 'LIGHT';
  return 'DARK';
};

export type PrimaryColorId =
  | 'emerald'
  | 'ocean'
  | 'indigo'
  | 'violet'
  | 'rose'
  | 'amber';

export interface PrimaryColorOption {
  id: PrimaryColorId;
  label: string;
  primary: string;
  primaryRgb: string;
  primaryDark: string;
  primaryDarkRgb: string;
  primaryLight: string;
  primaryLightRgb: string;
  bubbleOutDark: string;
  bubbleOutDarkRgb: string;
  bubbleOutLight: string;
  bubbleOutLightRgb: string;
}

export const DEFAULT_THEME_MODE: ThemeMode = 'DARK';
export const DEFAULT_PRIMARY_COLOR: PrimaryColorId = 'emerald';

export const THEME_PRIMARY_COLORS: PrimaryColorOption[] = [
  {
    id: 'emerald',
    label: 'WhatsApp Emerald',
    primary: '#00a884',
    primaryRgb: '0 168 132',
    primaryDark: '#008069',
    primaryDarkRgb: '0 128 105',
    primaryLight: '#25d366',
    primaryLightRgb: '37 211 102',
    bubbleOutDark: '#005c4b',
    bubbleOutDarkRgb: '0 92 75',
    bubbleOutLight: '#d9fdd3',
    bubbleOutLightRgb: '217 253 211',
  },
  {
    id: 'ocean',
    label: 'Ocean Blue',
    primary: '#0284c7',
    primaryRgb: '2 132 199',
    primaryDark: '#0369a1',
    primaryDarkRgb: '3 105 161',
    primaryLight: '#38bdf8',
    primaryLightRgb: '56 189 248',
    bubbleOutDark: '#0c4a6e',
    bubbleOutDarkRgb: '12 74 110',
    bubbleOutLight: '#dbeafe',
    bubbleOutLightRgb: '219 234 254',
  },
  {
    id: 'indigo',
    label: 'Royal Indigo',
    primary: '#6366f1',
    primaryRgb: '99 102 241',
    primaryDark: '#4f46e5',
    primaryDarkRgb: '79 70 229',
    primaryLight: '#818cf8',
    primaryLightRgb: '129 140 248',
    bubbleOutDark: '#312e81',
    bubbleOutDarkRgb: '49 46 129',
    bubbleOutLight: '#e0e7ff',
    bubbleOutLightRgb: '224 231 255',
  },
  {
    id: 'violet',
    label: 'Electric Violet',
    primary: '#9333ea',
    primaryRgb: '147 51 234',
    primaryDark: '#7e22ce',
    primaryDarkRgb: '126 34 206',
    primaryLight: '#a855f7',
    primaryLightRgb: '168 85 247',
    bubbleOutDark: '#581c87',
    bubbleOutDarkRgb: '88 28 135',
    bubbleOutLight: '#f3e8ff',
    bubbleOutLightRgb: '243 232 255',
  },
  {
    id: 'rose',
    label: 'Crimson Rose',
    primary: '#e11d48',
    primaryRgb: '225 29 72',
    primaryDark: '#be123c',
    primaryDarkRgb: '190 18 60',
    primaryLight: '#fb7185',
    primaryLightRgb: '251 113 133',
    bubbleOutDark: '#881337',
    bubbleOutDarkRgb: '136 19 55',
    bubbleOutLight: '#ffe4e6',
    bubbleOutLightRgb: '255 228 230',
  },
  {
    id: 'amber',
    label: 'Warm Amber',
    primary: '#d97706',
    primaryRgb: '217 119 6',
    primaryDark: '#b45309',
    primaryDarkRgb: '180 83 9',
    primaryLight: '#f59e0b',
    primaryLightRgb: '245 158 11',
    bubbleOutDark: '#78350f',
    bubbleOutDarkRgb: '120 53 15',
    bubbleOutLight: '#fef3c7',
    bubbleOutLightRgb: '254 243 199',
  },
];

export const getPrimaryColorOption = (colorId?: string | null): PrimaryColorOption => {
  return (
    THEME_PRIMARY_COLORS.find((opt) => opt.id === colorId) || THEME_PRIMARY_COLORS[0]
  );
};

export interface ThemePalette {
  mode: ThemeMode;
  resolvedMode: ResolvedThemeMode;
  isDark: boolean;
  primaryColor: PrimaryColorOption;
  bgPanel: string;
  bgChat: string;
  bgHeader: string;
  bgActive: string;
  bgHover: string;
  bgInput: string;
  bubbleIn: string;
  bubbleOut: string;
  bubbleOutText: string;
  bubbleOutMuted: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  blueCheck: string;
}

export const getThemePalette = (
  mode?: ThemeMode | string | null,
  primaryColorId?: PrimaryColorId | string | null,
  systemPrefersDark = true
): ThemePalette => {
  const normalizedMode: ThemeMode =
    mode === 'LIGHT' || mode === 'DARK' || mode === 'SYSTEM' ? mode : DEFAULT_THEME_MODE;
  const resolvedMode = resolveThemeMode(normalizedMode, systemPrefersDark);
  const isDark = resolvedMode === 'DARK';
  const color = getPrimaryColorOption(primaryColorId);

  if (isDark) {
    return {
      mode: normalizedMode,
      resolvedMode,
      isDark: true,
      primaryColor: color,
      bgPanel: '#111b21',
      bgChat: '#0b141a',
      bgHeader: '#202c33',
      bgActive: '#2a3942',
      bgHover: '#202c33',
      bgInput: '#2a3942',
      bubbleIn: '#202c33',
      bubbleOut: color.bubbleOutDark,
      bubbleOutText: '#e9edef',
      bubbleOutMuted: 'rgba(255, 255, 255, 0.65)',
      textPrimary: '#e9edef',
      textSecondary: '#8696a0',
      textMuted: '#667781',
      border: '#26343d',
      blueCheck: '#53bdeb',
    };
  }

  return {
    mode: normalizedMode,
    resolvedMode,
    isDark: false,
    primaryColor: color,
    bgPanel: '#ffffff',
    bgChat: '#f4f6f8',
    bgHeader: '#f8fafc',
    bgActive: '#eef2f5',
    bgHover: '#f1f5f9',
    bgInput: '#ffffff',
    bubbleIn: '#ffffff',
    bubbleOut: color.bubbleOutLight,
    bubbleOutText: '#111b21',
    bubbleOutMuted: '#54656f',
    textPrimary: '#111b21',
    textSecondary: '#54656f',
    textMuted: '#667781',
    border: '#e2e8f0',
    blueCheck: '#53bdeb',
  };
};

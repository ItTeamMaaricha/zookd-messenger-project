import { BRAND_CONFIG } from '@/lib/brand';

export type ThemeMode = 'DARK' | 'LIGHT' | 'SYSTEM';
export type ResolvedThemeMode = 'DARK' | 'LIGHT';
export type PrimaryColorId =
  | 'emerald'
  | 'teal'
  | 'ocean'
  | 'sky'
  | 'indigo'
  | 'violet'
  | 'fuchsia'
  | 'pink'
  | 'rose'
  | 'coral'
  | 'amber'
  | 'slate';

export interface PrimaryColorOption {
  id: PrimaryColorId;
  label: string;
  primary: string;
  primaryRgb: string;
  primaryHoverRgb: string;
  primaryLight: string;
}

/**
 * Synced 12-preset accent palette matching @messenger/shared (Web & Mobile)
 */
export const THEME_PRIMARY_COLORS: Record<PrimaryColorId, PrimaryColorOption> = {
  emerald: {
    id: 'emerald',
    label: 'WhatsApp Emerald',
    primary: '#00a884',
    primaryRgb: '0 168 132',
    primaryHoverRgb: '37 211 102',
    primaryLight: '#25d366',
  },
  teal: {
    id: 'teal',
    label: 'Deep Teal',
    primary: '#0d9488',
    primaryRgb: '13 148 136',
    primaryHoverRgb: '45 212 191',
    primaryLight: '#2dd4bf',
  },
  ocean: {
    id: 'ocean',
    label: 'Ocean Blue',
    primary: '#0284c7',
    primaryRgb: '2 132 199',
    primaryHoverRgb: '56 189 248',
    primaryLight: '#38bdf8',
  },
  sky: {
    id: 'sky',
    label: 'Sky Cyan',
    primary: '#0ea5e9',
    primaryRgb: '14 165 233',
    primaryHoverRgb: '125 211 252',
    primaryLight: '#7dd3fc',
  },
  indigo: {
    id: 'indigo',
    label: 'Royal Indigo',
    primary: '#6366f1',
    primaryRgb: '99 102 241',
    primaryHoverRgb: '129 140 248',
    primaryLight: '#818cf8',
  },
  violet: {
    id: 'violet',
    label: 'Electric Violet',
    primary: '#9333ea',
    primaryRgb: '147 51 234',
    primaryHoverRgb: '168 85 247',
    primaryLight: '#a855f7',
  },
  fuchsia: {
    id: 'fuchsia',
    label: 'Vibrant Fuchsia',
    primary: '#c026d3',
    primaryRgb: '192 38 211',
    primaryHoverRgb: '232 121 249',
    primaryLight: '#e879f9',
  },
  pink: {
    id: 'pink',
    label: 'Blossom Pink',
    primary: '#ec4899',
    primaryRgb: '236 72 153',
    primaryHoverRgb: '244 114 182',
    primaryLight: '#f472b6',
  },
  rose: {
    id: 'rose',
    label: 'Crimson Rose',
    primary: '#e11d48',
    primaryRgb: '225 29 72',
    primaryHoverRgb: '251 113 133',
    primaryLight: '#fb7185',
  },
  coral: {
    id: 'coral',
    label: 'Sunset Coral',
    primary: '#f97316',
    primaryRgb: '249 115 22',
    primaryHoverRgb: '251 146 60',
    primaryLight: '#fb923c',
  },
  amber: {
    id: 'amber',
    label: 'Warm Amber',
    primary: '#d97706',
    primaryRgb: '217 119 6',
    primaryHoverRgb: '245 158 11',
    primaryLight: '#f59e0b',
  },
  slate: {
    id: 'slate',
    label: 'Graphite Slate',
    primary: '#64748b',
    primaryRgb: '100 116 139',
    primaryHoverRgb: '148 163 184',
    primaryLight: '#94a3b8',
  },
};

export const PRIMARY_COLOR_OPTIONS = Object.values(THEME_PRIMARY_COLORS);

export function resolveThemeMode(mode?: string | null, systemPrefersDark = true): ResolvedThemeMode {
  if (mode === 'LIGHT') return 'LIGHT';
  if (mode === 'DARK') return 'DARK';
  if (mode === 'SYSTEM') return systemPrefersDark ? 'DARK' : 'LIGHT';
  return 'DARK';
}

export const ADMIN_THEME = {
  brand: BRAND_CONFIG,
  layout: {
    sidebarWidth: '16.5rem',
    headerHeight: '4rem',
    maxContentWidth: '1600px',
  },
  radius: {
    sm: '0.375rem',
    md: '0.5rem',
    lg: '0.75rem',
    xl: '1rem',
    full: '9999px',
  },
  spacing: {
    pagePadding: 'p-4 sm:p-6',
    sectionGap: 'space-y-6',
    cardPadding: 'p-5',
  },
  zIndex: {
    header: 30,
    drawer: 45,
    dialog: 50,
    toast: 60,
  },
} as const;

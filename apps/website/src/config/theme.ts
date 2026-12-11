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
}

/**
 * Synced 12-preset accent palette matching @messenger/shared (Web, Mobile & Admin)
 */
export const THEME_PRIMARY_COLORS: Record<PrimaryColorId, PrimaryColorOption> = {
  emerald: { id: 'emerald', label: 'WhatsApp Emerald', primary: '#00a884', primaryRgb: '0 168 132' },
  teal: { id: 'teal', label: 'Deep Teal', primary: '#0d9488', primaryRgb: '13 148 136' },
  ocean: { id: 'ocean', label: 'Ocean Blue', primary: '#0284c7', primaryRgb: '2 132 199' },
  sky: { id: 'sky', label: 'Sky Cyan', primary: '#0ea5e9', primaryRgb: '14 165 233' },
  indigo: { id: 'indigo', label: 'Royal Indigo', primary: '#6366f1', primaryRgb: '99 102 241' },
  violet: { id: 'violet', label: 'Electric Violet', primary: '#9333ea', primaryRgb: '147 51 234' },
  fuchsia: { id: 'fuchsia', label: 'Vibrant Fuchsia', primary: '#c026d3', primaryRgb: '192 38 211' },
  pink: { id: 'pink', label: 'Blossom Pink', primary: '#ec4899', primaryRgb: '236 72 153' },
  rose: { id: 'rose', label: 'Crimson Rose', primary: '#e11d48', primaryRgb: '225 29 72' },
  coral: { id: 'coral', label: 'Sunset Coral', primary: '#f97316', primaryRgb: '249 115 22' },
  amber: { id: 'amber', label: 'Warm Amber', primary: '#d97706', primaryRgb: '217 119 6' },
  slate: { id: 'slate', label: 'Graphite Slate', primary: '#64748b', primaryRgb: '100 116 139' },
};

export const PRIMARY_COLOR_OPTIONS = Object.values(THEME_PRIMARY_COLORS);

export function resolveThemeMode(mode?: string | null, systemPrefersDark = false): ResolvedThemeMode {
  if (mode === 'DARK') return 'DARK';
  if (mode === 'LIGHT') return 'LIGHT';
  if (mode === 'SYSTEM') return systemPrefersDark ? 'DARK' : 'LIGHT';
  return 'LIGHT';
}

export const themeConfig = {
  brandName: 'Zookd Messenger',
  shortName: 'Zookd',
  tagline: 'Private. Encrypted. Controlled.',
  defaultMode: 'LIGHT' as ThemeMode,
  defaultPrimaryColor: 'emerald' as PrimaryColorId,
  colors: {
    primary: '0 168 132',
    secondary: '241 245 249',
    accent: '14 165 233',
    background: '255 255 255',
    foreground: '15 23 42',
    card: '248 250 252',
    muted: '241 245 249',
    border: '226 232 240',
    success: '16 185 129',
    warning: '245 158 11',
    destructive: '225 29 72',
  },
  radius: {
    sm: '0.375rem',
    md: '0.5rem',
    lg: '0.75rem',
    xl: '1rem',
  },
  layout: {
    maxContainerWidth: '1280px',
    sectionPaddingY: 'py-16 md:py-24',
  },
} as const;

export type ThemeConfig = typeof themeConfig;

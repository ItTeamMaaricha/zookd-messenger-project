import { BRAND_CONFIG } from '@/lib/brand';

export const ADMIN_THEME = {
  brand: BRAND_CONFIG,
  layout: {
    sidebarWidth: '16.5rem',
    headerHeight: '4rem',
    maxContentWidth: '1600px',
  },
  colors: {
    canvas: '#0b141a',
    surface: '#111b21',
    card: '#17222a',
    surfaceSecondary: '#1e2b34',
    hover: '#25343f',
    border: '#26343d',
    primary: BRAND_CONFIG.colors.primary,
    primaryHover: '#06cf9c',
    foreground: '#e9edef',
    mutedForeground: '#8696a0',
    success: '#10b981',
    warning: '#f59e0b',
    destructive: '#f43f5e',
    info: '#38bdf8',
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

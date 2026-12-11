export const themeConfig = {
  brandName: 'Zookd Messenger',
  shortName: 'Zookd',
  tagline: 'Private. Encrypted. Controlled.',
  mode: 'light',
  colors: {
    primary: '0 168 132', // #00a884 Zookd Emerald
    secondary: '241 245 249', // #f1f5f9
    accent: '14 165 233', // #0ea5e9
    background: '255 255 255', // #ffffff
    foreground: '15 23 42', // #0f172a
    card: '248 250 252', // #f8fafc
    muted: '241 245 249', // #f1f5f9
    border: '226 232 240', // #e2e8f0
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

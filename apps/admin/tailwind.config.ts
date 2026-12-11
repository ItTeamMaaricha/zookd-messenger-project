import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        canvas: 'rgb(var(--bg) / <alpha-value>)',
        surface: 'rgb(var(--surface) / <alpha-value>)',
        card: 'rgb(var(--card) / <alpha-value>)',
        'surface-2': 'rgb(var(--surface-2) / <alpha-value>)',
        border: 'rgb(var(--border) / <alpha-value>)',
        primary: {
          DEFAULT: 'rgb(var(--primary) / <alpha-value>)',
          hover: 'rgb(var(--primary-hover) / <alpha-value>)',
          foreground: '#041a14',
        },
        foreground: 'rgb(var(--foreground) / <alpha-value>)',
        'muted-foreground': 'rgb(var(--muted-fg) / <alpha-value>)',
        success: 'rgb(var(--success) / <alpha-value>)',
        warning: 'rgb(var(--warning) / <alpha-value>)',
        destructive: 'rgb(var(--destructive) / <alpha-value>)',
        info: 'rgb(var(--info) / <alpha-value>)',
        zookd: {
          bg: 'rgb(var(--bg) / <alpha-value>)',
          panel: 'rgb(var(--surface) / <alpha-value>)',
          card: 'rgb(var(--surface-2) / <alpha-value>)',
          hover: 'rgb(var(--hover) / <alpha-value>)',
          border: 'rgb(var(--border) / <alpha-value>)',
          accent: 'rgb(var(--primary) / <alpha-value>)',
          accentHover: 'rgb(var(--primary-hover) / <alpha-value>)',
          text: 'rgb(var(--foreground) / <alpha-value>)',
          muted: 'rgb(var(--muted-fg) / <alpha-value>)',
        },
      },
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
      },
    },
  },
  plugins: [],
};

export default config;

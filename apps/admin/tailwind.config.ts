import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      colors: {
        zookd: {
          bg: '#0b141a',
          panel: '#111b21',
          card: '#202c33',
          hover: '#2a3942',
          border: '#26343d',
          accent: '#00a884',
          accentHover: '#06cf9c',
          text: '#e9edef',
          muted: '#8696a0',
        },
      },
    },
  },
  plugins: [],
};

export default config;

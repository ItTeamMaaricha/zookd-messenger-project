/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        wa: {
          green: '#00a884',
          'green-light': '#25d366',
          'green-dark': '#008069',
          'bubble-out': '#005c4b',
          'bubble-in': '#202c33',
          'bg-chat': '#0b141a',
          'bg-panel': '#111b21',
          'bg-header': '#202c33',
          'bg-active': '#2a3942',
          'bg-hover': '#202c33',
          'bg-input': '#2a3942',
          'text-primary': '#e9edef',
          'text-secondary': '#8696a0',
          'text-muted': '#667781',
          'blue-check': '#53bdeb',
          border: '#222e35',
        },
        brand: {
          50: '#e8faf6',
          100: '#c5f3e9',
          500: '#00a884',
          600: '#008069',
          700: '#015c4b',
        },
      },
    },
  },
  plugins: [],
}



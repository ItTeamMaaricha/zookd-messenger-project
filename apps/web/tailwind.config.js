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
          green: 'rgb(var(--wa-primary-rgb) / <alpha-value>)',
          'green-light': 'rgb(var(--wa-primary-light-rgb) / <alpha-value>)',
          'green-dark': 'rgb(var(--wa-primary-dark-rgb) / <alpha-value>)',
          'bubble-out': 'rgb(var(--wa-bubble-out-rgb) / <alpha-value>)',
          'bubble-out-text': 'rgb(var(--wa-bubble-out-text-rgb) / <alpha-value>)',
          'bubble-out-muted': 'var(--wa-bubble-out-muted)',
          'bubble-in': 'rgb(var(--wa-bubble-in-rgb) / <alpha-value>)',
          'bg-chat': 'rgb(var(--wa-bg-chat-rgb) / <alpha-value>)',
          'bg-panel': 'rgb(var(--wa-bg-panel-rgb) / <alpha-value>)',
          'bg-header': 'rgb(var(--wa-bg-header-rgb) / <alpha-value>)',
          'bg-active': 'rgb(var(--wa-bg-active-rgb) / <alpha-value>)',
          'bg-hover': 'rgb(var(--wa-bg-hover-rgb) / <alpha-value>)',
          'bg-input': 'rgb(var(--wa-bg-input-rgb) / <alpha-value>)',
          'text-primary': 'rgb(var(--wa-text-primary-rgb) / <alpha-value>)',
          'text-secondary': 'rgb(var(--wa-text-secondary-rgb) / <alpha-value>)',
          'text-muted': 'rgb(var(--wa-text-muted-rgb) / <alpha-value>)',
          'blue-check': '#53bdeb',
          border: 'rgb(var(--wa-border-rgb) / <alpha-value>)',
        },
        brand: {
          50: '#e8faf6',
          100: '#c5f3e9',
          500: 'rgb(var(--wa-primary-rgb) / <alpha-value>)',
          600: 'rgb(var(--wa-primary-dark-rgb) / <alpha-value>)',
          700: 'rgb(var(--wa-bubble-out-rgb) / <alpha-value>)',
        },
      },
    },
  },
  plugins: [],
}

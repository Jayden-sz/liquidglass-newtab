/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./newtab.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { 900: '#060A13', 800: '#0B1322', 700: '#16233A' },
        moon: { 500: '#33517A', 300: '#7C9CC4' },
        champagne: { 500: '#E4B863', 300: '#F3DCA8' },
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"Segoe UI Variable"', '"Segoe UI"', 'system-ui', 'sans-serif'],
        display: ['"SF Pro Display"', '-apple-system', '"Segoe UI Variable Display"', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: { glass: '24px', panel: '28px' },
      transitionTimingFunction: { spring: 'cubic-bezier(0.16, 1, 0.3, 1)' },
    },
  },
  plugins: [],
};

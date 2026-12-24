/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        serif: ['"Newsreader"', 'Georgia', 'serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        canvas: '#FFF6ED',
        cream: '#FFFBF6',
        surface: '#FFFFFF',
        ink: '#282C3F',
        muted: '#686B78',
        line: '#F0E1D2',
        swiggy: {
          50: '#FFF2E6',
          100: '#FFE0C2',
          200: '#FFC794',
          400: '#FF983F',
          500: '#FC8019',
          600: '#E56C0A',
          700: '#C45604',
        },
        mint: {
          50: '#E9FAF3',
          100: '#C9F2E0',
          500: '#1BA672',
          600: '#13885C',
        },
        spice: {
          50: '#FFF2E6',
          100: '#FFE0C2',
          500: '#FC8019',
          600: '#E56C0A',
          700: '#C45604',
        },
      },
    },
  },
  plugins: [],
};

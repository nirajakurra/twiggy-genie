/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
        serif: ['"Newsreader"', 'Georgia', 'serif'],
      },
      colors: {
        canvas: '#FAFAF8',
        surface: '#FFFFFF',
        ink: '#1A1918',
        muted: '#6B6862',
        line: '#E8E5DF',
        spice: {
          50: '#FFF4F0',
          100: '#FFE4DA',
          500: '#E24A1F',
          600: '#C83D16',
          700: '#A33011',
        },
      },
    },
  },
  plugins: [],
};

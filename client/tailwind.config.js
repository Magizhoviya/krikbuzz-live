/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#080D18',
        secondary: '#101827',
        surface: '#151F30',
        rule: '#1E2A3F',
        accent: '#38BDF8',
        boundary: '#FBBF24',
        wicket: '#F43F5E',
        success: '#22C55E',
        ink: '#F8FAFC',
        muted: '#94A3B8',
      },
      fontFamily: {
        display: ['"Barlow Condensed"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['"IBM Plex Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        sm: '4px',
        DEFAULT: '6px',
        md: '6px',
        lg: '8px',
      },
    },
  },
  plugins: [],
};

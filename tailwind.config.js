/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,ts,jsx,tsx}', './components/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        background: '#0a0a0a',
        surface: '#141414',
        'surface-hover': '#1e1e1e',
        accent: '#8b5cf6',
        'accent-hover': '#7c3aed',
        muted: '#a1a1aa',
      },
    },
  },
  plugins: [],
};

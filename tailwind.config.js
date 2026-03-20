/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        background: '#0A0A0B',
        accent: {
          DEFAULT: '#00EEFF',
          dark: '#0088FF',
        },
        card: 'rgba(255, 255, 255, 0.03)',
        stroke: 'rgba(255, 255, 255, 0.08)',
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
        display: ['Space Grotesk', 'sans-serif'],
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
        'zenith-gradient': 'linear-gradient(180deg, #FFFFFF 0%, #FFFFFF 45%, #00EEFF 100%)',
      },
    },
  },
  plugins: [],
}

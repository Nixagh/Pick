/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Cùng dải green mặc định của Tailwind; thiếu 100-400 từng khiến mọi class
        // brand-300/400 trong UI không sinh CSS và chữ rơi về màu kế thừa.
        brand: {
          50: '#f0fdf4',
          100: '#dcfce7',
          200: '#bbf7d0',
          300: '#86efac',
          400: '#4ade80',
          500: '#22c55e',
          600: '#16a34a',
          700: '#15803d',
        },
        teamA: {
          DEFAULT: '#3b82f6',
          dark: '#1d4ed8',
          light: '#60a5fa',
        },
        teamB: {
          DEFAULT: '#ef4444',
          dark: '#b91c1c',
          light: '#f87171',
        }
      },
      keyframes: {
        pulseGlow: {
          '0%, 100%': { boxShadow: '0 0 15px rgba(59, 130, 246, 0.5)' },
          '50%': { boxShadow: '0 0 25px rgba(59, 130, 246, 0.9)' },
        },
        pulseGlowRed: {
          '0%, 100%': { boxShadow: '0 0 15px rgba(239, 68, 68, 0.5)' },
          '50%': { boxShadow: '0 0 25px rgba(239, 68, 68, 0.9)' },
        }
      },
      animation: {
        glowBlue: 'pulseGlow 2s infinite',
        glowRed: 'pulseGlowRed 2s infinite',
      }
    },
  },
  plugins: [],
}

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
        pureblack: '#000000',
        reducedwhite: {
          DEFAULT: '#D0D0D0',
          muted: '#8A8A8A',
          dim: '#505050',
          line: 'rgba(255, 255, 255, 0.14)',
          lineStrong: 'rgba(255, 255, 255, 0.3)',
        }
      },
      borderRadius: {
        '3xl': '28px',
        '4xl': '34px',
      },
      fontFamily: {
        sans: ['"Inter"', '"Plus Jakarta Sans"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
      }
    },
  },
  plugins: [],
}

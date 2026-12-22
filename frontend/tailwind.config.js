/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        aeora: {
          50: "#F0F7F6",
          100: "#D9ECE9",
          200: "#B3D9D3",
          300: "#82BFB7",
          400: "#4F9E95",
          500: "#2C7E75",
          600: "#1B645D",
          700: "#134F4A",
          800: "#0F3E3A",
          900: "#0B2E2B",
        },
        sand: "#F6F8F7",
      },
      fontFamily: {
        sans: ["'Inter'", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
      },
    },
  },
  plugins: [],
};

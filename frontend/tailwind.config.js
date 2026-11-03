
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}",
  ],

  theme: {
    extend: {
      colors: {
        da: {
          bg: "#070B14",
          surface: "#0E1424",
          raised: "#151C30",
          ai: "#6366F1",
          violet: "#8B5CF6",
          data: "#22D3EE",
          good: "#10B981",
          warn: "#F59E0B",
          risk: "#EF4444",
        },
      },

      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
        display: [
          "var(--font-syne)",
          "Inter",
          "ui-sans-serif",
          "sans-serif",
        ],
      },
    },
  },

  plugins: [],
};

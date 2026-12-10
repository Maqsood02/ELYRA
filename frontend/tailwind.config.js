/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        elyra: {
          bg: "#07140D",
          forest: "#102719",
          emerald: "#173B25",
          olive: "#526B29",
          moss: "#829A55",
          text: "#F5F8F2",
          muted: "#A8B5A5",
        },
      },
      fontFamily: {
        sans: [
          "Plus Jakarta Sans",
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "sans-serif",
        ],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      borderRadius: {
        glass: "28px",
      },
    },
  },
  plugins: [],
};


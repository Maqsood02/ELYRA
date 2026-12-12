/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        elyra: {
          bg: "#F3F7F4",
          forest: "#FFFFFF",
          emerald: "#E6EFE8",
          olive: "#4D7326",
          moss: "#5C8232",
          text: "#12261A",
          muted: "#506658",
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

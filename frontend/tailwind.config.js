/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      screens: {
        mobileL: "425px",
        tab: "768px",
        laptop: "1024px",
        laptopL: "1440px",
        laptop4k: "2560px",
      },
      fontFamily: {
        sans: [
          "Inter",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Roboto",
          "Arial",
          "sans-serif",
        ],
      },
      // InventorySouq design system tokens (see the "Final Design" canvas).
      colors: {
        souq: {
          page: "#F9F9F9",
          surface: "#FFFFFF",
          subtle: "#F4F6F8",
          hover: "#F6F8FA",
          control: "#F1F3F6",
          line: "#E1E5EA",
          "line-control": "#D5DAE0",
          divider: "#EDF0F3",
          ink: "#1D1F23",
          "ink-soft": "#2B2F35",
          muted: "#5E636B",
          "on-brand": "#FFFFFF",
          "teal-label": "#087568",
          teal: {
            DEFAULT: "#02C7B0",
            ink: "#04564D",
            tint: "#D9F6F2",
            border: "#A9EBE3",
            wash: "#EAFAF8",
          },
          blue: {
            DEFAULT: "#1998FD",
            ink: "#0A4F8F",
            tint: "#DDEFFF",
            border: "#B4DBFE",
            wash: "#EAF4FF",
          },
          violet: {
            DEFAULT: "#7A5AF9",
            ink: "#3F25B0",
            tint: "#E8E2FE",
            border: "#D0C5FD",
            wash: "#F2EEFF",
          },
          orange: {
            DEFAULT: "#FE5B1E",
            ink: "#8F2800",
            tint: "#FFE4D8",
            border: "#FFC7AE",
            wash: "#FFF0E8",
          },
        },
      },
      borderRadius: {
        card: "20px",
        shell: "26px",
      },
      spacing: {
        gutter: "15px",
      },
      minHeight: {
        tap: "44px",
      },
      backgroundImage: {
        "souq-primary": "linear-gradient(135deg, #02C7B0 0%, #1998FD 100%)",
        "souq-ai": "linear-gradient(90deg, #7A5AF9 0%, #1998FD 55%, #02C7B0 100%)",
      },
    },
  },
  plugins: [require("daisyui")],
  daisyui: {
    themes: ["light", "dark"], // Enables both themes
  },
};

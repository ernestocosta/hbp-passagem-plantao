/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],

  theme: {
    extend: {
      colors: {
        brand: {
          50: "#f0f9f0",
          100: "#dcf1dc",
          200: "#b9e3ba",
          300: "#8ecf90",
          soft: "#EEF7EE",
          light: "#6DB96C",
          DEFAULT: "#3E8E41",
          dark: "#2C6B2F",
          darker: "#1F4F21",
        },

        accent: {
          DEFAULT: "#2FA36B",
          dark: "#22824F",
          light: "#5FC28F",
          soft: "#E7F7EF",
        },

        ink: {
          50: "#f7f8f9",
          100: "#eef0f2",
          200: "#dfe3e8",
          300: "#c3cad2",
          400: "#98a2ae",
          500: "#6b7684",
          600: "#4d5866",
          700: "#374151",
          800: "#232b36",
          900: "#161b22",
        },

        sidebar: {
          top: "#1F4F21",
          bottom: "#0F2F14",
        },
      },

      fontFamily: {
        sans: [
          "'Inter var'",
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "sans-serif",
        ],
      },

      backgroundImage: {
        "brand-gradient":
          "linear-gradient(160deg, #1F4F21 0%, #16351A 60%, #0F2115 100%)",
        "brand-gradient-soft":
          "linear-gradient(135deg, #3E8E41 0%, #2C6B2F 100%)",
        "mesh-soft":
          "radial-gradient(at 0% 0%, rgba(62,142,65,.10) 0px, transparent 50%), radial-gradient(at 100% 0%, rgba(47,163,107,.08) 0px, transparent 50%)",
      },

      boxShadow: {
        card: "0 1px 2px rgba(15, 23, 42, .04), 0 8px 24px -8px rgba(15, 23, 42, .10)",
        soft: "0 12px 32px -12px rgba(15, 23, 42, .18)",
        glow: "0 0 0 1px rgba(62,142,65,.12), 0 8px 24px -8px rgba(62,142,65,.35)",
        nav: "4px 0 24px rgba(0,0,0,.18)",
      },

      borderRadius: {
        xl2: "1.25rem",
        xl3: "1.5rem",
      },

      keyframes: {
        "fade-in": {
          "0%": { opacity: 0, transform: "translateY(4px)" },
          "100%": { opacity: 1, transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-in": "fade-in .25s ease-out",
      },
    },
  },

  plugins: [],
};
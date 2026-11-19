import type { Config } from "tailwindcss";

const rgbVar = (name: string) => `rgb(var(${name}) / <alpha-value>)`;

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      colors: {
        ink: {
          950: rgbVar("--ink-950"),
          900: rgbVar("--ink-900"),
          850: rgbVar("--ink-850"),
          800: rgbVar("--ink-800"),
          700: rgbVar("--ink-700")
        },
        line: rgbVar("--line"),
        brass: {
          DEFAULT: rgbVar("--brass"),
          light: rgbVar("--brass-light")
        },
        bone: rgbVar("--bone")
      },
      fontFamily: {
        display: ["var(--font-display)", "serif"],
        sans: ["var(--font-sans)", "sans-serif"]
      },
      boxShadow: {
        lift: "0 1px 0 0 rgb(255 255 255 / 0.04) inset, 0 12px 32px -12px rgb(0 0 0 / 0.6)"
      }
    }
  },
  plugins: []
};

export default config;

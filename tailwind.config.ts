import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    colors: {
      transparent: "transparent",
      current: "currentColor",
      inherit: "inherit",
      sunken: "var(--sunken)",
      ground: "var(--ground)",
      panel: "var(--panel)",
      raised: "var(--raised)",
      line: {
        1: "var(--line-1)",
        2: "var(--line-2)",
        3: "var(--line-3)",
      },
      text: {
        1: "var(--text-1)",
        2: "var(--text-2)",
        3: "var(--text-3)",
        4: "var(--text-4)",
      },
      accent: {
        DEFAULT: "var(--accent)",
        ink: "var(--accent-ink)",
        text: "var(--accent-text)",
        soft: "var(--accent-soft)",
        line: "var(--accent-line)",
        hover: "var(--accent-hover)",
        press: "var(--accent-press)",
      },
      pass: { DEFAULT: "var(--pass)", soft: "var(--pass-soft)" },
      fail: { DEFAULT: "var(--fail)", soft: "var(--fail-soft)", line: "var(--fail-line)" },
      warn: { DEFAULT: "var(--warn)", soft: "var(--warn-soft)" },
      close: { DEFAULT: "var(--close)", press: "var(--close-press)", glyph: "var(--close-glyph)" },
      hover: "var(--hover)",
      press: "var(--press)",
      scrim: "var(--scrim)",
    },
    fontFamily: {
      ui: ["var(--font-ui)"],
      data: ["var(--font-data)"],
    },
    fontSize: {
      "2xs": ["11px", { lineHeight: "15px" }],
      xs: ["12px", { lineHeight: "17px" }],
      sm: ["13px", { lineHeight: "19px" }],
      md: ["15px", { lineHeight: "21px" }],
      lg: ["18px", { lineHeight: "24px" }],
      xl: ["24px", { lineHeight: "30px" }],
    },
    fontWeight: {
      normal: "450",
      medium: "550",
      semibold: "600",
      bold: "650",
    },
    borderRadius: {
      none: "0",
      xs: "var(--radius-xs)",
      sm: "var(--radius-sm)",
      md: "var(--radius-md)",
      lg: "var(--radius-lg)",
      full: "9999px",
    },
    boxShadow: {
      none: "none",
      pop: "var(--shadow-pop)",
      lift: "var(--shadow-lift)",
      thumb: "var(--shadow-thumb)",
    },
    transitionProperty: {
      none: "none",
      colors: "color, background-color, border-color, box-shadow, fill, stroke, opacity",
      opacity: "opacity",
      transform: "transform",
      shadow: "box-shadow",
      width: "width",
    },
    transitionDuration: {
      DEFAULT: "var(--dur-ui)",
      tap: "var(--dur-tap)",
      ui: "var(--dur-ui)",
      move: "var(--dur-move)",
      view: "var(--dur-view)",
    },
    transitionTimingFunction: {
      DEFAULT: "var(--ease-settle)",
      settle: "var(--ease-settle)",
      exit: "var(--ease-exit)",
      stamp: "var(--ease-stamp)",
    },
    extend: {
      width: {
        sidebar: "var(--sidebar-w)",
        rail: "var(--rail-w)",
      },
      height: {
        titlebar: "var(--titlebar-h)",
        statusbar: "var(--statusbar-h)",
      },
    },
  },
  plugins: [],
};

export default config;

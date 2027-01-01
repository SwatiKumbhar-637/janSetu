import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  future: {
    hoverOnlyWhenSupported: true,
  },
  theme: {
    extend: {
      colors: {
        // Civic Precision Light Tokens (aligned with Ops Portal)
        canvas: "#F8FAFC",
        card: "#FFFFFF",
        subtle: "#F1F5F9",
        line: "#E2E8F0",
        "line-strong": "#CBD5E1",
        ink: "#0F172A",
        "ink-secondary": "#334155",
        "ink-muted": "#64748B",
        "ink-dim": "#94A3B8",

        civic: "#0369A1",
        "civic-hover": "#075985",
        "civic-soft": "#E0F2FE",
        "civic-border": "#BAE6FD",
        "civic-deep": "#0C4A6E",

        // Mapped Citizen Stitch Aliases -> Civic Precision Light
        primary: "#0F172A",
        "on-primary": "#FFFFFF",
        "primary-container": "#0369A1",
        "on-primary-container": "#E0F2FE",
        "primary-fixed": "#E0F2FE",
        "primary-fixed-dim": "#BAE6FD",
        "on-primary-fixed": "#0C4A6E",
        "on-primary-fixed-variant": "#075985",
        "inverse-primary": "#BAE6FD",

        secondary: "#0369A1",
        "on-secondary": "#FFFFFF",
        "secondary-container": "#E0F2FE",
        "on-secondary-container": "#0C4A6E",
        "secondary-fixed": "#E0F2FE",
        "secondary-fixed-dim": "#BAE6FD",
        "on-secondary-fixed": "#0C4A6E",
        "on-secondary-fixed-variant": "#075985",

        tertiary: "#047857",
        "on-tertiary": "#FFFFFF",
        "tertiary-container": "#ECFDF5",
        "on-tertiary-container": "#065F46",
        "tertiary-fixed": "#ECFDF5",
        "tertiary-fixed-dim": "#A7F3D0",
        "on-tertiary-fixed": "#065F46",
        "on-tertiary-fixed-variant": "#047857",

        error: "#DC2626",
        "on-error": "#FFFFFF",
        "error-container": "#FEF2F2",
        "on-error-container": "#991B1B",

        surface: "#F8FAFC",
        background: "#F8FAFC",
        "surface-bright": "#FFFFFF",
        "surface-dim": "#E2E8F0",
        "surface-container-lowest": "#FFFFFF",
        "surface-container-low": "#F1F5F9",
        "surface-container": "#F1F5F9",
        "surface-container-high": "#E2E8F0",
        "surface-container-highest": "#CBD5E1",
        "surface-variant": "#E2E8F0",
        "surface-tint": "#0369A1",
        "on-surface": "#0F172A",
        "on-background": "#0F172A",
        "on-surface-variant": "#475569",
        "inverse-surface": "#0F172A",
        "inverse-on-surface": "#F8FAFC",
        outline: "#94A3B8",
        "outline-variant": "#E2E8F0",

        // Document Semantic Aliases
        "teal-bright": "#047857",
        "fraud-crimson": "#DC2626",
        "fraud-crimson-dark": "#991B1B",
        "verify-sky": "#0369A1",
      },
      fontFamily: {
        sans: ['"Inter"', '"Noto Sans Devanagari"', "system-ui", "sans-serif"],
        heading: ['"Plus Jakarta Sans"', '"Noto Sans Devanagari"', '"Inter"', "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        card: "0 1px 2px rgba(15, 23, 42, 0.04)",
        float: "0 8px 24px -6px rgba(15, 23, 42, 0.12)",
        fab: "0 6px 16px rgba(3, 105, 161, 0.30)",
      },
    },
  },
  plugins: [],
} satisfies Config;

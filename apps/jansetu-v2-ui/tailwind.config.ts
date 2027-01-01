import type { Config } from "tailwindcss";

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        // ============================================================
        // Civic Precision Light Design System (Primary Semantic Tokens)
        // ============================================================
        canvas: "var(--bg-canvas)",
        card: "var(--bg-surface)",
        subtle: "var(--bg-subtle)",
        "surface-hover": "var(--bg-hover)",
        line: "var(--border-default)",
        "line-strong": "var(--border-strong)",

        ink: "var(--ink-primary)",
        "ink-secondary": "var(--ink-secondary)",
        "ink-muted": "var(--ink-muted)",
        "ink-dim": "var(--ink-dim)",
        "ink-variant": "var(--ink-secondary)",

        civic: "var(--civic-accent)",
        "civic-hover": "var(--civic-accent-hover)",
        "civic-soft": "var(--civic-accent-soft)",
        "civic-border": "var(--civic-accent-border)",
        "civic-deep": "var(--civic-accent-deep)",

        danger: "var(--danger)",
        "danger-soft": "var(--danger-soft)",
        "danger-border": "var(--danger-border)",
        "danger-dark": "var(--danger-ink)",

        warning: "var(--warning)",
        "warning-soft": "var(--warning-soft)",
        "warning-border": "var(--warning-border)",
        "warning-dark": "var(--warning-ink)",

        success: "var(--success)",
        "success-soft": "var(--success-soft)",
        "success-border": "var(--success-border)",
        "success-dark": "var(--success-ink)",

        // Legacy compatibility aliases mapped to Civic Precision Light
        // Ensures unmigrated Phase 3/4 pages inherit the new palette cleanly
        "primary-soft": "#E0F2FE",
        "primary-dark": "#0C4A6E",
        "surface-sidebar": "#F1F5F9",

        background: "#F8FAFC",
        surface: "#F8FAFC",
        "surface-bright": "#F8FAFC",
        "surface-dim": "#E2E8F0",
        "surface-variant": "#E2E8F0",
        "surface-container-lowest": "#FFFFFF",
        "surface-container-low": "#F8FAFC",
        "surface-container": "#F1F5F9",
        "surface-container-high": "#E2E8F0",
        "surface-container-highest": "#CBD5E1",
        "surface-tint": "#0369A1",

        "on-background": "#0F172A",
        "on-surface": "#0F172A",
        "on-surface-variant": "#334155",
        outline: "#64748B",
        "outline-variant": "#E2E8F0",

        primary: "#0369A1",
        "primary-container": "#0369A1",
        "primary-fixed": "#E0F2FE",
        "primary-fixed-dim": "#BAE6FD",
        "on-primary": "#FFFFFF",
        "on-primary-container": "#FFFFFF",
        "on-primary-fixed": "#0C4A6E",
        "on-primary-fixed-variant": "#075985",
        "inverse-primary": "#7DD3FC",

        secondary: "#475569",
        "secondary-container": "#F1F5F9",
        "secondary-fixed": "#F1F5F9",
        "secondary-fixed-dim": "#CBD5E1",
        "on-secondary": "#FFFFFF",
        "on-secondary-container": "#334155",
        "on-secondary-fixed": "#0F172A",
        "on-secondary-fixed-variant": "#334155",

        tertiary: "#047857",
        "tertiary-container": "#047857",
        "tertiary-fixed": "#ECFDF5",
        "tertiary-fixed-dim": "#6EE7B7",
        "on-tertiary": "#FFFFFF",
        "on-tertiary-container": "#ECFDF5",
        "on-tertiary-fixed": "#064E3B",
        "on-tertiary-fixed-variant": "#065F46",

        error: "#DC2626",
        "error-container": "#FEF2F2",
        "on-error": "#FFFFFF",
        "on-error-container": "#991B1B",

        "inverse-surface": "#0F172A",
        "inverse-on-surface": "#F8FAFC",
      },
      fontFamily: {
        display: ["Plus Jakarta Sans", "Inter", "system-ui", "-apple-system", "sans-serif"],
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
        "headline-lg": ["Plus Jakarta Sans", "Inter", "sans-serif"],
        "headline-md": ["Plus Jakarta Sans", "Inter", "sans-serif"],
        "headline-sm": ["Plus Jakarta Sans", "Inter", "sans-serif"],
        "label-lg": ["Inter", "sans-serif"],
        "label-md": ["Inter", "sans-serif"],
        "label-mono": ["JetBrains Mono", "monospace"],
        "body-lg": ["Inter", "sans-serif"],
        "body-md": ["Inter", "sans-serif"],
        "body-sm": ["Inter", "sans-serif"],
      },
      fontSize: {
        "headline-lg": ["28px", { lineHeight: "34px", letterSpacing: "-0.025em", fontWeight: "700" }],
        "headline-md": ["22px", { lineHeight: "28px", letterSpacing: "-0.02em", fontWeight: "600" }],
        "headline-sm": ["17px", { lineHeight: "24px", letterSpacing: "-0.015em", fontWeight: "600" }],
        "label-lg": ["14px", { lineHeight: "20px", letterSpacing: "-0.005em", fontWeight: "500" }],
        "label-md": ["12px", { lineHeight: "16px", letterSpacing: "0.01em", fontWeight: "500" }],
        "label-mono": ["12px", { lineHeight: "16px", letterSpacing: "0em", fontWeight: "500" }],
        "body-lg": ["15px", { lineHeight: "22px", letterSpacing: "-0.005em", fontWeight: "400" }],
        "body-md": ["14px", { lineHeight: "20px", letterSpacing: "0em", fontWeight: "400" }],
        "body-sm": ["13px", { lineHeight: "18px", letterSpacing: "0em", fontWeight: "400" }],
      },
      spacing: {
        gutter: "1rem",
        "space-xs": "0.25rem",
        "space-sm": "0.5rem",
        "space-md": "1rem",
        "space-lg": "1.5rem",
        "space-xl": "2rem",
        margin: "1.5rem",
      },
      borderRadius: {
        DEFAULT: "0.375rem",
        md: "0.5rem",
        lg: "0.625rem",
        xl: "0.75rem",
        full: "9999px",
      },
      boxShadow: {
        card: "0 1px 2px 0 rgba(15, 23, 42, 0.04)",
        popover: "0 10px 25px -5px rgba(15, 23, 42, 0.08), 0 4px 10px -4px rgba(15, 23, 42, 0.04)",
      },
      transitionTimingFunction: {
        "civic-out": "var(--ease-out)",
        "civic-in-out": "var(--ease-in-out)",
        drawer: "var(--ease-drawer)",
      },
    },
  },
  plugins: [],
} satisfies Config;

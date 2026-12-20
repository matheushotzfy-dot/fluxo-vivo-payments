import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: { "2xl": "1400px" },
    },
    extend: {
      fontFamily: {
        // Dentro de [data-cn] (desenho novo) as variáveis apontam para Onest (texto) / Bricolage Grotesque (títulos e números);
        // fora dele valem as fontes antigas. Ver DESIGN.md.
        sans: ["var(--font-sans, Figtree)", "system-ui", "sans-serif"],
        display: ["var(--font-display, 'Chakra Petch')", "var(--font-sans, Figtree)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono, 'IBM Plex Mono')", "monospace"],
        numbers: ["var(--font-display, 'Chakra Petch')", "var(--font-sans, Figtree)", "system-ui", "sans-serif"],
        heading: ["var(--font-display, 'Chakra Petch')", "var(--font-sans, Figtree)", "system-ui", "sans-serif"],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        "logo-surface": "hsl(var(--logo-surface))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
          elevated: "hsl(var(--card-elevated))",
          inset: "hsl(var(--card-inset))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
        success: {
          DEFAULT: "hsl(var(--success))",
          foreground: "hsl(var(--success-foreground))",
        },
        warning: {
          DEFAULT: "hsl(var(--warning))",
          foreground: "hsl(var(--warning-foreground))",
        },
        info: {
          DEFAULT: "hsl(var(--info))",
          foreground: "hsl(var(--info-foreground))",
        },
        awards: {
          obsidian: "hsl(var(--awards-obsidian))",
          surface: "hsl(var(--awards-surface))",
          accent: "hsl(var(--awards-accent))",
          steel: "hsl(var(--awards-steel))",
          ink: "hsl(var(--awards-ink))",
        },
        // Desenho novo (só dentro de [data-cn]): bg-cn-surface, text-cn-ink-2, border-cn-line, bg-cn-sky/20…
        cn: Object.fromEntries(
          ["bg", "surface", "surface-2", "surface-3", "line", "line-strong", "ink", "ink-2", "ink-3", "ink-4", "abyss", "navy", "navy-2", "navy-3",
            "blue", "blue-2", "blue-ink", "blue-soft", "sky", "sky-hi", "sky-lo", "sky-soft", "sky-ink", "focus",
            "ok", "ok-soft", "ok-fill", "warn", "warn-soft", "warn-fill", "bad", "bad-soft", "bad-fill"]
            .map((name) => [name, `rgb(var(--cn-${name}) / <alpha-value>)`]),
        ),
        chart: {
          "1": "hsl(var(--chart-1))",
          "2": "hsl(var(--chart-2))",
          "3": "hsl(var(--chart-3))",
          "4": "hsl(var(--chart-4))",
          "5": "hsl(var(--chart-5))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        "cn-xs": "var(--cn-r-xs)",
        "cn-sm": "var(--cn-r-sm)",
        "cn-md": "var(--cn-r-md)",
        "cn-lg": "var(--cn-r-lg)",
        "cn-xl": "var(--cn-r-xl)",
        "cn-tile": "var(--cn-r-tile)",
      },
      boxShadow: {
        "cn-1": "var(--cn-shadow-1)",
        "cn-2": "var(--cn-shadow-2)",
        "cn-3": "var(--cn-shadow-3)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0", opacity: "0" },
          to: { height: "var(--radix-accordion-content-height)", opacity: "1" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)", opacity: "1" },
          to: { height: "0", opacity: "0" },
        },
        "fade-in": {
          "0%": { opacity: "0", transform: "translateY(6px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "scale-in": {
          "0%": { transform: "scale(0.97)", opacity: "0" },
          "100%": { transform: "scale(1)", opacity: "1" },
        },
        shimmer: {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(100%)" },
        },
        "pulse-glow": {
          "0%, 100%": { opacity: "0.4" },
          "50%": { opacity: "0.8" },
        },
        kenburns: {
          "0%": { transform: "scale(1.05) translate(0, 0)" },
          "100%": { transform: "scale(1.18) translate(-2%, -1%)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.25s cubic-bezier(0.16, 1, 0.3, 1)",
        "accordion-up": "accordion-up 0.25s cubic-bezier(0.16, 1, 0.3, 1)",
        "fade-in": "fade-in 0.35s cubic-bezier(0.16, 1, 0.3, 1)",
        "scale-in": "scale-in 0.25s cubic-bezier(0.16, 1, 0.3, 1)",
        shimmer: "shimmer 2s ease-in-out infinite",
        "pulse-glow": "pulse-glow 3s ease-in-out infinite",
      },
    },
  },
  plugins: [animate],
} satisfies Config;

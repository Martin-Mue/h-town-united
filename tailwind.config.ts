import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";
import plugin from "tailwindcss/plugin";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "1rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        display: ["'Barlow Condensed'", "Oswald", "sans-serif"],
        body: ["Barlow", "Inter", "system-ui", "sans-serif"],
        graffiti: ["'Permanent Marker'", "cursive"],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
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
        },
        dart: {
          green: "hsl(var(--dart-green))",
          cyan: "hsl(var(--dart-cyan))",
          gold: "hsl(var(--dart-gold))",
          surface: "hsl(var(--dart-surface))",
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
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "pulse-glow": {
          "0%, 100%": { opacity: "0.6" },
          "50%": { opacity: "1" },
        },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(20px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "scale-in": {
          from: { opacity: "0", transform: "scale(0.9)" },
          to: { opacity: "1", transform: "scale(1)" },
        },
        "trophy-drop": {
          "0%": { opacity: "0", transform: "translateY(-120%) rotate(-12deg) scale(0.6)" },
          "60%": { opacity: "1", transform: "translateY(8%) rotate(2deg) scale(1.05)" },
          "80%": { transform: "translateY(-4%) rotate(-1deg) scale(0.98)" },
          "100%": { opacity: "1", transform: "translateY(0) rotate(0) scale(1)" },
        },
        "trophy-shine": {
          "0%": { transform: "translateX(-150%) skewX(-20deg)", opacity: "0" },
          "40%": { opacity: "0.9" },
          "100%": { transform: "translateX(150%) skewX(-20deg)", opacity: "0" },
        },
        "engrave-in": {
          "0%": { opacity: "0", letterSpacing: "0.6em", filter: "blur(6px)" },
          "100%": { opacity: "1", letterSpacing: "0.05em", filter: "blur(0)" },
        },
        "confetti-fall": {
          "0%": { transform: "translateY(-20vh) rotate(0deg)", opacity: "1" },
          "100%": { transform: "translateY(120vh) rotate(720deg)", opacity: "0" },
        },
        // a dart sticking into the simulated board: a little overshoot, then it settles
        "dart-pop": {
          "0%": { opacity: "0", transform: "scale(1.9)" },
          "60%": { opacity: "1", transform: "scale(0.92)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        // Battleship: a hit flares up red, a sunk ship flares bigger, a splash spreads like a ripple, a hot number glows amber
        "ship-hit": {
          "0%": { transform: "scale(1)", boxShadow: "0 0 0 0 hsl(var(--destructive) / 0.9)" },
          "35%": { transform: "scale(1.55)" },
          "100%": { transform: "scale(1)", boxShadow: "0 0 0 16px hsl(var(--destructive) / 0)" },
        },
        "ship-sunk": {
          "0%": { transform: "scale(1) rotate(0)", boxShadow: "0 0 0 0 hsl(var(--destructive) / 1)" },
          "25%": { transform: "scale(1.9) rotate(-8deg)" },
          "50%": { transform: "scale(1.3) rotate(6deg)" },
          "100%": { transform: "scale(1) rotate(0)", boxShadow: "0 0 0 26px hsl(var(--destructive) / 0)" },
        },
        "ship-splash": {
          "0%": { transform: "scale(1)", boxShadow: "0 0 0 0 hsl(var(--primary) / 0.8)" },
          "100%": { transform: "scale(1)", boxShadow: "0 0 0 18px hsl(var(--primary) / 0)" },
        },
        "ship-near": {
          "0%, 100%": { transform: "scale(1)", boxShadow: "0 0 0 0 hsl(var(--accent) / 0.9)" },
          "50%": { transform: "scale(1.35)", boxShadow: "0 0 0 10px hsl(var(--accent) / 0)" },
        },
        // Placement: a ship snaps into place (a short settle), the current ship card pulses an outline ring (transform/opacity only)
        "ship-snap": {
          "0%": { transform: "scale(1.7)", opacity: "0.3" },
          "60%": { transform: "scale(0.88)", opacity: "1" },
          "100%": { transform: "scale(1)", opacity: "1" },
        },
        "ship-ping": {
          "0%": { transform: "scale(1)", opacity: "0.85" },
          "100%": { transform: "scale(1.12, 1.3)", opacity: "0" },
        },
        "ship-reveal": {
          "0%": { opacity: "0", transform: "translateY(8px) scale(0.9)" },
          "100%": { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "ship-shake": {
          "0%, 100%": { transform: "translateX(0)" },
          "20%": { transform: "translateX(-5px)" },
          "40%": { transform: "translateX(5px)" },
          "60%": { transform: "translateX(-3px)" },
          "80%": { transform: "translateX(3px)" },
        },
        "banner-pop": {
          "0%": { opacity: "0", transform: "scale(0.8)" },
          "60%": { opacity: "1", transform: "scale(1.06)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        // Party games: minigolf ball hop and sink, vault lock opening, revealed digits, higher/lower arrows
        "ball-hop": {
          "0%, 100%": { transform: "translateY(0) scale(1)" },
          "50%": { transform: "translateY(-16px) scale(1.12)" },
        },
        "ball-sink": {
          "0%": { transform: "scale(1)", opacity: "1" },
          "60%": { transform: "scale(0.5)", opacity: "1" },
          "100%": { transform: "scale(0.5)", opacity: "0.35" },
        },
        "lock-open": {
          "0%": { transform: "scale(1) rotate(0)", boxShadow: "0 0 0 0 hsl(var(--accent) / 0.9)" },
          "40%": { transform: "scale(1.35) rotate(-14deg)" },
          "100%": { transform: "scale(1) rotate(0)", boxShadow: "0 0 0 18px hsl(var(--accent) / 0)" },
        },
        "digit-reveal": {
          "0%": { opacity: "0", transform: "translateY(10px) scale(0.5)" },
          "70%": { opacity: "1", transform: "translateY(-2px) scale(1.15)" },
          "100%": { opacity: "1", transform: "translateY(0) scale(1)" },
        },
        "arrow-up": {
          "0%": { opacity: "0", transform: "translateY(14px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "arrow-down": {
          "0%": { opacity: "0", transform: "translateY(-14px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "pulse-glow": "pulse-glow 2s ease-in-out infinite",
        "slide-up": "slide-up 0.4s ease-out",
        "scale-in": "scale-in 0.3s ease-out",
        "trophy-drop": "trophy-drop 1.1s cubic-bezier(.2,.7,.3,1) both",
        "trophy-shine": "trophy-shine 2.4s ease-in-out 0.8s infinite",
        "engrave-in": "engrave-in 1.2s ease-out 1s both",
        "confetti-fall": "confetti-fall linear forwards",
        "dart-pop": "dart-pop 0.35s ease-out both",
        "ship-hit": "ship-hit 0.7s ease-out both",
        "ship-sunk": "ship-sunk 1.1s ease-out both",
        "ship-splash": "ship-splash 0.8s ease-out both",
        "ship-near": "ship-near 1s ease-in-out 2",
        "ship-shake": "ship-shake 0.45s ease-in-out both",
        "ship-snap": "ship-snap 0.4s ease-out both",
        "ship-ping": "ship-ping 1.4s ease-out infinite",
        "ship-reveal": "ship-reveal 0.45s ease-out both",
        "banner-pop": "banner-pop 0.35s ease-out both",
        "ball-hop": "ball-hop 0.5s ease-out both",
        "ball-sink": "ball-sink 0.6s ease-in both",
        "lock-open": "lock-open 0.9s ease-out both",
        "digit-reveal": "digit-reveal 0.6s ease-out both",
        "arrow-up": "arrow-up 0.4s ease-out both",
        "arrow-down": "arrow-down 0.4s ease-out both",
      },
    },
  },
  plugins: [
    tailwindcssAnimate,
    // Height- and device-based variants for the play screen. Added as plain variants (not as `screens`): object-valued
    // screens switch off Tailwind's `min-[...]` / `max-[...]` variants, which other components use.
    //   short / tiny  = low screens (a phone in Safari with toolbars, a small Android)
    //   compactland   = a phone held sideways (little height)
    //   tablet        = roomy in both directions
    plugin(({ addVariant }) => {
      addVariant("short", "@media (max-height: 700px)");
      addVariant("tiny", "@media (max-height: 600px)");
      addVariant("compactland", "@media (orientation: landscape) and (max-height: 699px)");
      addVariant("tablet", "@media (min-width: 700px) and (min-height: 700px)");
    }),
  ],
} satisfies Config;

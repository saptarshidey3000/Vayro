/**
 * VAYRO Design System Tokens (TypeScript definitions)
 * 
 * Official Brand Direction:
 * Premium automotive technology. Minimal. Dark. Confident. Modern. Technology-driven.
 */

export const tokens = {
  colors: {
    background: {
      main: "#0B1219",
      secondary: "#111C27",
      surface: "#111C27",
      surfaceElevated: "#1B2936",
      glass: "rgba(27, 41, 54, 0.75)",
      card: "#1B2936",
    },
    border: {
      default: "#293B4B",
      subtle: "rgba(41, 59, 75, 0.6)",
      glass: "rgba(54, 201, 149, 0.2)",
      focus: "#36C995",
    },
    text: {
      primary: "#E5EDF4",
      secondary: "#91A2B2",
      muted: "#91A2B2",
      inverse: "#0B1219",
    },
    accent: {
      primary: "#36C995", // VAYRO Emerald Pulse
      primaryForeground: "#0B1219",
      secondary: "#1B2936",
      secondaryForeground: "#E5EDF4",
    },
    status: {
      online: "#36C995",
      success: "#36C995",
      warning: "#F0B65B", // Separated / Convoy gap
      danger: "#EF6868",  // Emergency / SOS
      info: "#70A9E8",    // Telemetry / Satellite lock
      offline: "#91A2B2",
    },
  },
  radius: {
    xs: "4px",
    sm: "8px",       // Small controls, micro-badges
    default: "12px", // Buttons, inputs
    md: "16px",      // Standard cards, modals
    lg: "20px",      // Large containers, bottom sheets
    full: "9999px",
  },
  typography: {
    fontSans: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    fontMono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  },
  shadows: {
    subtle: "0 1px 3px 0 rgba(0, 0, 0, 0.4)",
    card: "0 4px 16px 0 rgba(0, 0, 0, 0.5)",
    elevated: "0 8px 24px 0 rgba(0, 0, 0, 0.6)",
    glow: "0 0 20px rgba(54, 201, 149, 0.15)",
    glowActive: "0 0 28px rgba(54, 201, 149, 0.35)",
  },
  touchTargets: {
    min: "44px",
    primary: "48px",
    ptt: "72px",
  },
} as const;

export type DesignTokens = typeof tokens;

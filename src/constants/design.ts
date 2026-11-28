/**
 * VAYRO Design Constants
 * Standardized spacing scale, breakpoints, typography scales, and automotive UI metrics.
 */

export const SPACING_SCALE = {
  1: "4px",
  2: "8px",
  3: "12px",
  4: "16px",
  5: "20px",
  6: "24px",
  8: "32px",
  10: "40px",
  12: "48px",
  16: "64px",
} as const;

export const BREAKPOINTS = {
  mobileSm: 360,
  mobileBase: 375,
  mobileMd: 390,
  mobileLg: 430,
  tablet: 768,
  laptop: 1024,
  desktop: 1280,
  desktopWide: 1440,
} as const;

export const TYPOGRAPHY_SCALE = {
  display: {
    fontSize: "36px",
    lineHeight: "44px",
    fontWeight: "800",
    letterSpacing: "-0.025em",
  },
  heading1: {
    fontSize: "28px",
    lineHeight: "36px",
    fontWeight: "700",
    letterSpacing: "-0.02em",
  },
  heading2: {
    fontSize: "22px",
    lineHeight: "28px",
    fontWeight: "700",
    letterSpacing: "-0.015em",
  },
  heading3: {
    fontSize: "18px",
    lineHeight: "24px",
    fontWeight: "600",
    letterSpacing: "-0.01em",
  },
  body: {
    fontSize: "14px",
    lineHeight: "20px",
    fontWeight: "400",
  },
  bodyMedium: {
    fontSize: "14px",
    lineHeight: "20px",
    fontWeight: "500",
  },
  small: {
    fontSize: "12px",
    lineHeight: "16px",
    fontWeight: "400",
  },
  metadata: {
    fontSize: "11px",
    lineHeight: "14px",
    fontWeight: "600",
    letterSpacing: "0.06em",
  },
} as const;

export const TOUCH_TARGETS = {
  min: 44,       // Apple & Android human interface guideline minimum
  primary: 48,   // VAYRO automotive thumb standard
  ptt: 72,       // VAYRO high-speed Push-to-Talk touch area
} as const;

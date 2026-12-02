import { env } from "@/constants/env";
import { LocationTrackingConfig } from "../types";

/**
 * Default VAYRO Location Tracking & Freshness Configuration.
 */
export const DEFAULT_LOCATION_CONFIG: LocationTrackingConfig = {
  minIntervalMs: 3500,
  minDistanceMeters: 5,
  heartbeatIntervalMs: 20000,
  maxAcceptableAccuracyMeters: 150,
  maxAgeRejectionMs: 60000,
  freshThresholdMs: 15000,
  delayedThresholdMs: 45000,
  geolocationTimeoutMs: 15000,
  geolocationMaximumAgeMs: 5000,
};

/**
 * Built-in minimal dark MapLibre style used when NEXT_PUBLIC_MAP_STYLE_URL
 * is not configured. Ensures the map renders cleanly with zero unauthorized
 * third-party tile requests or API key errors.
 */
export const VAYRO_FALLBACK_DARK_STYLE = {
  version: 8 as const,
  name: "VAYRO Dark Canvas",
  sources: {},
  layers: [
    {
      id: "vayro-dark-background",
      type: "background" as const,
      paint: {
        "background-color": "#0B1219",
      },
    },
  ],
};

export interface ResolvedMapStyle {
  style: string | typeof VAYRO_FALLBACK_DARK_STYLE;
  hasExternalTiles: boolean;
}

/**
 * Resolves the active MapLibre style URL from environment configuration,
 * falling back safely to the dark automotive canvas when unset.
 */
export function resolveMapStyle(overrideUrl?: string): ResolvedMapStyle {
  const configured = (overrideUrl ?? env.map.styleUrl ?? "").trim();
  if (configured.length > 0 && (configured.startsWith("https://") || configured.startsWith("http://"))) {
    return {
      style: configured,
      hasExternalTiles: true,
    };
  }

  return {
    style: VAYRO_FALLBACK_DARK_STYLE,
    hasExternalTiles: false,
  };
}

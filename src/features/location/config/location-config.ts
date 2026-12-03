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

export type MapStylePresetId = "configured" | "night" | "streets" | "satellite";

export interface MapStylePreset {
  id: MapStylePresetId;
  label: string;
  styleUrl: string;
}

/**
 * Builds Google-Maps-style layer switch presets (Night, Standard, Satellite)
 * ONLY when the user has already configured a valid MapTiler style URL in
 * NEXT_PUBLIC_MAP_STYLE_URL, reusing their own key without ever inventing one.
 */
export function getMapStylePresets(configuredUrl?: string): MapStylePreset[] {
  const raw = (configuredUrl ?? env.map.styleUrl ?? "").trim();
  if (!raw) return [];

  try {
    const parsed = new URL(raw);
    const match = parsed.pathname.match(/^\/maps\/([^/]+)\/style\.json$/);
    if (parsed.hostname !== "api.maptiler.com" || !match || !parsed.searchParams.get("key")) {
      return [];
    }

    const currentSlug = match[1];
    const buildUrl = (slug: string) => {
      const next = new URL(parsed.toString());
      next.pathname = `/maps/${slug}/style.json`;
      return next.toString();
    };

    const nightSlug = currentSlug.includes("dark") ? currentSlug : "streets-v2-dark";
    const streetsSlug = "streets-v2";
    const satelliteSlug = currentSlug.includes("hybrid") ? currentSlug : "hybrid";

    return [
      { id: "night", label: "Night", styleUrl: buildUrl(nightSlug) },
      { id: "streets", label: "Streets", styleUrl: buildUrl(streetsSlug) },
      { id: "satellite", label: "Satellite", styleUrl: buildUrl(satelliteSlug) },
    ];
  } catch {
    return [];
  }
}

export interface CachedViewport {
  lng: number;
  lat: number;
  zoom: number;
}

export function getCachedRoomViewport(roomCode: string): CachedViewport | null {
  if (typeof window === "undefined" || !roomCode) return null;
  try {
    const raw = window.sessionStorage.getItem(`vayro_map_vp:${roomCode.toUpperCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedViewport>;
    if (
      typeof parsed.lng === "number" &&
      Number.isFinite(parsed.lng) &&
      typeof parsed.lat === "number" &&
      Number.isFinite(parsed.lat) &&
      typeof parsed.zoom === "number" &&
      Number.isFinite(parsed.zoom)
    ) {
      return { lng: parsed.lng, lat: parsed.lat, zoom: parsed.zoom };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveCachedRoomViewport(roomCode: string, vp: CachedViewport): void {
  if (typeof window === "undefined" || !roomCode) return;
  try {
    window.sessionStorage.setItem(
      `vayro_map_vp:${roomCode.toUpperCase()}`,
      JSON.stringify(vp)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function clearCachedRoomViewport(roomCode: string): void {
  if (typeof window === "undefined" || !roomCode) return;
  try {
    window.sessionStorage.removeItem(`vayro_map_vp:${roomCode.toUpperCase()}`);
  } catch {
    // Ignore storage access errors
  }
}

/**
 * VAYRO Live Location & Convoy Map Types (Phase 07)
 */

export type LocationPermissionState =
  | "NOT_ENABLED"
  | "REQUESTING_PERMISSION"
  | "SHARING"
  | "PERMISSION_DENIED"
  | "GPS_UNAVAILABLE"
  | "NETWORK_UNAVAILABLE"
  | "PAUSED"
  | "STOPPED"
  | "ERROR";

export type LocationFreshness = "FRESH" | "DELAYED" | "STALE" | "UNAVAILABLE";

export interface LocationCoordinates {
  latitude: number;
  longitude: number;
  accuracy: number;
  heading?: number | null;
  speed?: number | null;
  timestamp: number;
}

export interface MemberLocation {
  id: string;
  roomId: string;
  memberId: string;
  guestId: string;
  latitude: number | null;
  longitude: number | null;
  accuracy: number | null;
  heading: number | null;
  speed: number | null;
  isSharing: boolean;
  recordedAt: number;
  updatedAt: number;
}

export interface LocationTrackingConfig {
  /** Minimum interval between GPS transmissions in milliseconds (default: 3500ms) */
  minIntervalMs: number;
  /** Minimum spatial movement threshold in metres before transmitting (default: 5m) */
  minDistanceMeters: number;
  /** Periodic heartbeat interval in ms to refresh freshness when stationary (default: 20000ms) */
  heartbeatIntervalMs: number;
  /** Maximum acceptable horizontal accuracy in metres (default: 150m) */
  maxAcceptableAccuracyMeters: number;
  /** Maximum age of an OS-cached geolocation reading in ms (default: 60000ms) */
  maxAgeRejectionMs: number;
  /** Threshold in ms for FRESH location status (default: 15000ms) */
  freshThresholdMs: number;
  /** Threshold in ms for DELAYED location status before becoming STALE (default: 45000ms) */
  delayedThresholdMs: number;
  /** Geolocation API timeout option in ms */
  geolocationTimeoutMs: number;
  /** Geolocation API maximumAge option in ms */
  geolocationMaximumAgeMs: number;
}

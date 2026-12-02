import { DEFAULT_LOCATION_CONFIG } from "../config/location-config";
import { LocationFreshness, LocationTrackingConfig } from "../types";

const EARTH_RADIUS_METERS = 6371000;
const CARDINAL_POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Validates WGS84 latitude and longitude bounds and rejects NaN / Infinity.
 */
export function isValidCoordinate(latitude: unknown, longitude: unknown): boolean {
  if (!isFiniteNumber(latitude) || !isFiniteNumber(longitude)) {
    return false;
  }
  if (latitude < -90 || latitude > 90) {
    return false;
  }
  if (longitude < -180 || longitude > 180) {
    return false;
  }
  return true;
}

/**
 * Calculates straight-line geographic distance in metres using the Haversine formula.
 * Returns null if either coordinate pair is invalid or missing.
 */
export function calculateHaversineDistanceMeters(
  from: { latitude?: number | null; longitude?: number | null } | null | undefined,
  to: { latitude?: number | null; longitude?: number | null } | null | undefined
): number | null {
  if (!from || !to) return null;
  if (!isValidCoordinate(from.latitude, from.longitude)) return null;
  if (!isValidCoordinate(to.latitude, to.longitude)) return null;

  const lat1 = (from.latitude as number * Math.PI) / 180;
  const lat2 = (to.latitude as number * Math.PI) / 180;
  const dLat = (((to.latitude as number) - (from.latitude as number)) * Math.PI) / 180;
  const dLon = (((to.longitude as number) - (from.longitude as number)) * Math.PI) / 180;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);

  const a =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

/**
 * Formats straight-line geographic distance into metres or kilometres.
 */
export function formatDistance(meters: number | null | undefined): string {
  if (!isFiniteNumber(meters) || meters < 0) {
    return "--";
  }
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  if (meters < 10000) {
    return `${(meters / 1000).toFixed(2)} km`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

/**
 * Formats speed from m/s to km/h. Treats missing/invalid values as unavailable ("--"),
 * never substituting zero.
 */
export function formatSpeed(speedMetersPerSec: number | null | undefined): string {
  if (!isFiniteNumber(speedMetersPerSec) || speedMetersPerSec < 0 || speedMetersPerSec > 150) {
    return "--";
  }
  const kmh = Math.round(speedMetersPerSec * 3.6);
  return `${kmh} km/h`;
}

/**
 * Formats compass heading (0-360 deg) with cardinal direction.
 * Treats missing/invalid heading as unavailable ("--"), never as 0° North.
 */
export function formatHeading(headingDegrees: number | null | undefined): string {
  if (!isFiniteNumber(headingDegrees) || headingDegrees < 0 || headingDegrees > 360) {
    return "--";
  }
  const normalized = ((headingDegrees % 360) + 360) % 360;
  const index = Math.round(normalized / 45) % 8;
  return `${CARDINAL_POINTS[index]} • ${Math.round(normalized)}°`;
}

/**
 * Classifies location freshness relative to current time.
 */
export function getLocationFreshness(
  recordedAtMs: number | null | undefined,
  nowMs: number = Date.now(),
  config: LocationTrackingConfig = DEFAULT_LOCATION_CONFIG
): LocationFreshness {
  if (!isFiniteNumber(recordedAtMs) || recordedAtMs <= 0) {
    return "UNAVAILABLE";
  }
  const ageMs = Math.max(0, nowMs - recordedAtMs);
  if (ageMs <= config.freshThresholdMs) {
    return "FRESH";
  }
  if (ageMs <= config.delayedThresholdMs) {
    return "DELAYED";
  }
  return "STALE";
}

/**
 * Formats relative timestamp age for UI display.
 */
export function formatFreshnessAge(
  recordedAtMs: number | null | undefined,
  nowMs: number = Date.now()
): string {
  if (!isFiniteNumber(recordedAtMs) || recordedAtMs <= 0) {
    return "No fix";
  }
  const ageSeconds = Math.max(0, Math.floor((nowMs - recordedAtMs) / 1000));
  if (ageSeconds < 5) {
    return "Just now";
  }
  if (ageSeconds < 60) {
    return `${ageSeconds}s ago`;
  }
  const mins = Math.floor(ageSeconds / 60);
  if (mins < 60) {
    return `${mins}m ago`;
  }
  const hours = Math.floor(mins / 60);
  return `${hours}h ago`;
}

export interface TransmissionDecision {
  shouldSend: boolean;
  reason:
    | "initial_fix"
    | "movement_threshold_met"
    | "heartbeat_refresh"
    | "invalid_coordinates"
    | "low_accuracy"
    | "stale_reading"
    | "throttled_interval"
    | "below_movement_threshold";
}

/**
 * Evaluates whether a raw geolocation reading should be transmitted to the backend.
 * Filters invalid coordinates, low-accuracy fixes, stale cached fixes, rapid
 * bursts (< minIntervalMs), and stationary jitter (< minDistanceMeters).
 */
export function shouldTransmitLocation(
  lastSent: { latitude: number; longitude: number; timestamp: number } | null,
  candidate: { latitude: number; longitude: number; accuracy: number; timestamp: number },
  config: LocationTrackingConfig = DEFAULT_LOCATION_CONFIG,
  nowMs: number = Date.now()
): TransmissionDecision {
  if (!isValidCoordinate(candidate.latitude, candidate.longitude)) {
    return { shouldSend: false, reason: "invalid_coordinates" };
  }

  if (
    !isFiniteNumber(candidate.accuracy) ||
    candidate.accuracy < 0 ||
    candidate.accuracy > config.maxAcceptableAccuracyMeters
  ) {
    return { shouldSend: false, reason: "low_accuracy" };
  }

  if (!isFiniteNumber(candidate.timestamp) || nowMs - candidate.timestamp > config.maxAgeRejectionMs) {
    return { shouldSend: false, reason: "stale_reading" };
  }

  if (!lastSent) {
    return { shouldSend: true, reason: "initial_fix" };
  }

  const elapsedMs = candidate.timestamp - lastSent.timestamp;
  if (elapsedMs < config.minIntervalMs) {
    return { shouldSend: false, reason: "throttled_interval" };
  }

  const distanceMeters = calculateHaversineDistanceMeters(lastSent, candidate);
  if (distanceMeters !== null && distanceMeters >= config.minDistanceMeters) {
    return { shouldSend: true, reason: "movement_threshold_met" };
  }

  // Allow periodic freshness heartbeat even when stationary at traffic stops
  if (elapsedMs >= config.heartbeatIntervalMs) {
    return { shouldSend: true, reason: "heartbeat_refresh" };
  }

  return { shouldSend: false, reason: "below_movement_threshold" };
}

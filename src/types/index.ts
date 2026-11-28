/**
 * VAYRO Core Domain Types & Interfaces
 * 
 * Strict TypeScript models for convoy coordination and guest onboarding.
 */

/**
 * Convoy Member Role
 */
export type ConvoyRole = "lead" | "tail" | "member";

/**
 * Vehicle Classification
 */
export type VehicleType = "car" | "motorcycle" | "other";

/**
 * Onboarding Flow Intent
 */
export type OnboardingIntent = "create" | "join";

/**
 * Temporary Client-Side Guest Profile
 * 
 * Note: This represents temporary client-side onboarding state and does NOT
 * constitute authenticated identity or a server-backed account.
 */
export interface GuestProfile {
  displayName: string;
  callsign: string;
  vehicleType: VehicleType;
  vehicleLabel?: string;
  avatarColor?: string;
  createdAt: number;
}

/**
 * Form Input Data for Guest Onboarding
 */
export interface GuestProfileInput {
  displayName: string;
  vehicleType: VehicleType;
  vehicleLabel?: string;
}

/**
 * Room / Convoy Session
 */
export interface ConvoyRoom {
  id: string;
  code: string;
  name: string;
  createdAt: number;
  hostId: string;
  isActive: boolean;
  memberCount: number;
}

/**
 * Real-Time Coordinate & Heading
 */
export interface GeoCoordinates {
  latitude: number;
  longitude: number;
  accuracy: number;
  altitude?: number | null;
  speed?: number | null;
  heading?: number | null;
  timestamp: number;
}

/**
 * Member Presence & Telemetry
 */
export interface ConvoyMemberTelemetry {
  memberId: string;
  callsign: string;
  role: ConvoyRole;
  coordinates?: GeoCoordinates;
  distanceFromLeadMeters?: number;
  isOnline: boolean;
  isSpeaking: boolean;
  batteryLevel?: number;
}

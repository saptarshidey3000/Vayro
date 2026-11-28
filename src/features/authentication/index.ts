/**
 * Authentication & Guest Onboarding Domain
 * 
 * Scope:
 * - Temporary client-side guest profiles (displayName, vehicleType, vehicleLabel)
 * - Local storage isolation for guest sessions
 * - Smooth transition to Supabase anonymous credentials in Phase 05
 */

export const FEATURE_AUTHENTICATION = "authentication";
export * from "@/stores/guest-store";
export * from "@/lib/storage/guest-storage";

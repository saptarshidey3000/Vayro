/**
 * VAYRO State Management Foundation
 * 
 * Central export for Zustand client state stores.
 */

export const STORE_KEYS = {
  GUEST_SESSION: "vayro-guest-session",
  ACTIVE_ROOM: "vayro-active-room",
  AUDIO_SETTINGS: "vayro-audio-settings",
} as const;

export * from "./guest-store";

/**
 * VAYRO Guest Storage Abstraction
 * 
 * Isolates temporary client-side browser storage (localStorage) behind a clean interface.
 * 
 * ARCHITECTURAL NOTICE:
 * This is temporary client-side onboarding persistence designed for frictionless
 * guest access. It does NOT represent server-backed authentication or persistent user accounts.
 * This abstraction enables seamless migration to Supabase anonymous guest sessions in Phase 05.
 */

import { GuestProfile } from "@/types";
import { STORE_KEYS } from "@/stores";

const STORAGE_KEY = STORE_KEYS.GUEST_SESSION;

export const guestStorage = {
  /**
   * Retrieves the stored guest profile from browser storage safely.
   */
  getProfile(): GuestProfile | null {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || !parsed.displayName) {
        return null;
      }
      return parsed as GuestProfile;
    } catch {
      return null;
    }
  },

  /**
   * Persists the guest profile to browser storage.
   */
  saveProfile(profile: GuestProfile): boolean {
    if (typeof window === "undefined") return false;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
      return true;
    } catch {
      return false;
    }
  },

  /**
   * Clears the guest profile from browser storage.
   */
  clearProfile(): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage clear failure
    }
  },

  /**
   * Checks whether a valid guest profile currently exists in local storage.
   */
  hasProfile(): boolean {
    return this.getProfile() !== null;
  },
};

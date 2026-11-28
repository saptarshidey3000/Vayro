import { create } from "zustand";
import { GuestProfile, GuestProfileInput, OnboardingIntent } from "@/types";
import { guestStorage } from "@/lib/storage/guest-storage";

// Curated automotive avatar accent colors
const AVATAR_ACCENT_COLORS = [
  "#36C995", // VAYRO Emerald
  "#70A9E8", // Signal Blue
  "#F0B65B", // Apex Amber
  "#EF6868", // Racing Crimson
  "#A78BFA", // Cyber Violet
  "#38BDF8", // Turbo Cyan
  "#FB923C", // Solar Orange
];

function getRandomAccentColor(): string {
  const index = Math.floor(Math.random() * AVATAR_ACCENT_COLORS.length);
  return AVATAR_ACCENT_COLORS[index];
}

export interface GuestState {
  profile: GuestProfile | null;
  intent: OnboardingIntent | null;
  isHydrated: boolean;

  // Actions
  setProfile: (input: GuestProfileInput) => GuestProfile;
  setIntent: (intent: OnboardingIntent | null) => void;
  clearProfile: () => void;
  hydrate: () => void;
}

export const useGuestStore = create<GuestState>((set, get) => ({
  profile: typeof window !== "undefined" ? guestStorage.getProfile() : null,
  intent: null,
  isHydrated: typeof window !== "undefined",

  setProfile: (input: GuestProfileInput) => {
    const existing = get().profile;
    const trimmedName = input.displayName.trim();
    const trimmedLabel = input.vehicleLabel?.trim() || undefined;

    const updated: GuestProfile = {
      displayName: trimmedName,
      callsign: trimmedName,
      vehicleType: input.vehicleType,
      vehicleLabel: trimmedLabel,
      avatarColor: existing?.avatarColor || getRandomAccentColor(),
      createdAt: existing?.createdAt || Date.now(),
    };

    guestStorage.saveProfile(updated);
    set({ profile: updated });
    return updated;
  },

  setIntent: (intent: OnboardingIntent | null) => {
    set({ intent });
  },

  clearProfile: () => {
    guestStorage.clearProfile();
    set({ profile: null });
  },

  hydrate: () => {
    if (get().isHydrated && get().profile) return;
    const stored = guestStorage.getProfile();
    set({ profile: stored, isHydrated: true });
  },
}));

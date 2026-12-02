import { LocationCoordinates, MemberLocation } from "../types";

export const LOCATIONS_STORAGE_KEY = "vayro_member_locations_data";

export interface LocalLocationIdentity {
  memberId?: string;
  guestId?: string;
}

export interface ILocationRepository {
  upsertMyLocation(
    roomId: string,
    coords: LocationCoordinates,
    localIdentity?: LocalLocationIdentity
  ): Promise<MemberLocation>;

  clearMyLocation(
    roomId: string,
    localIdentity?: LocalLocationIdentity
  ): Promise<void>;

  getRoomLocations(roomId: string): Promise<MemberLocation[]>;
}

/**
 * Local In-Browser Location Repository (Fallback when Supabase is unconfigured).
 * Stores only the current device's latest reading in localStorage; never creates
 * fake remote members or simulated coordinates.
 */
export class LocalLocationRepository implements ILocationRepository {
  private isBrowser(): boolean {
    return typeof window !== "undefined";
  }

  private getStoredLocations(): MemberLocation[] {
    if (!this.isBrowser()) return [];
    try {
      const raw = window.localStorage.getItem(LOCATIONS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as MemberLocation[]) : [];
    } catch {
      return [];
    }
  }

  private saveStoredLocations(items: MemberLocation[]): void {
    if (!this.isBrowser()) return;
    try {
      window.localStorage.setItem(LOCATIONS_STORAGE_KEY, JSON.stringify(items));
      window.dispatchEvent(new CustomEvent("vayro:location_updated"));
    } catch {
      // Ignore storage quota errors
    }
  }

  async upsertMyLocation(
    roomId: string,
    coords: LocationCoordinates,
    localIdentity?: LocalLocationIdentity
  ): Promise<MemberLocation> {
    const guestId = localIdentity?.guestId || "local-driver";
    const memberId = localIdentity?.memberId || guestId;
    const now = Date.now();
    const all = this.getStoredLocations();

    const record: MemberLocation = {
      id: `loc_${roomId}_${memberId}`,
      roomId,
      memberId,
      guestId,
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracy: coords.accuracy,
      heading: coords.heading ?? null,
      speed: coords.speed ?? null,
      isSharing: true,
      recordedAt: coords.timestamp || now,
      updatedAt: now,
    };

    const idx = all.findIndex((item) => item.roomId === roomId && item.memberId === memberId);
    if (idx !== -1) {
      all[idx] = record;
    } else {
      all.push(record);
    }

    this.saveStoredLocations(all);
    return record;
  }

  async clearMyLocation(
    roomId: string,
    localIdentity?: LocalLocationIdentity
  ): Promise<void> {
    const guestId = localIdentity?.guestId;
    const memberId = localIdentity?.memberId || guestId;
    if (!memberId) return;

    const all = this.getStoredLocations().filter(
      (item) => !(item.roomId === roomId && (item.memberId === memberId || item.guestId === guestId))
    );
    this.saveStoredLocations(all);
  }

  async getRoomLocations(roomId: string): Promise<MemberLocation[]> {
    return this.getStoredLocations().filter(
      (item) => item.roomId === roomId && item.isSharing
    );
  }
}

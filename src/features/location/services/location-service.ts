import { isSupabaseConfigured } from "@/lib/supabase/client";
import { LocationCoordinates, MemberLocation } from "../types";
import {
  ILocationRepository,
  LocalLocationIdentity,
  LocalLocationRepository,
} from "../repositories/location-repository";
import { SupabaseLocationRepository } from "../repositories/supabase-location-repository";

/**
 * Composite Location Service (Phase 07)
 *
 * Delegates to SupabaseLocationRepository when Supabase is configured,
 * and LocalLocationRepository only when Supabase is unconfigured.
 * Never silently falls back to localStorage when cloud requests fail.
 */
export class CompositeLocationService implements ILocationRepository {
  private supabaseRepo = new SupabaseLocationRepository();
  private localRepo = new LocalLocationRepository();

  public getActiveRepository(): ILocationRepository {
    if (isSupabaseConfigured()) {
      return this.supabaseRepo;
    }
    return this.localRepo;
  }

  async upsertMyLocation(
    roomId: string,
    coords: LocationCoordinates,
    localIdentity?: LocalLocationIdentity
  ): Promise<MemberLocation> {
    return this.getActiveRepository().upsertMyLocation(roomId, coords, localIdentity);
  }

  async clearMyLocation(
    roomId: string,
    localIdentity?: LocalLocationIdentity
  ): Promise<void> {
    return this.getActiveRepository().clearMyLocation(roomId, localIdentity);
  }

  async getRoomLocations(roomId: string): Promise<MemberLocation[]> {
    return this.getActiveRepository().getRoomLocations(roomId);
  }
}

export const locationService = new CompositeLocationService();

import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
  SupabaseConfigurationError,
  getOrCreateAnonymousSession,
  Database,
} from "@/lib/supabase";
import { LocationCoordinates, MemberLocation } from "../types";
import { ILocationRepository } from "./location-repository";

type MemberLocationRow = Database["public"]["Tables"]["member_locations"]["Row"];

/**
 * Maps a Supabase `member_locations` row to the domain `MemberLocation` entity.
 */
export function mapMemberLocationRowToEntity(row: MemberLocationRow): MemberLocation {
  const parsedRecorded = new Date(row.recorded_at).getTime();
  const parsedUpdated = new Date(row.updated_at).getTime();
  return {
    id: row.id,
    roomId: row.room_id,
    memberId: row.member_id,
    guestId: row.guest_id,
    latitude: row.latitude,
    longitude: row.longitude,
    accuracy: row.accuracy,
    heading: row.heading,
    speed: row.speed,
    isSharing: Boolean(row.is_sharing),
    recordedAt: Number.isFinite(parsedRecorded) ? parsedRecorded : 0,
    updatedAt: Number.isFinite(parsedUpdated) ? parsedUpdated : 0,
  };
}

/**
 * Supabase-backed Convoy Location Repository (Phase 07).
 *
 * Security invariants:
 * - Never sends user_id or guest_id from the client; server derives ownership strictly from auth.uid().
 * - All writes execute via SECURITY DEFINER RPCs (`upsert_member_location_atomic`, `clear_member_location_atomic`).
 * - Reads are governed by RLS policy `"Members can view active convoy locations"`.
 */
export class SupabaseLocationRepository implements ILocationRepository {
  private getClient() {
    if (!isSupabaseConfigured()) {
      throw new SupabaseConfigurationError(
        "Supabase credentials are not configured in .env.local."
      );
    }
    const client = getSupabaseBrowserClient(true);
    if (!client) {
      throw new SupabaseConfigurationError("Could not initialize Supabase browser client.");
    }
    return client;
  }

  async upsertMyLocation(
    roomId: string,
    coords: LocationCoordinates
  ): Promise<MemberLocation> {
    const supabase = this.getClient();
    await getOrCreateAnonymousSession(supabase);

    const { data, error } = await supabase.rpc("upsert_member_location_atomic", {
      p_room_id: roomId,
      p_latitude: coords.latitude,
      p_longitude: coords.longitude,
      p_accuracy: coords.accuracy,
      p_heading: coords.heading ?? null,
      p_speed: coords.speed ?? null,
      p_recorded_at: new Date(coords.timestamp).toISOString(),
    });

    if (error || !data) {
      throw new Error(error?.message || "Failed to publish convoy location.");
    }

    return mapMemberLocationRowToEntity(data as MemberLocationRow);
  }

  async clearMyLocation(roomId: string): Promise<void> {
    const supabase = this.getClient();
    await getOrCreateAnonymousSession(supabase);

    const { error } = await supabase.rpc("clear_member_location_atomic", {
      p_room_id: roomId,
    });

    if (error) {
      throw new Error(error.message || "Failed to stop convoy location sharing.");
    }
  }

  async getRoomLocations(roomId: string): Promise<MemberLocation[]> {
    const supabase = this.getClient();

    const { data, error } = await supabase
      .from("member_locations")
      .select("*")
      .eq("room_id", roomId)
      .eq("is_sharing", true);

    if (error) {
      throw new Error(error.message || "Failed to fetch convoy locations.");
    }

    if (!data) {
      return [];
    }

    return data.map(mapMemberLocationRowToEntity);
  }
}

import { GuestProfile } from "@/types";
import {
  Room,
  RoomMember,
  CreateRoomInput,
  UpdateRoomInput,
  ReadinessState,
  MemberRole,
} from "../types";
import {
  IRoomRepository,
  RoomNotFoundError,
  RoomFullError,
  RoomClosedError,
  UnauthorizedHostActionError,
  MemberRemovedError,
} from "./room-repository";
import {
  getSupabaseBrowserClient,
  isSupabaseConfigured,
  SupabaseConfigurationError,
  getOrCreateAnonymousSession,
  Database,
} from "@/lib/supabase";
import { generateRoomCode, normalizeRoomCode, isValidRoomCode } from "../utils/room-code";

type RoomRow = Database["public"]["Tables"]["rooms"]["Row"];
type RoomMemberRow = Database["public"]["Tables"]["room_members"]["Row"];

/**
 * Maps a Supabase `rooms` table row to the domain `Room` model.
 */
export function mapRoomRowToEntity(row: RoomRow, hostGuestId?: string): Room {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description || undefined,
    convoyType: row.convoy_type,
    hostGuestId: hostGuestId || row.host_user_id,
    status: row.status,
    maxMembers: row.max_members,
    createdAt: new Date(row.created_at).getTime(),
    updatedAt: new Date(row.updated_at).getTime(),
  };
}

/**
 * Maps a Supabase `room_members` table row to the domain `RoomMember` model.
 */
export function mapMemberRowToEntity(row: RoomMemberRow): RoomMember {
  const vType: "car" | "motorcycle" | "other" =
    row.vehicle_type === "suv" || row.vehicle_type === "lead"
      ? "car"
      : row.vehicle_type === "truck"
      ? "other"
      : (row.vehicle_type as "car" | "motorcycle" | "other");

  return {
    id: row.id,
    roomId: row.room_id,
    guestId: row.guest_id,
    displayName: row.display_name,
    vehicleType: vType,
    vehicleLabel: row.vehicle_label || undefined,
    avatarColor: row.avatar_color || undefined,
    role: row.role,
    isHost: row.is_host,
    readiness: row.readiness,
    joinedAt: new Date(row.joined_at).getTime(),
  };
}

/**
 * Supabase-backed Room Repository (Phase 05)
 *
 * Implements persistent, cross-device room storage using Supabase PostgreSQL,
 * Anonymous Authentication, Row Level Security, and atomic stored procedures.
 */
export class SupabaseRoomRepository implements IRoomRepository {
  private getClient() {
    if (!isSupabaseConfigured()) {
      throw new SupabaseConfigurationError(
        "Supabase credentials are not configured in .env.local. Please configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to enable cross-device shared rooms."
      );
    }
    const client = getSupabaseBrowserClient(true);
    if (!client) {
      throw new SupabaseConfigurationError("Could not initialize Supabase browser client.");
    }
    return client;
  }

  async createRoom(
    input: CreateRoomInput,
    hostProfile: GuestProfile
  ): Promise<{ room: Room; member: RoomMember }> {
    const supabase = this.getClient();
    await getOrCreateAnonymousSession(supabase);

    // Collision retry loop: try up to 5 times if code collision happens
    let attempts = 0;
    while (attempts < 5) {
      const roomCode = generateRoomCode();

      // Call atomic RPC
      const { data, error } = await supabase.rpc("create_room_with_host", {
        p_code: roomCode,
        p_name: input.name.trim(),
        p_description: input.description?.trim() || null,
        p_convoy_type: input.convoyType,
        p_max_members: input.maxMembers,
        p_guest_id: hostProfile.displayName,
        p_display_name: hostProfile.displayName,
        p_callsign: hostProfile.callsign,
        p_vehicle_type: hostProfile.vehicleType,
        p_vehicle_label: hostProfile.vehicleLabel || null,
        p_avatar_color: hostProfile.avatarColor || null,
      });

      if (error) {
        // If code collision, retry with new code
        if (error.message.includes("rooms_code_key") || error.code === "23505") {
          attempts++;
          continue;
        }
        throw new Error(error.message);
      }

      if (!data) {
        throw new Error("Failed to create room on server.");
      }

      const roomData = data.room as RoomRow;
      const memberData = data.member as RoomMemberRow;

      const room = mapRoomRowToEntity(roomData, hostProfile.displayName);
      const member = mapMemberRowToEntity(memberData);

      return { room, member };
    }

    throw new Error("Failed to generate a unique room code after multiple attempts. Please try again.");
  }

  async getRoomByCode(code: string): Promise<Room | null> {
    const normalized = normalizeRoomCode(code);
    if (!isValidRoomCode(normalized)) return null;

    const supabase = this.getClient();

    // 1. Try direct member query (works if user is already a member)
    const { data: memberRoomData } = await supabase
      .from("rooms")
      .select("*")
      .eq("code", normalized)
      .maybeSingle();

    if (memberRoomData) {
      // Find host guest_id
      const { data: hostMember } = await supabase
        .from("room_members")
        .select("guest_id")
        .eq("room_id", memberRoomData.id)
        .eq("is_host", true)
        .maybeSingle();

      return mapRoomRowToEntity(memberRoomData, hostMember?.guest_id);
    }

    // 2. Pre-join lookup via public safe RPC function
    const { data: publicData, error } = await supabase.rpc("get_room_by_code_public", {
      p_code: normalized,
    });

    if (error || !publicData) {
      return null;
    }

    return {
      id: publicData.id,
      code: publicData.code,
      name: publicData.name,
      description: publicData.description || undefined,
      convoyType: publicData.convoy_type,
      hostGuestId: "Host", // Placeholder until joined
      status: publicData.status,
      maxMembers: publicData.max_members,
      isRemovedByHost: Boolean(publicData.is_removed),
      createdAt: new Date(publicData.created_at).getTime(),
      updatedAt: new Date(publicData.updated_at).getTime(),
    };
  }

  async getRoomById(id: string): Promise<Room | null> {
    const supabase = this.getClient();
    const { data, error } = await supabase
      .from("rooms")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error || !data) return null;

    const { data: hostMember } = await supabase
      .from("room_members")
      .select("guest_id")
      .eq("room_id", id)
      .eq("is_host", true)
      .maybeSingle();

    return mapRoomRowToEntity(data, hostMember?.guest_id);
  }

  async getRoomMembers(roomId: string): Promise<RoomMember[]> {
    const supabase = this.getClient();
    const { data, error } = await supabase
      .from("room_members")
      .select("*")
      .eq("room_id", roomId)
      .order("joined_at", { ascending: true });

    if (error) {
      throw new Error(error.message || "Failed to load convoy members.");
    }

    if (!data) {
      return [];
    }

    return data.map(mapMemberRowToEntity);
  }

  async joinRoom(
    code: string,
    guestProfile: GuestProfile
  ): Promise<{ room: Room; member: RoomMember }> {
    const normalized = normalizeRoomCode(code);
    const supabase = this.getClient();
    await getOrCreateAnonymousSession(supabase);

    const { data, error } = await supabase.rpc("join_room_atomic", {
      p_code: normalized,
      p_guest_id: guestProfile.displayName,
      p_display_name: guestProfile.displayName,
      p_callsign: guestProfile.callsign,
      p_vehicle_type: guestProfile.vehicleType,
      p_vehicle_label: guestProfile.vehicleLabel || null,
      p_avatar_color: guestProfile.avatarColor || null,
    });

    if (error) {
      const msg = error.message;
      if (msg.includes("RoomNotFoundError")) {
        throw new RoomNotFoundError(normalized);
      }
      if (msg.includes("RoomClosedError")) {
        throw new RoomClosedError();
      }
      if (msg.includes("MemberRemovedError")) {
        throw new MemberRemovedError();
      }
      if (msg.includes("RoomFullError")) {
        throw new RoomFullError(10);
      }
      throw new Error(msg);
    }

    if (!data) {
      throw new Error("Unable to join convoy room.");
    }

    const roomData = data.room as RoomRow;
    const memberData = data.member as RoomMemberRow;

    const room = mapRoomRowToEntity(roomData);
    const member = mapMemberRowToEntity(memberData);

    return { room, member };
  }

  async updateRoom(
    roomId: string,
    requesterGuestId: string,
    updates: UpdateRoomInput
  ): Promise<Room> {
    const supabase = this.getClient();

    const { data, error } = await supabase.rpc("update_room_settings", {
      p_room_id: roomId,
      p_name: updates.name?.trim() || null,
      p_description: updates.description !== undefined ? updates.description.trim() || null : null,
      p_max_members: updates.maxMembers || null,
      p_status: updates.status || null,
    });

    if (error) {
      if (error.message.includes("UnauthorizedHostActionError")) {
        throw new UnauthorizedHostActionError("update convoy settings");
      }
      throw new Error(error.message);
    }

    if (!data) {
      throw new Error("Failed to update room settings.");
    }

    if (updates.status === "closed") {
      await this.revokeRadioSafely(supabase, { action: "close_room", roomId });
    }

    return mapRoomRowToEntity(data as RoomRow, requesterGuestId);
  }

  async updateMemberReadiness(
    roomId: string,
    _guestId: string,
    readiness: ReadinessState
  ): Promise<RoomMember> {
    const supabase = this.getClient();

    const { data, error } = await supabase.rpc("update_member_readiness_atomic", {
      p_room_id: roomId,
      p_readiness: readiness,
    });

    if (error || !data) {
      throw new Error(error?.message || "Failed to update readiness.");
    }

    return mapMemberRowToEntity(data as RoomMemberRow);
  }

  async updateMemberRole(
    roomId: string,
    _requesterGuestId: string,
    targetGuestId: string,
    role: MemberRole
  ): Promise<RoomMember> {
    const supabase = this.getClient();

    // Look up the target member row to obtain their user_id
    const { data: memberRows } = await supabase
      .from("room_members")
      .select("*")
      .eq("room_id", roomId)
      .eq("guest_id", targetGuestId);

    const targetRow = memberRows?.[0];
    if (!targetRow) {
      throw new Error("Target member not found in convoy.");
    }

    const { data, error } = await supabase.rpc("update_member_role_atomic", {
      p_room_id: roomId,
      p_target_user_id: targetRow.user_id,
      p_role: role,
    });

    if (error) {
      if (error.message.includes("UnauthorizedHostActionError")) {
        throw new UnauthorizedHostActionError("assign member roles");
      }
      throw new Error(error.message);
    }

    if (!data) {
      throw new Error("Failed to assign member role.");
    }

    return mapMemberRowToEntity(data as RoomMemberRow);
  }

  async removeMember(
    roomId: string,
    _requesterGuestId: string,
    targetGuestId: string
  ): Promise<void> {
    const supabase = this.getClient();

    const { data: memberRows } = await supabase
      .from("room_members")
      .select("user_id")
      .eq("room_id", roomId)
      .eq("guest_id", targetGuestId);

    const targetRow = memberRows?.[0];
    if (!targetRow) {
      throw new Error("Member not found in room.");
    }

    const { error } = await supabase.rpc("remove_member_atomic", {
      p_room_id: roomId,
      p_target_user_id: targetRow.user_id,
    });

    if (error) {
      if (error.message.includes("UnauthorizedHostActionError")) {
        throw new UnauthorizedHostActionError("remove a crew member");
      }
      throw new Error(error.message);
    }

    await this.revokeRadioSafely(supabase, {
      action: "kick_member",
      roomId,
      targetUserId: targetRow.user_id,
    });
  }

  async leaveRoom(
    roomId: string
  ): Promise<{ roomClosed: boolean; newHostId?: string }> {
    const supabase = this.getClient();

    const { data, error } = await supabase.rpc("leave_room_atomic", {
      p_room_id: roomId,
    });

    if (error || !data) {
      throw new Error(error?.message || "Failed to leave room.");
    }

    await this.revokeRadioSafely(supabase, {
      action: "leave_self",
      roomId,
    });

    return {
      roomClosed: Boolean(data.room_closed),
      newHostId: data.new_host_guest_id,
    };
  }

  /**
   * Awaits server-side LiveKit revocation with `keepalive: true` and a tight
   * timeout so immediate page redirects do not cancel revocation while offline
   * retries never block UI navigation indefinitely.
   */
  private async revokeRadioSafely(
    supabase: ReturnType<SupabaseRoomRepository["getClient"]>,
    payload:
      | { action: "close_room"; roomId: string }
      | { action: "kick_member"; roomId: string; targetUserId: string }
      | { action: "leave_self"; roomId: string }
  ): Promise<void> {
    if (typeof window === "undefined") return;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const req = fetch("/api/radio/revoke", {
        method: "POST",
        keepalive: true,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      }).then(
        () => undefined,
        () => undefined
      );

      await Promise.race([
        req,
        new Promise<void>((resolve) => {
          setTimeout(resolve, 2000);
        }),
      ]);
    } catch {
      // Non-fatal fallback; remaining peers' server reconciliation + short TTL enforce cleanup
    }
  }

  async listActiveRooms(): Promise<Room[]> {
    if (!isSupabaseConfigured()) return [];
    const supabase = this.getClient();

    const { data, error } = await supabase
      .from("rooms")
      .select("*")
      .eq("status", "active")
      .order("created_at", { ascending: false });

    if (error || !data) return [];

    return data.map((r) => mapRoomRowToEntity(r));
  }
}

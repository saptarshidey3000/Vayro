import { LocalRoomRepository, IRoomRepository } from "../repositories/room-repository";
import { SupabaseRoomRepository } from "../repositories/supabase-room-repository";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { GuestProfile } from "@/types";
import {
  Room,
  RoomMember,
  CreateRoomInput,
  UpdateRoomInput,
  ReadinessState,
  MemberRole,
} from "../types";

/**
 * Composite Room Service
 *
 * Automatically delegates to SupabaseRoomRepository when Supabase credentials
 * are configured in .env.local.
 *
 * ARCHITECTURAL RULE:
 * If Supabase is configured and an operation fails, the error is surfaced directly.
 * It will NEVER silently fall back to localStorage on Supabase failure.
 *
 * LocalRoomRepository is only utilized when Supabase credentials are completely unconfigured,
 * enabling friction-free local UI previews without breaking static Next.js builds.
 */
export class CompositeRoomService implements IRoomRepository {
  private supabaseRepo = new SupabaseRoomRepository();
  private localRepo = new LocalRoomRepository();

  public getActiveRepository(): IRoomRepository {
    if (isSupabaseConfigured()) {
      return this.supabaseRepo;
    }
    return this.localRepo;
  }

  public isCloudBackend(): boolean {
    return isSupabaseConfigured();
  }

  async createRoom(
    input: CreateRoomInput,
    hostProfile: GuestProfile
  ): Promise<{ room: Room; member: RoomMember }> {
    return this.getActiveRepository().createRoom(input, hostProfile);
  }

  async getRoomByCode(code: string): Promise<Room | null> {
    return this.getActiveRepository().getRoomByCode(code);
  }

  async getRoomById(id: string): Promise<Room | null> {
    return this.getActiveRepository().getRoomById(id);
  }

  async getRoomMembers(roomId: string): Promise<RoomMember[]> {
    return this.getActiveRepository().getRoomMembers(roomId);
  }

  async joinRoom(
    code: string,
    guestProfile: GuestProfile
  ): Promise<{ room: Room; member: RoomMember }> {
    return this.getActiveRepository().joinRoom(code, guestProfile);
  }

  async updateRoom(
    roomId: string,
    requesterGuestId: string,
    updates: UpdateRoomInput
  ): Promise<Room> {
    return this.getActiveRepository().updateRoom(roomId, requesterGuestId, updates);
  }

  async updateMemberReadiness(
    roomId: string,
    guestId: string,
    readiness: ReadinessState
  ): Promise<RoomMember> {
    return this.getActiveRepository().updateMemberReadiness(roomId, guestId, readiness);
  }

  async updateMemberRole(
    roomId: string,
    requesterGuestId: string,
    targetGuestId: string,
    role: MemberRole
  ): Promise<RoomMember> {
    return this.getActiveRepository().updateMemberRole(
      roomId,
      requesterGuestId,
      targetGuestId,
      role
    );
  }

  async removeMember(
    roomId: string,
    requesterGuestId: string,
    targetGuestId: string
  ): Promise<void> {
    return this.getActiveRepository().removeMember(
      roomId,
      requesterGuestId,
      targetGuestId
    );
  }

  async leaveRoom(
    roomId: string,
    guestId?: string
  ): Promise<{ roomClosed: boolean; newHostId?: string }> {
    return this.getActiveRepository().leaveRoom(roomId, guestId);
  }

  async listActiveRooms(): Promise<Room[]> {
    return this.getActiveRepository().listActiveRooms();
  }
}

/**
 * Global Room Service Singleton (Phase 05)
 */
export const roomService = new CompositeRoomService();

export * from "../repositories/room-repository";
export * from "../repositories/supabase-room-repository";

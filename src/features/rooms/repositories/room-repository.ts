import { GuestProfile } from "@/types";
import {
  Room,
  RoomMember,
  CreateRoomInput,
  UpdateRoomInput,
  ReadinessState,
  MemberRole,
} from "../types";
import { generateRoomCode, normalizeRoomCode, isValidRoomCode } from "../utils/room-code";

/**
 * Storage Keys for Local Development Repository
 */
export const ROOMS_STORAGE_KEY = "vayro_rooms_data";
export const ROOM_MEMBERS_STORAGE_KEY = "vayro_room_members_data";
export const ROOM_KICKED_STORAGE_KEY = "vayro_room_kicked_data";
const LOCATIONS_STORAGE_KEY = "vayro_member_locations_data";

/**
 * Custom Domain Errors for Convoy Rooms
 */
export class RoomNotFoundError extends Error {
  constructor(code?: string) {
    super(code ? `Convoy room with code "${code}" could not be found.` : "Convoy room not found.");
    this.name = "RoomNotFoundError";
  }
}

export class RoomFullError extends Error {
  constructor(maxMembers: number) {
    super(`This convoy has reached its maximum capacity of ${maxMembers} vehicles.`);
    this.name = "RoomFullError";
  }
}

export class RoomClosedError extends Error {
  constructor() {
    super("This convoy room has concluded or been closed by the lead host.");
    this.name = "RoomClosedError";
  }
}

export class AlreadyMemberError extends Error {
  constructor() {
    super("You are already a member of this convoy room.");
    this.name = "AlreadyMemberError";
  }
}

export class UnauthorizedHostActionError extends Error {
  constructor(action = "modify room settings") {
    super(`Only the convoy lead host is authorized to ${action}.`);
    this.name = "UnauthorizedHostActionError";
  }
}

export class MemberRemovedError extends Error {
  constructor() {
    super("You were removed from this convoy by the host and cannot rejoin.");
    this.name = "MemberRemovedError";
  }
}

/**
 * Room Repository Contract Interface
 *
 * Designed for clean plug-and-play migration:
 * - Phase 04: LocalRoomRepository (single-device localStorage + storage events)
 * - Phase 05: SupabaseRoomRepository (PostgreSQL, RLS & Realtime broadcast)
 */
export interface IRoomRepository {
  createRoom(
    input: CreateRoomInput,
    hostProfile: GuestProfile
  ): Promise<{ room: Room; member: RoomMember }>;

  getRoomByCode(code: string): Promise<Room | null>;

  getRoomById(id: string): Promise<Room | null>;

  getRoomMembers(roomId: string): Promise<RoomMember[]>;

  joinRoom(
    code: string,
    guestProfile: GuestProfile
  ): Promise<{ room: Room; member: RoomMember }>;

  updateRoom(
    roomId: string,
    requesterGuestId: string,
    updates: UpdateRoomInput
  ): Promise<Room>;

  updateMemberReadiness(
    roomId: string,
    guestId: string,
    readiness: ReadinessState
  ): Promise<RoomMember>;

  updateMemberRole(
    roomId: string,
    requesterGuestId: string,
    targetGuestId: string,
    role: MemberRole
  ): Promise<RoomMember>;

  removeMember(
    roomId: string,
    requesterGuestId: string,
    targetGuestId: string
  ): Promise<void>;

  leaveRoom(
    roomId: string,
    guestId?: string
  ): Promise<{ roomClosed: boolean; newHostId?: string }>;

  listActiveRooms(): Promise<Room[]>;
}

/**
 * Local Room Repository Implementation (Phase 04)
 *
 * Uses localStorage to simulate room persistence and broadcast state changes
 * via native StorageEvent / CustomEvent so multiple tabs or components stay in sync.
 */
export class LocalRoomRepository implements IRoomRepository {
  private isBrowser(): boolean {
    return typeof window !== "undefined";
  }

  private getStoredRooms(): Room[] {
    if (!this.isBrowser()) return [];
    try {
      const data = window.localStorage.getItem(ROOMS_STORAGE_KEY);
      return data ? (JSON.parse(data) as Room[]) : [];
    } catch {
      return [];
    }
  }

  private saveStoredRooms(rooms: Room[]): void {
    if (!this.isBrowser()) return;
    try {
      window.localStorage.setItem(ROOMS_STORAGE_KEY, JSON.stringify(rooms));
      this.notifyChange();
    } catch {
      // Storage quota or error handling
    }
  }

  private getStoredMembers(): RoomMember[] {
    if (!this.isBrowser()) return [];
    try {
      const data = window.localStorage.getItem(ROOM_MEMBERS_STORAGE_KEY);
      return data ? (JSON.parse(data) as RoomMember[]) : [];
    } catch {
      return [];
    }
  }

  private saveStoredMembers(members: RoomMember[]): void {
    if (!this.isBrowser()) return;
    try {
      window.localStorage.setItem(ROOM_MEMBERS_STORAGE_KEY, JSON.stringify(members));
      this.notifyChange();
    } catch {
      // Storage quota or error handling
    }
  }

  private getKickedMap(): Record<string, string[]> {
    if (!this.isBrowser()) return {};
    try {
      const raw = window.localStorage.getItem(ROOM_KICKED_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, string[]>) : {};
    } catch {
      return {};
    }
  }

  private saveKickedMap(map: Record<string, string[]>): void {
    if (!this.isBrowser()) return;
    try {
      window.localStorage.setItem(ROOM_KICKED_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // Ignore storage quota errors
    }
  }

  private purgeLocalLocations(roomId: string, guestId?: string): void {
    if (!this.isBrowser()) return;
    try {
      const raw = window.localStorage.getItem(LOCATIONS_STORAGE_KEY);
      if (!raw) return;
      const items = JSON.parse(raw) as Array<{ roomId?: string; guestId?: string; memberId?: string }>;
      const filtered = items.filter((item) => {
        if (item.roomId !== roomId) return true;
        if (!guestId) return false;
        return item.guestId !== guestId && item.memberId !== guestId;
      });
      window.localStorage.setItem(LOCATIONS_STORAGE_KEY, JSON.stringify(filtered));
      window.dispatchEvent(new CustomEvent("vayro:location_updated"));
    } catch {
      // Ignore parse/storage errors
    }
  }

  private notifyChange(): void {
    if (!this.isBrowser()) return;
    try {
      window.dispatchEvent(new CustomEvent("vayro:room_updated"));
    } catch {
      // Ignore event dispatch failure in non-standard environments
    }
  }

  /**
   * Generates a collision-free room code against locally stored rooms.
   */
  private generateUniqueCode(existingRooms: Room[]): string {
    const existingCodes = new Set(existingRooms.map((r) => r.code));
    let attempts = 0;
    while (attempts < 50) {
      const code = generateRoomCode();
      if (!existingCodes.has(code)) {
        return code;
      }
      attempts++;
    }
    // Fallback timestamp code if collision threshold is exceeded
    return `VY-${Date.now().toString(36).toUpperCase().slice(-6)}`;
  }

  async createRoom(
    input: CreateRoomInput,
    hostProfile: GuestProfile
  ): Promise<{ room: Room; member: RoomMember }> {
    const rooms = this.getStoredRooms();
    const members = this.getStoredMembers();

    const roomId = `room_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const roomCode = this.generateUniqueCode(rooms);
    const now = Date.now();

    const newRoom: Room = {
      id: roomId,
      code: roomCode,
      name: input.name.trim(),
      description: input.description?.trim() || undefined,
      convoyType: input.convoyType,
      hostGuestId: hostProfile.displayName,
      status: "active",
      maxMembers: Math.min(Math.max(input.maxMembers || 10, 2), 20),
      createdAt: now,
      updatedAt: now,
    };

    const hostMemberId = `member_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const hostMember: RoomMember = {
      id: hostMemberId,
      roomId,
      guestId: hostProfile.displayName,
      displayName: hostProfile.displayName,
      vehicleType: hostProfile.vehicleType,
      vehicleLabel: hostProfile.vehicleLabel,
      avatarColor: hostProfile.avatarColor,
      role: "lead",
      isHost: true,
      readiness: "ready",
      joinedAt: now,
    };

    rooms.push(newRoom);
    members.push(hostMember);

    this.saveStoredRooms(rooms);
    this.saveStoredMembers(members);

    return { room: newRoom, member: hostMember };
  }

  async getRoomByCode(code: string): Promise<Room | null> {
    const normalized = normalizeRoomCode(code);
    if (!isValidRoomCode(normalized)) return null;

    const rooms = this.getStoredRooms();
    return rooms.find((r) => r.code === normalized) || null;
  }

  async getRoomById(id: string): Promise<Room | null> {
    const rooms = this.getStoredRooms();
    return rooms.find((r) => r.id === id) || null;
  }

  async getRoomMembers(roomId: string): Promise<RoomMember[]> {
    const members = this.getStoredMembers();
    return members.filter((m) => m.roomId === roomId).sort((a, b) => a.joinedAt - b.joinedAt);
  }

  async joinRoom(
    code: string,
    guestProfile: GuestProfile
  ): Promise<{ room: Room; member: RoomMember }> {
    const normalized = normalizeRoomCode(code);
    const room = await this.getRoomByCode(normalized);

    if (!room) {
      throw new RoomNotFoundError(normalized);
    }

    if (room.status === "closed") {
      throw new RoomClosedError();
    }

    const kicked = this.getKickedMap()[room.id] || [];
    if (kicked.includes(guestProfile.displayName)) {
      throw new MemberRemovedError();
    }

    const members = this.getStoredMembers();
    const roomMembers = members.filter((m) => m.roomId === room.id);

    // Check if user is already a member
    const existingMember = roomMembers.find(
      (m) => m.guestId === guestProfile.displayName || m.displayName === guestProfile.displayName
    );

    if (existingMember) {
      return { room, member: existingMember };
    }

    // Check capacity
    if (roomMembers.length >= room.maxMembers) {
      throw new RoomFullError(room.maxMembers);
    }

    // Role assignment: If room somehow has no lead, assign lead, else member
    const hasLead = roomMembers.some((m) => m.role === "lead" || m.isHost);
    const assignedRole: MemberRole = hasLead ? "member" : "lead";

    const newMemberId = `member_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const newMember: RoomMember = {
      id: newMemberId,
      roomId: room.id,
      guestId: guestProfile.displayName,
      displayName: guestProfile.displayName,
      vehicleType: guestProfile.vehicleType,
      vehicleLabel: guestProfile.vehicleLabel,
      avatarColor: guestProfile.avatarColor,
      role: assignedRole,
      isHost: false,
      readiness: "not_ready",
      joinedAt: Date.now(),
    };

    members.push(newMember);
    this.saveStoredMembers(members);

    return { room, member: newMember };
  }

  async updateRoom(
    roomId: string,
    requesterGuestId: string,
    updates: UpdateRoomInput
  ): Promise<Room> {
    const rooms = this.getStoredRooms();
    const index = rooms.findIndex((r) => r.id === roomId);

    if (index === -1) {
      throw new RoomNotFoundError();
    }

    const room = rooms[index];

    // Only host may update room parameters
    if (room.hostGuestId !== requesterGuestId) {
      throw new UnauthorizedHostActionError("update convoy settings");
    }

    if (room.status === "closed") {
      throw new RoomClosedError();
    }

    const updatedRoom: Room = {
      ...room,
      name: updates.name ? updates.name.trim() : room.name,
      description: updates.description !== undefined ? updates.description.trim() || undefined : room.description,
      maxMembers: updates.maxMembers ? Math.min(Math.max(updates.maxMembers, 2), 20) : room.maxMembers,
      status: updates.status || room.status,
      updatedAt: Date.now(),
    };

    rooms[index] = updatedRoom;
    this.saveStoredRooms(rooms);

    if (updatedRoom.status === "closed") {
      this.purgeLocalLocations(roomId);
    }

    return updatedRoom;
  }

  async updateMemberReadiness(
    roomId: string,
    guestId: string,
    readiness: ReadinessState
  ): Promise<RoomMember> {
    const members = this.getStoredMembers();
    const index = members.findIndex(
      (m) => m.roomId === roomId && (m.guestId === guestId || m.displayName === guestId)
    );

    if (index === -1) {
      throw new Error("Member not found in room.");
    }

    const updatedMember = { ...members[index], readiness };
    members[index] = updatedMember;
    this.saveStoredMembers(members);

    return updatedMember;
  }

  async updateMemberRole(
    roomId: string,
    requesterGuestId: string,
    targetGuestId: string,
    role: MemberRole
  ): Promise<RoomMember> {
    const room = await this.getRoomById(roomId);
    if (!room) throw new RoomNotFoundError();

    if (room.hostGuestId !== requesterGuestId) {
      throw new UnauthorizedHostActionError("assign member roles");
    }

    const members = this.getStoredMembers();
    const index = members.findIndex(
      (m) => m.roomId === roomId && (m.guestId === targetGuestId || m.displayName === targetGuestId)
    );

    if (index === -1) {
      throw new Error("Target member not found in convoy.");
    }

    const targetMember = members[index];

    // If making target lead, demote previous lead (if not host)
    if (role === "lead") {
      members.forEach((m) => {
        if (m.roomId === roomId && m.role === "lead" && m.id !== targetMember.id) {
          m.role = "member";
        }
      });
    }

    const updatedMember: RoomMember = {
      ...targetMember,
      role,
    };

    members[index] = updatedMember;
    this.saveStoredMembers(members);

    return updatedMember;
  }

  async removeMember(
    roomId: string,
    requesterGuestId: string,
    targetGuestId: string
  ): Promise<void> {
    const room = await this.getRoomById(roomId);
    if (!room) throw new RoomNotFoundError();

    if (room.hostGuestId !== requesterGuestId) {
      throw new UnauthorizedHostActionError("remove a crew member");
    }

    if (requesterGuestId === targetGuestId) {
      throw new Error("Host cannot kick themselves. Use leave convoy instead.");
    }

    const kickedMap = this.getKickedMap();
    const list = kickedMap[roomId] || [];
    if (!list.includes(targetGuestId)) {
      kickedMap[roomId] = [...list, targetGuestId];
      this.saveKickedMap(kickedMap);
    }

    let members = this.getStoredMembers();
    members = members.filter(
      (m) => !(m.roomId === roomId && (m.guestId === targetGuestId || m.displayName === targetGuestId))
    );

    this.saveStoredMembers(members);
    this.purgeLocalLocations(roomId, targetGuestId);
  }

  async leaveRoom(
    roomId: string,
    guestId: string
  ): Promise<{ roomClosed: boolean; newHostId?: string }> {
    const room = await this.getRoomById(roomId);
    if (!room) return { roomClosed: true };

    let members = this.getStoredMembers();
    const remainingInRoom = members.filter(
      (m) => m.roomId === roomId && m.guestId !== guestId && m.displayName !== guestId
    );

    // Remove departing member
    members = members.filter(
      (m) => !(m.roomId === roomId && (m.guestId === guestId || m.displayName === guestId))
    );
    this.saveStoredMembers(members);
    this.purgeLocalLocations(roomId, guestId);

    // If departing member was host
    if (room.hostGuestId === guestId) {
      if (remainingInRoom.length === 0) {
        // Room is empty; close room
        const rooms = this.getStoredRooms();
        const roomIdx = rooms.findIndex((r) => r.id === roomId);
        if (roomIdx !== -1) {
          rooms[roomIdx].status = "closed";
          rooms[roomIdx].updatedAt = Date.now();
          this.saveStoredRooms(rooms);
        }
        return { roomClosed: true };
      } else {
        // Transfer host ownership to the earliest joined remaining member
        remainingInRoom.sort((a, b) => a.joinedAt - b.joinedAt);
        const newHost = remainingInRoom[0];

        // Update room host
        const rooms = this.getStoredRooms();
        const roomIdx = rooms.findIndex((r) => r.id === roomId);
        if (roomIdx !== -1) {
          rooms[roomIdx].hostGuestId = newHost.guestId;
          rooms[roomIdx].updatedAt = Date.now();
          this.saveStoredRooms(rooms);
        }

        // Update member record to host and lead
        members = this.getStoredMembers();
        const memberIdx = members.findIndex((m) => m.id === newHost.id);
        if (memberIdx !== -1) {
          members[memberIdx].isHost = true;
          members[memberIdx].role = "lead";
          this.saveStoredMembers(members);
        }

        return { roomClosed: false, newHostId: newHost.guestId };
      }
    }

    return { roomClosed: false };
  }

  async listActiveRooms(): Promise<Room[]> {
    const rooms = this.getStoredRooms();
    return rooms
      .filter((r) => r.status === "active")
      .sort((a, b) => b.createdAt - a.createdAt);
  }
}

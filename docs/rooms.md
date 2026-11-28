# VAYRO — Room Creation, Room Joining & Convoy Lobby Specification

> **Phase:** Phase 04  
> **Status:** Completed  
> **Package:** `src/features/rooms`  
> **Architecture Pattern:** Repository Pattern (`IRoomRepository`) with Local In-Browser Persistence & Supabase Migration Readiness

---

## 1. Overview & Capabilities

Phase 04 transforms VAYRO from an onboarding experience into an interactive group driving and convoy management application. Drivers can configure a convoy, obtain an unambiguous 6-character room code, share an invitation link, join a room, and enter the Convoy Lobby to prepare for live group driving.

### Key Capabilities

1. **Room Creation (`/create-room`):**
   - Convoy Callout / Name validation (3–40 characters).
   - Formation Category selection: Car Convoy, Motorcycle Ride, Mixed Pack, Road Trip.
   - Crew Capacity Stepper (2 to 20 vehicles, default 10).
   - Optional route description / radio frequency notes (up to 120 characters).
   - Host auto-assignment with `LEAD` navigator role and readiness state `ready`.

2. **Room Joining (`/join-room`):**
   - High-contrast, formatted room code input (`VY-XXXXXX`).
   - Automated prefix handling (accepts `7K4P9Q`, `VY-7K4P9Q`, `vy7k4p9q`, or full URLs).
   - Local Active Convoys roster for rapid local testing and development.
   - Comprehensive error feedback: Not Found, Convoy Full, Session Closed.

3. **Convoy Lobby (`/room/[code]`):**
   - Real-time Convoy Readiness Telemetry HUD: `readyMembersCount / totalMembersCount` with animated progress indicator.
   - Prominent room code display with 1-click Copy Code and Web Share API integration.
   - Crew Formation Roster: `VehicleAvatar`, driver callsign, vehicle label, role badges (`LEAD`, `TAIL`, `CREW`), and readiness state (`READY` vs `PREPARING`).
   - Tactile Driver Readiness Toggle: Large mobile-first action bar at screen bottom.
   - Host Leadership Controls: Modify convoy name, adjust vehicle capacity, assign roles, kick members, or conclude session.
   - Seamless Departure Sequence: Launch modal detailing Phase 06/07/08 telemetry bridge.

---

## 2. Room Code Specification (`VY-XXXXXX`)

Room codes are designed for rapid, error-free verbal communication over vehicle radios and glanceable mobile phone mounts.

```
Format: VY-XXXXXX
Example: VY-7K4P9Q
Alphabet: 23456789ABCDEFGHJKLMNPQRSTUVWXYZ (32 unambiguous characters)
```

### Character Conventions
- **Omitted Characters:** `0` (Zero), `O` (Oscar), `1` (One), `I` (India).
- **Prefix:** `VY-` permanently anchors the VAYRO brand namespace.
- **Normalization:**
  - Case-insensitive (auto-converted to uppercase).
  - Tolerates absence of `VY-` prefix (automatically prepends if 6 valid body characters are supplied).
  - Strips accidental spaces and hyphens.

---

## 3. Data Models (`src/features/rooms/types/index.ts`)

```typescript
export type ConvoyType = "car" | "motorcycle" | "mixed" | "roadtrip";
export type RoomStatus = "active" | "closed";
export type ReadinessState = "ready" | "not_ready";
export type MemberRole = "host" | "lead" | "tail" | "member";

export interface Room {
  id: string;
  code: string; // Format: VY-XXXXXX
  name: string;
  description?: string;
  convoyType: ConvoyType;
  hostGuestId: string;
  status: RoomStatus;
  maxMembers: number; // 2 to 20
  createdAt: number;
  updatedAt: number;
}

export interface RoomMember {
  id: string;
  roomId: string;
  guestId: string;
  displayName: string;
  vehicleType: VehicleType;
  vehicleLabel?: string;
  avatarColor?: string;
  role: MemberRole;
  isHost: boolean;
  readiness: ReadinessState;
  joinedAt: number;
}
```

---

## 4. Repository Architecture (`IRoomRepository`)

All room mutations and data queries are decoupled behind an explicit repository interface:

```typescript
export interface IRoomRepository {
  createRoom(input: CreateRoomInput, hostProfile: GuestProfile): Promise<{ room: Room; member: RoomMember }>;
  getRoomByCode(code: string): Promise<Room | null>;
  getRoomById(id: string): Promise<Room | null>;
  getRoomMembers(roomId: string): Promise<RoomMember[]>;
  joinRoom(code: string, guestProfile: GuestProfile): Promise<{ room: Room; member: RoomMember }>;
  updateRoom(roomId: string, requesterGuestId: string, updates: UpdateRoomInput): Promise<Room>;
  updateMemberReadiness(roomId: string, guestId: string, readiness: ReadinessState): Promise<RoomMember>;
  updateMemberRole(roomId: string, requesterGuestId: string, targetGuestId: string, role: MemberRole): Promise<RoomMember>;
  removeMember(roomId: string, requesterGuestId: string, targetGuestId: string): Promise<void>;
  leaveRoom(roomId: string, guestId: string): Promise<{ roomClosed: boolean; newHostId?: string }>;
  listActiveRooms(): Promise<Room[]>;
}
```

### Local Storage Implementation (`LocalRoomRepository`)
- **Storage Keys:** `vayro_rooms_data` and `vayro_room_members_data`.
- **Event Bus:** Dispatches `vayro:room_updated` custom events and listens to native browser `storage` events for synchronized cross-tab updates.
- **Host Departure Rules:**
  - If the host departs and members remain, leadership transfers automatically to the earliest-joined crew member (`joinedAt` ascending) and promotes their role to `lead`.
  - If the departing member is the sole remaining occupant, the room transitions to `status: "closed"`.
- **Authorization Guard:** Host-only actions (`updateRoom`, `updateMemberRole`, `removeMember`) enforce that `requesterGuestId === room.hostGuestId`.

---

## 5. Architectural Bridge to Phase 05 (Supabase)

The repository abstraction is specifically crafted so Phase 05 replaces `LocalRoomRepository` with `SupabaseRoomRepository`:

1. **Database Schema:** PostgreSQL tables `rooms` and `room_members` mirror `Room` and `RoomMember` interfaces.
2. **Row Level Security (RLS):** Host authorization checks transfer directly from client validation to Postgres RLS policies.
3. **Supabase Realtime:** Storage change listeners (`window.addEventListener('storage', ...)`) are replaced by Supabase Realtime channel subscriptions (`supabase.channel('room:VY-XXXXXX')`).
4. **Code Collision Safety:** Local random generator checks will be backed by database `UNIQUE (code)` constraints and retry logic.

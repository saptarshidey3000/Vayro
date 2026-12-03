import { VehicleType } from "@/types";

/**
 * Convoy Type Category
 */
export type ConvoyType = "car" | "motorcycle" | "mixed" | "roadtrip";

/**
 * Room Operational Status
 */
export type RoomStatus = "active" | "closed";

/**
 * Member Readiness State in Lobby
 */
export type ReadinessState = "ready" | "not_ready";

/**
 * Member Role in Convoy
 */
export type MemberRole = "host" | "lead" | "tail" | "member";

/**
 * Strongly Typed Room Entity
 */
export interface Room {
  id: string;
  code: string; // Format: VY-XXXXXX
  name: string;
  description?: string;
  convoyType: ConvoyType;
  hostGuestId: string; // Callsign / ID of host
  status: RoomStatus;
  maxMembers: number; // Default 10, min 2, max 20
  isRemovedByHost?: boolean; // Set when pre-join/public lookup detects caller was removed by host
  createdAt: number;
  updatedAt: number;
}

/**
 * Strongly Typed Room Member Entity
 */
export interface RoomMember {
  id: string;
  roomId: string;
  guestId: string; // Unique guest callsign or ID
  displayName: string;
  vehicleType: VehicleType;
  vehicleLabel?: string;
  avatarColor?: string;
  role: MemberRole;
  isHost: boolean;
  readiness: ReadinessState;
  joinedAt: number;
}

/**
 * Form Input to Create a Room
 */
export interface CreateRoomInput {
  name: string;
  convoyType: ConvoyType;
  description?: string;
  maxMembers: number;
}

/**
 * Input to Update Room Details (Host only)
 */
export interface UpdateRoomInput {
  name?: string;
  description?: string;
  maxMembers?: number;
  status?: RoomStatus;
}

/**
 * Metadata & Description for Convoy Types
 */
export interface ConvoyTypeOption {
  type: ConvoyType;
  label: string;
  description: string;
}

export const CONVOY_TYPE_OPTIONS: ConvoyTypeOption[] = [
  {
    type: "car",
    label: "Car Convoy",
    description: "Sedans, sport coupes, GTs, and 4x4 vehicles traveling in formation.",
  },
  {
    type: "motorcycle",
    label: "Motorcycle Ride",
    description: "Sportbikes, cruisers, adventure tourers, and scooters.",
  },
  {
    type: "mixed",
    label: "Mixed Convoy",
    description: "Combined group of cars, bikes, and support vehicles.",
  },
  {
    type: "roadtrip",
    label: "Road Trip",
    description: "Long-distance group travel, campers, vans, and multi-day overland tours.",
  },
];

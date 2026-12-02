import { RoomRealtimeEvent, RoomRealtimeEventType } from "./types";

export interface SupabasePostgresPayload {
  schema?: string;
  table: string;
  eventType: "INSERT" | "UPDATE" | "DELETE" | string;
  new?: Record<string, unknown> | null;
  old?: Record<string, unknown> | null;
  commit_timestamp?: string;
}

/**
 * Parses and sanitizes incoming Supabase PostgreSQL replication events into
 * strongly typed VAYRO RoomRealtimeEvents.
 *
 * All client-received data is treated as untrusted and strictly room-scoped.
 */
export function parseRealtimePayload(
  payload: SupabasePostgresPayload,
  expectedRoomId?: string
): RoomRealtimeEvent | null {
  if (!payload || !payload.table || !payload.eventType) {
    return null;
  }

  const { table, eventType, new: newRow, old: oldRow } = payload;
  const now = Date.now();

  if (table === "rooms") {
    const rowId = (newRow?.id || oldRow?.id) as string | undefined;
    if (!rowId) return null;

    if (expectedRoomId && rowId !== expectedRoomId) {
      // Discard events for mismatched rooms
      return null;
    }

    if (eventType === "INSERT") {
      return {
        type: "room_created",
        roomId: rowId,
        timestamp: now,
      };
    }

    if (eventType === "UPDATE") {
      const isClosed = newRow?.status === "closed";
      const wasClosed = oldRow?.status === "closed";

      if (isClosed && !wasClosed) {
        return {
          type: "room_closed",
          roomId: rowId,
          timestamp: now,
        };
      }

      if (oldRow && newRow?.host_user_id !== oldRow.host_user_id) {
        return {
          type: "host_changed",
          roomId: rowId,
          timestamp: now,
        };
      }

      return {
        type: "room_updated",
        roomId: rowId,
        timestamp: now,
      };
    }

    if (eventType === "DELETE") {
      return {
        type: "room_closed",
        roomId: rowId,
        timestamp: now,
      };
    }
  }

  if (table === "room_members") {
    const roomId = (newRow?.room_id || oldRow?.room_id) as string | undefined;
    if (!roomId) return null;

    if (expectedRoomId && roomId !== expectedRoomId) {
      // Discard events for mismatched rooms
      return null;
    }

    const memberId = (newRow?.id || oldRow?.id) as string | undefined;
    const guestId = (newRow?.guest_id || oldRow?.guest_id) as string | undefined;

    if (eventType === "INSERT") {
      return {
        type: "member_joined",
        roomId,
        memberId,
        guestId,
        timestamp: now,
      };
    }

    if (eventType === "UPDATE") {
      let eventSubtype: RoomRealtimeEventType = "room_updated";

      if (oldRow && newRow?.is_host !== oldRow.is_host) {
        eventSubtype = "host_changed";
      } else if (oldRow && newRow?.role !== oldRow.role) {
        eventSubtype = "member_role_changed";
      } else if (oldRow && newRow?.readiness !== oldRow.readiness) {
        eventSubtype = "member_readiness_changed";
      }

      return {
        type: eventSubtype,
        roomId,
        memberId,
        guestId,
        timestamp: now,
      };
    }

    if (eventType === "DELETE") {
      return {
        type: "member_left",
        roomId,
        memberId,
        guestId,
        timestamp: now,
      };
    }
  }

  return null;
}

import { RoomRealtimeEvent, RoomRealtimeEventType } from "./types";

export interface SupabasePostgresPayload {
  schema?: string;
  table: string;
  eventType: "INSERT" | "UPDATE" | "DELETE" | string;
  new?: Record<string, unknown> | null;
  old?: Record<string, unknown> | null;
  commit_timestamp?: string;
}

const VALID_ROOM_EVENT_TYPES: ReadonlySet<string> = new Set<RoomRealtimeEventType>([
  "room_created",
  "room_updated",
  "member_joined",
  "member_left",
  "member_readiness_changed",
  "member_role_changed",
  "host_changed",
  "room_closed",
]);

/**
 * Parses and sanitizes incoming Supabase PostgreSQL replication events into
 * strongly typed VAYRO RoomRealtimeEvents.
 *
 * Security model (Phase 06.1):
 * - Only accepts RLS-protected `UPDATE` events on `public.rooms`.
 * - Explicitly discards `DELETE` events and `room_members` payloads so client
 *   logic never relies on un-RLS-filtered delete streams or leaks member fields.
 * - All incoming payloads are treated as untrusted signals; clients must
 *   reconcile authoritative state via RLS-protected queries/RPCs.
 */
export function parseRealtimePayload(
  payload: SupabasePostgresPayload,
  expectedRoomId?: string
): RoomRealtimeEvent | null {
  if (!payload || payload.table !== "rooms" || payload.eventType !== "UPDATE") {
    return null;
  }

  const { new: newRow, old: oldRow } = payload;
  if (!newRow) {
    return null;
  }

  const rowId = (newRow.id || oldRow?.id) as string | undefined;
  if (!rowId) {
    return null;
  }

  if (expectedRoomId && rowId !== expectedRoomId) {
    // Discard events for mismatched rooms
    return null;
  }

  const now = Date.now();
  const syncVersion =
    typeof newRow.sync_version === "number" && Number.isFinite(newRow.sync_version)
      ? newRow.sync_version
      : undefined;

  if (newRow.status === "closed") {
    return {
      type: "room_closed",
      roomId: rowId,
      syncVersion,
      timestamp: now,
    };
  }

  const rawEventType = newRow.last_event_type;
  if (typeof rawEventType === "string" && VALID_ROOM_EVENT_TYPES.has(rawEventType)) {
    return {
      type: rawEventType as RoomRealtimeEventType,
      roomId: rowId,
      syncVersion,
      timestamp: now,
    };
  }

  if (oldRow && newRow.host_user_id !== oldRow.host_user_id) {
    return {
      type: "host_changed",
      roomId: rowId,
      syncVersion,
      timestamp: now,
    };
  }

  return {
    type: "room_updated",
    roomId: rowId,
    syncVersion,
    timestamp: now,
  };
}

import { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { Database } from "@/lib/supabase";
import { RealtimeConnectionStatus } from "@/features/rooms/realtime/types";
import { MemberLocation } from "../types";
import { mapMemberLocationRowToEntity } from "../repositories/supabase-location-repository";
import { isValidCoordinate } from "../utils/geo";

type MemberLocationRow = Database["public"]["Tables"]["member_locations"]["Row"];

export interface LocationRealtimePayload {
  schema?: string;
  table: string;
  eventType: "INSERT" | "UPDATE" | "DELETE" | string;
  new?: Record<string, unknown> | null;
  old?: Record<string, unknown> | null;
}

export interface LocationSubscriptionOptions {
  roomId: string;
  onStatusChange?: (status: RealtimeConnectionStatus) => void;
  onLocationUpdate?: (location: MemberLocation) => void;
  onReconcileRequired?: () => void;
}

/**
 * Parses and validates incoming Supabase Realtime INSERT/UPDATE payloads for
 * `public.member_locations`. Rejects DELETE events, foreign rooms, and invalid coordinates.
 */
export function parseMemberLocationPayload(
  payload: LocationRealtimePayload,
  expectedRoomId?: string
): MemberLocation | null {
  if (
    !payload ||
    payload.table !== "member_locations" ||
    (payload.eventType !== "INSERT" && payload.eventType !== "UPDATE")
  ) {
    return null;
  }

  const row = payload.new as Partial<MemberLocationRow> | null | undefined;
  if (!row || !row.room_id || !row.member_id || !row.id) {
    return null;
  }

  if (expectedRoomId && row.room_id !== expectedRoomId) {
    return null;
  }

  // If sharing stopped (`is_sharing = false`), return valid entity with null coordinates
  // so clients remove the member's active marker cleanly without DELETE events.
  if (row.is_sharing === false) {
    return mapMemberLocationRowToEntity(row as MemberLocationRow);
  }

  if (!isValidCoordinate(row.latitude, row.longitude)) {
    return null;
  }

  return mapMemberLocationRowToEntity(row as MemberLocationRow);
}

/**
 * Manages room-scoped Supabase Realtime subscription for `public.member_locations`.
 *
 * Security model:
 * - Subscribes ONLY to RLS-protected `INSERT` and `UPDATE` events filtered by `room_id`.
 * - Never subscribes to `DELETE` events.
 * - Reconciles authoritative state on initial SUBSCRIBED, network reconnect, and tab visibility.
 */
export class LocationChannelManager {
  private channel: RealtimeChannel | null = null;
  private status: RealtimeConnectionStatus = "DISCONNECTED";
  private options: LocationSubscriptionOptions | null = null;
  private client: SupabaseClient | null = null;

  constructor() {
    this.handleOnline = this.handleOnline.bind(this);
    this.handleOffline = this.handleOffline.bind(this);
    this.handleVisibilityChange = this.handleVisibilityChange.bind(this);
  }

  public getStatus(): RealtimeConnectionStatus {
    return this.status;
  }

  private setStatus(newStatus: RealtimeConnectionStatus) {
    if (this.status !== newStatus) {
      this.status = newStatus;
      this.options?.onStatusChange?.(newStatus);
    }
  }

  private teardownChannel(): void {
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.handleOnline);
      window.removeEventListener("offline", this.handleOffline);
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }

    if (this.channel && this.client) {
      this.client.removeChannel(this.channel).catch(() => {});
      this.channel = null;
    }
  }

  public subscribe(options: LocationSubscriptionOptions): void {
    if (!options.roomId) {
      this.unsubscribe();
      return;
    }

    if (
      this.options?.roomId === options.roomId &&
      this.channel &&
      (this.status === "CONNECTED" || this.status === "CONNECTING")
    ) {
      this.options = options;
      return;
    }

    this.teardownChannel();
    this.options = options;

    if (!isSupabaseConfigured() || typeof window === "undefined") {
      this.setStatus("DISCONNECTED");
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      this.setStatus("DISCONNECTED");
      return;
    }

    this.client = supabase;
    this.setStatus("CONNECTING");
    this.openChannel(options.roomId, supabase);
  }

  private openChannel(roomId: string, supabase: SupabaseClient): void {
    const channelName = `realtime:vayro_locations:${roomId}`;

    this.channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "member_locations",
          filter: `room_id=eq.${roomId}`,
        },
        (payload: LocationRealtimePayload) => {
          this.handleIncomingPayload(payload);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "member_locations",
          filter: `room_id=eq.${roomId}`,
        },
        (payload: LocationRealtimePayload) => {
          this.handleIncomingPayload(payload);
        }
      );

    this.channel.subscribe((channelStatus, err) => {
      if (err) {
        this.setStatus("ERROR");
        return;
      }

      switch (channelStatus) {
        case "SUBSCRIBED":
          this.setStatus("CONNECTED");
          this.options?.onReconcileRequired?.();
          break;
        case "TIMED_OUT":
          this.setStatus("RECONNECTING");
          break;
        case "CHANNEL_ERROR":
          this.setStatus("ERROR");
          break;
        case "CLOSED":
          this.setStatus("DISCONNECTED");
          break;
        default:
          break;
      }
    });

    window.addEventListener("online", this.handleOnline);
    window.addEventListener("offline", this.handleOffline);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);
  }

  private handleIncomingPayload(payload: LocationRealtimePayload): void {
    if (!this.options) return;
    const parsed = parseMemberLocationPayload(payload, this.options.roomId);
    if (parsed) {
      this.options.onLocationUpdate?.(parsed);
    }
  }

  public reconnect(): void {
    const currentOptions = this.options;
    if (!currentOptions?.roomId) return;

    this.teardownChannel();
    this.setStatus("RECONNECTING");

    if (!isSupabaseConfigured() || typeof window === "undefined") {
      this.setStatus("DISCONNECTED");
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      this.setStatus("DISCONNECTED");
      return;
    }

    this.client = supabase;
    this.openChannel(currentOptions.roomId, supabase);
    currentOptions.onReconcileRequired?.();
  }

  private handleOnline(): void {
    this.reconnect();
  }

  private handleOffline(): void {
    this.setStatus("RECONNECTING");
  }

  private handleVisibilityChange(): void {
    if (document.visibilityState === "visible") {
      if (this.status !== "CONNECTED") {
        this.reconnect();
      } else {
        this.options?.onReconcileRequired?.();
      }
    }
  }

  public unsubscribe(): void {
    this.teardownChannel();
    this.options = null;
    this.setStatus("DISCONNECTED");
  }
}

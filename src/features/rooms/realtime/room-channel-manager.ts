import { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { parseRealtimePayload, SupabasePostgresPayload } from "./event-parser";
import {
  RealtimeConnectionStatus,
  RealtimeSubscriptionOptions,
  IRoomChannelManager,
  RoomRealtimeEvent,
} from "./types";

/**
 * Manages Supabase Realtime WebSocket subscriptions for a single convoy room.
 *
 * Security & Reliability Architecture (Phase 06.1):
 * - Subscribes EXCLUSIVELY to `UPDATE` events on `public.rooms` filtered by
 *   primary key `id=eq.<roomId>`.
 * - Does NOT subscribe to `room_members` or `DELETE` events (which cannot be
 *   RLS-filtered in Supabase Postgres Changes).
 * - Every committed room or membership mutation updates `public.rooms` via
 *   atomic triggers, forcing Supabase Realtime to evaluate the `SELECT` RLS
 *   policy `"Members can view their room"` before delivering any event.
 * - Tracks monotonic `syncVersion` to ignore out-of-order / stale events.
 * - Debounces authoritative state reconciliation to coalesce event bursts.
 */
export class RoomChannelManager implements IRoomChannelManager {
  private channel: RealtimeChannel | null = null;
  private status: RealtimeConnectionStatus = "DISCONNECTED";
  private options: RealtimeSubscriptionOptions | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private client: SupabaseClient | null = null;
  private lastSyncVersion = 0;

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
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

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

  public subscribe(options: RealtimeSubscriptionOptions): void {
    if (!options.roomId) {
      this.unsubscribe();
      return;
    }

    // Avoid duplicate subscriptions when already connecting or connected to the same room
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
    this.lastSyncVersion = 0;

    if (!isSupabaseConfigured() || typeof window === "undefined") {
      // Local fallback mode when Supabase credentials are not configured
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
    const channelName = `realtime:vayro_room:${roomId}`;

    this.channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "rooms",
          filter: `id=eq.${roomId}`,
        },
        (payload: SupabasePostgresPayload) => {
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
          // Reconcile authoritative state upon (re)subscription so missed events are recovered
          this.triggerDebouncedReconcile();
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

    // Attach lifecycle recovery listeners
    window.addEventListener("online", this.handleOnline);
    window.addEventListener("offline", this.handleOffline);
    document.addEventListener("visibilitychange", this.handleVisibilityChange);
  }

  private handleIncomingPayload(payload: SupabasePostgresPayload): void {
    if (!this.options) return;

    const event: RoomRealtimeEvent | null = parseRealtimePayload(
      payload,
      this.options.roomId
    );

    if (!event) return;

    // Ignore stale events whose syncVersion is older than the highest observed revision
    if (typeof event.syncVersion === "number") {
      if (this.lastSyncVersion > 0 && event.syncVersion < this.lastSyncVersion) {
        return;
      }
      this.lastSyncVersion = event.syncVersion;
    }

    this.options.onEvent?.(event);
    this.triggerDebouncedReconcile();
  }

  /**
   * Coalesces rapid succession events into a single authoritative state refresh (150ms debounce).
   */
  public triggerDebouncedReconcile(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer);
    }

    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      this.options?.onReconcileRequired?.();
    }, 150);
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
    this.triggerDebouncedReconcile();
  }

  private handleOnline(): void {
    this.reconnect();
  }

  private handleOffline(): void {
    this.setStatus("RECONNECTING");
  }

  private handleVisibilityChange(): void {
    if (document.visibilityState === "visible") {
      // Refresh authoritative room state to catch up on any missed events while backgrounded
      if (this.status !== "CONNECTED") {
        this.reconnect();
      } else {
        this.triggerDebouncedReconcile();
      }
    }
  }

  public unsubscribe(): void {
    this.teardownChannel();
    this.options = null;
    this.lastSyncVersion = 0;
    this.setStatus("DISCONNECTED");
  }
}

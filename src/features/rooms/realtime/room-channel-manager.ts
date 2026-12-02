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
 * Implements:
 * - Singleton channel lifecycle per room.
 * - postgres_changes listeners with strict room-level filters.
 * - Reconnection upon network recovery (online/offline events).
 * - Automatic catch-up reconciliation when returning from mobile background/sleep.
 * - Debounced authoritative state reconciliation to handle event bursts.
 */
export class RoomChannelManager implements IRoomChannelManager {
  private channel: RealtimeChannel | null = null;
  private status: RealtimeConnectionStatus = "DISCONNECTED";
  private options: RealtimeSubscriptionOptions | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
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

  public subscribe(options: RealtimeSubscriptionOptions): void {
    if (!options.roomId) {
      this.setStatus("DISCONNECTED");
      return;
    }

    // If already subscribed to this room and active, no duplicate subscription
    if (this.options?.roomId === options.roomId && this.channel && this.status === "CONNECTED") {
      this.options = options;
      return;
    }

    this.unsubscribe();
    this.options = options;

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

    const channelName = `realtime:vayro_room:${options.roomId}`;

    this.channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "rooms",
          filter: `id=eq.${options.roomId}`,
        },
        (payload: SupabasePostgresPayload) => {
          this.handleIncomingPayload(payload);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "room_members",
          filter: `room_id=eq.${options.roomId}`,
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

    if (event) {
      this.options.onEvent?.(event);
      this.triggerDebouncedReconcile();
    }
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
    if (!this.options?.roomId) return;
    this.setStatus("RECONNECTING");

    if (this.channel && this.client) {
      this.client.removeChannel(this.channel).catch(() => {});
      this.channel = null;
    }

    const currentOptions = this.options;
    this.options = null;
    this.subscribe(currentOptions);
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

    this.options = null;
    this.setStatus("DISCONNECTED");
  }
}

/**
 * VAYRO Realtime Room Synchronization Types (Phase 06)
 */

export type RealtimeConnectionStatus =
  | "CONNECTED"
  | "CONNECTING"
  | "RECONNECTING"
  | "DISCONNECTED"
  | "ERROR";

export type RoomRealtimeEventType =
  | "room_created"
  | "room_updated"
  | "member_joined"
  | "member_left"
  | "member_readiness_changed"
  | "member_role_changed"
  | "host_changed"
  | "room_closed";

export interface RoomRealtimeEvent {
  type: RoomRealtimeEventType;
  roomId: string;
  timestamp: number;
  syncVersion?: number;
  memberId?: string;
  guestId?: string;
  metadata?: Record<string, unknown>;
}

export interface RealtimeSubscriptionOptions {
  roomId: string;
  onStatusChange?: (status: RealtimeConnectionStatus) => void;
  onEvent?: (event: RoomRealtimeEvent) => void;
  onReconcileRequired?: () => void;
}

export interface IRoomChannelManager {
  subscribe(options: RealtimeSubscriptionOptions): void;
  unsubscribe(): void;
  getStatus(): RealtimeConnectionStatus;
  reconnect(): void;
}

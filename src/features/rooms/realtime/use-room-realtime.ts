"use client";

import * as React from "react";
import { RoomChannelManager } from "./room-channel-manager";
import { RealtimeConnectionStatus, RoomRealtimeEvent } from "./types";

export interface UseRoomRealtimeOptions {
  roomId: string | null;
  onReconcile: () => Promise<void> | void;
  onRoomClosed?: () => void;
  enabled?: boolean;
}

export interface UseRoomRealtimeReturn {
  status: RealtimeConnectionStatus;
  lastEvent: RoomRealtimeEvent | null;
  reconnect: () => void;
}

export function useRoomRealtime({
  roomId,
  onReconcile,
  onRoomClosed,
  enabled = true,
}: UseRoomRealtimeOptions): UseRoomRealtimeReturn {
  const [status, setStatus] = React.useState<RealtimeConnectionStatus>("DISCONNECTED");
  const [lastEvent, setLastEvent] = React.useState<RoomRealtimeEvent | null>(null);

  const onReconcileRef = React.useRef(onReconcile);
  const onRoomClosedRef = React.useRef(onRoomClosed);
  const managerRef = React.useRef<RoomChannelManager | null>(null);

  // Keep refs synchronized via effect
  React.useEffect(() => {
    onReconcileRef.current = onReconcile;
    onRoomClosedRef.current = onRoomClosed;
  }, [onReconcile, onRoomClosed]);

  React.useEffect(() => {
    if (managerRef.current == null) {
      managerRef.current = new RoomChannelManager();
    }
    const manager = managerRef.current;

    if (!roomId || !enabled) {
      manager.unsubscribe();
      void Promise.resolve().then(() => {
        setStatus("DISCONNECTED");
      });
      return;
    }

    manager.subscribe({
      roomId,
      onStatusChange: (newStatus) => {
        setStatus(newStatus);
      },
      onEvent: (event) => {
        setLastEvent(event);
        if (event.type === "room_closed") {
          onRoomClosedRef.current?.();
        }
      },
      onReconcileRequired: () => {
        void onReconcileRef.current();
      },
    });

    return () => {
      manager.unsubscribe();
    };
  }, [roomId, enabled]);

  const reconnect = React.useCallback(() => {
    if (managerRef.current) {
      managerRef.current.reconnect();
    }
  }, []);

  return {
    status,
    lastEvent,
    reconnect,
  };
}

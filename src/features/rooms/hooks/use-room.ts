"use client";

import * as React from "react";
import { Room, RoomMember, UpdateRoomInput, MemberRole } from "../types";
import { roomService } from "../services/room-service";
import { useRoomRealtime, RealtimeConnectionStatus } from "../realtime";
import { useGuestStore } from "@/stores/guest-store";
import { guestStorage } from "@/lib/storage/guest-storage";

export interface UseRoomReturn {
  room: Room | null;
  members: RoomMember[];
  isLoading: boolean;
  error: string | null;
  currentMember: RoomMember | null;
  isHost: boolean;
  readyMembersCount: number;
  totalMembersCount: number;
  isReady: boolean;
  canStartConvoy: boolean;
  isCloudBackend: boolean;
  realtimeStatus: RealtimeConnectionStatus;
  reconnectRealtime: () => void;
  refresh: () => Promise<void>;
  toggleReadiness: () => Promise<void>;
  updateRoom: (updates: UpdateRoomInput) => Promise<void>;
  kickMember: (targetGuestId: string) => Promise<void>;
  assignRole: (targetGuestId: string, role: MemberRole) => Promise<void>;
  leaveRoom: () => Promise<{ roomClosed: boolean }>;
}

export function useRoom(roomCode?: string): UseRoomReturn {
  const { profile } = useGuestStore();
  const [room, setRoom] = React.useState<Room | null>(null);
  const [members, setMembers] = React.useState<RoomMember[]>([]);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [error, setError] = React.useState<string | null>(null);

  // Active guest identifier
  const activeGuestId = profile?.displayName || guestStorage.getProfile()?.displayName || "";

  const fetchRoomData = React.useCallback(async () => {
    // Ensure all state updates happen asynchronously to avoid synchronous effect renders
    await Promise.resolve();

    if (!roomCode) {
      setIsLoading(false);
      return;
    }

    try {
      setError(null);
      const foundRoom = await roomService.getRoomByCode(roomCode);

      if (!foundRoom) {
        setError(`Convoy room "${roomCode}" was not found.`);
        setRoom(null);
        setMembers([]);
        setIsLoading(false);
        return;
      }

      const roomMembers = await roomService.getRoomMembers(foundRoom.id);
      setRoom(foundRoom);
      setMembers(roomMembers);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to load room details.";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }, [roomCode]);

  // Initial fetch and subscription
  React.useEffect(() => {
    let isMounted = true;

    // Run fetch in microtask to avoid synchronous render cascade in React 19
    void Promise.resolve().then(() => {
      if (isMounted) {
        void fetchRoomData();
      }
    });

    // Listen to storage events (cross-tab sync) and local event dispatches
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === "vayro_rooms_data" || e.key === "vayro_room_members_data") {
        void fetchRoomData();
      }
    };

    const handleCustomChange = () => {
      void fetchRoomData();
    };

    const handleFocus = () => {
      void fetchRoomData();
    };

    window.addEventListener("storage", handleStorageChange);
    window.addEventListener("vayro:room_updated", handleCustomChange);
    window.addEventListener("focus", handleFocus);

    return () => {
      isMounted = false;
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("vayro:room_updated", handleCustomChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [fetchRoomData]);

  // Derived state
  const currentMember = React.useMemo(() => {
    if (!activeGuestId) return null;
    return (
      members.find(
        (m) => m.guestId === activeGuestId || m.displayName === activeGuestId
      ) || null
    );
  }, [members, activeGuestId]);

  const isHost = React.useMemo(() => {
    if (!room || !activeGuestId) return false;
    return room.hostGuestId === activeGuestId || !!currentMember?.isHost;
  }, [room, activeGuestId, currentMember]);

  const readyMembersCount = React.useMemo(() => {
    return members.filter((m) => m.readiness === "ready").length;
  }, [members]);

  const totalMembersCount = members.length;
  const isReady = currentMember?.readiness === "ready";
  const canStartConvoy = isHost && readyMembersCount > 0;
  const isCloudBackend = React.useMemo(() => roomService.isCloudBackend(), []);

  // Supabase Realtime synchronization
  const { status: realtimeStatus, reconnect: reconnectRealtime } = useRoomRealtime({
    roomId: room?.id || null,
    onReconcile: fetchRoomData,
    onRoomClosed: () => {
      setRoom((prev) => (prev ? { ...prev, status: "closed" } : null));
    },
    enabled: Boolean(room?.id),
  });

  // Actions
  const toggleReadiness = React.useCallback(async () => {
    if (!room || !currentMember) return;
    const nextState = isReady ? "not_ready" : "ready";
    try {
      await roomService.updateMemberReadiness(room.id, currentMember.guestId, nextState);
      await fetchRoomData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update readiness status.");
    }
  }, [room, currentMember, isReady, fetchRoomData]);

  const updateRoom = React.useCallback(
    async (updates: UpdateRoomInput) => {
      if (!room || !activeGuestId) return;
      try {
        const updated = await roomService.updateRoom(room.id, activeGuestId, updates);
        setRoom(updated);
        await fetchRoomData();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to update convoy settings.");
        throw err;
      }
    },
    [room, activeGuestId, fetchRoomData]
  );

  const kickMember = React.useCallback(
    async (targetGuestId: string) => {
      if (!room || !activeGuestId) return;
      try {
        await roomService.removeMember(room.id, activeGuestId, targetGuestId);
        await fetchRoomData();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to remove member.");
        throw err;
      }
    },
    [room, activeGuestId, fetchRoomData]
  );

  const assignRole = React.useCallback(
    async (targetGuestId: string, role: MemberRole) => {
      if (!room || !activeGuestId) return;
      try {
        await roomService.updateMemberRole(room.id, activeGuestId, targetGuestId, role);
        await fetchRoomData();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to assign member role.");
        throw err;
      }
    },
    [room, activeGuestId, fetchRoomData]
  );

  const leaveRoom = React.useCallback(async () => {
    if (!room || !activeGuestId) return { roomClosed: false };
    try {
      const res = await roomService.leaveRoom(room.id, activeGuestId);
      return res;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to leave convoy.");
      return { roomClosed: false };
    }
  }, [room, activeGuestId]);

  return {
    room,
    members,
    isLoading,
    error,
    currentMember,
    isHost,
    readyMembersCount,
    totalMembersCount,
    isReady,
    canStartConvoy,
    isCloudBackend,
    realtimeStatus,
    reconnectRealtime,
    refresh: fetchRoomData,
    toggleReadiness,
    updateRoom,
    kickMember,
    assignRole,
    leaveRoom,
  };
}

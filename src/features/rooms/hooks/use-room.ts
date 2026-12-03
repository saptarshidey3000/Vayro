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
  isRemoved: boolean;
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
  const [removedRoomCode, setRemovedRoomCode] = React.useState<string | null>(null);

  const isRemoved = Boolean(roomCode && removedRoomCode === roomCode);

  const wasMemberRef = React.useRef<boolean>(false);
  const isLeavingRef = React.useRef<boolean>(false);
  const isRemovedRef = React.useRef<boolean>(false);

  // Active guest identifier
  const activeGuestId = profile?.displayName || guestStorage.getProfile()?.displayName || "";

  React.useEffect(() => {
    wasMemberRef.current = false;
    isLeavingRef.current = false;
    isRemovedRef.current = false;
  }, [roomCode]);

  const fetchRoomData = React.useCallback(async () => {
    // Ensure all state updates happen asynchronously to avoid synchronous effect renders
    await Promise.resolve();

    if (!roomCode) {
      setIsLoading(false);
      return;
    }

    // Once removed from this room session, prevent automatic reconnect/re-fetch loops
    if (isRemovedRef.current || isLeavingRef.current) {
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

      if (foundRoom.isRemovedByHost) {
        isRemovedRef.current = true;
        setRemovedRoomCode(roomCode);
        setRoom(null);
        setMembers([]);
        setError("You have been removed from this convoy by the host.");
        return;
      }

      const roomMembers = await roomService.getRoomMembers(foundRoom.id);
      const isCurrentlyMember = Boolean(
        activeGuestId &&
          roomMembers.some(
            (m) => m.guestId === activeGuestId || m.displayName === activeGuestId
          )
      );

      // If this user was previously established in the roster and is now missing
      // while the room remains active, their membership was revoked by the host.
      if (
        wasMemberRef.current &&
        !isLeavingRef.current &&
        foundRoom.status !== "closed" &&
        !isCurrentlyMember
      ) {
        isRemovedRef.current = true;
        setRemovedRoomCode(roomCode);
        setRoom(null);
        setMembers([]);
        setError("You have been removed from this convoy by the host.");
        return;
      }

      if (isCurrentlyMember) {
        wasMemberRef.current = true;
        isRemovedRef.current = false;
        setRemovedRoomCode(null);
      }

      setRoom(foundRoom);
      setMembers(roomMembers);
    } catch (err) {
      // Preserve active room & roster during transient network glitches so drivers are not locked out mid-convoy
      if (!wasMemberRef.current) {
        const msg = err instanceof Error ? err.message : "Failed to load room details.";
        setError(msg);
      }
    } finally {
      setIsLoading(false);
    }
  }, [roomCode, activeGuestId]);

  // Initial fetch and fallback listeners
  React.useEffect(() => {
    let isMounted = true;

    // Run fetch in microtask to avoid synchronous render cascade in React 19
    void Promise.resolve().then(() => {
      if (isMounted) {
        void fetchRoomData();
      }
    });

    // Listen to storage events (local mode cross-tab sync) and focus updates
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

  // Supabase Realtime synchronization — active ONLY while authenticated member in active room
  const { status: realtimeStatus, reconnect: reconnectRealtime } = useRoomRealtime({
    roomId: room?.id || null,
    onReconcile: fetchRoomData,
    onRoomClosed: () => {
      setRoom((prev) => (prev ? { ...prev, status: "closed" } : null));
    },
    enabled: Boolean(room?.id) && Boolean(currentMember) && !isRemoved && room?.status !== "closed",
  });

  // Actions
  const toggleReadiness = React.useCallback(async () => {
    if (!room || !currentMember || isRemovedRef.current) return;
    const nextState = isReady ? "not_ready" : "ready";
    try {
      await roomService.updateMemberReadiness(room.id, currentMember.guestId, nextState);
      await fetchRoomData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update readiness status.");
      await fetchRoomData();
    }
  }, [room, currentMember, isReady, fetchRoomData]);

  const updateRoom = React.useCallback(
    async (updates: UpdateRoomInput) => {
      if (!room || !activeGuestId || isRemovedRef.current) return;
      try {
        const updated = await roomService.updateRoom(room.id, activeGuestId, updates);
        setRoom(updated);
        await fetchRoomData();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to update convoy settings.");
        await fetchRoomData();
        throw err;
      }
    },
    [room, activeGuestId, fetchRoomData]
  );

  const kickMember = React.useCallback(
    async (targetGuestId: string) => {
      if (!room || !activeGuestId || isRemovedRef.current) return;
      try {
        await roomService.removeMember(room.id, activeGuestId, targetGuestId);
        await fetchRoomData();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to remove member.");
        await fetchRoomData();
        throw err;
      }
    },
    [room, activeGuestId, fetchRoomData]
  );

  const assignRole = React.useCallback(
    async (targetGuestId: string, role: MemberRole) => {
      if (!room || !activeGuestId || isRemovedRef.current) return;
      try {
        await roomService.updateMemberRole(room.id, activeGuestId, targetGuestId, role);
        await fetchRoomData();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to assign member role.");
        await fetchRoomData();
        throw err;
      }
    },
    [room, activeGuestId, fetchRoomData]
  );

  const leaveRoom = React.useCallback(async () => {
    if (!room || !activeGuestId) return { roomClosed: false };
    isLeavingRef.current = true;
    try {
      const res = await roomService.leaveRoom(room.id, activeGuestId);
      return res;
    } catch (err) {
      isLeavingRef.current = false;
      setError(err instanceof Error ? err.message : "Failed to leave convoy.");
      return { roomClosed: false };
    }
  }, [room, activeGuestId]);

  return {
    room,
    members,
    isLoading,
    error,
    isRemoved,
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

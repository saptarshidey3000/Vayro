"use client";

import * as React from "react";
import type {
  Room as LiveKitRoom,
  RemoteParticipant,
  RemoteTrack,
  Participant,
  DisconnectReason,
} from "livekit-client";
import { RoomMember, RoomStatus } from "@/features/rooms/types";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import {
  RadioConfigMissingError,
  RadioAuthorizationError,
} from "../repositories/radio-repository";
import { radioService } from "../services/radio-service";
import { radioTokenService } from "../services/radio-token-service";
import { RadioConnectionStatus, RadioFloorState } from "../types";

export interface UseLivekitRoomOptions {
  roomId: string | null;
  roomCode: string;
  roomStatus?: RoomStatus;
  members: RoomMember[];
  currentMember: RoomMember | null;
  isRemoved?: boolean;
  autoConnect?: boolean;
  onAccessRevokedOrClosed?: () => void;
}

export interface UseLivekitRoomReturn {
  roomRef: React.RefObject<LiveKitRoom | null>;
  connectionStatus: RadioConnectionStatus;
  floorState: RadioFloorState | null;
  connectedIdentities: string[];
  livekitSpeakingIdentities: string[];
  localIdentity: string | null;
  localCanPublish: boolean;
  canPlaybackAudio: boolean;
  lastError: string | null;
  isEnabled: boolean;
  connect: () => Promise<void>;
  disconnect: () => void;
  enableAudioPlayback: () => Promise<void>;
  refreshFloor: () => Promise<void>;
  setOptimisticFloor: (floor: RadioFloorState | null) => void;
}

export function useLivekitRoom({
  roomId,
  roomCode,
  roomStatus,
  members,
  currentMember,
  isRemoved = false,
  autoConnect = true,
  onAccessRevokedOrClosed,
}: UseLivekitRoomOptions): UseLivekitRoomReturn {
  const [connectionStatus, setConnectionStatus] =
    React.useState<RadioConnectionStatus>("DISCONNECTED");
  const [floorState, setFloorState] = React.useState<RadioFloorState | null>(null);
  const [connectedIdentities, setConnectedIdentities] = React.useState<string[]>([]);
  const [livekitSpeakingIdentities, setLivekitSpeakingIdentities] = React.useState<
    string[]
  >([]);
  const [localIdentity, setLocalIdentity] = React.useState<string | null>(null);
  const [localCanPublish, setLocalCanPublish] = React.useState<boolean>(false);
  const [canPlaybackAudio, setCanPlaybackAudio] = React.useState<boolean>(true);
  const [lastError, setLastError] = React.useState<string | null>(null);
  const [connectRequested, setConnectRequested] = React.useState<boolean>(autoConnect);

  const roomRef = React.useRef<LiveKitRoom | null>(null);
  const audioContainerRef = React.useRef<HTMLDivElement | null>(null);
  const tokenRefreshTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const connectSeqRef = React.useRef<number>(0);
  const onAccessRevokedRef = React.useRef(onAccessRevokedOrClosed);
  const establishConnectionRef = React.useRef<() => Promise<void>>(async () => {});
  const membersCountRef = React.useRef<number>(members.length);
  const prevMemberIdsRef = React.useRef<Set<string>>(new Set(members.map((m) => m.id)));
  const lastReconcileAtRef = React.useRef<number>(0);

  React.useEffect(() => {
    onAccessRevokedRef.current = onAccessRevokedOrClosed;
  }, [onAccessRevokedOrClosed]);

  const triggerServerReconcile = React.useCallback((targetRoomId: string) => {
    const now = Date.now();
    if (now - lastReconcileAtRef.current < 1500) return;
    lastReconcileAtRef.current = now;
    void radioService.reconcileRoom(targetRoomId);
  }, []);

  const isAuthorized = Boolean(
    roomId && currentMember && !isRemoved && roomStatus !== "closed"
  );

  const clearAudioElements = React.useCallback(() => {
    if (audioContainerRef.current) {
      while (audioContainerRef.current.firstChild) {
        const child = audioContainerRef.current.firstChild as HTMLMediaElement;
        try {
          child.pause?.();
          child.srcObject = null;
        } catch {
          // Ignore cleanup errors
        }
        audioContainerRef.current.removeChild(child);
      }
      audioContainerRef.current.remove();
      audioContainerRef.current = null;
    }
  }, []);

  const teardownRoom = React.useCallback(() => {
    connectSeqRef.current += 1;
    if (tokenRefreshTimerRef.current) {
      clearTimeout(tokenRefreshTimerRef.current);
      tokenRefreshTimerRef.current = null;
    }

    const activeRoom = roomRef.current;
    roomRef.current = null;

    if (activeRoom) {
      try {
        for (const pub of activeRoom.localParticipant.trackPublications.values()) {
          pub.track?.stop();
        }
      } catch {
        // Ignore track stop errors
      }
      void activeRoom.disconnect(true).catch(() => {});
    }

    clearAudioElements();
    setConnectedIdentities([]);
    setLivekitSpeakingIdentities([]);
    setLocalIdentity(null);
    setLocalCanPublish(false);
    setCanPlaybackAudio(true);
  }, [clearAudioElements]);

  const refreshFloor = React.useCallback(async () => {
    if (!roomId || !isAuthorized) {
      setFloorState(null);
      return;
    }
    const next = await radioService.getFloorState(roomId);
    setFloorState(next);
  }, [roomId, isAuthorized]);

  // Subscribe to authoritative floor state via Supabase Realtime (INSERT/UPDATE only)
  React.useEffect(() => {
    if (!roomId || !isAuthorized) {
      void Promise.resolve().then(() => {
        setFloorState(null);
      });
      return;
    }

    const unsubscribe = radioService.subscribeFloorChanges(
      roomId,
      (nextFloor) => {
        setFloorState(nextFloor);
      },
      () => {
        void refreshFloor();
      }
    );

    void Promise.resolve().then(() => {
      void refreshFloor();
    });

    return () => {
      unsubscribe();
    };
  }, [roomId, isAuthorized, refreshFloor]);

  // Expire stale floor indicator cleanly in UI if owner vanished without releasing
  React.useEffect(() => {
    if (!floorState?.isTransmitting || !floorState.expiresAt) return;
    const msLeft = Math.max(0, floorState.expiresAt - Date.now()) + 150;
    const timer = setTimeout(() => {
      void refreshFloor();
    }, msLeft);
    return () => clearTimeout(timer);
  }, [floorState, refreshFloor]);

  const establishConnection = React.useCallback(async () => {
    if (!roomId || !isAuthorized) {
      teardownRoom();
      setConnectionStatus("DISCONNECTED");
      return;
    }

    const seq = ++connectSeqRef.current;
    teardownRoom();
    connectSeqRef.current = seq;
    setConnectionStatus("CONNECTING");
    setLastError(null);

    try {
      const tokenPayload = await radioTokenService.fetchToken({ roomId, roomCode });
      if (connectSeqRef.current !== seq) return;

      const lk = await import("livekit-client");
      if (connectSeqRef.current !== seq) return;

      const room = new lk.Room({
        adaptiveStream: false,
        dynacast: false,
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        publishDefaults: {
          dtx: true,
          red: true,
        },
      });

      if (typeof document !== "undefined" && !audioContainerRef.current) {
        const container = document.createElement("div");
        container.setAttribute("data-vayro-radio-audio", "true");
        container.style.display = "none";
        document.body.appendChild(container);
        audioContainerRef.current = container;
      }

      const syncParticipants = () => {
        const ids: string[] = [];
        if (room.localParticipant?.identity) {
          ids.push(room.localParticipant.identity);
        }
        for (const p of room.remoteParticipants.values()) {
          if (p.identity) ids.push(p.identity);
        }
        setConnectedIdentities(ids);
      };

      room.on(lk.RoomEvent.Connected, () => {
        if (connectSeqRef.current !== seq) return;
        setConnectionStatus("CONNECTED");
        setLocalIdentity(room.localParticipant.identity);
        setLocalCanPublish(Boolean(room.localParticipant.permissions?.canPublish));
        setCanPlaybackAudio(room.canPlaybackAudio);
        syncParticipants();
        void refreshFloor();
      });

      room.on(lk.RoomEvent.Reconnecting, () => {
        if (connectSeqRef.current !== seq) return;
        setConnectionStatus("RECONNECTING");
      });

      room.on(lk.RoomEvent.Reconnected, () => {
        if (connectSeqRef.current !== seq) return;
        setConnectionStatus("CONNECTED");
        setLocalCanPublish(Boolean(room.localParticipant.permissions?.canPublish));
        syncParticipants();
        void refreshFloor();
      });

      room.on(lk.RoomEvent.ParticipantConnected, () => {
        if (connectSeqRef.current !== seq) return;
        syncParticipants();
        const totalLiveKit = 1 + room.remoteParticipants.size;
        if (totalLiveKit > membersCountRef.current) {
          triggerServerReconcile(roomId);
        }
      });

      room.on(lk.RoomEvent.ParticipantDisconnected, (participant: RemoteParticipant) => {
        if (connectSeqRef.current !== seq) return;
        syncParticipants();
        setLivekitSpeakingIdentities((prev) =>
          prev.filter((id) => id !== participant.identity)
        );
        void refreshFloor();
      });

      room.on(lk.RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
        if (connectSeqRef.current !== seq) return;
        setLivekitSpeakingIdentities(
          speakers.map((s) => s.identity).filter(Boolean)
        );
      });

      room.on(
        lk.RoomEvent.ParticipantPermissionsChanged,
        (_prev, participant: Participant) => {
          if (connectSeqRef.current !== seq) return;
          if (participant.isLocal) {
            const allowed = Boolean(participant.permissions?.canPublish);
            setLocalCanPublish(allowed);
            if (!allowed) {
              void room.localParticipant.setMicrophoneEnabled(false).catch(() => {});
            }
          }
        }
      );

      room.on(lk.RoomEvent.AudioPlaybackStatusChanged, () => {
        if (connectSeqRef.current !== seq) return;
        setCanPlaybackAudio(room.canPlaybackAudio);
      });

      room.on(lk.RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (connectSeqRef.current !== seq) return;
        if (track.kind === lk.Track.Kind.Audio && audioContainerRef.current) {
          const el = track.attach();
          el.setAttribute("playsinline", "true");
          audioContainerRef.current.appendChild(el);
          setCanPlaybackAudio(room.canPlaybackAudio);
        }
      });

      room.on(lk.RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
        if (track.kind === lk.Track.Kind.Audio) {
          const detached = track.detach();
          for (const el of detached) {
            el.remove();
          }
        }
      });

      room.on(lk.RoomEvent.Disconnected, (reason?: DisconnectReason) => {
        if (connectSeqRef.current !== seq) return;
        clearAudioElements();
        setConnectedIdentities([]);
        setLivekitSpeakingIdentities([]);
        setLocalCanPublish(false);

        const removedOrDeleted =
          reason === lk.DisconnectReason.PARTICIPANT_REMOVED ||
          reason === lk.DisconnectReason.ROOM_DELETED;

        if (removedOrDeleted) {
          setConnectRequested(false);
          setConnectionStatus("DISCONNECTED");
          setLastError("Your Crew Radio session ended because convoy access was closed or revoked.");
          onAccessRevokedRef.current?.();
          return;
        }

        setConnectionStatus("DISCONNECTED");
      });

      roomRef.current = room;
      await room.connect(tokenPayload.wsUrl, tokenPayload.token, {
        autoSubscribe: true,
      });

      if (connectSeqRef.current !== seq) {
        await room.disconnect(true).catch(() => {});
        return;
      }

      setConnectionStatus("CONNECTED");
      setLocalIdentity(room.localParticipant.identity);
      setLocalCanPublish(Boolean(room.localParticipant.permissions?.canPublish));
      setCanPlaybackAudio(room.canPlaybackAudio);
      syncParticipants();

      // Refresh short-lived token 60s before expiry without interrupting active PTT
      const scheduleTokenRefresh = () => {
        const msUntilRefresh = Math.max(
          5_000,
          tokenPayload.expiresAt - Date.now() - 60_000
        );
        tokenRefreshTimerRef.current = setTimeout(() => {
          if (connectSeqRef.current !== seq) return;
          const isSpeakingNow = Boolean(room.localParticipant?.isMicrophoneEnabled);
          const timeLeftMs = tokenPayload.expiresAt - Date.now();
          if (isSpeakingNow && timeLeftMs > 20_000) {
            scheduleTokenRefresh();
            return;
          }
          void establishConnectionRef.current();
        }, msUntilRefresh);
      };
      scheduleTokenRefresh();
    } catch (err) {
      if (connectSeqRef.current !== seq) return;
      teardownRoom();

      if (err instanceof RadioConfigMissingError) {
        setConnectionStatus("NOT_CONFIGURED");
        setLastError(err.message);
        return;
      }

      if (err instanceof RadioAuthorizationError) {
        setConnectRequested(false);
        setConnectionStatus("ERROR");
        setLastError(err.message);
        if (
          err.code === "ROOM_CLOSED" ||
          err.code === "MEMBER_REMOVED" ||
          err.code === "FORBIDDEN"
        ) {
          onAccessRevokedRef.current?.();
        }
        return;
      }

      setConnectionStatus("ERROR");
      setLastError(
        err instanceof Error ? err.message : "Unable to connect to Crew Radio."
      );
    }
  }, [
    roomId,
    roomCode,
    isAuthorized,
    teardownRoom,
    clearAudioElements,
    refreshFloor,
    triggerServerReconcile,
  ]);

  React.useEffect(() => {
    establishConnectionRef.current = establishConnection;
  }, [establishConnection]);

  const connect = React.useCallback(async () => {
    setConnectRequested(true);
    await establishConnection();
  }, [establishConnection]);

  const disconnect = React.useCallback(() => {
    setConnectRequested(false);
    teardownRoom();
    setConnectionStatus("DISCONNECTED");
    setLastError(null);
  }, [teardownRoom]);

  const enableAudioPlayback = React.useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.startAudio();
      setCanPlaybackAudio(room.canPlaybackAudio);
    } catch {
      setCanPlaybackAudio(room.canPlaybackAudio);
    }
  }, []);

  // Disconnect immediately when room closes, member is removed, or auth signs out
  React.useEffect(() => {
    if (!isAuthorized) {
      void Promise.resolve().then(() => {
        setConnectRequested(false);
        teardownRoom();
        setConnectionStatus("DISCONNECTED");
      });
      return;
    }

    if (connectRequested && !roomRef.current) {
      void Promise.resolve().then(() => {
        void establishConnection();
      });
    }
  }, [isAuthorized, connectRequested, establishConnection, teardownRoom]);

  // Track active member drops so server reconciles LiveKit even if DB removal bypassed /api/radio/revoke
  React.useEffect(() => {
    membersCountRef.current = members.length;
    const nextIds = new Set(members.map((m) => m.id));
    const prevIds = prevMemberIdsRef.current;

    let droppedMember = false;
    for (const prevId of prevIds) {
      if (!nextIds.has(prevId)) {
        droppedMember = true;
        break;
      }
    }
    prevMemberIdsRef.current = nextIds;

    if (droppedMember && roomId && isAuthorized && connectionStatus === "CONNECTED") {
      triggerServerReconcile(roomId);
    }
  }, [members, roomId, isAuthorized, connectionStatus, triggerServerReconcile]);

  // Listen to Supabase auth sign-out to terminate radio cleanly
  React.useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session?.user) {
        setConnectRequested(false);
        teardownRoom();
        setFloorState(null);
        setConnectionStatus("DISCONNECTED");
      }
    });

    return () => {
      data.subscription.unsubscribe();
    };
  }, [teardownRoom]);

  // Full cleanup on unmount
  React.useEffect(() => {
    return () => {
      teardownRoom();
    };
  }, [teardownRoom]);

  return {
    roomRef,
    connectionStatus,
    floorState,
    connectedIdentities,
    livekitSpeakingIdentities,
    localIdentity,
    localCanPublish,
    canPlaybackAudio,
    lastError,
    isEnabled: isAuthorized,
    connect,
    disconnect,
    enableAudioPlayback,
    refreshFloor,
    setOptimisticFloor: setFloorState,
  };
}

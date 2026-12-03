"use client";

import * as React from "react";
import type { Room as LiveKitRoom } from "livekit-client";
import { RoomStatus } from "@/features/rooms/types";
import {
  RadioAuthorizationError,
  RadioConfigMissingError,
} from "../repositories/radio-repository";
import { playWalkieChirp, radioService } from "../services/radio-service";
import {
  MicPermissionState,
  PttSpeakerState,
  RadioConnectionStatus,
  RadioFloorState,
} from "../types";

export interface UsePushToTalkOptions {
  roomId: string | null;
  roomStatus?: RoomStatus;
  isRemoved?: boolean;
  roomRef: React.RefObject<LiveKitRoom | null>;
  connectionStatus: RadioConnectionStatus;
  floorState: RadioFloorState | null;
  localMemberId: string | null;
  localCallsign: string | null;
  onRefreshFloor: () => Promise<void>;
  onAccessRevokedOrClosed?: () => void;
}

export interface UsePushToTalkReturn {
  pttState: PttSpeakerState;
  micPermission: MicPermissionState;
  showMicConsent: boolean;
  lastError: string | null;
  startTalking: () => void;
  stopTalking: () => void;
  requestMicPermission: () => Promise<boolean>;
  dismissMicConsent: () => void;
  clearError: () => void;
}

function classifyMicrophoneError(err: unknown): {
  micState: MicPermissionState;
  message: string;
} {
  const name = err instanceof Error ? err.name : "";
  const msg = err instanceof Error ? err.message.toLowerCase() : "";

  if (name === "NotAllowedError" || name === "PermissionDeniedError" || msg.includes("denied")) {
    return {
      micState: "DENIED",
      message: "Microphone permission was denied. Enable microphone access in browser settings.",
    };
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return {
      micState: "UNAVAILABLE",
      message: "No microphone device was detected on this device.",
    };
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return {
      micState: "IN_USE",
      message: "Microphone is currently in use by another app or call.",
    };
  }
  return {
    micState: "UNAVAILABLE",
    message: err instanceof Error ? err.message : "Could not access device microphone.",
  };
}

export function usePushToTalk({
  roomId,
  roomStatus,
  isRemoved = false,
  roomRef,
  connectionStatus,
  floorState,
  localMemberId,
  localCallsign,
  onRefreshFloor,
  onAccessRevokedOrClosed,
}: UsePushToTalkOptions): UsePushToTalkReturn {
  const [pttState, setPttState] = React.useState<PttSpeakerState>("IDLE");
  const [micPermission, setMicPermission] = React.useState<MicPermissionState>("UNKNOWN");
  const [showMicConsent, setShowMicConsent] = React.useState<boolean>(false);
  const [lastError, setLastError] = React.useState<string | null>(null);

  const isPressedRef = React.useRef<boolean>(false);
  const pressSeqRef = React.useRef<number>(0);
  const activeLeaseIdRef = React.useRef<string | null>(null);
  const renewTimerRef = React.useRef<ReturnType<typeof setInterval> | null>(null);
  const ctxRef = React.useRef({
    roomId,
    roomStatus,
    isRemoved,
    connectionStatus,
    localMemberId,
    localCallsign,
    onRefreshFloor,
    onAccessRevokedOrClosed,
  });

  React.useEffect(() => {
    ctxRef.current = {
      roomId,
      roomStatus,
      isRemoved,
      connectionStatus,
      localMemberId,
      localCallsign,
      onRefreshFloor,
      onAccessRevokedOrClosed,
    };
  }, [
    roomId,
    roomStatus,
    isRemoved,
    connectionStatus,
    localMemberId,
    localCallsign,
    onRefreshFloor,
    onAccessRevokedOrClosed,
  ]);

  // Passive permission status check without opening microphone
  React.useEffect(() => {
    if (
      typeof navigator === "undefined" ||
      !("permissions" in navigator) ||
      typeof navigator.permissions.query !== "function"
    ) {
      return;
    }

    let statusObj: PermissionStatus | null = null;
    const syncPerm = () => {
      if (!statusObj) return;
      if (statusObj.state === "granted") {
        setMicPermission("GRANTED");
      } else if (statusObj.state === "denied") {
        setMicPermission("DENIED");
      } else {
        setMicPermission("PROMPT_REQUIRED");
      }
    };

    navigator.permissions
      .query({ name: "microphone" as PermissionName })
      .then((status) => {
        statusObj = status;
        syncPerm();
        statusObj.addEventListener("change", syncPerm);
      })
      .catch(() => {
        // Permissions API for microphone is optional on Safari/iOS
      });

    return () => {
      if (statusObj) {
        statusObj.removeEventListener("change", syncPerm);
      }
    };
  }, []);

  const stopLocalMicTracks = React.useCallback(async () => {
    const room = roomRef.current;
    if (!room) return;
    try {
      await room.localParticipant.setMicrophoneEnabled(false);
    } catch {
      // Continue forcing track stop below
    }
    try {
      for (const pub of room.localParticipant.trackPublications.values()) {
        if (pub.track && pub.track.kind === "audio") {
          pub.track.stop();
          await room.localParticipant.unpublishTrack(pub.track, true).catch(() => {});
        }
      }
    } catch {
      // Ignore cleanup errors
    }
  }, [roomRef]);

  const clearRenewTimer = React.useCallback(() => {
    if (renewTimerRef.current) {
      clearInterval(renewTimerRef.current);
      renewTimerRef.current = null;
    }
  }, []);

  const stopTalking = React.useCallback(() => {
    const wasActiveOrRequesting =
      isPressedRef.current || activeLeaseIdRef.current !== null;
    isPressedRef.current = false;
    pressSeqRef.current += 1;
    clearRenewTimer();

    const leaseToRelease = activeLeaseIdRef.current;
    activeLeaseIdRef.current = null;

    if (!wasActiveOrRequesting) {
      return;
    }

    setPttState("RELEASING");
    void stopLocalMicTracks();

    const targetRoomId = ctxRef.current.roomId;
    if (leaseToRelease) {
      playWalkieChirp("tx_end");
    }

    if (targetRoomId && leaseToRelease) {
      void radioService
        .releaseFloor(targetRoomId, leaseToRelease)
        .catch(() => {})
        .finally(() => {
          setPttState((prev) => (prev === "RELEASING" ? "IDLE" : prev));
          void ctxRef.current.onRefreshFloor();
        });
    } else {
      setPttState("IDLE");
    }
  }, [clearRenewTimer, stopLocalMicTracks]);

  const requestMicPermission = React.useCallback(async (): Promise<boolean> => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== "function"
    ) {
      setMicPermission("UNAVAILABLE");
      setLastError("Browser microphone capture is unavailable in this environment.");
      setShowMicConsent(false);
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Immediately stop temporary probe tracks so mic stays off until PTT is held
      for (const track of stream.getTracks()) {
        track.stop();
      }
      setMicPermission("GRANTED");
      setLastError(null);
      setShowMicConsent(false);
      return true;
    } catch (err) {
      const classified = classifyMicrophoneError(err);
      setMicPermission(classified.micState);
      setLastError(classified.message);
      setShowMicConsent(false);
      return false;
    }
  }, []);

  const startTalking = React.useCallback(() => {
    const ctx = ctxRef.current;
    if (!ctx.roomId || ctx.isRemoved || ctx.roomStatus === "closed") {
      setLastError("Active convoy membership is required to transmit.");
      return;
    }

    if (ctx.connectionStatus !== "CONNECTED" || !roomRef.current) {
      setLastError("Walkie-talkie channel is still tuning in. Try again in a moment.");
      return;
    }

    // Unlock browser WebRTC audio playback on this explicit user gesture
    void roomRef.current.startAudio().catch(() => {});

    // Prevent duplicate concurrent floor requests
    if (isPressedRef.current || activeLeaseIdRef.current) {
      return;
    }

    // Require explicit mic consent prompt once before first hold-to-talk if ungranted
    if (micPermission === "PROMPT_REQUIRED" || micPermission === "UNKNOWN") {
      setShowMicConsent(true);
      return;
    }

    if (micPermission === "DENIED" || micPermission === "UNAVAILABLE" || micPermission === "IN_USE") {
      setPttState("ERROR");
      setLastError(
        micPermission === "DENIED"
          ? "Microphone permission was denied. Allow microphone access to use Push-to-Talk."
          : micPermission === "IN_USE"
          ? "Microphone is already in use by another application."
          : "No working microphone detected."
      );
      return;
    }

    // If another member currently holds unexpired floor, surface BUSY cleanly
    if (
      floorState?.isTransmitting &&
      floorState.speakerMemberId &&
      floorState.speakerMemberId !== ctx.localMemberId
    ) {
      playWalkieChirp("busy");
      setPttState("BUSY");
      setLastError(
        `${floorState.speakerCallsign || "Another driver"} is currently transmitting.`
      );
      return;
    }

    const mySeq = ++pressSeqRef.current;
    const targetRoomId = ctx.roomId;
    isPressedRef.current = true;
    setLastError(null);
    setPttState("REQUESTING");

    void (async () => {
      try {
        const res = await radioService.acquireFloor(targetRoomId);

        // User released or session changed while acquire request was in-flight
        if (
          !isPressedRef.current ||
          pressSeqRef.current !== mySeq ||
          ctxRef.current.roomId !== targetRoomId ||
          ctxRef.current.connectionStatus !== "CONNECTED" ||
          !roomRef.current
        ) {
          if (res.acquired && res.leaseId) {
            await radioService.releaseFloor(targetRoomId, res.leaseId).catch(() => {});
          }
          setPttState("IDLE");
          return;
        }

        if (!res.acquired || !res.leaseId) {
          isPressedRef.current = false;
          playWalkieChirp("busy");
          setPttState("BUSY");
          const holderName = res.activeSpeaker?.callsign || "Another driver";
          setLastError(`Channel busy — ${holderName} is transmitting.`);
          void ctxRef.current.onRefreshFloor();
          return;
        }

        activeLeaseIdRef.current = res.leaseId;

        // Enable microphone ONLY after server authorized floor and updated LiveKit grants
        await roomRef.current.localParticipant.setMicrophoneEnabled(true, {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        });

        // Re-check release race after awaiting mic acquisition
        if (
          !isPressedRef.current ||
          pressSeqRef.current !== mySeq ||
          !roomRef.current
        ) {
          await stopLocalMicTracks();
          const staleLease = activeLeaseIdRef.current;
          activeLeaseIdRef.current = null;
          if (staleLease) {
            await radioService.releaseFloor(targetRoomId, staleLease).catch(() => {});
          }
          setPttState("IDLE");
          return;
        }

        setPttState("TRANSMITTING");
        playWalkieChirp("tx_start");
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate(15);
        }

        // Renew 30s lease every 15s while held
        clearRenewTimer();
        renewTimerRef.current = setInterval(() => {
          const leaseId = activeLeaseIdRef.current;
          if (!leaseId || !isPressedRef.current) return;
          void radioService
            .renewFloor(targetRoomId, leaseId)
            .then((renewRes) => {
              if (!renewRes.renewed) {
                setLastError("Speaking lease expired or was preempted.");
                stopTalking();
              }
            })
            .catch(() => {
              stopTalking();
            });
        }, 15_000);
      } catch (err) {
        isPressedRef.current = false;
        await stopLocalMicTracks();
        const orphanLease = activeLeaseIdRef.current;
        activeLeaseIdRef.current = null;
        if (orphanLease) {
          await radioService.releaseFloor(targetRoomId, orphanLease).catch(() => {});
        }

        if (err instanceof RadioAuthorizationError) {
          setPttState("ERROR");
          setLastError(err.message);
          ctxRef.current.onAccessRevokedOrClosed?.();
          return;
        }

        if (err instanceof RadioConfigMissingError) {
          setPttState("ERROR");
          setLastError(err.message);
          return;
        }

        const classified = classifyMicrophoneError(err);
        if (
          classified.micState === "DENIED" ||
          classified.micState === "UNAVAILABLE" ||
          classified.micState === "IN_USE"
        ) {
          setMicPermission(classified.micState);
        }
        setPttState("ERROR");
        setLastError(classified.message);
      }
    })();
  }, [
    roomRef,
    micPermission,
    floorState,
    stopLocalMicTracks,
    clearRenewTimer,
    stopTalking,
  ]);

  // Safety interruptions: window blur, visibility hidden, pointerup/cancel outside button, room loss
  React.useEffect(() => {
    if (typeof window === "undefined") return;

    const handleGlobalRelease = () => {
      if (isPressedRef.current || activeLeaseIdRef.current) {
        stopTalking();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        handleGlobalRelease();
      }
    };

    window.addEventListener("blur", handleGlobalRelease);
    window.addEventListener("pagehide", handleGlobalRelease);
    window.addEventListener("pointerup", handleGlobalRelease);
    window.addEventListener("pointercancel", handleGlobalRelease);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener("blur", handleGlobalRelease);
      window.removeEventListener("pagehide", handleGlobalRelease);
      window.removeEventListener("pointerup", handleGlobalRelease);
      window.removeEventListener("pointercancel", handleGlobalRelease);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [stopTalking]);

  // Stop immediately if radio disconnects, room closes, or user is removed
  React.useEffect(() => {
    if (isRemoved || roomStatus === "closed" || connectionStatus !== "CONNECTED") {
      void Promise.resolve().then(() => {
        stopTalking();
      });
    }
  }, [isRemoved, roomStatus, connectionStatus, stopTalking]);

  // Cleanup on unmount
  React.useEffect(() => {
    return () => {
      isPressedRef.current = false;
      clearRenewTimer();
      const leaseId = activeLeaseIdRef.current;
      activeLeaseIdRef.current = null;
      void stopLocalMicTracks();
      if (ctxRef.current.roomId && leaseId) {
        void radioService.releaseFloor(ctxRef.current.roomId, leaseId).catch(() => {});
      }
    };
  }, [clearRenewTimer, stopLocalMicTracks]);

  const effectivePttState: PttSpeakerState =
    pttState === "IDLE" &&
    floorState?.isTransmitting &&
    floorState.speakerMemberId &&
    floorState.speakerMemberId !== localMemberId
      ? "BUSY"
      : pttState;

  return {
    pttState: effectivePttState,
    micPermission,
    showMicConsent,
    lastError,
    startTalking,
    stopTalking,
    requestMicPermission,
    dismissMicConsent: () => setShowMicConsent(false),
    clearError: () => {
      setLastError(null);
      if (pttState === "ERROR" || pttState === "BUSY") {
        setPttState("IDLE");
      }
    },
  };
}

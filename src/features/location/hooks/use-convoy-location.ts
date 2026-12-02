"use client";

import * as React from "react";
import { RoomMember, RoomStatus } from "@/features/rooms/types";
import { RealtimeConnectionStatus } from "@/features/rooms/realtime/types";
import { DEFAULT_LOCATION_CONFIG } from "../config/location-config";
import { LocationChannelManager } from "../realtime/location-channel-manager";
import { locationService } from "../services/location-service";
import {
  LocationCoordinates,
  LocationPermissionState,
  LocationTrackingConfig,
  MemberLocation,
} from "../types";
import { isValidCoordinate, shouldTransmitLocation } from "../utils/geo";

export interface UseConvoyLocationOptions {
  roomId: string | null;
  roomStatus?: RoomStatus;
  members: RoomMember[];
  currentMember: RoomMember | null;
  isRemoved?: boolean;
  config?: LocationTrackingConfig;
}

export interface UseConvoyLocationReturn {
  permissionState: LocationPermissionState;
  locationRealtimeStatus: RealtimeConnectionStatus;
  locations: MemberLocation[];
  locationsByMemberId: Record<string, MemberLocation>;
  myLocation: LocationCoordinates | null;
  lastError: string | null;
  nowMs: number;
  startSharing: () => void;
  stopSharing: () => Promise<void>;
  refreshLocations: () => Promise<void>;
  reconnectLocationRealtime: () => void;
}

export function useConvoyLocation({
  roomId,
  roomStatus,
  members,
  currentMember,
  isRemoved = false,
  config = DEFAULT_LOCATION_CONFIG,
}: UseConvoyLocationOptions): UseConvoyLocationReturn {
  const [permissionState, setPermissionState] =
    React.useState<LocationPermissionState>("NOT_ENABLED");
  const [locationRealtimeStatus, setLocationRealtimeStatus] =
    React.useState<RealtimeConnectionStatus>("DISCONNECTED");
  const [locationsByMemberId, setLocationsByMemberId] = React.useState<
    Record<string, MemberLocation>
  >({});
  const [myLocation, setMyLocation] = React.useState<LocationCoordinates | null>(null);
  const [lastError, setLastError] = React.useState<string | null>(null);
  const [nowMs, setNowMs] = React.useState<number>(() => Date.now());

  const watchIdRef = React.useRef<number | null>(null);
  const isSharingIntentRef = React.useRef<boolean>(false);
  const isTabHiddenRef = React.useRef<boolean>(false);
  const lastSentRef = React.useRef<{
    latitude: number;
    longitude: number;
    timestamp: number;
  } | null>(null);
  const managerRef = React.useRef<LocationChannelManager | null>(null);

  const isRoomActiveForMember = Boolean(
    roomId && currentMember && !isRemoved && roomStatus !== "closed"
  );

  // Keep fresh refs for callbacks inside watchPosition and Realtime listeners
  const activeContextRef = React.useRef({
    roomId,
    currentMember,
    isRoomActiveForMember,
    config,
  });

  React.useEffect(() => {
    activeContextRef.current = {
      roomId,
      currentMember,
      isRoomActiveForMember,
      config,
    };
  }, [roomId, currentMember, isRoomActiveForMember, config]);

  const stopWatcherOnly = React.useCallback(() => {
    if (
      typeof navigator !== "undefined" &&
      "geolocation" in navigator &&
      watchIdRef.current !== null
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const fetchLocations = React.useCallback(async () => {
    const ctx = activeContextRef.current;
    if (!ctx.roomId || !ctx.isRoomActiveForMember) {
      setLocationsByMemberId({});
      return;
    }

    try {
      const rows = await locationService.getRoomLocations(ctx.roomId);
      const nextMap: Record<string, MemberLocation> = {};
      for (const row of rows) {
        if (row.isSharing && isValidCoordinate(row.latitude, row.longitude)) {
          nextMap[row.memberId] = row;
        }
      }
      setLocationsByMemberId(nextMap);
    } catch {
      // Surface existing last-known locations with aging freshness on network fetch failure
    }
  }, []);

  // Reconcile locations when member roster changes (removes markers of departed/kicked members)
  React.useEffect(() => {
    const activeIds = new Set(members.map((m) => m.id));
    void Promise.resolve().then(() => {
      setLocationsByMemberId((prev) => {
        let changed = false;
        const next: Record<string, MemberLocation> = {};
        for (const [memberId, loc] of Object.entries(prev)) {
          if (activeIds.has(memberId)) {
            next[memberId] = loc;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    });
  }, [members]);

  // Subscribe to member_locations Realtime channel strictly while authorized active member
  React.useEffect(() => {
    if (managerRef.current == null) {
      managerRef.current = new LocationChannelManager();
    }
    const manager = managerRef.current;

    if (!isRoomActiveForMember || !roomId) {
      manager.unsubscribe();
      stopWatcherOnly();
      isSharingIntentRef.current = false;
      lastSentRef.current = null;

      void Promise.resolve().then(() => {
        setLocationRealtimeStatus("DISCONNECTED");
        setLocationsByMemberId({});
        setMyLocation(null);
      });
      return;
    }

    void Promise.resolve().then(() => {
      void fetchLocations();
    });

    manager.subscribe({
      roomId,
      onStatusChange: (status) => {
        setLocationRealtimeStatus(status);
      },
      onLocationUpdate: (loc) => {
        setLocationsByMemberId((prev) => {
          const next = { ...prev };
          if (!loc.isSharing || !isValidCoordinate(loc.latitude, loc.longitude)) {
            delete next[loc.memberId];
          } else {
            next[loc.memberId] = loc;
          }
          return next;
        });
      },
      onReconcileRequired: () => {
        void fetchLocations();
      },
    });

    return () => {
      manager.unsubscribe();
    };
  }, [roomId, isRoomActiveForMember, fetchLocations, stopWatcherOnly]);

  // Network, tab visibility, and permission revocation listeners
  React.useEffect(() => {
    if (typeof window === "undefined") return;

    const handleOnline = () => {
      if (isSharingIntentRef.current && !isTabHiddenRef.current) {
        setPermissionState(watchIdRef.current !== null ? "SHARING" : "PAUSED");
        setLastError(null);
      }
      void fetchLocations();
    };

    const handleOffline = () => {
      if (isSharingIntentRef.current) {
        setPermissionState("NETWORK_UNAVAILABLE");
      }
    };

    const handleVisibilityChange = () => {
      const hidden = document.visibilityState === "hidden";
      isTabHiddenRef.current = hidden;

      if (hidden) {
        if (isSharingIntentRef.current) {
          setPermissionState("PAUSED");
        }
      } else {
        if (isSharingIntentRef.current) {
          setPermissionState(navigator.onLine ? "SHARING" : "NETWORK_UNAVAILABLE");
        }
        void fetchLocations();
      }
    };

    const handleLocalLocationEvent = () => {
      void fetchLocations();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("vayro:location_updated", handleLocalLocationEvent);

    let permissionStatus: PermissionStatus | null = null;
    const handlePermissionChange = () => {
      if (permissionStatus?.state === "denied") {
        isSharingIntentRef.current = false;
        stopWatcherOnly();
        setPermissionState("PERMISSION_DENIED");
        setLastError("Location permission was revoked in browser settings.");
        const ctx = activeContextRef.current;
        if (ctx.roomId && ctx.currentMember) {
          void locationService
            .clearMyLocation(ctx.roomId, {
              memberId: ctx.currentMember.id,
              guestId: ctx.currentMember.guestId,
            })
            .catch(() => {});
        }
      }
    };

    if ("permissions" in navigator && typeof navigator.permissions.query === "function") {
      navigator.permissions
        .query({ name: "geolocation" })
        .then((status) => {
          permissionStatus = status;
          permissionStatus.addEventListener("change", handlePermissionChange);
        })
        .catch(() => {
          // Permissions API optional across browsers
        });
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("vayro:location_updated", handleLocalLocationEvent);
      if (permissionStatus) {
        permissionStatus.removeEventListener("change", handlePermissionChange);
      }
    };
  }, [fetchLocations, stopWatcherOnly]);

  // Ensure geolocation watcher always cleans up on unmount
  React.useEffect(() => {
    return () => {
      stopWatcherOnly();
    };
  }, [stopWatcherOnly]);

  // Client-side UI freshness clock (no database polling)
  React.useEffect(() => {
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  const transmitReading = React.useCallback(async (coords: LocationCoordinates) => {
    const ctx = activeContextRef.current;
    if (!ctx.roomId || !ctx.currentMember || !ctx.isRoomActiveForMember) return;
    if (!isSharingIntentRef.current || isTabHiddenRef.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setPermissionState("NETWORK_UNAVAILABLE");
      return;
    }

    const decision = shouldTransmitLocation(
      lastSentRef.current,
      {
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
        timestamp: coords.timestamp,
      },
      ctx.config
    );

    if (!decision.shouldSend) {
      return;
    }

    lastSentRef.current = {
      latitude: coords.latitude,
      longitude: coords.longitude,
      timestamp: coords.timestamp,
    };

    try {
      const saved = await locationService.upsertMyLocation(ctx.roomId, coords, {
        memberId: ctx.currentMember.id,
        guestId: ctx.currentMember.guestId,
      });

      setLocationsByMemberId((prev) => ({
        ...prev,
        [saved.memberId]: saved,
      }));
      setLastError(null);
    } catch (err) {
      setLastError(
        err instanceof Error ? err.message : "Failed to publish location update."
      );
    }
  }, []);

  const startSharing = React.useCallback(() => {
    const ctx = activeContextRef.current;
    if (!ctx.isRoomActiveForMember || !ctx.roomId || !ctx.currentMember) {
      setPermissionState("ERROR");
      setLastError("Active convoy membership is required before sharing location.");
      return;
    }

    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setPermissionState("GPS_UNAVAILABLE");
      setLastError("Geolocation is not supported by this browser or device.");
      return;
    }

    // Prevent duplicate watchers
    stopWatcherOnly();
    isSharingIntentRef.current = true;
    isTabHiddenRef.current =
      typeof document !== "undefined" && document.visibilityState === "hidden";
    lastSentRef.current = null;
    setLastError(null);
    setPermissionState("REQUESTING_PERMISSION");

    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        if (!isSharingIntentRef.current) return;

        const { latitude, longitude, accuracy, heading, speed } = position.coords;
        if (!isValidCoordinate(latitude, longitude)) {
          return;
        }

        const sanitizedHeading =
          typeof heading === "number" &&
          Number.isFinite(heading) &&
          heading >= 0 &&
          heading <= 360
            ? heading
            : null;

        const sanitizedSpeed =
          typeof speed === "number" &&
          Number.isFinite(speed) &&
          speed >= 0 &&
          speed <= 150
            ? speed
            : null;

        const reading: LocationCoordinates = {
          latitude,
          longitude,
          accuracy: typeof accuracy === "number" && Number.isFinite(accuracy) ? accuracy : 0,
          heading: sanitizedHeading,
          speed: sanitizedSpeed,
          timestamp: position.timestamp || Date.now(),
        };

        setMyLocation(reading);
        setNowMs(Date.now());

        if (typeof navigator !== "undefined" && !navigator.onLine) {
          setPermissionState("NETWORK_UNAVAILABLE");
          return;
        }

        setPermissionState(isTabHiddenRef.current ? "PAUSED" : "SHARING");
        void transmitReading(reading);
      },
      (geoError) => {
        if (!isSharingIntentRef.current) return;

        switch (geoError.code) {
          case geoError.PERMISSION_DENIED:
            isSharingIntentRef.current = false;
            stopWatcherOnly();
            setPermissionState("PERMISSION_DENIED");
            setLastError(
              "Location access was denied. Enable browser location permission to share your position."
            );
            break;
          case geoError.POSITION_UNAVAILABLE:
            setPermissionState("GPS_UNAVAILABLE");
            setLastError("GPS position is currently unavailable. Check device location services.");
            break;
          case geoError.TIMEOUT:
            if (!lastSentRef.current) {
              setPermissionState("GPS_UNAVAILABLE");
            }
            setLastError("GPS signal timed out while waiting for an accurate fix.");
            break;
          default:
            setPermissionState("ERROR");
            setLastError("Unexpected location sensor error.");
            break;
        }
      },
      {
        enableHighAccuracy: true,
        timeout: ctx.config.geolocationTimeoutMs,
        maximumAge: ctx.config.geolocationMaximumAgeMs,
      }
    );
  }, [stopWatcherOnly, transmitReading]);

  const stopSharing = React.useCallback(async () => {
    isSharingIntentRef.current = false;
    lastSentRef.current = null;
    stopWatcherOnly();
    setPermissionState("STOPPED");
    setMyLocation(null);
    setLastError(null);

    const ctx = activeContextRef.current;
    if (ctx.roomId && ctx.currentMember) {
      setLocationsByMemberId((prev) => {
        const next = { ...prev };
        delete next[ctx.currentMember!.id];
        return next;
      });

      try {
        await locationService.clearMyLocation(ctx.roomId, {
          memberId: ctx.currentMember.id,
          guestId: ctx.currentMember.guestId,
        });
      } catch {
        // Non-blocking cleanup error; watcher is already stopped
      }
    }
  }, [stopWatcherOnly]);

  const reconnectLocationRealtime = React.useCallback(() => {
    managerRef.current?.reconnect();
  }, []);

  const locations = React.useMemo(
    () => Object.values(locationsByMemberId).filter((l) => l.isSharing),
    [locationsByMemberId]
  );

  return {
    permissionState,
    locationRealtimeStatus,
    locations,
    locationsByMemberId,
    myLocation,
    lastError,
    nowMs,
    startSharing,
    stopSharing,
    refreshLocations: fetchLocations,
    reconnectLocationRealtime,
  };
}

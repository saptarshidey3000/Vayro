"use client";

import * as React from "react";
import type { Map as MapLibreMap, Marker as MapLibreMarker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { RoomMember } from "@/features/rooms/types";
import { LocationCoordinates, MemberLocation } from "../types";
import {
  getCachedRoomViewport,
  getMapStylePresets,
  MapStylePreset,
  resolveMapStyle,
  saveCachedRoomViewport,
} from "../config/location-config";
import { getLocationFreshness, isValidCoordinate } from "../utils/geo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Crosshair,
  LocateFixed,
  Minus,
  Plus,
  MapPinOff,
  AlertTriangle,
  Layers,
} from "lucide-react";

export interface ConvoyMapProps {
  roomCode: string;
  members: RoomMember[];
  locationsByMemberId: Record<string, MemberLocation>;
  currentMemberId: string | null;
  myLocation: LocationCoordinates | null;
  selectedMemberId: string | null;
  speakingMemberId?: string | null;
  focusRequest?: { memberId: string; nonce: number } | null;
  nowMs: number;
  onSelectMember: (memberId: string | null) => void;
  className?: string;
}

interface MarkerEntry {
  marker: MapLibreMarker;
  el: HTMLButtonElement;
}

/**
 * Builds XSS-safe Google-Maps-inspired vehicle markers:
 * - Current user ("YOU"): crisp glowing navigation puck with directional arrow
 *   when heading is available, avoiding boxy overlap with nearby vehicles.
 * - Crew members: compact circular avatar pin with floating callsign tag below.
 */
function buildMarkerElement(
  member: RoomMember,
  location: MemberLocation,
  isCurrentUser: boolean,
  isSelected: boolean,
  isSpeaking: boolean,
  nowMs: number,
  onClick: () => void
): HTMLButtonElement {
  const freshness = getLocationFreshness(location.recordedAt, nowMs);
  const accent = isCurrentUser ? "#3B82F6" : member.avatarColor || "#36C995";
  const hasValidHeading =
    typeof location.heading === "number" &&
    Number.isFinite(location.heading) &&
    location.heading >= 0 &&
    location.heading <= 360;

  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-label", `${member.displayName} vehicle marker`);
  button.style.cssText = [
    "min-width:44px;",
    "min-height:44px;",
    "display:flex;",
    "flex-direction:column;",
    "align-items:center;",
    "justify-content:center;",
    "background:transparent;",
    "border:0;",
    "padding:0;",
    "cursor:pointer;",
    "touch-action:manipulation;",
    `z-index:${isSpeaking ? 35 : isCurrentUser ? 30 : isSelected ? 25 : 20};`,
  ].join("");

  button.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });

  if (isCurrentUser) {
    // Google-Maps-style glowing navigation puck for current driver
    const wrapper = document.createElement("div");
    wrapper.style.cssText =
      "position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;";

    // Accuracy / GPS or active transmit aura halo
    const halo = document.createElement("div");
    halo.style.cssText = [
      "position:absolute;",
      "inset:4px;",
      "border-radius:9999px;",
      isSpeaking
        ? "background:rgba(54,201,149,0.34);border:2px solid #36C995;"
        : freshness === "STALE"
        ? "background:rgba(239,104,104,0.22);border:1px solid rgba(96,165,250,0.45);"
        : "background:rgba(59,130,246,0.22);border:1px solid rgba(96,165,250,0.45);",
    ].join("");
    wrapper.appendChild(halo);

    // Optional directional cone when heading exists
    if (hasValidHeading) {
      const cone = document.createElement("div");
      cone.style.cssText = [
        "position:absolute;",
        "top:-2px;",
        "left:50%;",
        "width:0;",
        "height:0;",
        "margin-left:-6px;",
        "border-left:6px solid transparent;",
        "border-right:6px solid transparent;",
        "border-bottom:11px solid #36C995;",
        "transform-origin:6px 24px;",
        `transform:rotate(${Math.round(location.heading as number)}deg);`,
        "filter:drop-shadow(0 1px 2px rgba(0,0,0,0.65));",
      ].join("");
      wrapper.appendChild(cone);
    }

    // Core navigation dot
    const core = document.createElement("div");
    core.style.cssText = [
      "position:relative;",
      "width:18px;",
      "height:18px;",
      "border-radius:9999px;",
      "background:#3B82F6;",
      "border:3px solid #FFFFFF;",
      isSelected
        ? "box-shadow:0 0 0 3px rgba(54,201,149,0.7),0 3px 10px rgba(0,0,0,0.6);"
        : "box-shadow:0 2px 8px rgba(0,0,0,0.6);",
    ].join("");
    wrapper.appendChild(core);

    button.appendChild(wrapper);
    return button;
  }

  // Crew vehicle pin (circular emblem + floating name badge below)
  const ringColor = isSpeaking
    ? "#F0B65B"
    : freshness === "STALE"
    ? "#EF6868"
    : freshness === "DELAYED"
    ? "#F0B65B"
    : isSelected
    ? "#FFFFFF"
    : accent;

  const pinCircle = document.createElement("div");
  pinCircle.style.cssText = [
    "position:relative;",
    "width:32px;",
    "height:32px;",
    "border-radius:9999px;",
    "background:#111C27;",
    `border:2.5px solid ${ringColor};`,
    "display:flex;",
    "align-items:center;",
    "justify-content:center;",
    isSpeaking
      ? "transform:scale(1.18);box-shadow:0 0 0 5px rgba(240,182,91,0.38),0 6px 16px rgba(0,0,0,0.75);"
      : isSelected
      ? "transform:scale(1.12);box-shadow:0 0 0 4px rgba(54,201,149,0.35),0 6px 14px rgba(0,0,0,0.7);"
      : "box-shadow:0 3px 10px rgba(0,0,0,0.65);",
    freshness === "STALE" ? "opacity:0.68;" : "opacity:1;",
    "transition:transform 120ms ease;",
  ].join("");

  // Initial letter inside pin
  const initial = document.createElement("span");
  initial.style.cssText = `color:${accent};font-size:12px;font-weight:800;font-family:monospace;line-height:1;`;
  initial.textContent = (member.displayName.trim()[0] || "?").toUpperCase();
  pinCircle.appendChild(initial);

  // Heading pointer dot on outer edge when moving
  if (hasValidHeading) {
    const pointer = document.createElement("div");
    pointer.style.cssText = [
      "position:absolute;",
      "top:-7px;",
      "left:50%;",
      "margin-left:-4px;",
      "width:0;",
      "height:0;",
      "border-left:4px solid transparent;",
      "border-right:4px solid transparent;",
      `border-bottom:6px solid ${ringColor};`,
      "transform-origin:4px 23px;",
      `transform:rotate(${Math.round(location.heading as number)}deg);`,
    ].join("");
    pinCircle.appendChild(pointer);
  }

  // Callsign tag cleanly beneath pin
  const nameTag = document.createElement("div");
  nameTag.style.cssText = [
    "margin-top:3px;",
    "padding:1px 6px;",
    "border-radius:9999px;",
    "background:rgba(11,18,25,0.9);",
    "border:1px solid rgba(41,59,75,0.9);",
    "display:flex;",
    "align-items:center;",
    "gap:3px;",
    "box-shadow:0 2px 6px rgba(0,0,0,0.5);",
  ].join("");

  const label = document.createElement("span");
  label.style.cssText =
    "color:#E5EDF4;font-size:10px;font-weight:700;font-family:monospace;max-width:78px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
  label.textContent = member.displayName;
  nameTag.appendChild(label);

  if (member.role === "lead" || member.role === "tail") {
    const roleTag = document.createElement("span");
    roleTag.style.cssText =
      member.role === "lead"
        ? "font-size:8px;font-family:monospace;font-weight:800;color:#36C995;text-transform:uppercase;"
        : "font-size:8px;font-family:monospace;font-weight:800;color:#F0B65B;text-transform:uppercase;";
    roleTag.textContent = member.role;
    nameTag.appendChild(roleTag);
  }

  button.appendChild(pinCircle);
  button.appendChild(nameTag);
  return button;
}

export function ConvoyMap({
  roomCode,
  members,
  locationsByMemberId,
  currentMemberId,
  myLocation,
  selectedMemberId,
  speakingMemberId = null,
  focusRequest,
  nowMs,
  onSelectMember,
  className,
}: ConvoyMapProps) {
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const mapRef = React.useRef<MapLibreMap | null>(null);
  const maplibreglRef = React.useRef<typeof import("maplibre-gl") | null>(null);
  const markersRef = React.useRef<Map<string, MarkerEntry>>(new Map());
  const hasFittedInitialRef = React.useRef<boolean>(false);
  const onSelectMemberRef = React.useRef(onSelectMember);
  const initialStyleUrlRef = React.useRef<string | null>(null);

  const resolvedStyle = React.useMemo(() => resolveMapStyle(), []);
  const stylePresets = React.useMemo(() => getMapStylePresets(), []);

  const [activePresetId, setActivePresetId] = React.useState<string>(() => {
    if (typeof resolvedStyle.style === "string") {
      const match = stylePresets.find((p) => p.styleUrl === resolvedStyle.style);
      if (match) return match.id;
    }
    return stylePresets[0]?.id || "default";
  });
  const [showLayerMenu, setShowLayerMenu] = React.useState(false);
  const [isFollowingMe, setIsFollowingMe] = React.useState(false);
  const [mapReady, setMapReady] = React.useState(false);
  const [mapError, setMapError] = React.useState<string | null>(null);

  React.useEffect(() => {
    onSelectMemberRef.current = onSelectMember;
  }, [onSelectMember]);

  // Initialize MapLibre instance immediately with cached viewport if available
  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let isDisposed = false;
    let hasLoaded = false;
    let resizeObserver: ResizeObserver | null = null;
    let mapInstance: MapLibreMap | null = null;
    const activeMarkers = markersRef.current;

    const cachedVp = getCachedRoomViewport(roomCode);
    const initialCenter: [number, number] = cachedVp
      ? [cachedVp.lng, cachedVp.lat]
      : myLocation && isValidCoordinate(myLocation.latitude, myLocation.longitude)
      ? [myLocation.longitude, myLocation.latitude]
      : [0, 20];
    const initialZoom = cachedVp ? cachedVp.zoom : myLocation ? 14 : 1.8;

    const initialStyle = resolvedStyle.style;
    initialStyleUrlRef.current = typeof initialStyle === "string" ? initialStyle : null;

    // Fallback safety timer so loader overlay never lingers indefinitely on slow tile CDNs
    const loaderTimeout = setTimeout(() => {
      if (!isDisposed && !hasLoaded) {
        setMapReady(true);
      }
    }, 5500);

    void import("maplibre-gl")
      .then((mod) => {
        if (isDisposed || !containerRef.current) return;
        const maplibregl = mod as unknown as typeof import("maplibre-gl");
        maplibreglRef.current = maplibregl;

        if (typeof maplibregl.setWorkerUrl === "function") {
          maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");
        }
        if (typeof maplibregl.prewarm === "function") {
          maplibregl.prewarm();
        }

        mapInstance = new maplibregl.Map({
          container: containerRef.current,
          style: initialStyle,
          center: initialCenter,
          zoom: initialZoom,
          attributionControl: { compact: true },
        });

        mapInstance.on("load", () => {
          hasLoaded = true;
          clearTimeout(loaderTimeout);
          if (!isDisposed) {
            setMapReady(true);
            setMapError(null);
          }
        });

        mapInstance.on("styledata", () => {
          // Reveal map as soon as style JSON & initial vector geometry start arriving
          if (!isDisposed && !hasLoaded) {
            setMapReady(true);
          }
        });

        mapInstance.on("error", () => {
          if (!isDisposed && !hasLoaded) {
            const styleStr = initialStyleUrlRef.current || "";
            if (styleStr.includes("/tiles.json")) {
              setMapError(
                "Map style URL uses /tiles.json instead of /style.json. Update NEXT_PUBLIC_MAP_STYLE_URL to /style.json."
              );
            } else {
              setMapError("Map tiles failed to load. Telemetry markers remain available.");
            }
            setMapReady(true);
          }
        });

        // Release follow-me mode immediately whenever user pans/zooms or focuses elsewhere
        mapInstance.on("dragstart", () => {
          setIsFollowingMe(false);
        });
        mapInstance.on("movestart", (ev) => {
          if (!(ev as { vayroFollow?: boolean })?.vayroFollow) {
            setIsFollowingMe(false);
          }
        });

        mapInstance.on("moveend", () => {
          if (!mapInstance) return;
          const c = mapInstance.getCenter();
          saveCachedRoomViewport(roomCode, {
            lng: c.lng,
            lat: c.lat,
            zoom: mapInstance.getZoom(),
          });
        });

        mapInstance.on("click", () => {
          setShowLayerMenu(false);
          onSelectMemberRef.current(null);
        });

        mapRef.current = mapInstance;

        if (typeof ResizeObserver !== "undefined") {
          resizeObserver = new ResizeObserver(() => {
            mapInstance?.resize();
          });
          resizeObserver.observe(container);
        }
      })
      .catch(() => {
        clearTimeout(loaderTimeout);
        if (!isDisposed) {
          setMapReady(true);
          setMapError("WebGL map rendering is unavailable in this browser environment.");
        }
      });

    return () => {
      isDisposed = true;
      clearTimeout(loaderTimeout);
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      for (const entry of activeMarkers.values()) {
        entry.marker.remove();
      }
      activeMarkers.clear();
      if (mapInstance) {
        mapInstance.remove();
      }
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedStyle.style, roomCode]);

  const handleSelectStylePreset = (preset: MapStylePreset) => {
    const map = mapRef.current;
    setActivePresetId(preset.id);
    setShowLayerMenu(false);
    if (map) {
      initialStyleUrlRef.current = preset.styleUrl;
      setMapError(null);
      map.setStyle(preset.styleUrl);
    }
  };

  // Compute active sharing coordinates and freshness tiers
  const sharingEntries = React.useMemo(() => {
    const memberById = new Map(members.map((m) => [m.id, m]));
    const list: Array<{
      member: RoomMember;
      location: MemberLocation;
      freshness: ReturnType<typeof getLocationFreshness>;
    }> = [];

    for (const loc of Object.values(locationsByMemberId)) {
      if (!loc.isSharing || !isValidCoordinate(loc.latitude, loc.longitude)) continue;
      const member = memberById.get(loc.memberId);
      if (!member) continue;
      list.push({
        member,
        location: loc,
        freshness: getLocationFreshness(loc.recordedAt, nowMs),
      });
    }
    return list;
  }, [members, locationsByMemberId, nowMs]);

  const markerRenderSignature = React.useMemo(() => {
    return sharingEntries
      .map(
        ({ member, location, freshness }) =>
          `${member.id}:${location.latitude}:${location.longitude}:${location.heading ?? ""}:${freshness}:${member.role}:${member.displayName}`
      )
      .join("|");
  }, [sharingEntries]);

  const fitConvoyBounds = React.useCallback(() => {
    const map = mapRef.current;
    const maplibregl = maplibreglRef.current;
    if (!map || !maplibregl) return;

    setIsFollowingMe(false);

    const coords: Array<[number, number]> = sharingEntries.map((item) => [
      item.location.longitude as number,
      item.location.latitude as number,
    ]);

    if (coords.length === 0 && myLocation && isValidCoordinate(myLocation.latitude, myLocation.longitude)) {
      coords.push([myLocation.longitude, myLocation.latitude]);
    }

    if (coords.length === 0) return;

    if (coords.length === 1) {
      map.easeTo({ center: coords[0], zoom: 15, duration: 500 });
      return;
    }

    const bounds = new maplibregl.LngLatBounds(coords[0], coords[0]);
    for (let i = 1; i < coords.length; i++) {
      bounds.extend(coords[i]);
    }

    map.fitBounds(bounds, {
      padding: { top: 88, bottom: 200, left: 48, right: 64 },
      maxZoom: 16,
      duration: 600,
    });
  }, [sharingEntries, myLocation]);

  const getSelfLngLat = React.useCallback((): [number, number] | null => {
    const selfLoc = currentMemberId ? locationsByMemberId[currentMemberId] : null;
    if (selfLoc && isValidCoordinate(selfLoc.latitude, selfLoc.longitude)) {
      return [selfLoc.longitude as number, selfLoc.latitude as number];
    }
    if (myLocation && isValidCoordinate(myLocation.latitude, myLocation.longitude)) {
      return [myLocation.longitude, myLocation.latitude];
    }
    return null;
  }, [currentMemberId, locationsByMemberId, myLocation]);

  const recenterOnMe = React.useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    const coords = getSelfLngLat();
    if (!coords) return;

    setIsFollowingMe(true);
    map.easeTo(
      {
        center: coords,
        zoom: Math.max(map.getZoom(), 15),
        duration: 450,
      },
      { vayroFollow: true }
    );
  }, [getSelfLngLat]);

  // Gently follow current vehicle ONLY when user explicitly clicked Recenter (stops on drag/pan)
  React.useEffect(() => {
    if (!isFollowingMe || !mapRef.current) return;
    const coords = getSelfLngLat();
    if (!coords) return;
    mapRef.current.easeTo({ center: coords, duration: 400 }, { vayroFollow: true });
  }, [isFollowingMe, getSelfLngLat]);

  // Smoothly pan to member when tapped from bottom roster chip
  React.useEffect(() => {
    if (!focusRequest || !mapRef.current) return;
    const loc = locationsByMemberId[focusRequest.memberId];
    if (loc && loc.isSharing && isValidCoordinate(loc.latitude, loc.longitude)) {
      mapRef.current.easeTo({
        center: [loc.longitude as number, loc.latitude as number],
        zoom: Math.max(mapRef.current.getZoom(), 15),
        duration: 450,
      });
    }
  }, [focusRequest, locationsByMemberId]);

  // Synchronize MapLibre markers cleanly
  React.useEffect(() => {
    const map = mapRef.current;
    const maplibregl = maplibreglRef.current;
    if (!map || !maplibregl) return;

    const nextIds = new Set(sharingEntries.map((item) => item.member.id));

    for (const [id, entry] of markersRef.current.entries()) {
      if (!nextIds.has(id)) {
        entry.marker.remove();
        markersRef.current.delete(id);
      }
    }

    for (const { member, location } of sharingEntries) {
      const existing = markersRef.current.get(member.id);
      if (existing) {
        existing.marker.remove();
        markersRef.current.delete(member.id);
      }

      const el = buildMarkerElement(
        member,
        location,
        member.id === currentMemberId,
        member.id === selectedMemberId,
        member.id === speakingMemberId,
        nowMs,
        () => onSelectMemberRef.current(member.id)
      );

      const marker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([location.longitude as number, location.latitude as number])
        .addTo(map);

      markersRef.current.set(member.id, { marker, el });
    }

    // Fit convoy bounds ONLY once on initial valid location arrival; never fight user pan/zoom
    if (!hasFittedInitialRef.current && (sharingEntries.length > 0 || myLocation)) {
      hasFittedInitialRef.current = true;
      fitConvoyBounds();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markerRenderSignature, currentMemberId, selectedMemberId, speakingMemberId, mapReady]);

  const hasCurrentUserFix = Boolean(getSelfLngLat());

  return (
    <div
      className={cn(
        "relative w-full h-full bg-background overflow-hidden select-none",
        className
      )}
    >
      {/* MapLibre Canvas */}
      <div ref={containerRef} className="w-full h-full min-h-[280px]" />

      {/* Subtle Telemetry Grid Overlay when using fallback dark canvas without external tiles */}
      {!resolvedStyle.hasExternalTiles && (
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              "linear-gradient(to right, #293B4B 1px, transparent 1px), linear-gradient(to bottom, #293B4B 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />
      )}

      {/* Animated Automotive Radar Map Loader (fades out once tiles/style are ready) */}
      <div
        className={cn(
          "pointer-events-none absolute inset-0 z-15 flex flex-col items-center justify-center bg-background/90 backdrop-blur-sm transition-opacity duration-300",
          mapReady ? "opacity-0" : "opacity-100"
        )}
      >
        <div className="relative flex h-24 w-24 items-center justify-center">
          <div className="absolute inset-0 rounded-full border border-primary/25 animate-ping" />
          <div className="absolute inset-3 rounded-full border border-primary/40" />
          <div className="h-12 w-12 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
          <div className="absolute h-2.5 w-2.5 rounded-full bg-primary shadow-[0_0_12px_rgba(54,201,149,0.9)]" />
        </div>
        <p className="mt-4 text-[11px] font-mono font-bold tracking-[0.2em] text-primary uppercase">
          Loading Convoy Radar...
        </p>
        <p className="mt-1 text-[10px] font-mono text-muted-foreground">
          Preparing map tiles & vector layers
        </p>
      </div>

      {/* Tile Configuration / Error Banner */}
      {(!resolvedStyle.hasExternalTiles || mapError) && (
        <div className="pointer-events-none absolute top-16 left-3 right-16 z-10 flex flex-wrap gap-2">
          {!resolvedStyle.hasExternalTiles && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface/90 border border-border text-[10px] font-mono text-muted-foreground backdrop-blur-sm">
              <span>DARK CANVAS • SET NEXT_PUBLIC_MAP_STYLE_URL FOR VECTOR TILES</span>
            </div>
          )}
          {mapError && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-destructive/15 border border-destructive/30 text-[10px] font-mono text-destructive backdrop-blur-sm">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              <span>{mapError}</span>
            </div>
          )}
        </div>
      )}

      {/* Empty Map State when zero convoy vehicles are sharing */}
      {sharingEntries.length === 0 && mapReady && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 z-10">
          <div className="max-w-xs w-full rounded-2xl border border-border bg-surface/90 backdrop-blur-md p-4 text-center space-y-2 shadow-xl">
            <div className="mx-auto h-10 w-10 rounded-full bg-surface-elevated border border-border flex items-center justify-center text-muted-foreground">
              <MapPinOff className="h-5 w-5" />
            </div>
            <p className="text-xs font-bold text-foreground">
              No Convoy Vehicles Sharing Yet
            </p>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Tap Share below to show your vehicle on the convoy map, or wait for crew members to share.
            </p>
          </div>
        </div>
      )}

      {/* Google-Maps-Style Floating Right Map Controls */}
      <div className="absolute top-20 right-3 z-20 flex flex-col items-end gap-2">
        {/* Map Type / Layer Switcher */}
        {stylePresets.length > 0 && (
          <div className="relative flex items-center gap-2">
            {showLayerMenu && (
              <div className="flex items-center gap-1 p-1 rounded-2xl border border-border bg-surface/95 backdrop-blur-md shadow-xl">
                {stylePresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectStylePreset(preset)}
                    className={cn(
                      "min-h-[38px] px-3 rounded-xl text-[11px] font-mono font-semibold transition-colors",
                      activePresetId === preset.id
                        ? "bg-primary text-background font-bold"
                        : "text-muted-foreground hover:text-foreground hover:bg-surface-elevated"
                    )}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className={cn(
                "h-12 w-12 rounded-full border bg-surface/95 backdrop-blur-md shadow-lg",
                showLayerMenu ? "border-primary text-primary" : "border-border"
              )}
              onClick={() => setShowLayerMenu((v) => !v)}
              title="Map layers (Night / Streets / Satellite)"
              aria-label="Map layers"
            >
              <Layers className="h-5 w-5" />
            </Button>
          </div>
        )}

        {/* Fit Convoy FAB */}
        <Button
          type="button"
          variant="secondary"
          size="icon"
          className="h-12 w-12 rounded-full border border-border bg-surface/95 backdrop-blur-md shadow-lg"
          onClick={fitConvoyBounds}
          disabled={sharingEntries.length === 0 && !myLocation}
          title="Fit all convoy vehicles"
          aria-label="Fit convoy bounds"
        >
          <Crosshair className="h-5 w-5 text-primary" />
        </Button>

        {/* Google-Maps-Style Recenter / Follow Me FAB */}
        <Button
          type="button"
          variant="secondary"
          size="icon"
          className={cn(
            "h-12 w-12 rounded-full border bg-surface/95 backdrop-blur-md shadow-lg transition-colors",
            isFollowingMe
              ? "border-info text-info bg-info/15"
              : "border-border text-foreground"
          )}
          onClick={recenterOnMe}
          disabled={!hasCurrentUserFix}
          title={isFollowingMe ? "Following your vehicle" : "Center on my vehicle"}
          aria-label="Center on my location"
        >
          <LocateFixed className="h-5 w-5" />
        </Button>

        {/* Compact Zoom Stack */}
        <div className="hidden sm:flex flex-col rounded-2xl border border-border bg-surface/95 backdrop-blur-md shadow-lg overflow-hidden">
          <button
            type="button"
            className="h-11 w-11 flex items-center justify-center text-foreground hover:bg-surface-elevated transition-colors border-b border-border/70"
            onClick={() => mapRef.current?.zoomIn({ duration: 220 })}
            title="Zoom in"
            aria-label="Zoom in"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="h-11 w-11 flex items-center justify-center text-foreground hover:bg-surface-elevated transition-colors"
            onClick={() => mapRef.current?.zoomOut({ duration: 220 })}
            title="Zoom out"
            aria-label="Zoom out"
          >
            <Minus className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

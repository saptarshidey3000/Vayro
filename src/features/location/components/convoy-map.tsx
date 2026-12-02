"use client";

import * as React from "react";
import type { Map as MapLibreMap, Marker as MapLibreMarker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { RoomMember } from "@/features/rooms/types";
import { LocationCoordinates, MemberLocation } from "../types";
import { resolveMapStyle } from "../config/location-config";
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
} from "lucide-react";

export interface ConvoyMapProps {
  members: RoomMember[];
  locationsByMemberId: Record<string, MemberLocation>;
  currentMemberId: string | null;
  myLocation: LocationCoordinates | null;
  selectedMemberId: string | null;
  nowMs: number;
  onSelectMember: (memberId: string | null) => void;
  className?: string;
}

interface MarkerEntry {
  marker: MapLibreMarker;
  el: HTMLButtonElement;
}

function buildMarkerElement(
  member: RoomMember,
  location: MemberLocation,
  isCurrentUser: boolean,
  isSelected: boolean,
  nowMs: number,
  onClick: () => void
): HTMLButtonElement {
  const freshness = getLocationFreshness(location.recordedAt, nowMs);
  const accent = isCurrentUser ? "#36C995" : member.avatarColor || "#70A9E8";

  const button = document.createElement("button");
  button.type = "button";
  button.setAttribute("aria-label", `${member.displayName} vehicle marker`);
  button.style.cssText =
    "min-width:44px;min-height:44px;display:flex;flex-direction:column;align-items:center;justify-content:center;background:transparent;border:0;padding:2px;cursor:pointer;touch-action:manipulation;";

  button.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });

  // Outer badge pill
  const pin = document.createElement("div");
  const borderColor =
    freshness === "STALE"
      ? "#EF6868"
      : freshness === "DELAYED"
      ? "#F0B65B"
      : isSelected
      ? "#E5EDF4"
      : accent;

  pin.style.cssText = [
    "display:flex",
    "align-items:center",
    "gap:4px",
    "padding:4px 8px",
    "border-radius:9999px",
    "background:#111C27",
    `border:2px solid ${borderColor}`,
    isSelected
      ? "box-shadow:0 0 0 3px rgba(54,201,149,0.35),0 6px 16px rgba(0,0,0,0.65)"
      : "box-shadow:0 4px 12px rgba(0,0,0,0.55)",
    freshness === "STALE" ? "opacity:0.65" : "opacity:1",
    "transition:transform 120ms ease",
  ].join(";");

  // Role or status dot
  const dot = document.createElement("span");
  dot.style.cssText = `width:8px;height:8px;border-radius:9999px;background:${accent};flex-shrink:0;`;
  pin.appendChild(dot);

  // Driver callsign label (safe textContent)
  const label = document.createElement("span");
  label.style.cssText =
    "color:#E5EDF4;font-size:11px;font-weight:700;font-family:monospace;max-width:88px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
  label.textContent = isCurrentUser ? "YOU" : member.displayName;
  pin.appendChild(label);

  // Role tag if Lead / Tail
  if (member.role === "lead" || member.role === "tail") {
    const roleTag = document.createElement("span");
    roleTag.style.cssText =
      member.role === "lead"
        ? "font-size:9px;font-family:monospace;font-weight:800;color:#36C995;text-transform:uppercase;"
        : "font-size:9px;font-family:monospace;font-weight:800;color:#F0B65B;text-transform:uppercase;";
    roleTag.textContent = member.role;
    pin.appendChild(roleTag);
  }

  // Heading chevron indicator if valid heading is present
  if (
    typeof location.heading === "number" &&
    Number.isFinite(location.heading) &&
    location.heading >= 0 &&
    location.heading <= 360
  ) {
    const arrow = document.createElement("span");
    arrow.textContent = "▲";
    arrow.style.cssText = `font-size:9px;color:${accent};display:inline-block;transform:rotate(${Math.round(
      location.heading
    )}deg);line-height:1;`;
    pin.appendChild(arrow);
  }

  button.appendChild(pin);
  return button;
}

export function ConvoyMap({
  members,
  locationsByMemberId,
  currentMemberId,
  myLocation,
  selectedMemberId,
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

  const [mapReady, setMapReady] = React.useState(false);
  const [mapError, setMapError] = React.useState<string | null>(null);

  const resolvedStyle = React.useMemo(() => resolveMapStyle(), []);

  React.useEffect(() => {
    onSelectMemberRef.current = onSelectMember;
  }, [onSelectMember]);

  // Initialize MapLibre instance on client
  React.useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let isDisposed = false;
    let hasLoaded = false;
    let resizeObserver: ResizeObserver | null = null;
    let mapInstance: MapLibreMap | null = null;
    const activeMarkers = markersRef.current;

    void import("maplibre-gl")
      .then((mod) => {
        if (isDisposed || !containerRef.current) return;
        const maplibregl = mod as unknown as typeof import("maplibre-gl");
        maplibreglRef.current = maplibregl;

        // Point MapLibre GL v6 Web Worker explicitly to the bundled worker in /public
        if (typeof maplibregl.setWorkerUrl === "function") {
          maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");
        }

        mapInstance = new maplibregl.Map({
          container: containerRef.current,
          style: resolvedStyle.style,
          center: [0, 20],
          zoom: 1.8,
          attributionControl: { compact: true },
        });

        mapInstance.on("load", () => {
          hasLoaded = true;
          if (!isDisposed) {
            setMapReady(true);
            setMapError(null);
          }
        });

        mapInstance.on("error", () => {
          if (!isDisposed && !hasLoaded) {
            const styleStr =
              typeof resolvedStyle.style === "string" ? resolvedStyle.style : "";
            if (styleStr.includes("/tiles.json")) {
              setMapError(
                "Map style URL uses /tiles.json instead of /style.json. Update NEXT_PUBLIC_MAP_STYLE_URL to /style.json."
              );
            } else {
              setMapError("Map tiles failed to load. Telemetry markers remain available.");
            }
          }
        });

        mapInstance.on("click", () => {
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
        if (!isDisposed) {
          setMapError("WebGL map rendering is unavailable in this browser environment.");
        }
      });

    return () => {
      isDisposed = true;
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
  }, [resolvedStyle.style]);

  // Compute active sharing coordinates and freshness tiers (avoids marker DOM thrashing on 5s clock ticks)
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

    const coords: Array<[number, number]> = sharingEntries.map((item) => [
      item.location.longitude as number,
      item.location.latitude as number,
    ]);

    if (coords.length === 0 && myLocation && isValidCoordinate(myLocation.latitude, myLocation.longitude)) {
      coords.push([myLocation.longitude, myLocation.latitude]);
    }

    if (coords.length === 0) return;

    if (coords.length === 1) {
      map.easeTo({ center: coords[0], zoom: 14, duration: 500 });
      return;
    }

    const bounds = new maplibregl.LngLatBounds(coords[0], coords[0]);
    for (let i = 1; i < coords.length; i++) {
      bounds.extend(coords[i]);
    }

    map.fitBounds(bounds, {
      padding: { top: 64, bottom: 80, left: 48, right: 48 },
      maxZoom: 15,
      duration: 600,
    });
  }, [sharingEntries, myLocation]);

  const recenterOnMe = React.useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    const selfLoc = currentMemberId ? locationsByMemberId[currentMemberId] : null;
    if (selfLoc && isValidCoordinate(selfLoc.latitude, selfLoc.longitude)) {
      map.easeTo({
        center: [selfLoc.longitude as number, selfLoc.latitude as number],
        zoom: Math.max(map.getZoom(), 14),
        duration: 450,
      });
      return;
    }

    if (myLocation && isValidCoordinate(myLocation.latitude, myLocation.longitude)) {
      map.easeTo({
        center: [myLocation.longitude, myLocation.latitude],
        zoom: Math.max(map.getZoom(), 14),
        duration: 450,
      });
    }
  }, [currentMemberId, locationsByMemberId, myLocation]);

  // Synchronize MapLibre markers cleanly without leaking DOM elements
  React.useEffect(() => {
    const map = mapRef.current;
    const maplibregl = maplibreglRef.current;
    if (!map || !maplibregl) return;

    const nextIds = new Set(sharingEntries.map((item) => item.member.id));

    // Remove departed or stopped markers
    for (const [id, entry] of markersRef.current.entries()) {
      if (!nextIds.has(id)) {
        entry.marker.remove();
        markersRef.current.delete(id);
      }
    }

    // Add or update active markers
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
  }, [markerRenderSignature, currentMemberId, selectedMemberId, mapReady]);

  const hasCurrentUserFix = Boolean(
    (currentMemberId &&
      locationsByMemberId[currentMemberId]?.isSharing &&
      isValidCoordinate(
        locationsByMemberId[currentMemberId].latitude,
        locationsByMemberId[currentMemberId].longitude
      )) ||
      (myLocation && isValidCoordinate(myLocation.latitude, myLocation.longitude))
  );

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

      {/* Tile Configuration / Error Banner */}
      {(!resolvedStyle.hasExternalTiles || mapError) && (
        <div className="pointer-events-none absolute top-3 left-3 right-16 z-10 flex flex-wrap gap-2">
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
      {sharingEntries.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4 z-10">
          <div className="max-w-xs w-full rounded-2xl border border-border bg-surface/90 backdrop-blur-md p-4 text-center space-y-2 shadow-xl">
            <div className="mx-auto h-10 w-10 rounded-full bg-surface-elevated border border-border flex items-center justify-center text-muted-foreground">
              <MapPinOff className="h-5 w-5" />
            </div>
            <p className="text-xs font-bold text-foreground">
              No Convoy Vehicles Sharing Yet
            </p>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Enable location sharing below to broadcast your position to this convoy, or wait for crew members to share.
            </p>
          </div>
        </div>
      )}

      {/* Right-side Touch Map Controls (minimum 44x44px touch targets) */}
      <div className="absolute top-3 right-3 z-20 flex flex-col gap-2">
        <Button
          type="button"
          variant="secondary"
          size="icon"
          className="h-11 w-11 rounded-xl border border-border bg-surface/90 backdrop-blur-md shadow-lg"
          onClick={() => mapRef.current?.zoomIn({ duration: 250 })}
          title="Zoom in"
          aria-label="Zoom in"
        >
          <Plus className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="icon"
          className="h-11 w-11 rounded-xl border border-border bg-surface/90 backdrop-blur-md shadow-lg"
          onClick={() => mapRef.current?.zoomOut({ duration: 250 })}
          title="Zoom out"
          aria-label="Zoom out"
        >
          <Minus className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="icon"
          className="h-11 w-11 rounded-xl border border-border bg-surface/90 backdrop-blur-md shadow-lg"
          onClick={fitConvoyBounds}
          disabled={sharingEntries.length === 0 && !myLocation}
          title="Fit all convoy vehicles"
          aria-label="Fit convoy bounds"
        >
          <Crosshair className="h-4 w-4 text-primary" />
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="icon"
          className="h-11 w-11 rounded-xl border border-border bg-surface/90 backdrop-blur-md shadow-lg"
          onClick={recenterOnMe}
          disabled={!hasCurrentUserFix}
          title="Center on my vehicle"
          aria-label="Center on my location"
        >
          <LocateFixed className="h-4 w-4 text-info" />
        </Button>
      </div>
    </div>
  );
}

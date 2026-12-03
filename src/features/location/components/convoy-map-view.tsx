"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SectionContainer } from "@/components/ui/section-container";
import { VayroLogo } from "@/components/shared";
import { useGuestStore } from "@/stores/guest-store";
import { guestStorage } from "@/lib/storage/guest-storage";
import { useRoom, RealtimeStatusPill } from "@/features/rooms";
import { useConvoyLocation } from "../hooks/use-convoy-location";
import { ConvoyMap } from "./convoy-map";
import { LocationPermissionCard } from "./location-permission-card";
import { LocationStatusIndicator } from "./location-status-indicator";
import { MemberLocationCard } from "./member-location-card";
import {
  calculateHaversineDistanceMeters,
  formatDistance,
  formatSpeed,
} from "../utils/geo";
import { resolveMapStyle, clearCachedRoomViewport } from "../config/location-config";
import { CrewRadio } from "@/features/communication/components/crew-radio";
import {
  ArrowLeft,
  CheckCircle2,
  Gauge,
  Navigation,
  Radio,
  RotateCw,
  ShieldAlert,
  Square,
  Users,
} from "lucide-react";

export interface ConvoyMapViewProps {
  roomCode: string;
}

export function ConvoyMapView({ roomCode }: ConvoyMapViewProps) {
  const code = roomCode.toUpperCase();
  const router = useRouter();
  const { profile, hydrate, isHydrated } = useGuestStore();
  const activeProfile =
    profile || (typeof window !== "undefined" ? guestStorage.getProfile() : null);

  const {
    room,
    members,
    isLoading,
    error,
    isRemoved,
    currentMember,
    isCloudBackend,
    realtimeStatus,
    reconnectRealtime,
    refresh,
  } = useRoom(code);

  const {
    permissionState,
    locationRealtimeStatus,
    locations,
    locationsByMemberId,
    myLocation,
    lastError,
    nowMs,
    startSharing,
    stopSharing,
    refreshLocations,
    reconnectLocationRealtime,
  } = useConvoyLocation({
    roomId: room?.id || null,
    roomStatus: room?.status,
    members,
    currentMember,
    isRemoved,
    onRoomAccessRevokedOrClosed: () => {
      void refresh();
    },
  });

  const [selectedMemberId, setSelectedMemberId] = React.useState<string | null>(null);
  const [focusRequest, setFocusRequest] = React.useState<{
    memberId: string;
    nonce: number;
  } | null>(null);
  const [showConsentModal, setShowConsentModal] = React.useState<boolean>(false);
  const [showRadioDrawer, setShowRadioDrawer] = React.useState<boolean>(false);

  React.useEffect(() => {
    hydrate();
  }, [hydrate]);

  // Preload MapLibre worker/shaders and preconnect tile host immediately while room data fetches
  React.useEffect(() => {
    if (typeof window === "undefined") return;

    void import("maplibre-gl")
      .then((mod) => {
        if (typeof mod.setWorkerUrl === "function") {
          mod.setWorkerUrl("/maplibre-gl-worker.mjs");
        }
        if (typeof mod.prewarm === "function") {
          mod.prewarm();
        }
      })
      .catch(() => {
        // Ignore preload error; ConvoyMap handles initialization safely
      });

    const { style: styleUrl, hasExternalTiles } = resolveMapStyle();
    if (hasExternalTiles && typeof styleUrl === "string") {
      try {
        const origin = new URL(styleUrl).origin;
        if (!document.head.querySelector(`link[data-vayro-preconnect="${origin}"]`)) {
          const link = document.createElement("link");
          link.rel = "preconnect";
          link.href = origin;
          link.crossOrigin = "anonymous";
          link.dataset.vayroPreconnect = origin;
          document.head.appendChild(link);
        }
      } catch {
        // Ignore invalid URL
      }
    }
  }, []);

  React.useEffect(() => {
    if (isHydrated && !activeProfile) {
      router.replace("/onboarding?intent=join");
    }
  }, [isHydrated, activeProfile, router]);

  // Purge cached room viewport coordinates upon removal or room closure
  React.useEffect(() => {
    if (isRemoved || room?.status === "closed") {
      clearCachedRoomViewport(code);
    }
  }, [isRemoved, room?.status, code]);

  // Clear selected member automatically if they leave, are removed, or stop sharing
  const activeSelectedMember = React.useMemo(() => {
    if (!selectedMemberId) return null;
    const member = members.find((m) => m.id === selectedMemberId);
    if (!member) return null;
    const loc = locationsByMemberId[member.id];
    if (!loc || !loc.isSharing) return null;
    return member;
  }, [members, locationsByMemberId, selectedMemberId]);

  const isCurrentlySharing =
    permissionState === "SHARING" ||
    permissionState === "REQUESTING_PERMISSION" ||
    permissionState === "PAUSED" ||
    permissionState === "NETWORK_UNAVAILABLE";

  const handleToggleShareClick = () => {
    if (isCurrentlySharing) {
      void stopSharing();
      return;
    }
    setShowConsentModal(true);
  };

  const handleConfirmStartSharing = () => {
    startSharing();
    setShowConsentModal(false);
  };

  // Loading guard with animated automotive radar loader
  if (!isHydrated || !activeProfile || isLoading) {
    return (
      <div className="min-h-[100dvh] bg-background flex items-center justify-center p-4">
        <div className="flex flex-col items-center">
          <div className="relative flex h-24 w-24 items-center justify-center">
            <div className="absolute inset-0 rounded-full border border-primary/25 animate-ping" />
            <div className="absolute inset-3 rounded-full border border-primary/40" />
            <div className="h-12 w-12 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
            <div className="absolute h-2.5 w-2.5 rounded-full bg-primary shadow-[0_0_12px_rgba(54,201,149,0.9)]" />
          </div>
          <p className="mt-4 text-[11px] font-mono font-bold tracking-[0.2em] text-primary uppercase">
            Loading Convoy Map...
          </p>
          <p className="mt-1 text-[10px] font-mono text-muted-foreground tracking-wider">
            SYNCING ROOM TELEMETRY
          </p>
        </div>
      </div>
    );
  }

  // Removed member guard
  if (isRemoved) {
    return (
      <div className="min-h-[100dvh] bg-background text-foreground flex flex-col justify-between">
        <header className="border-b border-border/80 bg-surface/80 backdrop-blur-md sticky top-0 z-30">
          <SectionContainer className="py-3 flex items-center justify-between">
            <VayroLogo variant="compact" size="sm" />
            <Link href="/">
              <Button variant="ghost" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                Home
              </Button>
            </Link>
          </SectionContainer>
        </header>
        <main className="flex-1 flex flex-col items-center justify-center p-4">
          <SectionContainer className="max-w-md w-full space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10 border border-destructive/30 text-destructive">
              <ShieldAlert className="h-7 w-7 stroke-[2.5]" />
            </div>
            <h1 className="text-2xl font-black text-foreground">Access Revoked</h1>
            <p className="text-xs text-muted-foreground">
              You were removed from convoy room &quot;{code}&quot;. Location sharing has been stopped and map access revoked.
            </p>
            <div className="pt-2 flex flex-col sm:flex-row gap-3">
              <Link href="/join-room" className="flex-1">
                <Button size="lg" className="w-full min-h-[48px]">
                  Join Another Convoy
                </Button>
              </Link>
              <Link href="/" className="flex-1">
                <Button size="lg" variant="outline" className="w-full min-h-[48px]">
                  Return Home
                </Button>
              </Link>
            </div>
          </SectionContainer>
        </main>
      </div>
    );
  }

  // Missing room or non-member guard
  if (error || !room || !currentMember) {
    return (
      <div className="min-h-[100dvh] bg-background text-foreground flex flex-col justify-between">
        <header className="border-b border-border/80 bg-surface/80 backdrop-blur-md sticky top-0 z-30">
          <SectionContainer className="py-3 flex items-center justify-between">
            <VayroLogo variant="compact" size="sm" />
            <Link href={`/room/${code}`}>
              <Button variant="ghost" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                Lobby
              </Button>
            </Link>
          </SectionContainer>
        </header>
        <main className="flex-1 flex flex-col items-center justify-center p-4">
          <SectionContainer className="max-w-md w-full space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10 border border-destructive/30 text-destructive">
              <ShieldAlert className="h-7 w-7 stroke-[2.5]" />
            </div>
            <h1 className="text-2xl font-black text-foreground">Map Unavailable</h1>
            <p className="text-xs text-muted-foreground">
              {error || "Active membership in this convoy is required to access the live convoy map."}
            </p>
            <div className="pt-2 flex flex-col sm:flex-row gap-3">
              <Link href={`/room/${code}`} className="flex-1">
                <Button size="lg" className="w-full min-h-[48px]">
                  Go to Convoy Lobby
                </Button>
              </Link>
            </div>
          </SectionContainer>
        </main>
      </div>
    );
  }

  // Closed room state
  if (room.status === "closed") {
    return (
      <div className="min-h-[100dvh] bg-background text-foreground flex flex-col justify-between">
        <header className="border-b border-border/80 bg-surface/80 backdrop-blur-md sticky top-0 z-30">
          <SectionContainer className="py-3 flex items-center justify-between">
            <VayroLogo variant="compact" size="sm" />
            <Link href="/">
              <Button variant="ghost" size="sm" leftIcon={<ArrowLeft className="h-4 w-4" />}>
                Home
              </Button>
            </Link>
          </SectionContainer>
        </header>
        <main className="flex-1 flex flex-col items-center justify-center p-4">
          <SectionContainer className="max-w-md w-full space-y-4 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 border border-primary/30 text-primary">
              <CheckCircle2 className="h-7 w-7 stroke-[2.5]" />
            </div>
            <h1 className="text-2xl font-black text-foreground">Convoy Concluded</h1>
            <p className="text-xs text-muted-foreground">
              This convoy has been closed. Live location sharing and map coordinates have been cleared.
            </p>
            <Link href="/">
              <Button size="lg" className="w-full min-h-[48px]">
                Return to Base
              </Button>
            </Link>
          </SectionContainer>
        </main>
      </div>
    );
  }

  const combinedRealtimeStatus =
    locationRealtimeStatus === "CONNECTED" && realtimeStatus === "CONNECTED"
      ? "CONNECTED"
      : locationRealtimeStatus === "ERROR" || realtimeStatus === "ERROR"
      ? "ERROR"
      : locationRealtimeStatus === "RECONNECTING" || realtimeStatus === "RECONNECTING"
      ? "RECONNECTING"
      : realtimeStatus;

  return (
    <div className="relative h-[100dvh] w-full bg-background text-foreground overflow-hidden">
      {/* Full-Bleed Convoy Map Canvas */}
      <main className="absolute inset-0">
        <ConvoyMap
          roomCode={room.code}
          members={members}
          locationsByMemberId={locationsByMemberId}
          currentMemberId={currentMember.id}
          myLocation={myLocation}
          selectedMemberId={activeSelectedMember?.id ?? null}
          focusRequest={focusRequest}
          nowMs={nowMs}
          onSelectMember={setSelectedMemberId}
        />
      </main>

      {/* Google-Maps-Style Floating Top HUD */}
      <header className="absolute top-0 inset-x-0 z-30 pointer-events-none pt-[max(0.75rem,env(safe-area-inset-top))] px-3 sm:px-4">
        <div className="flex items-center justify-between gap-2 max-w-7xl mx-auto">
          {/* Floating Left Convoy Pill */}
          <div className="pointer-events-auto min-w-0 max-w-[60vw] sm:max-w-sm rounded-2xl border border-border/90 bg-surface/90 backdrop-blur-xl shadow-lg px-2 py-1 flex items-center gap-1.5">
            <Link
              href={`/room/${room.code}`}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-surface-elevated transition-colors shrink-0"
              aria-label="Back to convoy lobby"
              title="Back to Convoy Lobby"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div className="min-w-0 pr-2">
              <div className="flex items-center gap-1.5">
                <VayroLogo variant="compact" size="sm" />
                <h1 className="font-bold text-sm text-foreground truncate">
                  {room.name}
                </h1>
              </div>
              <p className="text-[10px] font-mono text-primary truncate">
                {room.code} • {members.length} IN CONVOY
              </p>
            </div>
          </div>

          {/* Floating Right GPS & Sync Status Pills */}
          <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
            <LocationStatusIndicator state={permissionState} />
            <RealtimeStatusPill
              status={combinedRealtimeStatus}
              isCloudBackend={isCloudBackend}
              onRetry={() => {
                reconnectRealtime();
                reconnectLocationRealtime();
              }}
            />
          </div>
        </div>
      </header>

      {/* Floating GPS / Permission Alert Banner */}
      {(permissionState === "PERMISSION_DENIED" ||
        permissionState === "GPS_UNAVAILABLE" ||
        permissionState === "ERROR") &&
        lastError &&
        !showConsentModal && (
          <div className="absolute top-[max(5rem,calc(env(safe-area-inset-top)+4.25rem))] left-3 right-3 sm:right-auto sm:max-w-md z-20 flex justify-center sm:justify-start pointer-events-none">
            <Card className="pointer-events-auto w-full p-3 border-destructive/40 bg-surface-elevated/95 backdrop-blur-xl shadow-xl flex items-center justify-between gap-3">
              <p className="text-xs text-destructive leading-snug">{lastError}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="shrink-0 min-h-[44px]"
                onClick={() => setShowConsentModal(true)}
              >
                Fix GPS
              </Button>
            </Card>
          </div>
        )}

      {/* Google-Maps-Style Floating Driver Bottom Sheet */}
      <section className="absolute bottom-0 inset-x-0 z-30 pointer-events-none pb-[max(0.75rem,env(safe-area-inset-bottom))] px-2.5 sm:px-4">
        <div className="pointer-events-auto max-w-xl mx-auto rounded-3xl border border-border/90 bg-surface/95 backdrop-blur-xl shadow-[0_12px_40px_rgba(0,0,0,0.65)] p-3 space-y-2.5">
          {/* Selected Member Telemetry Card */}
          {activeSelectedMember && (
            <MemberLocationCard
              member={activeSelectedMember}
              location={locationsByMemberId[activeSelectedMember.id]}
              myLocation={myLocation}
              isCurrentUser={activeSelectedMember.id === currentMember.id}
              nowMs={nowMs}
              onClose={() => setSelectedMemberId(null)}
            />
          )}

          {/* Horizontal Quick Member Selector Pills (tap sharing driver to pan & inspect) */}
          {members.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
              {members.map((m) => {
                const loc = locationsByMemberId[m.id];
                const isSharingMember = Boolean(loc?.isSharing);
                const isSelf = m.id === currentMember.id;
                const isSelected = m.id === activeSelectedMember?.id;
                const dist =
                  !isSelf &&
                  myLocation &&
                  isSharingMember &&
                  typeof loc.latitude === "number" &&
                  typeof loc.longitude === "number"
                    ? formatDistance(
                        calculateHaversineDistanceMeters(myLocation, {
                          latitude: loc.latitude,
                          longitude: loc.longitude,
                        })
                      )
                    : null;

                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!isSharingMember}
                    onClick={() => {
                      if (!isSharingMember) return;
                      const nextId = activeSelectedMember?.id === m.id ? null : m.id;
                      setSelectedMemberId(nextId);
                      if (nextId) {
                        setFocusRequest({ memberId: m.id, nonce: Date.now() });
                      }
                    }}
                    className={`min-h-[44px] shrink-0 inline-flex items-center gap-2 px-3 rounded-2xl border text-xs font-mono transition-colors ${
                      !isSharingMember
                        ? "border-border/60 bg-surface-elevated/45 text-muted-foreground/70 cursor-not-allowed"
                        : isSelected
                        ? "border-primary bg-primary/15 text-foreground"
                        : "border-border bg-surface-elevated/80 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: isSharingMember
                          ? isSelf
                            ? "#3B82F6"
                            : m.avatarColor || "#36C995"
                          : "#475569",
                      }}
                    />
                    <span className="font-bold text-foreground truncate max-w-[96px]">
                      {isSelf ? "YOU" : m.displayName}
                    </span>
                    {isSharingMember && dist && (
                      <span className="text-[10px] text-primary tabular-nums">{dist}</span>
                    )}
                    {!isSharingMember && (
                      <span className="text-[10px] text-muted-foreground/70">OFF</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Primary Driver Action Bar */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <div className="h-11 px-2.5 rounded-2xl border border-border bg-surface-elevated flex items-center gap-1.5 text-xs font-mono">
                <Users className="h-4 w-4 text-primary shrink-0" />
                <span className="font-bold text-foreground tabular-nums">
                  {locations.length}/{members.length}
                </span>
              </div>

              {isCurrentlySharing && (
                <div
                  className="h-11 px-2.5 rounded-2xl border border-border bg-surface-elevated flex items-center gap-1.5 text-xs font-mono"
                  title="Current GPS speed"
                >
                  <Gauge className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span className="font-bold text-foreground tabular-nums whitespace-nowrap">
                    {formatSpeed(myLocation?.speed)}
                  </span>
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-11 w-11 rounded-2xl shrink-0"
                onClick={() => {
                  void refresh();
                  void refreshLocations();
                }}
                title="Refresh convoy locations"
                aria-label="Refresh convoy locations"
              >
                <RotateCw className="h-4 w-4" />
              </Button>

              <Button
                type="button"
                variant={showRadioDrawer ? "default" : "outline"}
                size="icon"
                className="h-11 w-11 rounded-2xl shrink-0"
                onClick={() => setShowRadioDrawer((v) => !v)}
                title="Toggle Crew Radio Push-to-Talk"
                aria-label="Toggle Crew Radio"
              >
                <Radio className="h-4 w-4" />
              </Button>
            </div>

            <Button
              type="button"
              size="lg"
              variant={isCurrentlySharing ? "destructive" : "default"}
              className="flex-1 min-h-[48px] rounded-2xl font-bold shadow-glow"
              onClick={handleToggleShareClick}
              leftIcon={
                isCurrentlySharing ? (
                  <Square className="h-4 w-4 fill-current" />
                ) : (
                  <Navigation className="h-4 w-4" />
                )
              }
            >
              {isCurrentlySharing ? "Stop" : "Share Live"}
            </Button>
          </div>
        </div>
      </section>

      {/* Crew Radio Overlay Drawer */}
      {showRadioDrawer && (
        <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-2.5 sm:p-4 bg-background/70 backdrop-blur-sm">
          <Card className="w-full max-w-md max-h-[88dvh] overflow-y-auto p-4 border-border bg-surface/95 backdrop-blur-xl rounded-3xl shadow-2xl">
            <CrewRadio
              roomId={room.id}
              roomCode={room.code}
              roomName={room.name}
              roomStatus={room.status}
              members={members}
              currentMember={currentMember}
              isRemoved={isRemoved}
              compact
              onAccessRevokedOrClosed={() => {
                setShowRadioDrawer(false);
                void refresh();
              }}
              onClose={() => setShowRadioDrawer(false)}
            />
          </Card>
        </div>
      )}

      {/* Explicit Consent Modal */}
      {showConsentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <LocationPermissionCard
            state={permissionState}
            errorMessage={lastError}
            onStartSharing={handleConfirmStartSharing}
            onDismiss={() => setShowConsentModal(false)}
          />
        </div>
      )}
    </div>
  );
}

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
import { calculateHaversineDistanceMeters, formatDistance } from "../utils/geo";
import {
  ArrowLeft,
  CheckCircle2,
  Navigation,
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
  });

  const [selectedMemberId, setSelectedMemberId] = React.useState<string | null>(null);
  const [showConsentModal, setShowConsentModal] = React.useState<boolean>(false);

  React.useEffect(() => {
    hydrate();
  }, [hydrate]);

  React.useEffect(() => {
    if (isHydrated && !activeProfile) {
      router.replace("/onboarding?intent=join");
    }
  }, [isHydrated, activeProfile, router]);

  // Clear selected member if they leave or stop sharing
  const activeSelectedMember = React.useMemo(() => {
    if (!selectedMemberId) return null;
    return members.find((m) => m.id === selectedMemberId) || null;
  }, [members, selectedMemberId]);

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

  // Loading guard
  if (!isHydrated || !activeProfile || isLoading) {
    return (
      <div className="min-h-[100dvh] bg-background flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <div className="h-7 w-7 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-mono uppercase tracking-widest">
            Loading Convoy Map...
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
    <div className="h-[100dvh] w-full bg-background text-foreground flex flex-col overflow-hidden">
      {/* Compact Automotive Map Header */}
      <header className="border-b border-border/80 bg-surface/95 backdrop-blur-md shrink-0 z-30">
        <div className="px-3 sm:px-4 py-2 flex items-center justify-between gap-2 max-w-7xl mx-auto">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href={`/room/${room.code}`}
              className="min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-surface-elevated transition-colors shrink-0"
              aria-label="Back to convoy lobby"
              title="Back to Convoy Lobby"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div className="min-w-0">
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

          <div className="flex items-center gap-1.5 shrink-0">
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

      {/* Main Spatial Map Viewport */}
      <main className="flex-1 relative min-h-0">
        <ConvoyMap
          members={members}
          locationsByMemberId={locationsByMemberId}
          currentMemberId={currentMember.id}
          myLocation={myLocation}
          selectedMemberId={selectedMemberId}
          nowMs={nowMs}
          onSelectMember={setSelectedMemberId}
        />

        {/* Inline Consent / Error Banner Overlay if Permission Denied or GPS Sensor Error */}
        {(permissionState === "PERMISSION_DENIED" ||
          permissionState === "GPS_UNAVAILABLE" ||
          permissionState === "ERROR") &&
          lastError &&
          !showConsentModal && (
            <div className="absolute bottom-3 left-3 right-3 z-20 flex justify-center pointer-events-none">
              <Card className="pointer-events-auto max-w-md w-full p-3 border-destructive/40 bg-surface-elevated/95 backdrop-blur-md flex items-center justify-between gap-3">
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
      </main>

      {/* Bottom Mobile-First Telemetry & Control Panel */}
      <section className="border-t border-border bg-surface/95 backdrop-blur-md shrink-0 z-30 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="px-3 sm:px-4 pt-3 space-y-2.5 max-w-4xl mx-auto">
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

          {/* Horizontal Quick Member Selector Pills */}
          {members.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              {members.map((m) => {
                const loc = locationsByMemberId[m.id];
                const isSharingMember = Boolean(loc?.isSharing);
                const isSelf = m.id === currentMember.id;
                const isSelected = m.id === selectedMemberId;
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
                    onClick={() =>
                      setSelectedMemberId((prev) => (prev === m.id ? null : m.id))
                    }
                    className={`min-h-[44px] shrink-0 inline-flex items-center gap-2 px-3 rounded-xl border text-xs font-mono transition-colors ${
                      isSelected
                        ? "border-primary bg-primary/15 text-foreground"
                        : "border-border bg-surface-elevated/80 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{
                        backgroundColor: isSharingMember
                          ? m.avatarColor || "#36C995"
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

          {/* Primary Location Action Bar */}
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <div className="h-11 px-3 rounded-xl border border-border bg-surface-elevated flex items-center gap-2 text-xs font-mono">
                <Users className="h-4 w-4 text-primary shrink-0" />
                <span className="font-bold text-foreground tabular-nums">
                  {locations.length}/{members.length}
                </span>
                <span className="text-muted-foreground hidden sm:inline">SHARING</span>
              </div>

              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-11 w-11 rounded-xl shrink-0"
                onClick={() => {
                  void refresh();
                  void refreshLocations();
                }}
                title="Refresh convoy locations"
                aria-label="Refresh convoy locations"
              >
                <RotateCw className="h-4 w-4" />
              </Button>
            </div>

            <Button
              type="button"
              size="lg"
              variant={isCurrentlySharing ? "destructive" : "default"}
              className="flex-1 min-h-[48px] font-bold shadow-glow"
              onClick={handleToggleShareClick}
              leftIcon={
                isCurrentlySharing ? (
                  <Square className="h-4 w-4 fill-current" />
                ) : (
                  <Navigation className="h-4 w-4" />
                )
              }
            >
              {isCurrentlySharing ? "Stop Sharing" : "Start Location Sharing"}
            </Button>
          </div>
        </div>
      </section>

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

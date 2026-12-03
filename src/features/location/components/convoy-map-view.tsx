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
import {
  useLivekitRoom,
  usePushToTalk,
  PushToTalkButton,
} from "@/features/communication";
import {
  ArrowLeft,
  CheckCircle2,
  Gauge,
  Mic,
  Navigation,
  Radio,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Users,
  VolumeX,
  X,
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

  const {
    roomRef: radioRoomRef,
    connectionStatus: radioConnectionStatus,
    floorState: radioFloorState,
    canPlaybackAudio: canPlaybackRadioAudio,
    connect: retryRadioConnect,
    enableAudioPlayback: enableRadioAudioPlayback,
    refreshFloor: refreshRadioFloor,
  } = useLivekitRoom({
    roomId: room?.id || null,
    roomCode: room?.code || code,
    roomStatus: room?.status,
    members,
    currentMember,
    isRemoved,
    autoConnect: true,
    onAccessRevokedOrClosed: () => {
      void refresh();
    },
  });

  const {
    pttState,
    showMicConsent,
    lastError: pttError,
    startTalking,
    stopTalking,
    requestMicPermission,
    dismissMicConsent,
    clearError: clearPttError,
  } = usePushToTalk({
    roomId: room?.id || null,
    roomStatus: room?.status,
    isRemoved,
    roomRef: radioRoomRef,
    connectionStatus: radioConnectionStatus,
    floorState: radioFloorState,
    localMemberId: currentMember?.id || null,
    localCallsign: currentMember?.displayName || null,
    onRefreshFloor: refreshRadioFloor,
    onAccessRevokedOrClosed: () => {
      void refresh();
    },
  });

  const [selectedMemberId, setSelectedMemberId] = React.useState<string | null>(null);
  const [focusRequest, setFocusRequest] = React.useState<{
    memberId: string;
    nonce: number;
  } | null>(null);
  const [showConsentModal, setShowConsentModal] = React.useState<boolean>(false);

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
          speakingMemberId={
            radioFloorState?.isTransmitting ? radioFloorState.speakerMemberId : null
          }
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

      {/* Floating Walkie-Talkie Live Voice Toast When Someone Is Speaking */}
      {radioFloorState?.isTransmitting && radioFloorState.speakerCallsign && (
        <div className="absolute top-[max(4.75rem,calc(env(safe-area-inset-top)+4rem))] left-1/2 -translate-x-1/2 z-20 pointer-events-none px-3">
          <div
            className={`px-3.5 py-1.5 rounded-full border backdrop-blur-xl shadow-lg inline-flex items-center gap-2 text-xs font-mono font-bold ${
              radioFloorState.speakerMemberId === currentMember.id
                ? "border-primary/70 bg-primary/20 text-primary"
                : "border-warning/70 bg-warning/20 text-warning"
            }`}
          >
            <Radio className="h-3.5 w-3.5 animate-pulse shrink-0" />
            <span className="truncate max-w-[200px]">
              {radioFloorState.speakerMemberId === currentMember.id
                ? "YOU ARE ON AIR"
                : `${radioFloorState.speakerCallsign} SPEAKING`}
            </span>
          </div>
        </div>
      )}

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

          {/* Slim Telemetry & Live Walkie-Talkie Status Strip */}
          <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border border-border bg-surface-elevated text-foreground font-bold tabular-nums">
                <Users className="h-3.5 w-3.5 text-primary shrink-0" />
                {locations.length}/{members.length}
              </span>

              {isCurrentlySharing && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border border-border bg-surface-elevated text-foreground font-bold tabular-nums whitespace-nowrap"
                  title="Current GPS speed"
                >
                  <Gauge className="h-3.5 w-3.5 text-primary shrink-0" />
                  {formatSpeed(myLocation?.speed)}
                </span>
              )}

              <Button
                type="button"
                variant="ghost"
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

            <div className="flex items-center gap-1.5 min-w-0">
              {radioConnectionStatus === "CONNECTED" && !canPlaybackRadioAudio && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void enableRadioAudioPlayback()}
                  className="min-h-[44px] border-warning/60 bg-warning/15 text-warning text-[11px] font-mono font-bold px-2.5"
                  leftIcon={<VolumeX className="h-3.5 w-3.5" />}
                >
                  Enable Audio
                </Button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (
                    radioConnectionStatus === "ERROR" ||
                    radioConnectionStatus === "DISCONNECTED"
                  ) {
                    void retryRadioConnect();
                  }
                }}
                className={`min-h-[44px] inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-[11px] font-mono font-bold truncate max-w-[165px] transition-colors ${
                  radioFloorState?.isTransmitting
                    ? radioFloorState.speakerMemberId === currentMember.id
                      ? "border-primary/60 bg-primary/15 text-primary"
                      : "border-warning/60 bg-warning/15 text-warning"
                    : radioConnectionStatus === "CONNECTED"
                    ? "border-primary/30 bg-primary/10 text-primary cursor-default"
                    : radioConnectionStatus === "ERROR" ||
                      radioConnectionStatus === "DISCONNECTED"
                    ? "border-destructive/50 bg-destructive/10 text-destructive hover:bg-destructive/20"
                    : "border-border bg-surface-elevated text-muted-foreground cursor-default"
                }`}
                title={
                  radioConnectionStatus === "ERROR" ||
                  radioConnectionStatus === "DISCONNECTED"
                    ? "Tap to retry Walkie-Talkie connection"
                    : "Group Walkie-Talkie status"
                }
              >
                <Radio
                  className={`h-3.5 w-3.5 shrink-0 ${
                    radioFloorState?.isTransmitting ? "animate-pulse" : ""
                  }`}
                />
                <span className="truncate">
                  {radioFloorState?.isTransmitting
                    ? radioFloorState.speakerMemberId === currentMember.id
                      ? "TX LIVE"
                      : `${radioFloorState.speakerCallsign} talking`
                    : radioConnectionStatus === "CONNECTED"
                    ? "CH 01 LIVE"
                    : radioConnectionStatus === "NOT_CONFIGURED"
                    ? "RADIO UNSET"
                    : radioConnectionStatus === "ERROR" ||
                      radioConnectionStatus === "DISCONNECTED"
                    ? "RETRY RADIO"
                    : "TUNING..."}
                </span>
              </button>
            </div>
          </div>

          {pttError && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border border-destructive/40 bg-destructive/10 text-[11px] text-destructive">
              <span className="truncate">{pttError}</span>
              <button
                type="button"
                onClick={clearPttError}
                className="min-h-[36px] px-1.5 font-mono font-bold uppercase text-[10px] shrink-0"
              >
                OK
              </button>
            </div>
          )}

          {/* Horizontal Quick Member Selector Pills (tap sharing driver to pan & inspect) */}
          {members.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
              {members.map((m) => {
                const loc = locationsByMemberId[m.id];
                const isSharingMember = Boolean(loc?.isSharing);
                const isSelf = m.id === currentMember.id;
                const isSelected = m.id === activeSelectedMember?.id;
                const isSpeaking = Boolean(
                  radioFloorState?.isTransmitting && radioFloorState.speakerMemberId === m.id
                );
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
                      isSpeaking
                        ? "border-warning bg-warning/15 text-foreground"
                        : !isSharingMember
                        ? "border-border/60 bg-surface-elevated/45 text-muted-foreground/70 cursor-not-allowed"
                        : isSelected
                        ? "border-primary bg-primary/15 text-foreground"
                        : "border-border bg-surface-elevated/80 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        isSpeaking ? "animate-ping" : ""
                      }`}
                      style={{
                        backgroundColor: isSpeaking
                          ? "#F0B65B"
                          : isSharingMember
                          ? isSelf
                            ? "#3B82F6"
                            : m.avatarColor || "#36C995"
                          : "#475569",
                      }}
                    />
                    <span className="font-bold text-foreground truncate max-w-[96px]">
                      {isSelf ? "YOU" : m.displayName}
                    </span>
                    {isSpeaking && (
                      <Mic className="h-3 w-3 text-warning shrink-0" />
                    )}
                    {isSharingMember && dist && !isSpeaking && (
                      <span className="text-[10px] text-primary tabular-nums">{dist}</span>
                    )}
                    {!isSharingMember && !isSpeaking && (
                      <span className="text-[10px] text-muted-foreground/70">OFF</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Thumb-Friendly Action Bar: Share GPS + Direct Walkie-Talkie Hold PTT */}
          <div className="flex items-center gap-2">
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
              {isCurrentlySharing ? "Stop GPS" : "Share GPS"}
            </Button>

            <PushToTalkButton
              variant="pill"
              state={pttState}
              connectionStatus={radioConnectionStatus}
              activeSpeakerName={radioFloorState?.speakerCallsign}
              onPressStart={startTalking}
              onPressEnd={stopTalking}
              className="flex-1"
            />
          </div>
        </div>
      </section>

      {/* Explicit Microphone Consent Modal */}
      {showMicConsent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm">
          <Card className="max-w-md w-full p-5 sm:p-6 border-primary/40 bg-surface-elevated space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-full bg-primary/15 border border-primary/40 flex items-center justify-center text-primary shrink-0">
                  <Mic className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-foreground">
                    Enable Walkie-Talkie Mic
                  </h3>
                  <p className="text-[11px] font-mono text-primary">
                    HALF-DUPLEX GROUP VOICE
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={dismissMicConsent}
                className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground"
                aria-label="Close microphone consent"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs text-muted-foreground leading-relaxed">
              <div className="flex items-start gap-2">
                <ShieldCheck className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <p>
                  Microphone audio is live-only while holding PTT and is never recorded.
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="w-full sm:flex-1 min-h-[48px]"
                onClick={dismissMicConsent}
              >
                Not Now
              </Button>
              <Button
                type="button"
                size="lg"
                className="w-full sm:flex-1 min-h-[48px] font-bold shadow-glow"
                onClick={() => void requestMicPermission()}
                leftIcon={<Mic className="h-4 w-4" />}
              >
                Allow Microphone
              </Button>
            </div>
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

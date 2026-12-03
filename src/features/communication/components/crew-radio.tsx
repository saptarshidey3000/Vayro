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
import { RoomMember, RoomStatus } from "@/features/rooms/types";
import { useLivekitRoom } from "../hooks/use-livekit-room";
import { usePushToTalk } from "../hooks/use-push-to-talk";
import { ActiveSpeaker } from "./active-speaker";
import { PushToTalkButton } from "./push-to-talk-button";
import { RadioParticipantList } from "./radio-participant-list";
import { RadioStatus } from "./radio-status";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Map as MapIcon,
  Mic,
  PhoneOff,
  Power,
  Radio,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";

export interface CrewRadioProps {
  roomId: string;
  roomCode: string;
  roomName: string;
  roomStatus: RoomStatus;
  members: RoomMember[];
  currentMember: RoomMember;
  isRemoved?: boolean;
  compact?: boolean;
  autoConnect?: boolean;
  onAccessRevokedOrClosed?: () => void;
  onClose?: () => void;
}

export function CrewRadio({
  roomId,
  roomCode,
  roomName,
  roomStatus,
  members,
  currentMember,
  isRemoved = false,
  compact = false,
  autoConnect = false,
  onAccessRevokedOrClosed,
  onClose,
}: CrewRadioProps) {
  const {
    roomRef,
    connectionStatus,
    floorState,
    connectedIdentities,
    livekitSpeakingIdentities,
    canPlaybackAudio,
    lastError: radioError,
    connect,
    disconnect,
    enableAudioPlayback,
    refreshFloor,
  } = useLivekitRoom({
    roomId,
    roomCode,
    roomStatus,
    members,
    currentMember,
    isRemoved,
    autoConnect,
    onAccessRevokedOrClosed,
  });

  const {
    pttState,
    micPermission,
    showMicConsent,
    lastError: pttError,
    startTalking,
    stopTalking,
    requestMicPermission,
    dismissMicConsent,
    clearError,
  } = usePushToTalk({
    roomId,
    roomStatus,
    isRemoved,
    roomRef,
    connectionStatus,
    floorState,
    localMemberId: currentMember.id,
    localCallsign: currentMember.displayName,
    onRefreshFloor: refreshFloor,
    onAccessRevokedOrClosed,
  });

  const isConnected = connectionStatus === "CONNECTED";
  const isBusyConnecting =
    connectionStatus === "CONNECTING" || connectionStatus === "RECONNECTING";
  const combinedError = pttError || radioError;

  return (
    <div className="space-y-4">
      {/* Radio Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Radio className="h-4 w-4 text-primary shrink-0" />
            <h2 className="font-bold text-sm sm:text-base text-foreground truncate">
              {roomName} • Crew Radio
            </h2>
          </div>
          <p className="text-[11px] font-mono text-muted-foreground mt-0.5">
            {roomCode} • CH 01 CONVOY VOICE
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isConnected ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={disconnect}
              className="min-h-[44px] border-destructive/40 text-destructive hover:bg-destructive/10 text-xs font-mono font-bold"
              leftIcon={<PhoneOff className="h-4 w-4" />}
            >
              Disconnect
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              loading={isBusyConnecting}
              disabled={connectionStatus === "NOT_CONFIGURED"}
              onClick={() => void connect()}
              className="min-h-[44px] text-xs font-mono font-bold shadow-glow"
              leftIcon={<Power className="h-4 w-4" />}
            >
              Connect Radio
            </Button>
          )}

          {onClose && (
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={onClose}
              className="h-11 w-11 rounded-xl"
              aria-label="Close Crew Radio"
            >
              <X className="h-5 w-5" />
            </Button>
          )}
        </div>
      </div>

      {/* Connection, Mic & Playback Status Strip */}
      <RadioStatus
        connectionStatus={connectionStatus}
        micPermission={micPermission}
        canPlaybackAudio={canPlaybackAudio}
        onEnableAudioPlayback={() => void enableAudioPlayback()}
      />

      {/* Helpful Configuration-Required Card when LiveKit credentials are unset */}
      {connectionStatus === "NOT_CONFIGURED" && (
        <Card className="p-4 border-warning/40 bg-warning/10 space-y-2">
          <div className="flex items-center gap-2 text-warning font-bold text-xs uppercase tracking-wider">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>LiveKit Server Configuration Required</span>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Crew Radio requires your LiveKit server URL and server-side API credentials in{" "}
            <code className="text-foreground font-mono">.env.local</code>. Audio transmission is disabled until configured.
          </p>
        </Card>
      )}

      {/* Recoverable Error Banner */}
      {combinedError && connectionStatus !== "NOT_CONFIGURED" && (
        <Card className="p-3 border-destructive/40 bg-destructive/10 flex items-center justify-between gap-3">
          <p className="text-xs text-destructive leading-snug">{combinedError}</p>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={clearError}
            className="min-h-[44px] shrink-0 text-xs text-muted-foreground"
          >
            Dismiss
          </Button>
        </Card>
      )}

      {/* Active Speaker HUD */}
      <ActiveSpeaker
        floorState={floorState}
        members={members}
        currentMemberId={currentMember.id}
        isConnected={isConnected}
      />

      {/* Primary Tactile Push-to-Talk Zone */}
      <Card className="p-5 sm:p-6 border-border bg-surface-elevated/90 flex flex-col items-center justify-center gap-4">
        <PushToTalkButton
          state={pttState}
          connectionStatus={connectionStatus}
          activeSpeakerName={floorState?.speakerCallsign}
          onPressStart={startTalking}
          onPressEnd={stopTalking}
          compact={compact}
        />

        <p className="text-[11px] text-center text-muted-foreground max-w-sm leading-relaxed">
          Voice is live-only and never recorded. Only one driver can hold the channel at a time.
        </p>
      </Card>

      {/* Connected Crew Audio List */}
      {!compact && (
        <RadioParticipantList
          roomId={roomId}
          members={members}
          currentMemberId={currentMember.id}
          connectedIdentities={connectedIdentities}
          floorState={floorState}
          livekitSpeakingIdentities={livekitSpeakingIdentities}
        />
      )}

      {/* Explicit Microphone Consent Modal (Displayed on first PTT before getUserMedia) */}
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
                    Enable Crew Radio Microphone
                  </h3>
                  <p className="text-[11px] font-mono text-primary">
                    HALF-DUPLEX PUSH-TO-TALK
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
                  Microphone audio is transmitted strictly while holding the PTT button after server authorization.
                </p>
              </div>
              <div className="flex items-start gap-2">
                <ShieldCheck className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <p>
                  Only active members of convoy <strong className="text-foreground">{roomCode}</strong> can hear audio. Audio is never recorded or stored.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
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
    </div>
  );
}

export interface CrewRadioViewProps {
  roomCode: string;
}

export function CrewRadioView({ roomCode }: CrewRadioViewProps) {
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

  React.useEffect(() => {
    hydrate();
  }, [hydrate]);

  React.useEffect(() => {
    if (isHydrated && !activeProfile) {
      router.replace("/onboarding?intent=join");
    }
  }, [isHydrated, activeProfile, router]);

  if (!isHydrated || !activeProfile || isLoading) {
    return (
      <div className="min-h-[100dvh] bg-background flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <div className="h-8 w-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-mono uppercase tracking-widest">
            Loading Crew Radio...
          </p>
        </div>
      </div>
    );
  }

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
              You were removed from convoy room &quot;{code}&quot;. Crew Radio access has been revoked.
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
            <h1 className="text-2xl font-black text-foreground">Radio Unavailable</h1>
            <p className="text-xs text-muted-foreground">
              {error || "Active membership in this convoy is required to use Crew Radio."}
            </p>
            <Link href={`/room/${code}`}>
              <Button size="lg" className="w-full min-h-[48px]">
                Go to Convoy Lobby
              </Button>
            </Link>
          </SectionContainer>
        </main>
      </div>
    );
  }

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
              This convoy has been closed. Crew Radio channels have been disconnected.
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

  return (
    <div className="min-h-[100dvh] bg-background text-foreground flex flex-col">
      <header className="border-b border-border/80 bg-surface/95 backdrop-blur-md sticky top-0 z-30 pt-[env(safe-area-inset-top)]">
        <SectionContainer className="py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href={`/room/${room.code}`}
              className="min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-surface-elevated transition-colors shrink-0"
              aria-label="Back to convoy lobby"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <VayroLogo variant="compact" size="sm" />
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Link href={`/room/${room.code}/map`}>
              <Button
                variant="outline"
                size="sm"
                className="min-h-[44px] text-xs font-mono"
                leftIcon={<MapIcon className="h-3.5 w-3.5 text-primary" />}
              >
                Map
              </Button>
            </Link>
            <RealtimeStatusPill
              status={realtimeStatus}
              isCloudBackend={isCloudBackend}
              onRetry={reconnectRealtime}
            />
          </div>
        </SectionContainer>
      </header>

      <main className="flex-1 py-4 sm:py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <SectionContainer className="max-w-xl">
          <CrewRadio
            roomId={room.id}
            roomCode={room.code}
            roomName={room.name}
            roomStatus={room.status}
            members={members}
            currentMember={currentMember}
            isRemoved={isRemoved}
            onAccessRevokedOrClosed={() => {
              void refresh();
            }}
          />
        </SectionContainer>
      </main>
    </div>
  );
}

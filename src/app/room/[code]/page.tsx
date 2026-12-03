"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SectionContainer } from "@/components/ui/section-container";
import { VayroLogo, VehicleAvatar } from "@/components/shared";
import { useGuestStore } from "@/stores/guest-store";
import { guestStorage } from "@/lib/storage/guest-storage";
import { useRoom } from "@/features/rooms/hooks/use-room";
import { roomService } from "@/features/rooms/services/room-service";
import { RoomMember, RealtimeStatusPill } from "@/features/rooms";
import { locationService } from "@/features/location";
import {
  ArrowLeft,
  Copy,
  Check,
  Share2,
  Users,
  Compass,
  Settings,
  LogOut,
  ShieldAlert,
  Crown,
  Sparkles,
  Play,
  CheckCircle2,
  Clock,
  RotateCw,
  X,
  Map as MapIcon,
  Radio,
} from "lucide-react";

interface PageProps {
  params: Promise<{ code: string }>;
}

export default function RoomLobbyPage({ params }: PageProps) {
  const resolvedParams = React.use(params);
  const code = resolvedParams.code.toUpperCase();
  const router = useRouter();

  const { profile, hydrate, isHydrated } = useGuestStore();
  const activeProfile = profile || (typeof window !== "undefined" ? guestStorage.getProfile() : null);

  const {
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
    isCloudBackend,
    realtimeStatus,
    reconnectRealtime,
    toggleReadiness,
    refresh,
    updateRoom,
    kickMember,
    assignRole,
    leaveRoom,
  } = useRoom(code);

  const [copiedCode, setCopiedCode] = React.useState(false);
  const [copiedLink, setCopiedLink] = React.useState(false);
  const [isAutoJoining, setIsAutoJoining] = React.useState(false);
  const [showSettingsModal, setShowSettingsModal] = React.useState(false);
  const [showLeaveModal, setShowLeaveModal] = React.useState(false);
  const [showLaunchModal, setShowLaunchModal] = React.useState(false);
  const [selectedMemberForAction, setSelectedMemberForAction] = React.useState<RoomMember | null>(null);

  // Settings form state
  const [editName, setEditName] = React.useState("");
  const [editMaxMembers, setEditMaxMembers] = React.useState(10);
  const [isSavingSettings, setIsSavingSettings] = React.useState(false);

  React.useEffect(() => {
    hydrate();
  }, [hydrate]);

  // If no guest profile exists, redirect to onboarding with target code
  React.useEffect(() => {
    if (isHydrated && !activeProfile) {
      router.replace(`/onboarding?intent=join`);
    }
  }, [isHydrated, activeProfile, router]);

  // Auto-join if user has profile, active room exists, user hasn't been removed, and isn't in member list yet
  const hasAttemptedJoin = React.useRef(false);
  React.useEffect(() => {
    let isCancelled = false;
    if (
      !isLoading &&
      !isRemoved &&
      room &&
      room.status === "active" &&
      activeProfile &&
      !currentMember &&
      !hasAttemptedJoin.current
    ) {
      hasAttemptedJoin.current = true;
      Promise.resolve().then(() => {
        if (isCancelled) return;
        setIsAutoJoining(true);
        roomService
          .joinRoom(code, activeProfile)
          .then(() => refresh())
          .catch((err) => {
            if (!isCancelled && err instanceof Error && err.name === "MemberRemovedError") {
              void refresh();
            }
          })
          .finally(() => {
            if (!isCancelled) setIsAutoJoining(false);
          });
      });
    }
    return () => {
      isCancelled = true;
    };
  }, [isLoading, isRemoved, room, activeProfile, currentMember, code, refresh]);

  const handleCopyCode = () => {
    if (!room) return;
    navigator.clipboard.writeText(room.code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleShareLink = async () => {
    if (!room) return;
    const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/room/${room.code}` : "";
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Join ${room.name} on VAYRO`,
          text: `Join our convoy on VAYRO with code ${room.code}!`,
          url: shareUrl,
        });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    setIsSavingSettings(true);
    try {
      await updateRoom({
        name: editName.trim(),
        maxMembers: editMaxMembers,
      });
      setShowSettingsModal(false);
    } catch {
      // Handled
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleConfirmLeave = async () => {
    if (room && currentMember) {
      await locationService
        .clearMyLocation(room.id, {
          memberId: currentMember.id,
          guestId: currentMember.guestId,
        })
        .catch(() => {});
    }
    await leaveRoom();
    router.push("/");
  };

  const handleCloseConvoy = async () => {
    if (confirm("Are you sure you want to close this convoy session for all members?")) {
      await updateRoom({ status: "closed" });
      setShowSettingsModal(false);
      router.push("/");
    }
  };

  if (!isHydrated || !activeProfile || isLoading || isAutoJoining) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <div className="h-7 w-7 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-mono uppercase tracking-widest">
            {isAutoJoining ? "Joining Convoy Roster..." : "Connecting to Convoy Lobby..."}
          </p>
        </div>
      </div>
    );
  }

  if (isRemoved) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col justify-between">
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
              You were removed from convoy room &quot;{code}&quot; by the host and no longer have access to its roster or updates.
            </p>
            <div className="pt-2 flex flex-col sm:flex-row gap-3">
              <Link href="/join-room" className="flex-1">
                <Button size="lg" className="w-full">
                  Join Another Convoy
                </Button>
              </Link>
              <Link href="/" className="flex-1">
                <Button size="lg" variant="outline" className="w-full">
                  Return Home
                </Button>
              </Link>
            </div>
          </SectionContainer>
        </main>
      </div>
    );
  }

  if (error || !room) {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col justify-between">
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
            <h1 className="text-2xl font-black text-foreground">Convoy Not Found</h1>
            <p className="text-xs text-muted-foreground">
              {error || `We could not locate active convoy room "${code}". It may have expired or been closed.`}
            </p>
            <div className="pt-2 flex flex-col sm:flex-row gap-3">
              <Link href="/join-room" className="flex-1">
                <Button size="lg" className="w-full">
                  Try Another Code
                </Button>
              </Link>
              <Link href="/create-room" className="flex-1">
                <Button size="lg" variant="outline" className="w-full">
                  Create Convoy
                </Button>
              </Link>
            </div>
          </SectionContainer>
        </main>
      </div>
    );
  }

  if (room.status === "closed") {
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col justify-between">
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
              This convoy session has concluded or been closed by the host. All crew members have stood down.
            </p>
            <div className="pt-2 flex flex-col sm:flex-row gap-3">
              <Link href="/" className="flex-1">
                <Button size="lg" className="w-full">
                  Return to Base
                </Button>
              </Link>
              <Link href="/create-room" className="flex-1">
                <Button size="lg" variant="outline" className="w-full">
                  Start New Convoy
                </Button>
              </Link>
            </div>
          </SectionContainer>
        </main>
      </div>
    );
  }

  const readinessPercent = Math.round((readyMembersCount / Math.max(totalMembersCount, 1)) * 100);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-between selection:bg-primary/20 selection:text-primary pb-24 md:pb-8">
      {/* Top Header Bar */}
      <header className="border-b border-border/80 bg-surface/80 backdrop-blur-md sticky top-0 z-30">
        <SectionContainer className="py-2.5 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setShowLeaveModal(true)}
              className="p-1.5 -ml-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-elevated transition-colors"
              title="Leave Convoy"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-bold text-sm sm:text-base text-foreground truncate">{room.name}</h1>
                <Badge variant="outline" className="text-[10px] uppercase font-mono px-1.5 py-0">
                  {room.convoyType}
                </Badge>
              </div>
              <p className="text-[11px] font-mono text-primary flex items-center gap-1.5">
                <span>{room.code}</span>
                <span className="text-muted-foreground">•</span>
                <span className="text-muted-foreground text-[10px]">
                  {members.length}/{room.maxMembers} IN FORMATION
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <RealtimeStatusPill
              status={realtimeStatus}
              isCloudBackend={isCloudBackend}
              onRetry={reconnectRealtime}
            />
            {isHost && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0"
                onClick={() => {
                  if (room) {
                    setEditName(room.name);
                    setEditMaxMembers(room.maxMembers);
                  }
                  setShowSettingsModal(true);
                }}
                title="Convoy Settings"
              >
                <Settings className="h-4 w-4 text-muted-foreground hover:text-foreground" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
              onClick={() => setShowLeaveModal(true)}
              title="Leave Convoy"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </SectionContainer>
      </header>

      {/* Main Lobby Space */}
      <main className="flex-1">
        <SectionContainer className="py-4 md:py-6 space-y-5 max-w-3xl">
          {/* Convoy Telemetry HUD Card */}
          <Card className="p-4 sm:p-5 border-border bg-surface-elevated/70 shadow-card">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border/60">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground">
                    Convoy Readiness Ratio
                  </span>
                  <Badge
                    variant={readinessPercent === 100 ? "default" : "secondary"}
                    className="text-[10px] font-mono"
                  >
                    {readinessPercent}% READY
                  </Badge>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl sm:text-3xl font-black font-mono text-foreground">
                    {readyMembersCount}
                  </span>
                  <span className="text-sm font-mono text-muted-foreground">
                    / {totalMembersCount} DRIVERS READY
                  </span>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="w-full sm:w-48 space-y-1.5">
                <div className="h-2 w-full bg-surface rounded-full overflow-hidden border border-border">
                  <div
                    className="h-full bg-primary transition-all duration-300"
                    style={{ width: `${readinessPercent}%` }}
                  />
                </div>
                <p className="text-[10px] text-right text-muted-foreground font-mono">
                  {readyMembersCount === totalMembersCount
                    ? "ALL VEHICLES PREPARED"
                    : `${totalMembersCount - readyMembersCount} PREPARING...`}
                </p>
              </div>
            </div>

            {/* Route description if present */}
            {room.description && (
              <div className="pt-3 text-xs text-muted-foreground flex items-start gap-2">
                <Compass className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  <strong className="text-foreground">Route Notes:</strong> {room.description}
                </p>
              </div>
            )}
          </Card>

          {/* Invitation Section */}
          <Card variant="subtle" className="p-4 sm:p-5 border-border/80">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-primary" />
                  Convoy Access Code
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-2xl sm:text-3xl font-mono font-black tracking-widest text-primary">
                    {room.code}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Share this code with your crew to join this convoy session.
                </p>
              </div>

              <div className="flex items-center gap-2.5">
                <Button
                  size="default"
                  variant="outline"
                  onClick={handleCopyCode}
                  className="flex-1 sm:flex-none text-xs font-mono"
                  leftIcon={copiedCode ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
                >
                  {copiedCode ? "Copied Code!" : "Copy Code"}
                </Button>

                <Button
                  size="default"
                  variant="outline"
                  onClick={handleShareLink}
                  className="flex-1 sm:flex-none text-xs font-mono"
                  leftIcon={copiedLink ? <Check className="h-3.5 w-3.5 text-primary" /> : <Share2 className="h-3.5 w-3.5" />}
                >
                  {copiedLink ? "Link Copied!" : "Share Link"}
                </Button>
              </div>
            </div>

            {/* Architecture Disclosure Pill */}
            <div className="mt-4 pt-3 border-t border-border/60 text-[11px] text-muted-foreground flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="h-1.5 w-1.5 rounded-full bg-primary" />
                <span>
                  {isCloudBackend
                    ? "Supabase shared convoy session. Any mobile device or guest can join with this code."
                    : "Local development session. Single-device mode. Add Supabase keys to .env.local to enable cross-device sync."}
                </span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[11px] font-mono text-muted-foreground hover:text-foreground self-end sm:self-auto"
                onClick={() => void refresh()}
                leftIcon={<RotateCw className="h-3 w-3" />}
              >
                Sync Roster
              </Button>
            </div>
          </Card>

          {/* Live Convoy Map Entry Card */}
          <Card className="p-4 border-primary/30 bg-surface-elevated/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-11 w-11 rounded-xl bg-primary/15 border border-primary/40 flex items-center justify-center text-primary shrink-0">
                <MapIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-foreground truncate">
                  Live Convoy Map & GPS Sharing
                </h2>
                <p className="text-[11px] text-muted-foreground truncate">
                  View live crew positions, Haversine gaps, and opt in to share GPS.
                </p>
              </div>
            </div>

            <Link href={`/room/${room.code}/map`} className="w-full sm:w-auto shrink-0">
              <Button
                size="lg"
                className="w-full sm:w-auto min-h-[48px] font-bold shadow-glow"
                leftIcon={<MapIcon className="h-4 w-4" />}
              >
                Open Convoy Map
              </Button>
            </Link>
          </Card>

          {/* Crew Radio Push-to-Talk Entry Card */}
          <Card className="p-4 border-info/30 bg-surface-elevated/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-11 w-11 rounded-xl bg-info/15 border border-info/40 flex items-center justify-center text-info shrink-0">
                <Radio className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-foreground truncate">
                  Crew Radio • Push-to-Talk
                </h2>
                <p className="text-[11px] text-muted-foreground truncate">
                  Half-duplex LiveKit voice channel with single-speaker floor lock.
                </p>
              </div>
            </div>

            <Link href={`/room/${room.code}/radio`} className="w-full sm:w-auto shrink-0">
              <Button
                size="lg"
                variant="outline"
                className="w-full sm:w-auto min-h-[48px] font-bold border-info/40 hover:bg-info/10"
                leftIcon={<Radio className="h-4 w-4 text-info" />}
              >
                Open Crew Radio
              </Button>
            </Link>
          </Card>

          {/* Crew Roster */}
          <div className="space-y-3">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Convoy Roster ({members.length} / {room.maxMembers})
                </span>
              </div>
              <span className="text-[11px] font-mono text-muted-foreground">
                FORMATION POSITION
              </span>
            </div>

            <div className="space-y-2">
              {members.map((member, idx) => {
                const isCurrentUser = member.guestId === activeProfile.displayName;
                const isMemberReady = member.readiness === "ready";

                return (
                  <Card
                    key={member.id}
                    className={`p-3.5 border transition-all ${
                      isCurrentUser
                        ? "border-primary/40 bg-surface-elevated/90"
                        : "border-border bg-surface"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      {/* Driver Avatar & Details */}
                      <div className="flex items-center gap-3 min-w-0">
                        <VehicleAvatar
                          type={member.vehicleType === "other" ? "truck" : member.vehicleType}
                          accentColor={member.avatarColor}
                          size="default"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-foreground truncate">
                              {member.displayName}
                            </span>
                            {isCurrentUser && (
                              <span className="text-[10px] font-mono font-bold text-primary px-1.5 py-0.2 rounded bg-primary/20 border border-primary/30">
                                YOU
                              </span>
                            )}
                            {member.isHost && (
                              <span title="Convoy Host">
                                <Crown className="h-3.5 w-3.5 text-warning fill-warning" />
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {member.vehicleLabel
                              ? `${member.vehicleLabel} (${member.vehicleType})`
                              : member.vehicleType.toUpperCase()}
                          </p>
                        </div>
                      </div>

                      {/* Role & Readiness Badges */}
                      <div className="flex items-center gap-2 shrink-0">
                        {/* Role Badge */}
                        <div className="hidden sm:block">
                          {member.role === "lead" && (
                            <Badge variant="default" className="text-[10px] font-mono uppercase bg-primary/20 text-primary border-primary/40">
                              LEAD
                            </Badge>
                          )}
                          {member.role === "tail" && (
                            <Badge variant="warning" className="text-[10px] font-mono uppercase">
                              TAIL
                            </Badge>
                          )}
                          {member.role === "member" && (
                            <Badge variant="secondary" className="text-[10px] font-mono uppercase">
                              CREW #{idx + 1}
                            </Badge>
                          )}
                        </div>

                        {/* Readiness Pill */}
                        <div
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-mono font-semibold border ${
                            isMemberReady
                              ? "bg-primary/20 text-primary border-primary/40"
                              : "bg-surface border-border text-muted-foreground"
                          }`}
                        >
                          {isMemberReady ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                              <span>READY</span>
                            </>
                          ) : (
                            <>
                              <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                              <span>PREPARING</span>
                            </>
                          )}
                        </div>

                        {/* Host management action button */}
                        {isHost && !member.isHost && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                            onClick={() => setSelectedMemberForAction(member)}
                          >
                            Manage
                          </Button>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        </SectionContainer>
      </main>

      {/* Floating Bottom Action Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-20 border-t border-border bg-surface/95 backdrop-blur-md p-3 sm:p-4">
        <SectionContainer className="py-0 max-w-3xl flex items-center gap-3">
          {/* Member Readiness Toggle */}
          <Button
            size="xl"
            variant={isReady ? "default" : "outline"}
            className={`flex-1 shadow-glow ${
              isReady ? "bg-primary hover:bg-primary/90 text-background font-bold" : ""
            }`}
            onClick={toggleReadiness}
            leftIcon={
              isReady ? (
                <Check className="h-5 w-5 stroke-[3]" />
              ) : (
                <Clock className="h-5 w-5" />
              )
            }
          >
            <span>{isReady ? "READY FOR DEPARTURE" : "MARK AS READY"}</span>
          </Button>

          {/* Host Launch Convoy Button */}
          {isHost && (
            <Button
              size="xl"
              className="flex-1 shadow-glow"
              onClick={() => setShowLaunchModal(true)}
              leftIcon={<Play className="h-5 w-5 fill-current" />}
            >
              <span>START CONVOY</span>
            </Button>
          )}
        </SectionContainer>
      </div>

      {/* Host Settings Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="max-w-md w-full p-6 border-border shadow-2xl space-y-5 bg-surface-elevated">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div className="flex items-center gap-2">
                <Settings className="h-5 w-5 text-primary" />
                <h3 className="font-bold text-base text-foreground">Convoy Settings</h3>
              </div>
              <button
                onClick={() => setShowSettingsModal(false)}
                className="text-muted-foreground hover:text-foreground p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="editName">Convoy Name</Label>
                <Input
                  id="editName"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  maxLength={40}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="editCapacity">Max Capacity ({editMaxMembers} vehicles)</Label>
                <input
                  id="editCapacity"
                  type="range"
                  min="2"
                  max="20"
                  value={editMaxMembers}
                  onChange={(e) => setEditMaxMembers(parseInt(e.target.value))}
                  className="w-full accent-primary"
                />
              </div>

              <div className="pt-2 flex flex-col gap-2">
                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  loading={isSavingSettings}
                >
                  Save Changes
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="default"
                  onClick={handleCloseConvoy}
                  className="w-full"
                >
                  Conclude / Close Convoy
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* Host Member Management Modal */}
      {selectedMemberForAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="max-w-sm w-full p-5 border-border shadow-2xl space-y-4 bg-surface-elevated">
            <div className="flex items-center justify-between pb-2 border-b border-border">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                <h3 className="font-bold text-sm text-foreground truncate">
                  Manage {selectedMemberForAction.displayName}
                </h3>
              </div>
              <button
                onClick={() => setSelectedMemberForAction(null)}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-semibold text-muted-foreground uppercase">
                Assign Convoy Role
              </span>
              <div className="grid grid-cols-3 gap-2">
                <Button
                  size="sm"
                  variant={selectedMemberForAction.role === "lead" ? "default" : "outline"}
                  onClick={async () => {
                    await assignRole(selectedMemberForAction.guestId, "lead");
                    setSelectedMemberForAction(null);
                  }}
                  className="text-xs"
                >
                  Lead
                </Button>
                <Button
                  size="sm"
                  variant={selectedMemberForAction.role === "tail" ? "default" : "outline"}
                  onClick={async () => {
                    await assignRole(selectedMemberForAction.guestId, "tail");
                    setSelectedMemberForAction(null);
                  }}
                  className="text-xs"
                >
                  Tail
                </Button>
                <Button
                  size="sm"
                  variant={selectedMemberForAction.role === "member" ? "default" : "outline"}
                  onClick={async () => {
                    await assignRole(selectedMemberForAction.guestId, "member");
                    setSelectedMemberForAction(null);
                  }}
                  className="text-xs"
                >
                  Crew
                </Button>
              </div>
            </div>

            <div className="pt-3 border-t border-border">
              <Button
                variant="destructive"
                size="default"
                className="w-full text-xs"
                onClick={async () => {
                  if (confirm(`Remove ${selectedMemberForAction.displayName} from this convoy?`)) {
                    await kickMember(selectedMemberForAction.guestId);
                    setSelectedMemberForAction(null);
                  }
                }}
              >
                Remove from Convoy
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Leave Convoy Confirmation Modal */}
      {showLeaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="max-w-md w-full p-6 border-border shadow-2xl space-y-4 bg-surface-elevated text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive border border-destructive/20">
              <LogOut className="h-6 w-6 stroke-[2.5]" />
            </div>

            <div className="space-y-1">
              <h3 className="font-bold text-lg text-foreground">Leave Convoy?</h3>
              <p className="text-xs text-muted-foreground">
                {isHost && members.length > 1
                  ? "As host, leaving will automatically transfer Lead Navigator responsibility to the next joined crew member."
                  : isHost && members.length === 1
                  ? "As the last member, leaving will conclude and close this convoy room."
                  : "You can rejoin later using the room code if space remains available."}
              </p>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
              <Button
                variant="outline"
                size="lg"
                className="flex-1"
                onClick={() => setShowLeaveModal(false)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                size="lg"
                className="flex-1"
                onClick={handleConfirmLeave}
              >
                Leave Convoy
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* Convoy Launch Sequence Modal (Phase 04 -> Phase 06 Bridge) */}
      {showLaunchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-sm animate-in fade-in duration-200">
          <Card className="max-w-lg w-full p-6 border-primary/40 shadow-2xl space-y-5 bg-surface-elevated">
            <div className="text-center space-y-3">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-primary/20 border border-primary text-primary shadow-glow">
                <Play className="h-8 w-8 fill-current ml-1" />
              </div>

              <div className="space-y-1">
                <h3 className="text-2xl font-black tracking-tight text-foreground font-sans">
                  CONVOY DEPARTURE SEQUENCE
                </h3>
                <p className="text-xs text-muted-foreground">
                  Formation locked with {readyMembersCount} of {totalMembersCount} vehicles ready.
                </p>
              </div>
            </div>

            <Card variant="subtle" className="p-4 border-border text-left space-y-2 text-xs">
              <div className="flex items-center gap-2 text-primary font-bold uppercase tracking-wider">
                <Compass className="h-4 w-4" />
                <span>Live Telemetry & Map Ready</span>
              </div>
              <p className="text-muted-foreground leading-relaxed">
                Proceed to the <strong>Live Convoy Map</strong> to view crew positions,
                straight-line distances, freshness indicators, and opt into GPS sharing—or open{" "}
                <strong>Crew Radio</strong> for live Push-to-Talk voice.
              </p>
              <div className="pt-2 flex items-center gap-2 text-[11px] font-mono text-primary">
                <span>STATUS: CONVOY MAP & CREW RADIO READY</span>
              </div>
            </Card>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button
                variant="outline"
                size="lg"
                className="w-full sm:flex-1 min-h-[48px]"
                onClick={() => {
                  setShowLaunchModal(false);
                  router.push(`/room/${room.code}/radio`);
                }}
                leftIcon={<Radio className="h-4 w-4 text-info" />}
              >
                Crew Radio
              </Button>
              <Button
                size="lg"
                className="w-full sm:flex-1 min-h-[48px] shadow-glow"
                onClick={() => {
                  setShowLaunchModal(false);
                  router.push(`/room/${room.code}/map`);
                }}
                leftIcon={<MapIcon className="h-4 w-4" />}
              >
                Open Convoy Map
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

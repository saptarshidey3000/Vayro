"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SectionContainer } from "@/components/ui/section-container";
import { VayroLogo, VehicleAvatar } from "@/components/shared";
import { useGuestStore } from "@/stores/guest-store";
import { guestStorage } from "@/lib/storage/guest-storage";
import { roomService } from "@/features/rooms/services/room-service";
import { Room } from "@/features/rooms/types";
import { normalizeRoomCode, isValidRoomCode } from "@/features/rooms/utils/room-code";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import {
  ArrowLeft,
  Navigation,
  ArrowRight,
  AlertCircle,
} from "lucide-react";

export default function JoinRoomPage() {
  const router = useRouter();
  const { profile, hydrate, isHydrated } = useGuestStore();

  const [rawCode, setRawCode] = React.useState("");
  const [activeRooms, setActiveRooms] = React.useState<Room[]>([]);
  const [isLoadingRooms, setIsLoadingRooms] = React.useState(true);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [touched, setTouched] = React.useState(false);

  React.useEffect(() => {
    hydrate();
  }, [hydrate]);

  const activeProfile = profile || (typeof window !== "undefined" ? guestStorage.getProfile() : null);

  // If no guest profile exists, redirect to onboarding with intent=join
  React.useEffect(() => {
    if (isHydrated && !activeProfile) {
      router.replace("/onboarding?intent=join");
    }
  }, [isHydrated, activeProfile, router]);

  // Load locally available active rooms for quick joining / testing
  React.useEffect(() => {
    const loadRooms = async () => {
      try {
        const rooms = await roomService.listActiveRooms();
        setActiveRooms(rooms);
      } catch {
        setActiveRooms([]);
      } finally {
        setIsLoadingRooms(false);
      }
    };

    loadRooms();

    const handleRoomUpdate = () => {
      loadRooms();
    };

    window.addEventListener("storage", handleRoomUpdate);
    window.addEventListener("vayro:room_updated", handleRoomUpdate);

    return () => {
      window.removeEventListener("storage", handleRoomUpdate);
      window.removeEventListener("vayro:room_updated", handleRoomUpdate);
    };
  }, []);

  const normalizedCode = normalizeRoomCode(rawCode);
  const isCodeFormatValid = isValidRoomCode(normalizedCode);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value.toUpperCase();
    // If user pasted a full URL like http://.../room/VY-XXXXXX
    if (val.includes("/ROOM/")) {
      const match = val.match(/\/ROOM\/([A-Z0-9-]+)/i);
      if (match && match[1]) {
        val = match[1];
      }
    }
    setRawCode(val);
    if (errorMessage) setErrorMessage(null);
  };

  const handleJoin = async (targetCode: string) => {
    setTouched(true);
    setErrorMessage(null);

    const codeToJoin = normalizeRoomCode(targetCode);

    if (!isValidRoomCode(codeToJoin)) {
      setErrorMessage("Please enter a valid 6-character room code (e.g. VY-7K4P9Q).");
      return;
    }

    if (!activeProfile) {
      router.push("/onboarding?intent=join");
      return;
    }

    setIsSubmitting(true);
    try {
      const { room } = await roomService.joinRoom(codeToJoin, activeProfile);
      router.push(`/room/${room.code}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to join convoy room.");
      setIsSubmitting(false);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleJoin(rawCode);
  };

  if (!isHydrated || !activeProfile) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <div className="h-6 w-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-mono uppercase tracking-widest">Loading Driver Profile...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-between selection:bg-primary/20 selection:text-primary">
      {/* Top Header */}
      <header className="border-b border-border/80 bg-surface/80 backdrop-blur-md sticky top-0 z-30">
        <SectionContainer className="py-3 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors p-1"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Home</span>
          </Link>

          <VayroLogo variant="compact" size="sm" />

          <Link href="/onboarding" className="hidden sm:inline-flex items-center gap-2">
            <VehicleAvatar
              type={activeProfile.vehicleType === "other" ? "truck" : activeProfile.vehicleType}
              accentColor={activeProfile.avatarColor}
              size="sm"
            />
            <span className="text-xs font-bold text-foreground">{activeProfile.callsign}</span>
          </Link>
        </SectionContainer>
      </header>

      {/* Main Join Flow */}
      <main className="flex-1 flex flex-col items-center justify-center p-4">
        <SectionContainer className="py-6 md:py-10 max-w-lg w-full space-y-6">
          {/* Header Title */}
          <div className="space-y-2 text-center sm:text-left">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-0.5 text-[11px] font-semibold text-primary">
              <Navigation className="h-3.5 w-3.5 text-primary" />
              <span>Convoy Access Point</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground font-sans">
              Join Convoy Room
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Enter the 6-character room code provided by your convoy lead navigator.
            </p>
          </div>

          {/* Error Alert */}
          {errorMessage && (
            <Card className="p-4 border-destructive/50 bg-destructive/10 text-destructive flex items-center gap-3">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <p className="text-xs font-medium">{errorMessage}</p>
            </Card>
          )}

          {/* Code Input Form */}
          <form onSubmit={handleFormSubmit} className="space-y-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="roomCodeInput" required>
                  Convoy Room Code
                </Label>
                <span className="text-[11px] font-mono text-muted-foreground">FORMAT: VY-XXXXXX</span>
              </div>

              <div className="relative">
                <Input
                  id="roomCodeInput"
                  type="text"
                  value={rawCode}
                  onChange={handleInputChange}
                  onBlur={() => setTouched(true)}
                  placeholder="VY-7K4P9Q"
                  maxLength={12}
                  autoFocus
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  className="font-mono text-xl sm:text-2xl font-bold tracking-wider uppercase text-center h-14 bg-surface border-border focus-visible:border-primary"
                />
              </div>

              {touched && rawCode && !isCodeFormatValid && (
                <p className="text-xs text-warning flex items-center gap-1 mt-1 font-mono">
                  <AlertCircle className="h-3 w-3" />
                  Format: VY- followed by 6 letters or digits (e.g. VY-2K8X9P)
                </p>
              )}

              <p className="text-[11px] text-muted-foreground">
                Tip: You can paste the code directly with or without the &quot;VY-&quot; prefix.
              </p>
            </div>

            {/* Joining Profile Preview */}
            <Card variant="subtle" className="p-3.5 border-border/80">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <VehicleAvatar
                    type={activeProfile.vehicleType === "other" ? "truck" : activeProfile.vehicleType}
                    accentColor={activeProfile.avatarColor}
                    size="sm"
                  />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-foreground">
                        {activeProfile.callsign}
                      </span>
                      <span className="text-[10px] font-mono font-semibold uppercase px-1.5 py-0.5 rounded bg-surface border border-border text-primary">
                        {activeProfile.vehicleType}
                      </span>
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      Joining as crew member
                    </span>
                  </div>
                </div>
                <Link
                  href="/onboarding"
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  Switch
                </Link>
              </div>
            </Card>

            {/* Submit Action */}
            <Button
              type="submit"
              size="xl"
              className="w-full shadow-glow"
              disabled={!rawCode.trim() || isSubmitting}
              loading={isSubmitting}
            >
              <span>Join Convoy & Enter Lobby</span>
              <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          </form>

          {/* Locally Available Active Rooms (Testing & Quick Join) */}
          <div className="space-y-3 pt-4 border-t border-border/60">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Active Convoys ({activeRooms.length})
              </span>
              <span className="text-[10px] font-mono text-primary uppercase">
                {isSupabaseConfigured() ? "Supabase Cloud" : "Local Session"}
              </span>
            </div>

            {isLoadingRooms ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                Scanning local convoys...
              </div>
            ) : activeRooms.length === 0 ? (
              <Card className="p-4 text-center border-dashed border-border/80 bg-surface/40">
                <p className="text-xs text-muted-foreground">
                  No active convoys found on this browser yet. Create one or enter a room code above.
                </p>
              </Card>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {activeRooms.map((r) => (
                  <Card
                    key={r.id}
                    className="p-3 border-border hover:border-primary/50 transition-colors flex items-center justify-between bg-surface cursor-pointer"
                    onClick={() => handleJoin(r.code)}
                  >
                    <div className="space-y-0.5 min-w-0 pr-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-foreground truncate">{r.name}</span>
                        <span className="text-[10px] font-mono font-bold text-primary px-1.5 py-0.2 rounded bg-primary/10 border border-primary/30">
                          {r.code}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground flex items-center gap-2">
                        <span className="capitalize">{r.convoyType}</span>
                        <span>•</span>
                        <span>Lead: {r.hostGuestId}</span>
                      </p>
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 text-xs font-mono"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleJoin(r.code);
                      }}
                    >
                      Join
                    </Button>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </SectionContainer>
      </main>

      {/* Footer */}
      <footer className="border-t border-border/60 py-4 text-center text-xs text-muted-foreground">
        <SectionContainer className="py-0 flex items-center justify-between">
          <span>VAYRO — Convoy Access</span>
          <span className="font-mono text-[11px] text-primary">PHASE 04</span>
        </SectionContainer>
      </footer>
    </div>
  );
}

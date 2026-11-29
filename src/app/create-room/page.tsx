"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SectionContainer } from "@/components/ui/section-container";
import { VayroLogo, VehicleAvatar } from "@/components/shared";
import { useGuestStore } from "@/stores/guest-store";
import { guestStorage } from "@/lib/storage/guest-storage";
import { roomService } from "@/features/rooms/services/room-service";
import { ConvoyType, CONVOY_TYPE_OPTIONS } from "@/features/rooms/types";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import {
  ArrowLeft,
  Car,
  Bike,
  Users,
  Compass,
  ArrowRight,
  AlertCircle,
  Plus,
  Minus,
  Flame,
} from "lucide-react";

export default function CreateRoomPage() {
  const router = useRouter();
  const { profile, hydrate, isHydrated } = useGuestStore();

  const [name, setName] = React.useState("");
  const [convoyType, setConvoyType] = React.useState<ConvoyType>("car");
  const [description, setDescription] = React.useState("");
  const [maxMembers, setMaxMembers] = React.useState(10);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [touched, setTouched] = React.useState(false);

  React.useEffect(() => {
    hydrate();
  }, [hydrate]);

  // Active profile fallback
  const activeProfile = profile || (typeof window !== "undefined" ? guestStorage.getProfile() : null);

  // If no guest profile exists, redirect to onboarding with intent=create
  React.useEffect(() => {
    if (isHydrated && !activeProfile) {
      router.replace("/onboarding?intent=create");
    }
  }, [isHydrated, activeProfile, router]);

  // Validation
  const trimmedName = name.trim();
  const isNameEmpty = trimmedName.length === 0;
  const isNameTooShort = !isNameEmpty && trimmedName.length < 3;
  const isNameTooLong = trimmedName.length > 40;
  const isNameValid = !isNameEmpty && !isNameTooShort && !isNameTooLong;
  const isFormValid = isNameValid;

  const handleIncrementMembers = () => {
    setMaxMembers((prev) => Math.min(prev + 1, 20));
  };

  const handleDecrementMembers = () => {
    setMaxMembers((prev) => Math.max(prev - 1, 2));
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setFormError(null);

    if (!isFormValid || !activeProfile || isSubmitting) return;

    setIsSubmitting(true);
    try {
      const { room } = await roomService.createRoom(
        {
          name: trimmedName,
          convoyType,
          description: description.trim() || undefined,
          maxMembers,
        },
        activeProfile
      );

      // Successfully created, route to room lobby
      router.push(`/room/${room.code}`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create convoy room.");
      setIsSubmitting(false);
    }
  };

  const getTypeIcon = (type: ConvoyType) => {
    switch (type) {
      case "motorcycle":
        return <Bike className="h-5 w-5" />;
      case "roadtrip":
        return <Compass className="h-5 w-5" />;
      case "mixed":
        return <Users className="h-5 w-5" />;
      case "car":
      default:
        return <Car className="h-5 w-5" />;
    }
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

      {/* Main Creation Flow */}
      <main className="flex-1 flex flex-col items-center justify-center p-4">
        <SectionContainer className="py-6 md:py-10 max-w-xl w-full space-y-6">
          {/* Header Title */}
          <div className="space-y-2 text-center sm:text-left">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-0.5 text-[11px] font-semibold text-primary">
              <Flame className="h-3.5 w-3.5 text-primary" />
              <span>Step 2 of 2: Convoy Configuration</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground font-sans">
              Create Convoy Room
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              Establish a secure convoy session. You will receive an exclusive 6-character room code to
              rally your crew.
            </p>
          </div>

          {formError && (
            <Card className="p-4 border-destructive/50 bg-destructive/10 text-destructive flex items-center gap-3">
              <AlertCircle className="h-5 w-5 shrink-0" />
              <p className="text-xs font-medium">{formError}</p>
            </Card>
          )}

          {/* Form */}
          <form onSubmit={handleCreateRoom} className="space-y-6">
            {/* Field 1: Convoy Name */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="convoyName" required>
                  Convoy Name / Callout
                </Label>
                <span className="text-[11px] font-mono text-muted-foreground">
                  {trimmedName.length}/40
                </span>
              </div>
              <Input
                id="convoyName"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (formError) setFormError(null);
                }}
                onBlur={() => setTouched(true)}
                placeholder="e.g. Skyline Ridge Morning Pack"
                maxLength={40}
                autoFocus
                className="font-medium text-base h-12"
              />
              {touched && isNameEmpty && (
                <p className="text-xs text-destructive flex items-center gap-1 mt-1">
                  <AlertCircle className="h-3 w-3" />
                  Please provide a name for this convoy.
                </p>
              )}
              {touched && isNameTooShort && (
                <p className="text-xs text-destructive flex items-center gap-1 mt-1">
                  <AlertCircle className="h-3 w-3" />
                  Convoy name must be at least 3 characters.
                </p>
              )}
              <p className="text-[11px] text-muted-foreground">
                Displayed to all crew members in the lobby and on the navigation HUD.
              </p>
            </div>

            {/* Field 2: Convoy Type Cards */}
            <div className="space-y-2">
              <Label required>Convoy Discipline & Formation</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {CONVOY_TYPE_OPTIONS.map((opt) => {
                  const isSelected = convoyType === opt.type;
                  return (
                    <button
                      key={opt.type}
                      type="button"
                      onClick={() => setConvoyType(opt.type)}
                      className={`text-left p-3.5 rounded-[var(--radius)] border transition-all duration-150 flex flex-col justify-between gap-2 ${
                        isSelected
                          ? "border-primary bg-primary/10 shadow-sm"
                          : "border-border bg-surface hover:border-border/80 hover:bg-surface-elevated"
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <div
                          className={`p-2 rounded-lg border ${
                            isSelected
                              ? "bg-primary/20 border-primary text-primary"
                              : "bg-surface-elevated border-border text-muted-foreground"
                          }`}
                        >
                          {getTypeIcon(opt.type)}
                        </div>
                        {isSelected && (
                          <span className="text-[10px] font-mono font-bold uppercase text-primary px-2 py-0.5 rounded bg-primary/20 border border-primary/40">
                            SELECTED
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="text-sm font-bold text-foreground block">{opt.label}</span>
                        <span className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">
                          {opt.description}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Field 3: Max Crew Size Stepper */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Maximum Crew Capacity</Label>
                <span className="text-xs text-primary font-mono font-bold">
                  {maxMembers} VEHICLES
                </span>
              </div>
              <Card className="p-3 border-border flex items-center justify-between bg-surface">
                <div className="space-y-0.5">
                  <span className="text-xs font-semibold text-foreground">Convoy Size Limit</span>
                  <p className="text-[11px] text-muted-foreground">
                    Recommended 4–12 vehicles for safe formation driving
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 w-9 p-0 rounded-lg"
                    onClick={handleDecrementMembers}
                    disabled={maxMembers <= 2}
                  >
                    <Minus className="h-4 w-4" />
                  </Button>
                  <span className="font-mono text-base font-bold w-6 text-center text-foreground">
                    {maxMembers}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 w-9 p-0 rounded-lg"
                    onClick={handleIncrementMembers}
                    disabled={maxMembers >= 20}
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                </div>
              </Card>
            </div>

            {/* Field 4: Description / Route Notes */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="convoyDescription">Route Notes / Checkpoint (Optional)</Label>
                <span className="text-[11px] font-mono text-muted-foreground">
                  {description.length}/120
                </span>
              </div>
              <Textarea
                id="convoyDescription"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Channel 1. Meet at North Point Gas Station at 06:45 AM. Scenic route via Pass 4."
                maxLength={120}
                rows={2}
                className="text-xs"
              />
            </div>

            {/* Driver Role Notice */}
            <Card variant="subtle" className="p-3.5 border-border/80 text-left">
              <div className="flex items-center gap-3">
                <VehicleAvatar
                  type={activeProfile.vehicleType === "other" ? "truck" : activeProfile.vehicleType}
                  accentColor={activeProfile.avatarColor}
                  size="default"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-foreground truncate">
                      {activeProfile.callsign}
                    </span>
                    <span className="text-[10px] font-mono font-semibold uppercase px-1.5 py-0.5 rounded bg-primary/20 text-primary border border-primary/40">
                      LEAD HOST
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    As creator, you are assigned as Convoy Lead Navigator with control to rally crew members.
                  </p>
                </div>
              </div>
            </Card>

            {/* Architecture Disclosure Notice */}
            <div className="rounded-[var(--radius)] border border-border/60 bg-surface/50 p-3 text-[11px] text-muted-foreground flex items-start gap-2.5">
              <Compass className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-semibold text-foreground">
                  {isSupabaseConfigured() ? "Supabase Cloud Convoy (Phase 05)" : "Local Development Mode"}
                </span>
                <p>
                  {isSupabaseConfigured()
                    ? "Rooms are persisted in Supabase PostgreSQL and can be shared across any phone or desktop via the 6-character room code."
                    : "Running in local browser storage mode. Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local to enable cross-device shared rooms."}
                </p>
              </div>
            </div>

            {/* Submit Action */}
            <div className="pt-2">
              <Button
                type="submit"
                size="xl"
                className="w-full shadow-glow"
                disabled={!isFormValid || isSubmitting}
                loading={isSubmitting}
              >
                <span>Establish Convoy & Enter Lobby</span>
                <ArrowRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </form>
        </SectionContainer>
      </main>

      {/* Footer */}
      <footer className="border-t border-border/60 py-4 text-center text-xs text-muted-foreground">
        <SectionContainer className="py-0 flex items-center justify-between">
          <span>VAYRO — Convoy Room Setup</span>
          <span className="font-mono text-[11px] text-primary">PHASE 04</span>
        </SectionContainer>
      </footer>
    </div>
  );
}

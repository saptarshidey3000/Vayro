"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormHelper } from "@/components/ui/form-helper";
import { SectionContainer } from "@/components/ui/section-container";
import { VayroLogo, VehicleAvatar } from "@/components/shared";
import { useGuestStore } from "@/stores/guest-store";
import { guestStorage } from "@/lib/storage/guest-storage";
import { VehicleType, OnboardingIntent } from "@/types";
import {
  ArrowLeft,
  Car,
  Bike,
  Truck,
  Check,
  ShieldCheck,
  Compass,
  ArrowRight,
  Sparkles,
} from "lucide-react";

function OnboardingContent() {
  const searchParams = useSearchParams();
  const intentParam = (searchParams.get("intent") as OnboardingIntent) || "create";

  const { profile, setProfile, setIntent } = useGuestStore();

  const [displayName, setDisplayName] = React.useState(() => {
    return guestStorage.getProfile()?.displayName || "";
  });
  const [vehicleType, setVehicleType] = React.useState<VehicleType>(() => {
    return guestStorage.getProfile()?.vehicleType || "car";
  });
  const [vehicleLabel, setVehicleLabel] = React.useState(() => {
    return guestStorage.getProfile()?.vehicleLabel || "";
  });
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isCompleted, setIsCompleted] = React.useState(false);
  const [touched, setTouched] = React.useState(false);

  React.useEffect(() => {
    if (intentParam === "create" || intentParam === "join") {
      setIntent(intentParam);
    }
  }, [intentParam, setIntent]);

  // Validation logic
  const trimmedName = displayName.trim();
  const isNameEmpty = trimmedName.length === 0;
  const isNameTooShort = !isNameEmpty && trimmedName.length < 2;
  const isNameTooLong = trimmedName.length > 24;
  const isNameValid = !isNameEmpty && !isNameTooShort && !isNameTooLong;
  const isFormValid = isNameValid;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);

    if (!isFormValid || isSubmitting) return;

    setIsSubmitting(true);
    try {
      setProfile({
        displayName: trimmedName,
        vehicleType,
        vehicleLabel: vehicleLabel.trim() || undefined,
      });
      setIsCompleted(true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const vehicleOptions: { type: VehicleType; label: string; icon: React.ReactNode; desc: string }[] = [
    {
      type: "car",
      label: "Car / Coupe / SUV",
      icon: <Car className="h-5 w-5" />,
      desc: "Sedan, 4x4, sports car, or wagon",
    },
    {
      type: "motorcycle",
      label: "Motorcycle / Scooter",
      icon: <Bike className="h-5 w-5" />,
      desc: "Sportbike, cruiser, adventure, or dual-sport",
    },
    {
      type: "other",
      label: "Support Vehicle / Other",
      icon: <Truck className="h-5 w-5" />,
      desc: "Chase van, pickup truck, or camper",
    },
  ];

  // If onboarded and confirmed, show Phase 03 -> Phase 04 Next-Step Screen
  if (isCompleted && profile) {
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
          <SectionContainer className="py-8 max-w-lg space-y-6 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 border border-primary/30 text-primary shadow-glow">
              <Check className="h-7 w-7 stroke-[3]" />
            </div>

            <div className="space-y-2">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                Crew Profile Ready
              </h1>
              <p className="text-sm text-muted-foreground max-w-md mx-auto">
                Your guest profile is saved in your browser. You are ready to join or lead your convoy.
              </p>
            </div>

            {/* Profile Summary Card */}
            <Card className="text-left p-5 border-primary/30 shadow-card">
              <div className="flex items-center gap-4">
                <VehicleAvatar
                  type={profile.vehicleType === "other" ? "truck" : profile.vehicleType}
                  accentColor={profile.avatarColor || "#36C995"}
                  size="lg"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-base font-bold text-foreground truncate">
                      {profile.callsign}
                    </span>
                    <span className="text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded bg-surface border border-border text-primary">
                      GUEST
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {profile.vehicleLabel
                      ? `${profile.vehicleLabel} (${profile.vehicleType})`
                      : `Registered Vehicle: ${profile.vehicleType.toUpperCase()}`}
                  </p>
                </div>
              </div>
            </Card>

            {/* Convoy Readiness Notice */}
            <Card variant="subtle" className="p-4 text-left border-border/80">
              <div className="flex items-start gap-3">
                <Compass className="h-5 w-5 text-primary shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <span className="text-xs font-bold text-foreground uppercase tracking-wider block">
                    Next Step: {intentParam === "create" ? "Configure Your Convoy" : "Enter Room Code"}
                  </span>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Target Flow:{" "}
                    <strong className="text-primary font-mono uppercase">
                      {intentParam === "create" ? "Create a Room" : "Join a Room"}
                    </strong>
                    . You can proceed directly to setup or join your crew.
                  </p>
                </div>
              </div>
            </Card>

            {/* Actions */}
            <div className="space-y-3 pt-2">
              <Link
                href={intentParam === "create" ? "/create-room" : "/join-room"}
                className="w-full block"
              >
                <Button size="xl" className="w-full shadow-glow">
                  <span>
                    {intentParam === "create" ? "Proceed to Create Room" : "Proceed to Join Room"}
                  </span>
                  <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              </Link>

              <div className="flex flex-col sm:flex-row gap-3">
                <Button
                  variant="outline"
                  size="lg"
                  className="w-full sm:flex-1"
                  onClick={() => setIsCompleted(false)}
                >
                  Edit Profile
                </Button>

                <Link href="/" className="w-full sm:flex-1">
                  <Button variant="ghost" size="lg" className="w-full">
                    <span>Return to Home</span>
                  </Button>
                </Link>
              </div>
            </div>
          </SectionContainer>
        </main>

        <footer className="border-t border-border/60 py-4 text-center text-xs text-muted-foreground">
          <SectionContainer className="py-0">
            <span>VAYRO — Phase 03: Guest Onboarding Complete</span>
          </SectionContainer>
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-between">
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
        </SectionContainer>
      </header>

      {/* Main Onboarding Form */}
      <main className="flex-1 flex flex-col items-center justify-center p-4">
        <SectionContainer className="py-6 md:py-10 max-w-md w-full space-y-6">
          {/* Header Title */}
          <div className="space-y-2 text-center sm:text-left">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-0.5 text-[11px] font-semibold text-primary">
              <Sparkles className="h-3 w-3 text-primary" />
              <span>
                {intentParam === "create" ? "Convoy Setup: Create Room" : "Convoy Setup: Join Room"}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
              Let&apos;s set up your crew profile.
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
              No account registration or password required. Your crew will see this callsign on the live
              convoy map and voice channel.
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Field A: Callsign / Display Name */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="displayName" required>
                  Driver Callsign / Display Name
                </Label>
                <span className="text-[10px] font-mono text-muted-foreground">
                  {trimmedName.length}/24
                </span>
              </div>
              <Input
                id="displayName"
                value={displayName}
                onChange={(e) => {
                  setDisplayName(e.target.value);
                  if (!touched) setTouched(true);
                }}
                onBlur={() => setTouched(true)}
                placeholder="e.g. Apex Leader, Ghost Rider, Bandit"
                maxLength={24}
                error={touched && !isNameValid}
                autoFocus
                autoComplete="nickname"
                className="text-base"
              />
              {touched && isNameEmpty && (
                <FormHelper type="error">Display name is required to enter a convoy.</FormHelper>
              )}
              {touched && isNameTooShort && (
                <FormHelper type="error">Callsign must be at least 2 characters long.</FormHelper>
              )}
              {isNameValid && (
                <FormHelper type="success">Looks great. This callsign is ready.</FormHelper>
              )}
            </div>

            {/* Field B: Vehicle Type Selection */}
            <div className="space-y-2">
              <Label required>Vehicle Class</Label>
              <div className="grid grid-cols-1 gap-2.5">
                {vehicleOptions.map((opt) => {
                  const isSelected = vehicleType === opt.type;
                  return (
                    <button
                      key={opt.type}
                      type="button"
                      onClick={() => setVehicleType(opt.type)}
                      className={`flex items-center justify-between p-3.5 rounded-[var(--radius)] border text-left transition-all duration-150 touch-press ${
                        isSelected
                          ? "bg-surface-elevated border-primary text-foreground shadow-glow"
                          : "bg-surface border-border text-muted-foreground hover:bg-surface-elevated/40 hover:text-foreground"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div
                          className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 border ${
                            isSelected
                              ? "bg-primary/10 border-primary/40 text-primary"
                              : "bg-background border-border text-muted-foreground"
                          }`}
                        >
                          {opt.icon}
                        </div>
                        <div>
                          <span
                            className={`text-sm font-bold block ${
                              isSelected ? "text-foreground" : "text-muted-foreground"
                            }`}
                          >
                            {opt.label}
                          </span>
                          <span className="text-[11px] text-muted-foreground leading-none block mt-0.5">
                            {opt.desc}
                          </span>
                        </div>
                      </div>

                      <div
                        className={`h-5 w-5 rounded-full border flex items-center justify-center shrink-0 ${
                          isSelected
                            ? "bg-primary border-primary text-primary-foreground"
                            : "border-border"
                        }`}
                      >
                        {isSelected && <Check className="h-3 w-3 stroke-[3]" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Field C: Vehicle Label (Optional) */}
            <div className="space-y-1.5">
              <Label htmlFor="vehicleLabel">Vehicle Name or Label (Optional)</Label>
              <Input
                id="vehicleLabel"
                value={vehicleLabel}
                onChange={(e) => setVehicleLabel(e.target.value)}
                placeholder="e.g. Black Mustang, Tiger 900, Lead Chase"
                maxLength={32}
                autoComplete="off"
              />
              <FormHelper type="info">
                Helps other convoy members recognize your ride in the convoy roster.
              </FormHelper>
            </div>

            {/* Privacy & No Permissions Footnote */}
            <div className="rounded-[var(--radius)] border border-border/80 bg-surface/50 p-3 text-[11px] text-muted-foreground flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
              <span>
                Zero credentials required. GPS and audio permissions will only be requested when you
                actively enter a live room.
              </span>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2 pt-2">
              <Button
                type="submit"
                size="xl"
                className="w-full shadow-glow"
                disabled={!isFormValid || isSubmitting}
                loading={isSubmitting}
              >
                <span>Continue</span>
                <ArrowRight className="h-4 w-4 ml-1" />
              </Button>

              <Link href="/" className="block w-full">
                <Button type="button" variant="ghost" size="default" className="w-full">
                  Cancel and Return
                </Button>
              </Link>
            </div>
          </form>
        </SectionContainer>
      </main>

      {/* Footer */}
      <footer className="border-t border-border/60 py-4 text-center text-xs text-muted-foreground">
        <SectionContainer className="py-0 flex items-center justify-between">
          <span>VAYRO — Guest Onboarding</span>
          <span className="font-mono text-[10px] text-primary">MOBILE PWA READY</span>
        </SectionContainer>
      </footer>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <React.Suspense
      fallback={
        <div className="min-h-screen bg-background flex items-center justify-center p-6 text-center">
          <div className="space-y-3">
            <div className="h-8 w-8 rounded-full border-2 border-primary border-t-transparent animate-spin mx-auto" />
            <p className="text-xs font-mono text-muted-foreground uppercase tracking-widest">
              Initializing Onboarding...
            </p>
          </div>
        </div>
      }
    >
      <OnboardingContent />
    </React.Suspense>
  );
}

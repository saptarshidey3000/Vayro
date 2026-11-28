"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SectionContainer } from "@/components/ui/section-container";
import { VayroLogo, ConvoyRadarVisual, LiveIndicator } from "@/components/shared";
import { useGuestStore } from "@/stores/guest-store";
import { Compass, Radio, Users, ArrowRight, ShieldCheck, Sparkles, Navigation } from "lucide-react";

export default function WelcomePage() {
  const { profile, hydrate, isHydrated } = useGuestStore();

  React.useEffect(() => {
    hydrate();
  }, [hydrate]);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col justify-between selection:bg-primary/20 selection:text-primary">
      {/* Top Header Bar */}
      <header className="border-b border-border/80 bg-surface/80 backdrop-blur-md sticky top-0 z-30">
        <SectionContainer className="py-3 flex items-center justify-between">
          <VayroLogo variant="compact" size="sm" />
          <div className="flex items-center gap-2 sm:gap-3">
            <LiveIndicator label="NETWORK READY" active />
            {isHydrated && profile && (
              <Link href="/onboarding" className="hidden sm:inline-flex">
                <Badge variant="secondary" className="hover:border-primary/50 cursor-pointer">
                  <span className="text-primary mr-1">●</span>
                  {profile.callsign}
                </Badge>
              </Link>
            )}
          </div>
        </SectionContainer>
      </header>

      {/* Main Hero & CTA Content */}
      <main className="flex-1 flex flex-col items-center justify-center">
        <SectionContainer className="py-8 md:py-16 space-y-10 md:space-y-14 max-w-4xl">
          {/* Hero Header */}
          <div className="flex flex-col items-center text-center space-y-4">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-elevated/80 px-3.5 py-1 text-xs font-semibold text-primary shadow-sm">
              <Sparkles className="h-3.5 w-3.5 text-primary" />
              <span>Real-Time Group Driving & Convoy Telemetry</span>
            </div>

            <div className="space-y-2">
              <h1 className="text-4xl sm:text-5xl md:text-6xl font-black tracking-tight text-foreground font-sans">
                MOVE AS ONE.
              </h1>
              <p className="text-base sm:text-lg md:text-xl font-medium text-primary tracking-wide">
                Your crew. Your journey. Your connection.
              </p>
            </div>

            <p className="text-xs sm:text-sm md:text-base text-muted-foreground max-w-xl leading-relaxed">
              VAYRO coordinates group drives, car clubs, motorcycle tours, and road trips with live
              GPS convoy positioning, distance-to-lead awareness, and instant crew radio.
            </p>

            {/* Existing Guest Welcome-Back Chip */}
            {isHydrated && profile && (
              <div className="pt-2">
                <div className="inline-flex items-center gap-2 rounded-[var(--radius)] border border-primary/40 bg-surface-elevated px-4 py-2 text-xs">
                  <span className="text-muted-foreground">Joined as:</span>
                  <span className="font-bold text-foreground">{profile.callsign}</span>
                  <span className="text-primary font-mono text-[10px] uppercase">
                    ({profile.vehicleType})
                  </span>
                  <Link
                    href="/onboarding"
                    className="ml-2 text-primary hover:underline font-semibold text-[11px]"
                  >
                    Edit
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* Automotive Radar & Convoy HUD Visual */}
          <div className="w-full flex justify-center">
            <ConvoyRadarVisual />
          </div>

          {/* Primary Action Section */}
          <div className="flex flex-col items-center space-y-3 w-full max-w-md mx-auto pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
              <Link
                href={isHydrated && profile ? "/create-room" : "/onboarding?intent=create"}
                className="w-full"
              >
                <Button size="xl" className="w-full shadow-glow">
                  <span>Create a Room</span>
                  <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              </Link>

              <Link
                href={isHydrated && profile ? "/join-room" : "/onboarding?intent=join"}
                className="w-full"
              >
                <Button size="xl" variant="outline" className="w-full">
                  <span>Join a Room</span>
                  <Navigation className="h-4 w-4 ml-1" />
                </Button>
              </Link>
            </div>

            <p className="text-[11px] text-muted-foreground text-center flex items-center justify-center gap-1.5 pt-1">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              <span>Instant guest access. No password, sign-up, or app store required.</span>
            </p>
          </div>

          {/* Compact Feature Highlights Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-6 border-t border-border/60">
            <Card variant="default">
              <CardHeader className="p-5 pb-2">
                <div className="h-9 w-9 rounded-lg bg-primary/10 border border-primary/30 flex items-center justify-center text-primary mb-2">
                  <Compass className="h-5 w-5" />
                </div>
                <CardTitle className="text-sm font-bold tracking-wide">LIVE TRACKING</CardTitle>
                <CardDescription className="text-xs">
                  Real-time convoy radar, distance-to-lead calculations, and separation alerts.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-5 pt-0 text-[11px] text-muted-foreground">
                Keeps the pack together across highway merges and mountain passes.
              </CardContent>
            </Card>

            <Card variant="default">
              <CardHeader className="p-5 pb-2">
                <div className="h-9 w-9 rounded-lg bg-info/10 border border-info/30 flex items-center justify-center text-info mb-2">
                  <Radio className="h-5 w-5" />
                </div>
                <CardTitle className="text-sm font-bold tracking-wide">CREW RADIO</CardTitle>
                <CardDescription className="text-xs">
                  Ultra low-latency Push-to-Talk voice channels right in your mobile browser.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-5 pt-0 text-[11px] text-muted-foreground">
                Tactile one-touch communication without hands-free distraction.
              </CardContent>
            </Card>

            <Card variant="default">
              <CardHeader className="p-5 pb-2">
                <div className="h-9 w-9 rounded-lg bg-warning/10 border border-warning/30 flex items-center justify-center text-warning mb-2">
                  <Users className="h-5 w-5" />
                </div>
                <CardTitle className="text-sm font-bold tracking-wide">ONE CONVOY</CardTitle>
                <CardDescription className="text-xs">
                  Automated convoy roles: Lead Navigator, Tail Guard, and synchronized roster.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-5 pt-0 text-[11px] text-muted-foreground">
                Designed for car clubs, motorcycle groups, and road-trip packs.
              </CardContent>
            </Card>
          </div>
        </SectionContainer>
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-border/80 bg-surface/60 py-6 text-center text-xs text-muted-foreground">
        <SectionContainer className="py-0 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="font-bold text-foreground tracking-widest font-mono">VAYRO</span>
            <span>—</span>
            <span className="tracking-wider uppercase text-[11px]">Move As One.</span>
          </div>

          <div className="flex items-center gap-4 text-[11px]">
            <span>Mobile-First PWA</span>
            <span>•</span>
            <Link
              href="/dev/design-system"
              className="text-muted-foreground hover:text-primary transition-colors"
            >
              Design System Showcase
            </Link>
          </div>
        </SectionContainer>
      </footer>
    </div>
  );
}

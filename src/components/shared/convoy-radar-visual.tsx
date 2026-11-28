"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Navigation, Shield, Radio } from "lucide-react";

export interface ConvoyRadarVisualProps
  extends React.HTMLAttributes<HTMLDivElement> {
  active?: boolean;
}

export function ConvoyRadarVisual({
  active = true,
  className,
  ...props
}: ConvoyRadarVisualProps) {
  return (
    <div
      className={cn(
        "relative w-full max-w-md mx-auto aspect-square rounded-2xl md:rounded-3xl border border-border/80 bg-surface/90 overflow-hidden shadow-card flex items-center justify-center p-4 select-none",
        className
      )}
      {...props}
    >
      {/* Background Grid & Radial Glow */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(54,201,149,0.08)_0%,_transparent_70%)] pointer-events-none" />
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#293B4B15_1px,transparent_1px),linear-gradient(to_bottom,#293B4B15_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />

      {/* Top HUD Telemetry Chip */}
      <div className="absolute top-3.5 left-4 right-4 z-10 flex items-center justify-between text-[10px] font-mono font-semibold text-muted-foreground border-b border-border/60 pb-2">
        <div className="flex items-center gap-1.5 text-primary">
          <span className="h-1.5 w-1.5 rounded-full bg-primary animate-pulse" />
          <span>RADAR 3D SCAN</span>
        </div>
        <span className="text-foreground tracking-wider uppercase font-bold">
          CONVOY: 3 SYNCED
        </span>
      </div>

      {/* Radar SVG Display */}
      <div className="relative w-full h-full max-w-[320px] max-h-[320px] flex items-center justify-center mt-3">
        {/* Concentric Distance Rings */}
        <div className="absolute w-[92%] h-[92%] rounded-full border border-border/40 flex items-center justify-center">
          <span className="absolute top-1 right-8 text-[9px] font-mono text-muted-foreground/60">
            1.5 KM
          </span>
          <div className="w-[68%] h-[68%] rounded-full border border-border/60 flex items-center justify-center">
            <span className="absolute top-1 right-6 text-[9px] font-mono text-muted-foreground/60">
              800 M
            </span>
            <div className="w-[50%] h-[50%] rounded-full border border-primary/20 flex items-center justify-center">
              <span className="absolute top-1 right-4 text-[9px] font-mono text-primary/60">
                300 M
              </span>
            </div>
          </div>
        </div>

        {/* Crosshair Lines */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-full h-[1px] bg-border/40" />
          <div className="h-full w-[1px] bg-border/40 absolute" />
        </div>

        {/* Radar Rotating Sweep Line */}
        {active && (
          <div className="absolute inset-0 rounded-full overflow-hidden pointer-events-none animate-[spin_8s_linear_infinite]">
            <div className="w-1/2 h-1/2 ml-auto origin-bottom-left bg-gradient-to-tr from-primary/15 via-primary/5 to-transparent rounded-tr-full" />
          </div>
        )}

        {/* Convoy Trajectory Path (Dotted Arc) */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          viewBox="0 0 320 320"
        >
          <path
            d="M 120 220 Q 155 170 170 110"
            fill="none"
            stroke="#36C995"
            strokeWidth="2"
            strokeDasharray="4 4"
            opacity="0.6"
          />
        </svg>

        {/* Vehicle 1: Lead Vehicle Node (Top Right of Center) */}
        <div className="absolute top-[28%] right-[38%] flex flex-col items-center group cursor-default">
          <div className="relative flex items-center justify-center">
            <span className="absolute h-8 w-8 rounded-full bg-primary/30 animate-ping opacity-75" />
            <div className="relative h-7 w-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-glow">
              <Navigation className="h-4 w-4 fill-primary-foreground transform rotate-45" />
            </div>
          </div>
          <div className="mt-1 flex items-center gap-1 bg-surface-elevated/90 border border-primary/40 rounded px-1.5 py-0.5 shadow-sm">
            <Shield className="h-2.5 w-2.5 text-primary" />
            <span className="text-[10px] font-mono font-bold text-foreground">
              APEX LEAD
            </span>
          </div>
        </div>

        {/* Vehicle 2: Crew Member Node (Mid Track) */}
        <div className="absolute top-[50%] left-[44%] flex flex-col items-center group cursor-default">
          <div className="h-6 w-6 rounded-full bg-surface-elevated border-2 border-info text-info flex items-center justify-center shadow-sm">
            <span className="h-2 w-2 rounded-full bg-info" />
          </div>
          <div className="mt-1 bg-surface-elevated/90 border border-border rounded px-1.5 py-0.5">
            <span className="text-[9px] font-mono font-semibold text-muted-foreground">
              VIPER 02 <span className="text-foreground">+95m</span>
            </span>
          </div>
        </div>

        {/* Vehicle 3: Tail Guard Node (Bottom Left) */}
        <div className="absolute bottom-[24%] left-[32%] flex flex-col items-center group cursor-default">
          <div className="h-6 w-6 rounded-full bg-surface-elevated border-2 border-warning text-warning flex items-center justify-center shadow-sm">
            <span className="h-2 w-2 rounded-full bg-warning" />
          </div>
          <div className="mt-1 bg-surface-elevated/90 border border-border rounded px-1.5 py-0.5">
            <span className="text-[9px] font-mono font-semibold text-warning">
              TAIL <span className="text-foreground">+280m</span>
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Telemetry HUD Bar */}
      <div className="absolute bottom-3.5 left-4 right-4 z-10 flex items-center justify-between text-[10px] font-mono bg-surface-elevated/80 backdrop-blur-sm border border-border/80 rounded-lg px-3 py-1.5 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="text-muted-foreground">PACE:</span>
          <span className="font-bold text-foreground">112 KM/H</span>
        </div>
        <div className="flex items-center gap-1.5 text-primary">
          <Radio className="h-3 w-3" />
          <span className="font-bold">PTT CH 01 ACTIVE</span>
        </div>
      </div>
    </div>
  );
}

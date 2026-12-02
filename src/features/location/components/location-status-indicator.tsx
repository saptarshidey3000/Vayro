"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { LocationPermissionState } from "../types";
import { Navigation, Pause, WifiOff, AlertTriangle, ShieldOff } from "lucide-react";

export interface LocationStatusIndicatorProps {
  state: LocationPermissionState;
  className?: string;
}

export function LocationStatusIndicator({
  state,
  className,
}: LocationStatusIndicatorProps) {
  const config = {
    NOT_ENABLED: {
      label: "GPS OFF",
      style: "border-border bg-surface-elevated/80 text-muted-foreground",
      dotClass: "bg-muted-foreground/60",
      icon: null,
    },
    REQUESTING_PERMISSION: {
      label: "GPS INIT",
      style: "border-warning/30 bg-warning/10 text-warning",
      dotClass: "bg-warning animate-pulse",
      icon: null,
    },
    SHARING: {
      label: "GPS LIVE",
      style: "border-primary/35 bg-primary/15 text-primary",
      dotClass: "bg-primary shadow-[0_0_8px_rgba(54,201,149,0.7)]",
      icon: <Navigation className="h-3 w-3 shrink-0" />,
    },
    PERMISSION_DENIED: {
      label: "GPS DENIED",
      style: "border-destructive/35 bg-destructive/15 text-destructive",
      dotClass: "bg-destructive",
      icon: <ShieldOff className="h-3 w-3 shrink-0" />,
    },
    GPS_UNAVAILABLE: {
      label: "NO GPS FIX",
      style: "border-warning/35 bg-warning/15 text-warning",
      dotClass: "bg-warning",
      icon: <AlertTriangle className="h-3 w-3 shrink-0" />,
    },
    NETWORK_UNAVAILABLE: {
      label: "NET OFFLINE",
      style: "border-warning/35 bg-warning/15 text-warning",
      dotClass: "bg-warning animate-pulse",
      icon: <WifiOff className="h-3 w-3 shrink-0" />,
    },
    PAUSED: {
      label: "GPS PAUSED",
      style: "border-warning/35 bg-warning/15 text-warning",
      dotClass: "bg-warning",
      icon: <Pause className="h-3 w-3 shrink-0" />,
    },
    STOPPED: {
      label: "GPS STOPPED",
      style: "border-border bg-surface-elevated/80 text-muted-foreground",
      dotClass: "bg-muted-foreground/60",
      icon: null,
    },
    ERROR: {
      label: "GPS ERROR",
      style: "border-destructive/35 bg-destructive/15 text-destructive",
      dotClass: "bg-destructive",
      icon: <AlertTriangle className="h-3 w-3 shrink-0" />,
    },
  }[state];

  return (
    <div
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-mono font-semibold tracking-wider select-none shrink-0",
        config.style,
        className
      )}
      title={`Device location sharing status: ${state}`}
    >
      {config.icon || (
        <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", config.dotClass)} />
      )}
      <span>{config.label}</span>
    </div>
  );
}

"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Mic, MicOff, Radio, Volume2, VolumeX, WifiOff } from "lucide-react";
import { MicPermissionState, RadioConnectionStatus } from "../types";

export interface RadioStatusProps {
  connectionStatus: RadioConnectionStatus;
  micPermission: MicPermissionState;
  canPlaybackAudio: boolean;
  onEnableAudioPlayback: () => void;
  className?: string;
}

const CONNECTION_BADGES: Record<
  RadioConnectionStatus,
  { label: string; dotClass: string; badgeClass: string }
> = {
  CONNECTED: {
    label: "RADIO LIVE",
    dotClass: "bg-primary animate-pulse",
    badgeClass: "bg-primary/15 text-primary border-primary/40",
  },
  CONNECTING: {
    label: "CONNECTING",
    dotClass: "bg-info animate-ping",
    badgeClass: "bg-info/15 text-info border-info/40",
  },
  RECONNECTING: {
    label: "RECONNECTING",
    dotClass: "bg-warning animate-pulse",
    badgeClass: "bg-warning/15 text-warning border-warning/40",
  },
  DISCONNECTED: {
    label: "STANDBY",
    dotClass: "bg-muted-foreground",
    badgeClass: "bg-surface-elevated text-muted-foreground border-border",
  },
  NOT_CONFIGURED: {
    label: "NOT CONFIGURED",
    dotClass: "bg-warning",
    badgeClass: "bg-warning/15 text-warning border-warning/40",
  },
  ERROR: {
    label: "RADIO ERROR",
    dotClass: "bg-destructive",
    badgeClass: "bg-destructive/15 text-destructive border-destructive/40",
  },
};

export function RadioStatus({
  connectionStatus,
  micPermission,
  canPlaybackAudio,
  onEnableAudioPlayback,
  className,
}: RadioStatusProps) {
  const conn = CONNECTION_BADGES[connectionStatus];

  const micLabel =
    micPermission === "GRANTED"
      ? "MIC READY"
      : micPermission === "DENIED"
      ? "MIC BLOCKED"
      : micPermission === "IN_USE"
      ? "MIC BUSY"
      : micPermission === "UNAVAILABLE"
      ? "NO MIC"
      : "MIC STANDBY";

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <span
        className={cn(
          "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border",
          conn.badgeClass
        )}
      >
        <span className={cn("h-2 w-2 rounded-full shrink-0", conn.dotClass)} />
        {connectionStatus === "CONNECTED" ? (
          <Radio className="h-3 w-3 shrink-0" />
        ) : connectionStatus === "DISCONNECTED" || connectionStatus === "ERROR" ? (
          <WifiOff className="h-3 w-3 shrink-0" />
        ) : null}
        <span>{conn.label}</span>
      </span>

      <span
        className={cn(
          "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-semibold border",
          micPermission === "GRANTED"
            ? "bg-primary/10 text-primary border-primary/30"
            : micPermission === "DENIED" || micPermission === "IN_USE" || micPermission === "UNAVAILABLE"
            ? "bg-destructive/10 text-destructive border-destructive/30"
            : "bg-surface-elevated text-muted-foreground border-border"
        )}
      >
        {micPermission === "GRANTED" ? (
          <Mic className="h-3 w-3 shrink-0" />
        ) : (
          <MicOff className="h-3 w-3 shrink-0" />
        )}
        <span>{micLabel}</span>
      </span>

      {connectionStatus === "CONNECTED" && !canPlaybackAudio && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onEnableAudioPlayback}
          className="min-h-[44px] border-warning/60 bg-warning/15 text-warning hover:bg-warning/25 text-xs font-mono font-bold"
          leftIcon={<VolumeX className="h-4 w-4" />}
        >
          Tap to Enable Audio
        </Button>
      )}

      {connectionStatus === "CONNECTED" && canPlaybackAudio && (
        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-mono text-muted-foreground border border-border/70 bg-surface/80">
          <Volume2 className="h-3 w-3 text-primary" />
          <span>RX ON</span>
        </span>
      )}
    </div>
  );
}

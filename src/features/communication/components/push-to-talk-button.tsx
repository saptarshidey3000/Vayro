"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { AlertTriangle, Loader2, Mic, MicOff, Radio } from "lucide-react";
import { PttSpeakerState, RadioConnectionStatus } from "../types";

export interface PushToTalkButtonProps {
  state: PttSpeakerState;
  connectionStatus: RadioConnectionStatus;
  activeSpeakerName?: string | null;
  onPressStart: () => void;
  onPressEnd: () => void;
  disabled?: boolean;
  compact?: boolean;
  variant?: "circle" | "pill";
  className?: string;
}

export function PushToTalkButton({
  state,
  connectionStatus,
  activeSpeakerName,
  onPressStart,
  onPressEnd,
  disabled = false,
  compact = false,
  variant = "circle",
  className,
}: PushToTalkButtonProps) {
  const isConnected = connectionStatus === "CONNECTED";
  const isConnecting =
    connectionStatus === "CONNECTING" || connectionStatus === "RECONNECTING";
  const isInteractive = !disabled && isConnected;
  const isTransmitting = state === "TRANSMITTING";
  const isRequesting = state === "REQUESTING";
  const isReleasing = state === "RELEASING";
  const isBusy = state === "BUSY";
  const isError = state === "ERROR";

  const label = !isConnected
    ? connectionStatus === "NOT_CONFIGURED"
      ? "RADIO UNSET"
      : isConnecting
      ? "TUNING..."
      : "RADIO STANDBY"
    : isTransmitting
    ? "TRANSMITTING"
    : isRequesting
    ? "REQUESTING..."
    : isReleasing
    ? "RELEASING..."
    : isBusy
    ? "CHANNEL BUSY"
    : isError
    ? "RETRY TALK"
    : "HOLD TO TALK";

  const sublabel = !isConnected
    ? connectionStatus === "NOT_CONFIGURED"
      ? "Configure LiveKit in .env.local"
      : isConnecting
      ? "Tuning into group channel..."
      : "Channel offline — tap Retry above"
    : isTransmitting
    ? "Speaking to convoy — release to stop"
    : isRequesting
    ? "Opening channel..."
    : isReleasing
    ? "Closing mic..."
    : isBusy
    ? `${activeSpeakerName || "Driver"} is speaking`
    : isError
    ? "Press & hold again to talk"
    : "Press & hold or hold Spacebar";

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!isInteractive) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture failure on synthetic/mock events
    }
    onPressStart();
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release capture error
    }
    onPressEnd();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!isInteractive) return;
    if ((e.key === " " || e.key === "Enter") && !e.repeat) {
      e.preventDefault();
      onPressStart();
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      onPressEnd();
    }
  };

  if (variant === "pill") {
    return (
      <button
        type="button"
        disabled={!isInteractive}
        aria-pressed={isTransmitting}
        aria-label={`${label}. ${sublabel}`}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onLostPointerCapture={() => onPressEnd()}
        onBlur={() => onPressEnd()}
        onKeyDown={handleKeyDown}
        onKeyUp={handleKeyUp}
        onContextMenu={(e) => e.preventDefault()}
        className={cn(
          "touch-none select-none min-h-[48px] px-3.5 rounded-2xl border-2 inline-flex items-center justify-center gap-2 font-mono text-xs font-black tracking-wide uppercase transition-all duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/40",
          !isInteractive
            ? "bg-surface border-border text-muted-foreground opacity-55 cursor-not-allowed"
            : isTransmitting
            ? "bg-primary border-primary text-background scale-[0.97] shadow-[0_0_24px_rgba(54,201,149,0.55)]"
            : isRequesting
            ? "bg-info/20 border-info text-info"
            : isBusy
            ? "bg-warning/15 border-warning/70 text-warning"
            : isError
            ? "bg-destructive/15 border-destructive/70 text-destructive"
            : "bg-surface-elevated border-primary/60 text-foreground hover:border-primary active:scale-[0.97]",
          className
        )}
      >
        {!isInteractive ? (
          isConnecting ? (
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
          ) : (
            <MicOff className="h-4 w-4 shrink-0" />
          )
        ) : isRequesting || isReleasing ? (
          <Loader2 className="h-4 w-4 animate-spin shrink-0" />
        ) : isTransmitting ? (
          <Radio className="h-4 w-4 animate-pulse shrink-0" />
        ) : isBusy ? (
          <MicOff className="h-4 w-4 shrink-0" />
        ) : isError ? (
          <AlertTriangle className="h-4 w-4 shrink-0" />
        ) : (
          <Mic className="h-4 w-4 text-primary shrink-0" />
        )}
        <span className="whitespace-nowrap">
          {isTransmitting
            ? "TALKING"
            : isRequesting
            ? "WAIT..."
            : isBusy
            ? "BUSY"
            : isConnecting
            ? "TUNING"
            : "HOLD PTT"}
        </span>
      </button>
    );
  }

  return (
    <div className={cn("flex flex-col items-center gap-3 select-none", className)}>
      <div className="relative flex items-center justify-center">
        {/* Animated Radar Rings During Transmission */}
        {isTransmitting && (
          <>
            <span
              className={cn(
                "pointer-events-none absolute rounded-full border-2 border-primary/50 animate-ping",
                compact ? "h-24 w-24" : "h-32 w-32 sm:h-36 sm:w-36"
              )}
            />
            <span
              className={cn(
                "pointer-events-none absolute rounded-full border border-primary/30 animate-pulse",
                compact ? "h-28 w-28" : "h-36 w-36 sm:h-40 sm:w-40"
              )}
            />
          </>
        )}

        <button
          type="button"
          disabled={!isInteractive}
          aria-pressed={isTransmitting}
          aria-label={`${label}. ${sublabel}`}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUpOrCancel}
          onPointerCancel={handlePointerUpOrCancel}
          onLostPointerCapture={() => onPressEnd()}
          onBlur={() => onPressEnd()}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          onContextMenu={(e) => e.preventDefault()}
          className={cn(
            "relative touch-none select-none rounded-full border-2 flex flex-col items-center justify-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/50",
            compact
              ? "h-24 w-24 min-h-[96px] min-w-[96px]"
              : "h-32 w-32 sm:h-36 sm:w-36 min-h-[128px] min-w-[128px]",
            !isInteractive
              ? "bg-surface border-border text-muted-foreground opacity-50 cursor-not-allowed"
              : isTransmitting
              ? "bg-primary border-primary text-background scale-95 shadow-[0_0_32px_rgba(54,201,149,0.55)]"
              : isRequesting
              ? "bg-info/20 border-info text-info scale-95"
              : isBusy
              ? "bg-warning/15 border-warning/70 text-warning"
              : isError
              ? "bg-destructive/15 border-destructive/70 text-destructive hover:bg-destructive/20"
              : "bg-surface-elevated border-primary/50 text-foreground hover:border-primary shadow-[0_8px_28px_rgba(0,0,0,0.5)] active:scale-95"
          )}
        >
          {!isInteractive ? (
            isConnecting ? (
              <Loader2 className={cn(compact ? "h-7 w-7" : "h-9 w-9", "animate-spin text-info")} />
            ) : (
              <MicOff className={cn(compact ? "h-7 w-7" : "h-9 w-9", "text-muted-foreground")} />
            )
          ) : isRequesting || isReleasing ? (
            <Loader2 className={cn(compact ? "h-7 w-7" : "h-9 w-9", "animate-spin")} />
          ) : isTransmitting ? (
            <Radio className={cn(compact ? "h-7 w-7" : "h-9 w-9", "animate-pulse")} />
          ) : isBusy ? (
            <MicOff className={cn(compact ? "h-7 w-7" : "h-9 w-9", "text-warning")} />
          ) : isError ? (
            <AlertTriangle className={cn(compact ? "h-7 w-7" : "h-9 w-9", "text-destructive")} />
          ) : (
            <Mic className={cn(compact ? "h-7 w-7" : "h-9 w-9", "text-primary")} />
          )}

          <span className="mt-1.5 px-2 text-center text-[10px] font-mono font-black tracking-widest uppercase leading-tight">
            {isTransmitting
              ? "LIVE TX"
              : isRequesting
              ? "WAIT..."
              : isBusy
              ? "BUSY"
              : isConnecting
              ? "TUNING"
              : "PTT"}
          </span>
        </button>
      </div>

      <div className="text-center max-w-xs px-2">
        <p
          className={cn(
            "text-xs font-mono font-black tracking-widest uppercase",
            isTransmitting
              ? "text-primary"
              : isBusy
              ? "text-warning"
              : isError
              ? "text-destructive"
              : "text-foreground"
          )}
        >
          {label}
        </p>
        <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
          {sublabel}
        </p>
      </div>
    </div>
  );
}

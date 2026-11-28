"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Mic, MicOff, Radio } from "lucide-react";

export type PTTState = "idle" | "pressing" | "transmitting" | "disabled";

export interface PTTButtonVisualProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  state?: PTTState;
  onStateChange?: (state: PTTState) => void;
  channelName?: string;
}

export function PTTButtonVisual({
  state = "idle",
  channelName = "CH 01 — LEAD",
  className,
  disabled,
  ...props
}: PTTButtonVisualProps) {
  const isTransmitting = state === "transmitting" || state === "pressing";
  const isDisabled = disabled || state === "disabled";

  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 select-none", className)}>
      <div className="relative flex items-center justify-center">
        {/* Animated Sound Wave Echo Rings */}
        {isTransmitting && (
          <>
            <span className="absolute h-28 w-28 rounded-full border-2 border-primary/40 animate-ping opacity-75 pointer-events-none" />
            <span className="absolute h-32 w-32 rounded-full border border-primary/20 animate-pulse pointer-events-none" />
          </>
        )}

        {/* Primary Tactile Button */}
        <button
          type="button"
          disabled={isDisabled}
          className={cn(
            "relative flex h-24 w-24 md:h-28 md:wd-28 items-center justify-center rounded-full border-2 transition-all duration-150 active:scale-95 touch-press shadow-elevated focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/40",
            isTransmitting
              ? "bg-primary border-primary text-primary-foreground shadow-glowActive scale-95"
              : "bg-surface-elevated border-border text-foreground hover:border-primary/50 hover:bg-surface-elevated/90 active:bg-primary/20",
            isDisabled && "opacity-40 cursor-not-allowed border-border"
          )}
          {...props}
        >
          <div className="flex flex-col items-center justify-center">
            {isDisabled ? (
              <MicOff className="h-8 w-8 text-muted-foreground" />
            ) : isTransmitting ? (
              <Radio className="h-8 w-8 animate-pulse text-primary-foreground" />
            ) : (
              <Mic className="h-8 w-8 text-primary" />
            )}
            <span
              className={cn(
                "text-[10px] font-black tracking-widest uppercase mt-1 font-mono",
                isTransmitting ? "text-primary-foreground" : "text-foreground"
              )}
            >
              {isTransmitting ? "TRANSMIT" : "HOLD PTT"}
            </span>
          </div>
        </button>
      </div>

      {/* Audio Channel Subtitle */}
      <div className="text-center">
        <span className="text-xs font-mono font-bold text-foreground block">
          {channelName}
        </span>
        <span className="text-[10px] text-muted-foreground uppercase tracking-wider block mt-0.5">
          {isTransmitting ? "Channel Open — Broadcasting" : "Push-To-Talk Visual Primitive"}
        </span>
      </div>
    </div>
  );
}

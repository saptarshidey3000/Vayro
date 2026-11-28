"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Radio } from "lucide-react";

export interface RadioChannel {
  id: string;
  channelNumber: string;
  name: string;
  activeDrivers: number;
}

export interface RadioButtonProps {
  channels: RadioChannel[];
  activeChannelId: string;
  onSelectChannel: (id: string) => void;
  className?: string;
}

export function RadioButton({
  channels,
  activeChannelId,
  onSelectChannel,
  className,
}: RadioButtonProps) {
  return (
    <div className={cn("flex flex-col gap-2 w-full", className)}>
      <div className="flex items-center justify-between px-1">
        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Radio className="h-3 w-3 text-primary" />
          VOICE CHANNELS
        </span>
        <span className="text-[10px] font-mono text-muted-foreground">VAYRO AUDIO</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {channels.map((ch) => {
          const isSelected = ch.id === activeChannelId;
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => onSelectChannel(ch.id)}
              className={cn(
                "flex items-center justify-between p-3 rounded-[var(--radius)] border text-left transition-all duration-150 touch-press",
                isSelected
                  ? "bg-surface-elevated border-primary/60 text-foreground shadow-glow"
                  : "bg-surface border-border text-muted-foreground hover:bg-surface-elevated/50 hover:text-foreground"
              )}
            >
              <div className="flex items-center gap-3">
                <span
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-[var(--radius-xs)] font-mono text-xs font-bold border",
                    isSelected
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background border-border text-muted-foreground"
                  )}
                >
                  {ch.channelNumber}
                </span>
                <span className="text-xs font-bold text-foreground">{ch.name}</span>
              </div>
              <span className="text-[10px] font-mono text-muted-foreground">
                {ch.activeDrivers} online
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

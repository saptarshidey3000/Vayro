"use client";

import * as React from "react";
import { RealtimeConnectionStatus } from "../types";
import { cn } from "@/lib/utils";
import { RefreshCw, AlertCircle } from "lucide-react";

export interface RealtimeStatusPillProps {
  status: RealtimeConnectionStatus;
  isCloudBackend?: boolean;
  onRetry?: () => void;
  className?: string;
}

export function RealtimeStatusPill({
  status,
  isCloudBackend = true,
  onRetry,
  className,
}: RealtimeStatusPillProps) {
  // If not on cloud backend, display local mode indicator
  if (!isCloudBackend) {
    return (
      <div
        className={cn(
          "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono tracking-wider",
          "border border-neutral-800 bg-neutral-900/60 text-neutral-400",
          className
        )}
        title="Local in-browser mode. Cross-device sync requires Supabase configuration."
      >
        <span className="w-1.5 h-1.5 rounded-full bg-neutral-500" />
        <span>LOCAL SYNC</span>
      </div>
    );
  }

  const config = {
    CONNECTED: {
      label: "LIVE SYNC",
      dotClass: "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.7)]",
      containerClass: "border-emerald-500/25 bg-emerald-950/20 text-emerald-400",
      icon: null,
    },
    CONNECTING: {
      label: "CONNECTING",
      dotClass: "bg-amber-400 animate-pulse shadow-[0_0_6px_rgba(251,191,36,0.5)]",
      containerClass: "border-amber-500/25 bg-amber-950/20 text-amber-300",
      icon: <RefreshCw className="w-2.5 h-2.5 animate-spin" />,
    },
    RECONNECTING: {
      label: "RECONNECTING",
      dotClass: "bg-amber-400 animate-ping",
      containerClass: "border-amber-500/30 bg-amber-950/30 text-amber-300 cursor-pointer hover:bg-amber-900/40",
      icon: <RefreshCw className="w-2.5 h-2.5 animate-spin" />,
    },
    DISCONNECTED: {
      label: "SYNC PAUSED",
      dotClass: "bg-neutral-500",
      containerClass: "border-neutral-800 bg-neutral-900/60 text-neutral-400",
      icon: null,
    },
    ERROR: {
      label: "SYNC ERROR",
      dotClass: "bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.7)]",
      containerClass: "border-rose-500/30 bg-rose-950/30 text-rose-400 cursor-pointer hover:bg-rose-900/40",
      icon: <AlertCircle className="w-2.5 h-2.5" />,
    },
  }[status];

  const isClickable = (status === "ERROR" || status === "RECONNECTING") && Boolean(onRetry);

  return (
    <button
      type="button"
      onClick={isClickable ? onRetry : undefined}
      disabled={!isClickable}
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono tracking-wider font-semibold transition-all",
        "border backdrop-blur-sm select-none",
        config.containerClass,
        isClickable && "active:scale-95",
        className
      )}
      title={
        isClickable
          ? "Click to retry realtime connection"
          : `Convoy realtime channel status: ${status}`
      }
    >
      {config.icon || (
        <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", config.dotClass)} />
      )}
      <span>{config.label}</span>
    </button>
  );
}

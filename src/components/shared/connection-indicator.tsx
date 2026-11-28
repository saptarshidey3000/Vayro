import * as React from "react";
import { cn } from "@/lib/utils";
import { Wifi, Radio } from "lucide-react";

export interface ConnectionIndicatorProps
  extends React.HTMLAttributes<HTMLDivElement> {
  signalStrength?: 1 | 2 | 3 | 4; // 1 to 4 bars
  pingMs?: number;
  gpsStatus?: "locked" | "searching" | "lost";
  compact?: boolean;
}

export function ConnectionIndicator({
  signalStrength = 4,
  pingMs = 28,
  gpsStatus = "locked",
  compact = false,
  className,
  ...props
}: ConnectionIndicatorProps) {
  const gpsConfig = {
    locked: { label: "3D LOCK", color: "text-success", dot: "bg-success" },
    searching: { label: "SEARCHING", color: "text-warning", dot: "bg-warning animate-pulse" },
    lost: { label: "NO SIGNAL", color: "text-destructive", dot: "bg-destructive" },
  }[gpsStatus];

  return (
    <div
      className={cn(
        "inline-flex items-center gap-3 rounded-[var(--radius-sm)] border border-border/80 bg-surface/90 px-3 py-1.5 text-xs text-foreground shadow-sm",
        className
      )}
      {...props}
    >
      {/* Cellular Signal Bars */}
      <div className="flex items-end gap-0.5 h-3.5" title={`Cellular Signal: ${signalStrength}/4`}>
        {[1, 2, 3, 4].map((bar) => (
          <span
            key={bar}
            className={cn(
              "w-1 rounded-t-xs transition-colors",
              bar <= signalStrength ? "bg-primary" : "bg-border/60",
              bar === 1 && "h-1.5",
              bar === 2 && "h-2",
              bar === 3 && "h-2.5",
              bar === 4 && "h-3.5"
            )}
          />
        ))}
      </div>

      {/* Latency Telemetry */}
      {typeof pingMs === "number" && (
        <span className="font-mono text-[11px] tabular-nums font-semibold text-muted-foreground flex items-center gap-1">
          <Wifi className="h-3 w-3 text-muted-foreground/80" />
          {pingMs}ms
        </span>
      )}

      {/* GPS Status */}
      {!compact && (
        <div className="flex items-center gap-1.5 border-l border-border/80 pl-2.5">
          <Radio className={cn("h-3 w-3", gpsConfig.color)} />
          <span className={cn("text-[10px] font-bold tracking-wider uppercase font-mono", gpsConfig.color)}>
            GPS {gpsConfig.label}
          </span>
        </div>
      )}
    </div>
  );
}

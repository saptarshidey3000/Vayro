import * as React from "react";
import { cn } from "@/lib/utils";
import { Gauge } from "lucide-react";

export interface SpeedDisplayProps extends React.HTMLAttributes<HTMLDivElement> {
  speed: number;
  unit?: "km/h" | "mph";
  limit?: number;
  label?: string;
  size?: "sm" | "default" | "lg";
}

export function SpeedDisplay({
  speed,
  unit = "km/h",
  limit,
  label = "CONVOY SPEED",
  size = "default",
  className,
  ...props
}: SpeedDisplayProps) {
  const isOverLimit = typeof limit === "number" && speed > limit;

  const sizeClasses = {
    sm: "text-2xl",
    default: "text-4xl md:text-5xl",
    lg: "text-5xl md:text-6xl",
  }[size];

  return (
    <div
      className={cn(
        "flex flex-col p-4 rounded-[var(--radius-md)] border border-border bg-card relative overflow-hidden",
        isOverLimit && "border-destructive/60",
        className
      )}
      {...props}
    >
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase flex items-center gap-1">
          <Gauge className="h-3 w-3 text-primary" />
          {label}
        </span>
        {limit && (
          <span
            className={cn(
              "px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border",
              isOverLimit
                ? "border-destructive bg-destructive/10 text-destructive animate-pulse"
                : "border-border bg-surface text-muted-foreground"
            )}
          >
            LIMIT {limit}
          </span>
        )}
      </div>

      <div className="flex items-baseline gap-1.5">
        <span
          className={cn(
            "font-mono font-black tabular-nums tracking-tight",
            isOverLimit ? "text-destructive" : "text-foreground",
            sizeClasses
          )}
        >
          {speed}
        </span>
        <span className="text-xs md:text-sm font-semibold uppercase text-muted-foreground font-mono">
          {unit}
        </span>
      </div>
    </div>
  );
}

import * as React from "react";
import { cn } from "@/lib/utils";
import { ArrowUp, ArrowDown } from "lucide-react";

export interface DistanceDisplayProps extends React.HTMLAttributes<HTMLDivElement> {
  value: number | string;
  unit?: "m" | "km" | "mi" | "ft";
  delta?: {
    value: number | string;
    direction: "ahead" | "behind";
  };
  label?: string;
  size?: "sm" | "default" | "lg";
}

export function DistanceDisplay({
  value,
  unit = "km",
  delta,
  label = "CONVOY GAP",
  size = "default",
  className,
  ...props
}: DistanceDisplayProps) {
  const sizeClasses = {
    sm: "text-xl",
    default: "text-2xl md:text-3xl",
    lg: "text-4xl md:text-5xl",
  }[size];

  return (
    <div
      className={cn(
        "flex flex-col p-4 rounded-[var(--radius-md)] border border-border bg-card",
        className
      )}
      {...props}
    >
      {label && (
        <span className="text-[10px] font-bold tracking-wider text-muted-foreground uppercase mb-1">
          {label}
        </span>
      )}
      <div className="flex items-baseline gap-1.5">
        <span className={cn("font-mono font-black tabular-nums text-foreground tracking-tight", sizeClasses)}>
          {value}
        </span>
        <span className="text-xs md:text-sm font-semibold uppercase text-muted-foreground font-mono">
          {unit}
        </span>
      </div>
      {delta && (
        <div
          className={cn(
            "flex items-center gap-1 text-xs font-mono font-semibold mt-1",
            delta.direction === "ahead" ? "text-success" : "text-warning"
          )}
        >
          {delta.direction === "ahead" ? (
            <ArrowUp className="h-3.5 w-3.5" />
          ) : (
            <ArrowDown className="h-3.5 w-3.5" />
          )}
          <span>
            {delta.value} {delta.direction}
          </span>
        </div>
      )}
    </div>
  );
}

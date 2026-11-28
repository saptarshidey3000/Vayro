import * as React from "react";
import { cn } from "@/lib/utils";

export interface LiveIndicatorProps extends React.HTMLAttributes<HTMLDivElement> {
  label?: string;
  active?: boolean;
}

export function LiveIndicator({
  label = "LIVE CONVOY",
  active = true,
  className,
  ...props
}: LiveIndicatorProps) {
  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 shadow-glow",
        !active && "border-border/60 bg-surface text-muted-foreground shadow-none",
        className
      )}
      {...props}
    >
      <span className="relative flex h-2 w-2">
        {active && (
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
        )}
        <span
          className={cn(
            "relative inline-flex rounded-full h-2 w-2",
            active ? "bg-primary" : "bg-muted-foreground"
          )}
        />
      </span>
      <span
        className={cn(
          "text-[10px] font-black tracking-widest uppercase font-mono",
          active ? "text-primary" : "text-muted-foreground"
        )}
      >
        {label}
      </span>
    </div>
  );
}

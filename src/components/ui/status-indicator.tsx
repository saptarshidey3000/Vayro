import * as React from "react";
import { cn } from "@/lib/utils";

export interface StatusIndicatorProps
  extends React.HTMLAttributes<HTMLSpanElement> {
  status?: "online" | "warning" | "danger" | "info" | "offline";
  pulse?: boolean;
  label?: string;
  size?: "sm" | "default" | "lg";
}

const StatusIndicator = React.forwardRef<HTMLSpanElement, StatusIndicatorProps>(
  ({ className, status = "online", pulse = false, label, size = "default", ...props }, ref) => {
    const statusColors = {
      online: "bg-success",
      warning: "bg-warning",
      danger: "bg-destructive",
      info: "bg-info",
      offline: "bg-muted-foreground/60",
    };

    const pulseGlow = {
      online: "bg-success/30",
      warning: "bg-warning/30",
      danger: "bg-destructive/30",
      info: "bg-info/30",
      offline: "transparent",
    };

    const sizeClasses = {
      sm: "h-2 w-2",
      default: "h-2.5 w-2.5",
      lg: "h-3.5 w-3.5",
    };

    return (
      <span
        ref={ref}
        className={cn("inline-flex items-center gap-2", className)}
        {...props}
      >
        <span className="relative flex items-center justify-center">
          {pulse && status !== "offline" && (
            <span
              className={cn(
                "absolute animate-ping rounded-full opacity-75",
                sizeClasses[size],
                pulseGlow[status]
              )}
            />
          )}
          <span
            className={cn(
              "relative rounded-full shadow-sm",
              sizeClasses[size],
              statusColors[status]
            )}
          />
        </span>
        {label && (
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground select-none">
            {label}
          </span>
        )}
      </span>
    );
  }
);
StatusIndicator.displayName = "StatusIndicator";

export { StatusIndicator };

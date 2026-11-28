import * as React from "react";
import { cn } from "@/lib/utils";

export interface VayroLogoProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "full" | "wordmark" | "compact";
  size?: "sm" | "md" | "lg" | "xl";
}

export function VayroLogo({
  variant = "full",
  size = "md",
  className,
  ...props
}: VayroLogoProps) {
  const sizeConfig = {
    sm: {
      wordmark: "text-lg tracking-widest",
      dot: "h-1.5 w-1.5",
      tagline: "text-[9px] tracking-[0.2em]",
      gap: "gap-0.5",
    },
    md: {
      wordmark: "text-2xl tracking-[0.18em]",
      dot: "h-2 w-2",
      tagline: "text-[11px] tracking-[0.22em]",
      gap: "gap-1",
    },
    lg: {
      wordmark: "text-3xl md:text-4xl tracking-[0.2em]",
      dot: "h-2.5 w-2.5",
      tagline: "text-xs md:text-sm tracking-[0.25em]",
      gap: "gap-1.5",
    },
    xl: {
      wordmark: "text-4xl md:text-5xl lg:text-6xl tracking-[0.22em]",
      dot: "h-3.5 w-3.5",
      tagline: "text-sm md:text-base tracking-[0.28em]",
      gap: "gap-2",
    },
  }[size];

  return (
    <div
      className={cn(
        "inline-flex flex-col items-start select-none font-sans",
        sizeConfig.gap,
        className
      )}
      {...props}
    >
      <div className="flex items-center">
        <span
          className={cn(
            "font-black text-foreground uppercase leading-none font-mono",
            sizeConfig.wordmark
          )}
        >
          VAYRO
        </span>
        <span
          className={cn(
            "rounded-full bg-primary inline-block ml-1 shadow-glow animate-pulse",
            sizeConfig.dot
          )}
          aria-hidden="true"
        />
      </div>
      {variant === "full" && (
        <span
          className={cn(
            "font-semibold uppercase text-muted-foreground leading-none",
            sizeConfig.tagline
          )}
        >
          MOVE AS ONE.
        </span>
      )}
    </div>
  );
}

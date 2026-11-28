import * as React from "react";
import { cn } from "@/lib/utils";

export interface SectionHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  action?: React.ReactNode;
}

export function SectionHeader({
  title,
  subtitle,
  badge,
  action,
  className,
  ...props
}: SectionHeaderProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 pb-3 mb-4 border-b border-border/60",
        className
      )}
      {...props}
    >
      <div className="flex flex-col">
        <div className="flex items-center gap-2.5">
          <span className="h-2 w-2 rounded-full bg-primary shrink-0" aria-hidden="true" />
          <h2 className="text-base md:text-lg font-bold tracking-tight text-foreground uppercase">
            {title}
          </h2>
          {badge}
        </div>
        {subtitle && (
          <p className="text-xs text-muted-foreground mt-0.5 ml-4.5">{subtitle}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

import * as React from "react";
import { cn } from "@/lib/utils";

export interface AvatarGroupProps extends React.HTMLAttributes<HTMLDivElement> {
  max?: number;
  total?: number;
  children: React.ReactNode;
}

export function AvatarGroup({ max = 4, total, children, className, ...props }: AvatarGroupProps) {
  const childrenArray = React.Children.toArray(children);
  const visibleAvatars = childrenArray.slice(0, max);
  const remaining = total !== undefined ? total - max : childrenArray.length - max;

  return (
    <div className={cn("flex items-center -space-x-2.5 overflow-hidden p-0.5", className)} {...props}>
      {visibleAvatars.map((child, index) => (
        <div key={index} className="ring-2 ring-background rounded-full transition-transform hover:translate-y-[-2px] hover:z-10">
          {child}
        </div>
      ))}
      {remaining > 0 && (
        <div className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface border border-border text-xs font-bold text-muted-foreground ring-2 ring-background">
          +{remaining}
        </div>
      )}
    </div>
  );
}

import * as React from "react";
import { cn } from "@/lib/utils";

export interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  size?: "sm" | "default" | "lg" | "xl";
  online?: boolean;
}

export function Avatar({ className, size = "default", online, children, ...props }: AvatarProps) {
  const sizeClasses = {
    sm: "h-8 w-8 text-xs",
    default: "h-10 w-10 text-sm",
    lg: "h-12 w-12 text-base",
    xl: "h-16 w-16 text-xl",
  };

  return (
    <div
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-full bg-surface-elevated border border-border font-semibold text-foreground overflow-hidden select-none",
        sizeClasses[size],
        className
      )}
      {...props}
    >
      {children}
      {typeof online === "boolean" && (
        <span
          className={cn(
            "absolute bottom-0 right-0 block rounded-full ring-2 ring-background",
            online ? "bg-success" : "bg-muted-foreground",
            size === "sm" ? "h-2 w-2" : size === "xl" ? "h-3.5 w-3.5" : "h-2.5 w-2.5"
          )}
        />
      )}
    </div>
  );
}

export function AvatarImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [error, setError] = React.useState(false);
  if (error) return null;

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={alt}
      onError={() => setError(true)}
      className={cn("h-full w-full object-cover", className)}
    />
  );
}

export function AvatarFallback({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("font-bold tracking-wider uppercase text-foreground", className)}>
      {children}
    </span>
  );
}

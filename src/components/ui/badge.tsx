import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default:
          "border-primary/30 bg-primary/10 text-primary hover:bg-primary/20",
        secondary:
          "border-border bg-surface-elevated text-secondary-foreground hover:bg-surface-elevated/80",
        outline:
          "border-border text-foreground hover:bg-secondary",
        success:
          "border-success/30 bg-success/10 text-success hover:bg-success/20",
        warning:
          "border-warning/30 bg-warning/10 text-warning hover:bg-warning/20",
        destructive:
          "border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/20",
        info:
          "border-info/30 bg-info/10 text-info hover:bg-info/20",
        glass:
          "border-border/60 glass-surface text-foreground",
      },
      size: {
        sm: "px-2 py-0.2 text-[10px]",
        default: "px-2.5 py-0.5 text-xs",
        lg: "px-3 py-1 text-xs font-bold uppercase tracking-wider",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {
  dot?: boolean;
}

function Badge({ className, variant, size, dot, children, ...props }: BadgeProps) {
  const dotColorClass = {
    default: "bg-primary",
    secondary: "bg-muted-foreground",
    outline: "bg-foreground",
    success: "bg-success",
    warning: "bg-warning",
    destructive: "bg-destructive",
    info: "bg-info",
    glass: "bg-primary",
  }[variant || "default"];

  return (
    <div className={cn(badgeVariants({ variant, size }), className)} {...props}>
      {dot && <span className={cn("h-1.5 w-1.5 rounded-full", dotColorClass)} />}
      <span>{children}</span>
    </div>
  );
}

export { Badge, badgeVariants };

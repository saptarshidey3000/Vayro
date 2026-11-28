import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius)] text-sm font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-40 active:scale-[0.98] touch-press",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground font-semibold shadow-sm hover:bg-primary/90 active:bg-primary/80",
        destructive:
          "bg-destructive text-destructive-foreground font-semibold shadow-sm hover:bg-destructive/90 active:bg-destructive/80",
        outline:
          "border border-border bg-transparent text-foreground hover:bg-secondary hover:border-border/80 hover:text-foreground active:bg-secondary/70",
        secondary:
          "bg-secondary text-secondary-foreground border border-border/80 hover:bg-secondary/80 active:bg-secondary/60",
        ghost:
          "hover:bg-secondary/70 text-foreground active:bg-secondary",
        link:
          "text-primary underline-offset-4 hover:underline p-0 h-auto font-normal",
        glass:
          "glass-surface text-foreground hover:bg-secondary/40 active:bg-secondary/60 border border-border/60",
      },
      size: {
        sm: "h-9 rounded-[var(--radius-sm)] px-3 text-xs",
        default: "h-11 px-5 text-sm", // 44px touch target minimum
        lg: "h-12 rounded-[var(--radius)] px-8 text-base font-semibold", // 48px preferred automotive target
        xl: "h-14 rounded-[var(--radius-md)] px-10 text-lg font-bold tracking-wide", // 56px large mobile touch
        icon: "h-11 w-11 rounded-[var(--radius)] p-0 shrink-0",
        iconLg: "h-12 w-12 rounded-[var(--radius-md)] p-0 shrink-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading = false, leftIcon, rightIcon, children, disabled, ...props }, ref) => {
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={disabled || loading}
        {...props}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin text-current shrink-0" />
        ) : (
          leftIcon && <span className="shrink-0">{leftIcon}</span>
        )}
        <span>{children}</span>
        {!loading && rightIcon && <span className="shrink-0">{rightIcon}</span>}
      </button>
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };

"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Check } from "lucide-react";

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "onChange"> {
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  label?: string;
  description?: string;
}

const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, checked = false, onCheckedChange, label, description, disabled, id, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id || generatedId;

    return (
      <label
        htmlFor={inputId}
        className={cn(
          "inline-flex items-start gap-3 cursor-pointer select-none group touch-press",
          disabled && "cursor-not-allowed opacity-40",
          className
        )}
      >
        <div className="relative flex items-center justify-center mt-0.5">
          <input
            type="checkbox"
            id={inputId}
            checked={checked}
            onChange={(e) => onCheckedChange?.(e.target.checked)}
            disabled={disabled}
            className="sr-only peer"
            ref={ref}
            {...props}
          />
          <div
            className={cn(
              "h-5 w-5 rounded-[var(--radius-xs)] border border-border bg-surface transition-all duration-150 flex items-center justify-center peer-focus-visible:ring-2 peer-focus-visible:ring-ring",
              checked
                ? "bg-primary border-primary text-primary-foreground"
                : "group-hover:border-border/80"
            )}
          >
            {checked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
          </div>
        </div>
        {(label || description) && (
          <div className="flex flex-col">
            {label && (
              <span className="text-sm font-medium text-foreground leading-tight">
                {label}
              </span>
            )}
            {description && (
              <span className="text-xs text-muted-foreground mt-0.5 leading-normal">
                {description}
              </span>
            )}
          </div>
        )}
      </label>
    );
  }
);
Checkbox.displayName = "Checkbox";

export { Checkbox };

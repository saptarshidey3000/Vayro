"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export interface ToastProps {
  id?: string;
  title: string;
  description?: string;
  type?: "default" | "success" | "warning" | "destructive" | "info";
  duration?: number;
  onClose?: () => void;
}

export function Toast({ title, description, type = "default", onClose }: ToastProps) {
  const icons = {
    default: <Info className="h-4 w-4 text-foreground" />,
    success: <CheckCircle2 className="h-4 w-4 text-success" />,
    warning: <AlertCircle className="h-4 w-4 text-warning" />,
    destructive: <AlertCircle className="h-4 w-4 text-destructive" />,
    info: <Info className="h-4 w-4 text-info" />,
  };

  const borders = {
    default: "border-border",
    success: "border-success/40",
    warning: "border-warning/40",
    destructive: "border-destructive/40",
    info: "border-info/40",
  };

  return (
    <div
      role="status"
      className={cn(
        "relative flex items-start gap-3 w-full max-w-sm rounded-[var(--radius-md)] border bg-surface-elevated/95 backdrop-blur-md p-4 shadow-elevated transition-all duration-200",
        borders[type]
      )}
    >
      <div className="shrink-0 mt-0.5">{icons[type]}</div>
      <div className="flex-1">
        <h6 className="text-sm font-semibold text-foreground leading-tight">{title}</h6>
        {description && (
          <p className="text-xs text-muted-foreground mt-1 leading-normal">{description}</p>
        )}
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 text-muted-foreground hover:text-foreground transition-colors p-1 -mr-1"
          aria-label="Close notification"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

"use client";

import * as React from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { LocationPermissionState } from "../types";
import { Navigation, ShieldCheck, AlertTriangle, X } from "lucide-react";

export interface LocationPermissionCardProps {
  state: LocationPermissionState;
  errorMessage?: string | null;
  onStartSharing: () => void;
  onDismiss?: () => void;
}

export function LocationPermissionCard({
  state,
  errorMessage,
  onStartSharing,
  onDismiss,
}: LocationPermissionCardProps) {
  const isDenied = state === "PERMISSION_DENIED";
  const isRequesting = state === "REQUESTING_PERMISSION";
  const isSensorIssue =
    state === "GPS_UNAVAILABLE" || state === "NETWORK_UNAVAILABLE" || state === "ERROR";

  return (
    <Card className="p-5 border-border bg-surface-elevated shadow-2xl space-y-4 w-full max-w-md">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
              isDenied || isSensorIssue
                ? "bg-destructive/10 border-destructive/30 text-destructive"
                : "bg-primary/15 border-primary/40 text-primary"
            }`}
          >
            {isDenied || isSensorIssue ? (
              <AlertTriangle className="h-5 w-5" />
            ) : (
              <Navigation className="h-5 w-5" />
            )}
          </div>
          <div>
            <h3 className="text-base font-bold text-foreground">
              {isDenied
                ? "Location Access Blocked"
                : isSensorIssue
                ? "Location Sensor Attention"
                : "Share Live Convoy Position"}
            </h3>
            <p className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground">
              Explicit Driver Consent
            </p>
          </div>
        </div>

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface transition-colors"
            aria-label="Close location consent prompt"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {errorMessage && (
        <div className="p-3 rounded-lg border border-destructive/30 bg-destructive/10 text-xs text-destructive leading-relaxed">
          {errorMessage}
        </div>
      )}

      <div className="space-y-2.5 text-xs text-muted-foreground leading-relaxed">
        <p>
          VAYRO needs access to your device GPS to show your vehicle&apos;s live
          coordinates, speed, and heading on the shared convoy map.
        </p>
        <ul className="space-y-1.5 pl-1">
          <li className="flex items-start gap-2">
            <ShieldCheck className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <span>
              Visible <strong className="text-foreground">only</strong> to active
              members of this convoy room—never recorded as trip history.
            </span>
          </li>
          <li className="flex items-start gap-2">
            <ShieldCheck className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <span>
              You can tap <strong className="text-foreground">Stop Sharing</strong> at
              any time to wipe your live coordinates immediately.
            </span>
          </li>
        </ul>
        <p className="text-[11px] text-muted-foreground/80 border-t border-border/60 pt-2">
          Note: Browser PWAs pause live GPS transmission when the tab is hidden or
          your phone screen locks.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
        {onDismiss && (
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full sm:w-auto min-h-[48px]"
            onClick={onDismiss}
          >
            View Map Only
          </Button>
        )}
        <Button
          type="button"
          size="lg"
          className="w-full flex-1 min-h-[48px] font-bold shadow-glow"
          loading={isRequesting}
          onClick={onStartSharing}
          leftIcon={<Navigation className="h-4 w-4" />}
        >
          {isDenied ? "Retry Location Access" : "Start Location Sharing"}
        </Button>
      </div>
    </Card>
  );
}

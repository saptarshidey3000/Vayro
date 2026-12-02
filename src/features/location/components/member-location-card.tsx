"use client";

import * as React from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { VehicleAvatar } from "@/components/shared";
import { RoomMember } from "@/features/rooms/types";
import { LocationCoordinates, MemberLocation } from "../types";
import {
  calculateHaversineDistanceMeters,
  formatDistance,
  formatFreshnessAge,
  formatHeading,
  formatSpeed,
  getLocationFreshness,
} from "../utils/geo";
import { Compass, Gauge, MapPin, X } from "lucide-react";

export interface MemberLocationCardProps {
  member: RoomMember;
  location: MemberLocation | undefined;
  myLocation: LocationCoordinates | null;
  isCurrentUser: boolean;
  nowMs: number;
  onClose?: () => void;
}

export function MemberLocationCard({
  member,
  location,
  myLocation,
  isCurrentUser,
  nowMs,
  onClose,
}: MemberLocationCardProps) {
  const freshness = getLocationFreshness(location?.recordedAt, nowMs);
  const ageLabel = formatFreshnessAge(location?.recordedAt, nowMs);

  const isTargetValid = Boolean(
    location?.isSharing &&
      typeof location.latitude === "number" &&
      typeof location.longitude === "number"
  );

  // Only show distance between two valid non-stale positions (self is "SELF")
  const distanceMeters =
    !isCurrentUser && myLocation && isTargetValid && freshness !== "UNAVAILABLE"
      ? calculateHaversineDistanceMeters(myLocation, {
          latitude: location!.latitude,
          longitude: location!.longitude,
        })
      : null;

  const freshnessBadge = {
    FRESH: {
      label: `FRESH • ${ageLabel}`,
      className: "bg-primary/15 text-primary border-primary/40",
    },
    DELAYED: {
      label: `DELAYED • ${ageLabel}`,
      className: "bg-warning/15 text-warning border-warning/40",
    },
    STALE: {
      label: `STALE • ${ageLabel}`,
      className: "bg-destructive/15 text-destructive border-destructive/40",
    },
    UNAVAILABLE: {
      label: "NO SIGNAL",
      className: "bg-surface text-muted-foreground border-border",
    },
  }[freshness];

  return (
    <Card className="p-3.5 border-border bg-surface-elevated/95 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <VehicleAvatar
            type={member.vehicleType === "other" ? "truck" : member.vehicleType}
            accentColor={member.avatarColor}
            size="sm"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-bold text-sm text-foreground truncate">
                {member.displayName}
              </span>
              {isCurrentUser && (
                <Badge variant="outline" className="text-[9px] font-mono px-1.5 py-0 border-primary/40 text-primary">
                  YOU
                </Badge>
              )}
              {member.role !== "member" && (
                <Badge
                  variant={member.role === "lead" ? "default" : "warning"}
                  className="text-[9px] font-mono uppercase px-1.5 py-0"
                >
                  {member.role}
                </Badge>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground truncate">
              {member.vehicleLabel
                ? `${member.vehicleLabel} (${member.vehicleType})`
                : member.vehicleType.toUpperCase()}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${freshnessBadge.className}`}
          >
            {freshnessBadge.label}
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
              aria-label="Close member details"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Telemetry Grid */}
      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border/60">
        <div className="rounded-lg bg-surface/80 border border-border/60 px-2.5 py-2">
          <div className="flex items-center gap-1 text-[10px] font-mono uppercase text-muted-foreground">
            <MapPin className="h-3 w-3 text-primary" />
            <span>Distance</span>
          </div>
          <p className="text-sm font-mono font-bold tabular-nums text-foreground mt-0.5">
            {isCurrentUser
              ? "SELF"
              : freshness === "STALE"
              ? `${formatDistance(distanceMeters)}*`
              : formatDistance(distanceMeters)}
          </p>
        </div>

        <div className="rounded-lg bg-surface/80 border border-border/60 px-2.5 py-2">
          <div className="flex items-center gap-1 text-[10px] font-mono uppercase text-muted-foreground">
            <Gauge className="h-3 w-3 text-info" />
            <span>Speed</span>
          </div>
          <p className="text-sm font-mono font-bold tabular-nums text-foreground mt-0.5">
            {formatSpeed(location?.speed)}
          </p>
        </div>

        <div className="rounded-lg bg-surface/80 border border-border/60 px-2.5 py-2">
          <div className="flex items-center gap-1 text-[10px] font-mono uppercase text-muted-foreground">
            <Compass className="h-3 w-3 text-warning" />
            <span>Heading</span>
          </div>
          <p className="text-sm font-mono font-bold tabular-nums text-foreground mt-0.5 truncate">
            {formatHeading(location?.heading)}
          </p>
        </div>
      </div>
    </Card>
  );
}

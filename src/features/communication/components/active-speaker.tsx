"use client";

import * as React from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { VehicleAvatar } from "@/components/shared";
import { RoomMember } from "@/features/rooms/types";
import { RadioFloorState } from "../types";
import { Radio, Volume2 } from "lucide-react";

export interface ActiveSpeakerProps {
  floorState: RadioFloorState | null;
  members: RoomMember[];
  currentMemberId: string | null;
  isConnected: boolean;
}

export function ActiveSpeaker({
  floorState,
  members,
  currentMemberId,
  isConnected,
}: ActiveSpeakerProps) {
  const activeMember = React.useMemo(() => {
    if (!floorState?.isTransmitting || !floorState.speakerMemberId) return null;
    return members.find((m) => m.id === floorState.speakerMemberId) || null;
  }, [floorState, members]);

  const isSpeaking = Boolean(floorState?.isTransmitting && floorState.speakerCallsign);
  const isSelf = Boolean(activeMember && activeMember.id === currentMemberId);

  return (
    <Card
      className={`p-3.5 border transition-colors ${
        isSpeaking
          ? isSelf
            ? "border-primary/60 bg-primary/10"
            : "border-warning/60 bg-warning/10"
          : "border-border bg-surface-elevated/80"
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {activeMember ? (
            <VehicleAvatar
              type={activeMember.vehicleType === "other" ? "truck" : activeMember.vehicleType}
              accentColor={activeMember.avatarColor}
              size="sm"
            />
          ) : (
            <div className="h-9 w-9 rounded-full border border-border bg-surface flex items-center justify-center shrink-0">
              <Radio
                className={`h-4 w-4 ${isConnected ? "text-primary" : "text-muted-foreground"}`}
              />
            </div>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">
                {isSpeaking ? (isSelf ? "YOU ARE TRANSMITTING" : "INCOMING VOICE") : "CHANNEL CLEAR"}
              </span>
              {activeMember && activeMember.role !== "member" && (
                <Badge
                  variant={activeMember.role === "lead" ? "default" : "warning"}
                  className="text-[9px] font-mono uppercase px-1.5 py-0"
                >
                  {activeMember.role}
                </Badge>
              )}
            </div>
            <p className="text-sm font-bold text-foreground truncate mt-0.5">
              {isSpeaking
                ? floorState?.speakerCallsign || activeMember?.displayName
                : isConnected
                ? "Ready for Push-to-Talk"
                : "Radio Disconnected"}
            </p>
            {activeMember?.vehicleLabel && isSpeaking && (
              <p className="text-[11px] text-muted-foreground truncate">
                {activeMember.vehicleLabel}
              </p>
            )}
          </div>
        </div>

        <div className="shrink-0">
          {isSpeaking ? (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border ${
                isSelf
                  ? "bg-primary/20 text-primary border-primary/40"
                  : "bg-warning/20 text-warning border-warning/40"
              }`}
            >
              <Volume2 className="h-3.5 w-3.5 animate-pulse" />
              <span>ON AIR</span>
            </span>
          ) : (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-mono border border-border bg-surface text-muted-foreground">
              IDLE
            </span>
          )}
        </div>
      </div>
    </Card>
  );
}

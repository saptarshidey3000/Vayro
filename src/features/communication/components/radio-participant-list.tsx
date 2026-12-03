"use client";

import * as React from "react";
import { RoomMember } from "@/features/rooms/types";
import { VehicleAvatar } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { RadioFloorState } from "../types";
import { Mic, Radio, Users } from "lucide-react";

export interface RadioParticipantListProps {
  roomId: string;
  members: RoomMember[];
  currentMemberId: string | null;
  connectedIdentities: string[];
  floorState: RadioFloorState | null;
  livekitSpeakingIdentities: string[];
}

export function RadioParticipantList({
  members,
  currentMemberId,
  connectedIdentities,
  floorState,
  livekitSpeakingIdentities,
}: RadioParticipantListProps) {
  const connectedCount = connectedIdentities.length;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground">
          <Users className="h-3.5 w-3.5 text-primary" />
          <span>Radio Crew ({connectedCount} online / {members.length} total)</span>
        </div>
      </div>

      <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
        {members.map((member) => {
          const isSelf = member.id === currentMemberId;
          const isFloorOwner = Boolean(
            floorState?.isTransmitting && floorState.speakerMemberId === member.id
          );
          const isLiveKitSpeaking = Boolean(
            floorState?.isTransmitting &&
              floorState.speakerMemberId === member.id &&
              floorState.participantIdentity &&
              livekitSpeakingIdentities.includes(floorState.participantIdentity)
          );

          return (
            <div
              key={member.id}
              className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border transition-colors ${
                isFloorOwner
                  ? isSelf
                    ? "border-primary/60 bg-primary/10"
                    : "border-warning/60 bg-warning/10"
                  : "border-border/80 bg-surface-elevated/60"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <VehicleAvatar
                  type={member.vehicleType === "other" ? "truck" : member.vehicleType}
                  accentColor={member.avatarColor}
                  size="sm"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-foreground truncate">
                      {member.displayName}
                    </span>
                    {isSelf && (
                      <Badge
                        variant="outline"
                        className="text-[9px] font-mono px-1.5 py-0 border-primary/40 text-primary"
                      >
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
                  <p className="text-[10px] text-muted-foreground truncate">
                    {member.vehicleLabel || member.vehicleType.toUpperCase()}
                  </p>
                </div>
              </div>

              <div className="shrink-0">
                {isFloorOwner ? (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                      isSelf
                        ? "bg-primary/20 text-primary border-primary/40"
                        : "bg-warning/20 text-warning border-warning/40"
                    }`}
                  >
                    <Mic className={`h-3 w-3 ${isLiveKitSpeaking ? "animate-pulse" : ""}`} />
                    <span>{isSelf ? "TX" : "SPEAKING"}</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono text-muted-foreground border border-border/60 bg-surface">
                    <Radio className="h-3 w-3" />
                    <span>RX</span>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

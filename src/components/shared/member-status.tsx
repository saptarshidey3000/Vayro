import * as React from "react";
import { cn } from "@/lib/utils";
import { MemberStatusBadge, ConvoyMemberRole } from "@/components/ui/member-status-badge";
import { Volume2 } from "lucide-react";

export interface MemberStatusProps extends React.HTMLAttributes<HTMLDivElement> {
  callsign: string;
  role: ConvoyMemberRole;
  isOnline?: boolean;
  isSpeaking?: boolean;
  distanceDelta?: string;
  avatarNode?: React.ReactNode;
}

export function MemberStatus({
  callsign,
  role,
  isOnline = true,
  isSpeaking = false,
  distanceDelta,
  avatarNode,
  className,
  ...props
}: MemberStatusProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 p-3 rounded-[var(--radius-md)] border border-border bg-card transition-all duration-150",
        isSpeaking && "border-primary/60 shadow-glow bg-surface-elevated",
        className
      )}
      {...props}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="relative shrink-0">
          {avatarNode}
          {isSpeaking && (
            <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-glow animate-pulse">
              <Volume2 className="h-2.5 w-2.5" />
            </span>
          )}
        </div>
        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-foreground truncate">{callsign}</span>
            <MemberStatusBadge role={role} />
          </div>
          <span className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5">
            <span className={cn("h-1.5 w-1.5 rounded-full", isOnline ? "bg-success" : "bg-muted-foreground")} />
            {isSpeaking ? (
              <span className="text-primary font-semibold flex items-center gap-1 animate-pulse">
                Speaking...
              </span>
            ) : isOnline ? (
              "Online"
            ) : (
              "Offline"
            )}
          </span>
        </div>
      </div>

      {distanceDelta && (
        <div className="text-right shrink-0">
          <span className="text-xs font-mono font-bold tabular-nums text-foreground">
            {distanceDelta}
          </span>
          <span className="block text-[10px] text-muted-foreground uppercase font-medium">
            from lead
          </span>
        </div>
      )}
    </div>
  );
}

import * as React from "react";
import { cn } from "@/lib/utils";
import { Shield, Flag, User } from "lucide-react";

export type ConvoyMemberRole = "lead" | "tail" | "member";

export interface MemberStatusBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  role: ConvoyMemberRole;
  showIcon?: boolean;
}

export function MemberStatusBadge({ role, showIcon = true, className, ...props }: MemberStatusBadgeProps) {
  const roleConfig = {
    lead: {
      label: "LEAD",
      icon: <Shield className="h-3 w-3 text-primary" />,
      classes: "bg-primary/10 border-primary/40 text-primary",
    },
    tail: {
      label: "TAIL",
      icon: <Flag className="h-3 w-3 text-warning" />,
      classes: "bg-warning/10 border-warning/40 text-warning",
    },
    member: {
      label: "CREW",
      icon: <User className="h-3 w-3 text-muted-foreground" />,
      classes: "bg-surface-elevated border-border text-muted-foreground",
    },
  }[role];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-[var(--radius-xs)] border px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase select-none",
        roleConfig.classes,
        className
      )}
      {...props}
    >
      {showIcon && roleConfig.icon}
      <span>{roleConfig.label}</span>
    </span>
  );
}

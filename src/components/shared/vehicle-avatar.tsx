import * as React from "react";
import { cn } from "@/lib/utils";
import { Car, Bike, Truck, Navigation } from "lucide-react";

export type VehicleType = "car" | "motorcycle" | "suv" | "truck" | "lead";

export interface VehicleAvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  type?: VehicleType;
  accentColor?: string;
  initials?: string;
  size?: "sm" | "default" | "lg";
}

export function VehicleAvatar({
  type = "car",
  accentColor = "#36C995",
  initials,
  size = "default",
  className,
  ...props
}: VehicleAvatarProps) {
  const vehicleIcons = {
    car: <Car className="h-4 w-4" />,
    motorcycle: <Bike className="h-4 w-4" />,
    suv: <Car className="h-4 w-4" />,
    truck: <Truck className="h-4 w-4" />,
    lead: <Navigation className="h-4 w-4" />,
  };

  const sizeClasses = {
    sm: "h-9 w-9 text-xs",
    default: "h-11 w-11 text-sm",
    lg: "h-14 w-14 text-base",
  }[size];

  return (
    <div
      className={cn(
        "relative inline-flex items-center justify-center rounded-[var(--radius)] border border-border bg-surface-elevated font-mono font-bold text-foreground shadow-sm shrink-0 select-none",
        sizeClasses,
        className
      )}
      style={{
        boxShadow: `0 0 12px ${accentColor}25`,
        borderColor: `${accentColor}50`,
      }}
      {...props}
    >
      <span style={{ color: accentColor }}>
        {initials ? initials : vehicleIcons[type]}
      </span>
      {/* Accent vehicle dot */}
      <span
        className="absolute -bottom-1 -right-1 h-3 w-3 rounded-full border-2 border-background"
        style={{ backgroundColor: accentColor }}
      />
    </div>
  );
}

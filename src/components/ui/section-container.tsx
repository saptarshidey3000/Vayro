import * as React from "react";
import { cn } from "@/lib/utils";

export interface SectionContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  as?: React.ElementType;
}

export function SectionContainer({
  as: Component = "section",
  className,
  children,
  ...props
}: SectionContainerProps) {
  return (
    <Component
      className={cn("w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-8", className)}
      {...props}
    >
      {children}
    </Component>
  );
}

import * as React from "react";
import { cn } from "@/lib/utils";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";

export interface FormHelperProps extends React.HTMLAttributes<HTMLParagraphElement> {
  type?: "error" | "warning" | "success" | "info";
}

const FormHelper = React.forwardRef<HTMLParagraphElement, FormHelperProps>(
  ({ className, type = "info", children, ...props }, ref) => {
    if (!children) return null;

    const icons = {
      error: <AlertCircle className="h-3.5 w-3.5 shrink-0 text-destructive" />,
      warning: <AlertCircle className="h-3.5 w-3.5 shrink-0 text-warning" />,
      success: <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />,
      info: <Info className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />,
    };

    const colorClasses = {
      error: "text-destructive",
      warning: "text-warning",
      success: "text-success",
      info: "text-muted-foreground",
    };

    return (
      <p
        ref={ref}
        className={cn("flex items-center gap-1.5 text-xs font-medium mt-1.5", colorClasses[type], className)}
        {...props}
      >
        {icons[type]}
        <span>{children}</span>
      </p>
    );
  }
);
FormHelper.displayName = "FormHelper";

export { FormHelper };

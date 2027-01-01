import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        default: "border-teal-200/80 bg-teal-50 text-teal-800",
        secondary: "border-slate-200/80 bg-slate-100 text-slate-700",
        destructive: "border-red-200/80 bg-red-50 text-red-700",
        warning: "border-amber-200/80 bg-amber-50 text-amber-800",
        success: "border-emerald-200/80 bg-emerald-50 text-emerald-700",
        outline: "border-slate-200 bg-white text-slate-700",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants };

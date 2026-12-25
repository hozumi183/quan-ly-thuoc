import React from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { StockTransactionType } from "@/lib/services/transaction-service";

const TYPE_CONFIG: Record<
  StockTransactionType,
  { label: string; className: string }
> = {
  IMPORT: {
    label: "Nhập hàng mới",
    className: "border-blue-200 bg-blue-50 text-blue-700",
  },
  OPENING_STOCK: {
    label: "Tồn đầu kỳ",
    className: "border-violet-200 bg-violet-50 text-violet-700",
  },
  AUDIT: {
    label: "Kiểm kê điều chỉnh",
    className: "border-amber-200 bg-amber-50 text-amber-800",
  },
  EXPORT: {
    label: "Xuất bán",
    className: "border-slate-200 bg-slate-100 text-slate-700",
  },
  VOID: {
    label: "Hủy hóa đơn",
    className: "border-red-200 bg-red-50 text-red-700",
  },
};

export function TransactionTypeBadge({
  type,
  className,
  children,
}: {
  type: StockTransactionType;
  className?: string;
  children?: React.ReactNode;
}) {
  const cfg = TYPE_CONFIG[type] ?? TYPE_CONFIG.IMPORT;
  return (
    <Badge
      variant="outline"
      className={cn("whitespace-nowrap", cfg.className, className)}
    >
      {children}
      {cfg.label}
    </Badge>
  );
}

"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface CurrencyInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    "type" | "value" | "onChange"
  > {
  /** Giá trị số nguyên dạng chuỗi chữ số thuần (VD: "150000" hoặc "") */
  value: string;
  onValueChange: (rawDigits: string) => void;
}

function formatWithDots(rawDigits: string): string {
  if (!rawDigits) return "";
  const cleaned = rawDigits.replace(/\D/g, "");
  if (!cleaned) return "";
  const normalized = cleaned.replace(/^0+(?=\d)/, "");
  return Number(normalized).toLocaleString("vi-VN");
}

/**
 * Ô nhập tiền tệ VNĐ hiển thị phân cách hàng nghìn (VD: 150.000),
 * tự chặn lăn chuột (onWheel) và trả về chuỗi số nguyên thuần.
 */
export const CurrencyInput = React.forwardRef<
  HTMLInputElement,
  CurrencyInputProps
>(function CurrencyInput(
  { value, onValueChange, className, placeholder = "0", ...props },
  ref
) {
  const displayValue = React.useMemo(() => formatWithDots(value), [value]);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const digitsOnly = e.target.value.replace(/\D/g, "");
    if (!digitsOnly) {
      onValueChange("");
      return;
    }
    const normalized = digitsOnly.replace(/^0+(?=\d)/, "");
    onValueChange(normalized);
  }

  return (
    <Input
      ref={ref}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={displayValue}
      onChange={handleChange}
      onWheel={(e) => e.currentTarget.blur()}
      placeholder={placeholder}
      className={cn("text-right tabular-nums", className)}
      {...props}
    />
  );
});

import React from "react";
import { Loader2 } from "lucide-react";

export default function GlobalLoading() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        <span>Đang tải dữ liệu...</span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="h-24 rounded-xl border border-border bg-card/70 p-4"
          >
            <div className="h-3 w-24 rounded bg-muted" />
            <div className="mt-4 h-6 w-32 rounded bg-muted" />
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card/70 p-4 space-y-3">
        <div className="h-5 w-48 rounded bg-muted" />
        <div className="h-10 w-full rounded bg-muted/70" />
        <div className="h-10 w-full rounded bg-muted/50" />
        <div className="h-10 w-full rounded bg-muted/40" />
      </div>
    </div>
  );
}

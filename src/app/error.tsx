"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled app error:", error);
  }, [error]);

  return (
    <div className="min-h-[60vh] flex items-center justify-center p-4">
      <Card className="w-full max-w-md text-center">
        <CardHeader className="space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <CardTitle className="text-lg">
            Đã có sự cố khi tải dữ liệu
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Hệ thống tạm thời gặp gián đoạn kết nối hoặc lỗi xử lý. Bạn có thể
            thử tải lại ngay bên dưới.
          </p>
          <div className="flex items-center justify-center gap-2">
            <Button onClick={() => reset()}>
              <RotateCcw className="h-4 w-4" />
              Thử lại
            </Button>
            <Link href="/">
              <Button variant="outline">
                <Home className="h-4 w-4" />
                Về tổng quan
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

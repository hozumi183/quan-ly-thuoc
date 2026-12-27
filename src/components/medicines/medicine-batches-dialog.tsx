"use client";

import React from "react";
import type { MedicineWithStockDTO } from "@/lib/validations/medicine";
import { formatDate, formatVND } from "@/lib/utils";
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface MedicineBatchesDialogProps {
  medicine: MedicineWithStockDTO | null;
  isAdmin: boolean;
  onClose: () => void;
}

export function MedicineBatchesDialog({
  medicine,
  isAdmin,
  onClose,
}: MedicineBatchesDialogProps) {
  const batches = medicine?.batches ?? [];

  return (
    <Dialog
      open={Boolean(medicine)}
      onOpenChange={(open) => !open && onClose()}
      size="lg"
    >
      <DialogHeader onClose={onClose}>
        <DialogTitle>
          Chi tiết lô tồn kho — {medicine?.name}
        </DialogTitle>
        <DialogDescription>
          Mã thuốc: <span className="font-mono font-medium">{medicine?.code}</span>{" "}
          • Đơn vị: {medicine?.unit} • Sắp xếp theo thứ tự xuất FEFO (hạn gần nhất trước).
        </DialogDescription>
      </DialogHeader>

      <DialogBody className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-lg border border-border bg-muted/40 p-3">
            <p className="text-xs text-muted-foreground">Tồn kho khả dụng (còn hạn)</p>
            <p className="text-lg font-bold text-primary mt-0.5">
              {medicine?.validStock ?? 0} {medicine?.unit}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-muted/40 p-3">
            <p className="text-xs text-muted-foreground">Tồn kho đã hết hạn</p>
            <p
              className={`text-lg font-bold mt-0.5 ${
                (medicine?.expiredStock ?? 0) > 0
                  ? "text-red-600"
                  : "text-muted-foreground"
              }`}
            >
              {medicine?.expiredStock ?? 0} {medicine?.unit}
            </p>
          </div>
        </div>

        {batches.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
            Thuốc này chưa có lô nhập kho nào.
          </div>
        ) : (
          <div className="rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Số lô</TableHead>
                  <TableHead>Hạn sử dụng</TableHead>
                  <TableHead className="text-right">Còn tồn</TableHead>
                  {isAdmin && (
                    <TableHead className="text-right">Giá nhập</TableHead>
                  )}
                  <TableHead>Trạng thái</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {batches.map((batch) => (
                  <TableRow
                    key={batch.id}
                    className={batch.remainingQty === 0 ? "opacity-55" : undefined}
                  >
                    <TableCell className="font-mono text-xs font-medium">
                      {batch.batchNumber}
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      <div>{formatDate(batch.expiryDate)}</div>
                      {batch.remainingQty > 0 && !batch.isExpired && (
                        <div className="text-[11px] text-muted-foreground">
                          Còn {batch.daysUntilExpiry} ngày
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-medium">
                      {batch.remainingQty}
                      <span className="text-xs text-muted-foreground font-normal">
                        /{batch.initialQty}
                      </span>
                    </TableCell>
                    {isAdmin && (
                      <TableCell className="text-right text-xs whitespace-nowrap">
                        {formatVND(batch.importPrice ?? 0)}
                      </TableCell>
                    )}
                    <TableCell>
                      {batch.remainingQty === 0 ? (
                        <Badge variant="outline">Đã xuất hết</Badge>
                      ) : batch.isExpired ? (
                        <Badge variant="destructive">Hết hạn (Chặn bán)</Badge>
                      ) : batch.isExpiringSoon ? (
                        <Badge variant="warning">Sắp hết hạn</Badge>
                      ) : (
                        <Badge variant="success">Còn hạn</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </DialogBody>

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Đóng
        </Button>
      </DialogFooter>
    </Dialog>
  );
}

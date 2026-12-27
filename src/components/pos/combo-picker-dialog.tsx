"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Package,
  Search,
  CheckCircle2,
  AlertTriangle,
  ShoppingCart,
} from "lucide-react";
import type { DoseComboDTO } from "@/lib/validations/combo";
import type { PosMedicineDTO } from "@/lib/validations/sale";
import { formatVND, normalizeVietnamese } from "@/lib/utils";
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

interface ComboPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  combos: DoseComboDTO[];
  medicineMap: Map<string, PosMedicineDTO>;
  cartBaseQtyMap: Map<string, number>;
  isAdmin: boolean;
  onApplyCombo: (params: {
    combo: DoseComboDTO;
    days: number;
    appendDescriptionToNote: boolean;
  }) => void;
}

const QUICK_DAYS = [1, 2, 3, 5] as const;

export function ComboPickerDialog(props: ComboPickerDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange} size="lg">
      {props.open && <ComboPickerDialogContent {...props} />}
    </Dialog>
  );
}

function ComboPickerDialogContent({
  onOpenChange,
  combos,
  medicineMap,
  cartBaseQtyMap,
  isAdmin,
  onApplyCombo,
}: ComboPickerDialogProps) {
  const activeCombos = useMemo(
    () => combos.filter((c) => c.isActive),
    [combos]
  );

  const [search, setSearch] = useState("");
  const [selectedComboId, setSelectedComboId] = useState<string>(
    () => activeCombos[0]?.id ?? ""
  );
  const [daysInput, setDaysInput] = useState<string>("2");
  const [appendNote, setAppendNote] = useState(true);

  const filteredCombos = useMemo(() => {
    const nq = normalizeVietnamese(search);
    if (!nq) return activeCombos;
    return activeCombos.filter((c) => {
      const hay = normalizeVietnamese(
        `${c.name} ${c.description ?? ""} ${c.items.map((i) => i.medicineName).join(" ")}`
      );
      return hay.includes(nq);
    });
  }, [activeCombos, search]);

  const effectiveSelectedId = activeCombos.some((c) => c.id === selectedComboId)
    ? selectedComboId
    : (activeCombos[0]?.id ?? "");

  const selectedCombo = useMemo(
    () => activeCombos.find((c) => c.id === effectiveSelectedId) ?? null,
    [activeCombos, effectiveSelectedId]
  );

  const days = useMemo(() => {
    const parsed = Number.parseInt(daysInput, 10);
    if (Number.isNaN(parsed) || parsed < 1) return 1;
    return Math.min(30, parsed);
  }, [daysInput]);

  const previewRows = useMemo(() => {
    if (!selectedCombo) return [];
    return selectedCombo.items.map((item) => {
      const med = medicineMap.get(item.medicineId);
      const alreadyInCart = cartBaseQtyMap.get(item.medicineId) ?? 0;
      const neededBaseQty = item.quantity * days;
      const availableRemaining = Math.max(
        0,
        (med?.validStock ?? 0) - alreadyInCart
      );
      const isShort = !med || neededBaseQty > availableRemaining;

      const rate = item.conversionRate > 1 ? item.conversionRate : 1;
      const unitObj =
        rate > 1 && item.unitName
          ? med?.units.find(
              (u) => u.name.toLowerCase() === item.unitName!.toLowerCase()
            )
          : undefined;

      const linePrice =
        rate > 1 && unitObj && neededBaseQty % rate === 0
          ? (neededBaseQty / rate) * unitObj.sellPrice
          : neededBaseQty * (med?.sellPrice ?? item.medicineSellPrice);

      return {
        item,
        med,
        alreadyInCart,
        neededBaseQty,
        availableRemaining,
        isShort,
        linePrice,
      };
    });
  }, [selectedCombo, medicineMap, cartBaseQtyMap, days]);

  const estimatedTotal = useMemo(
    () => previewRows.reduce((sum, r) => sum + r.linePrice, 0),
    [previewRows]
  );

  const shortCount = previewRows.filter((r) => r.isShort).length;

  function handleConfirm() {
    if (!selectedCombo) return;
    onApplyCombo({
      combo: selectedCombo,
      days,
      appendDescriptionToNote: appendNote && Boolean(selectedCombo.description),
    });
    onOpenChange(false);
  }

  return (
    <>
      <DialogHeader onClose={() => onOpenChange(false)}>
        <DialogTitle className="flex items-center gap-2">
          <Package className="h-4 w-4 text-primary" />
          Bán cắt liều (Đơn liều mẫu / Combo)
        </DialogTitle>
        <DialogDescription>
          Chọn đơn liều mẫu và số ngày uống để hệ thống tự nhân số lượng từng
          thuốc vào giỏ hàng hiện tại.
        </DialogDescription>
      </DialogHeader>

      <DialogBody className="space-y-4">
        {activeCombos.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border py-10 px-4 text-center space-y-2">
            <p className="text-sm font-medium text-foreground">
              Chưa có đơn liều mẫu nào đang hoạt động.
            </p>
            <p className="text-xs text-muted-foreground">
              Tạo sẵn các đơn cắt liều phổ biến (cảm cúm, ho, đau dạ dày...) để
              chốt đơn tại quầy trong 1 chạm.
            </p>
            {isAdmin && (
              <div className="pt-2">
                <Link
                  href="/combos"
                  onClick={() => onOpenChange(false)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
                >
                  Tạo đơn liều mẫu ngay
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            {/* Danh sách đơn mẫu */}
            <div className="md:col-span-5 space-y-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm đơn liều mẫu..."
                  className="h-8 pl-8 text-xs"
                />
              </div>

              <div className="max-h-[300px] overflow-y-auto space-y-1.5 pr-0.5">
                {filteredCombos.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    Không tìm thấy đơn liều mẫu phù hợp.
                  </p>
                ) : (
                  filteredCombos.map((c) => {
                    const selected = c.id === effectiveSelectedId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setSelectedComboId(c.id)}
                        className={`w-full text-left rounded-lg border p-2.5 transition-colors cursor-pointer ${
                          selected
                            ? "border-primary bg-primary/5 shadow-xs"
                            : "border-border bg-card hover:bg-muted/40"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold leading-snug text-foreground">
                            {c.name}
                          </p>
                          <Badge
                            variant="secondary"
                            className="text-[10px] shrink-0"
                          >
                            {c.items.length} thuốc
                          </Badge>
                        </div>
                        {c.description && (
                          <p className="text-[11px] text-muted-foreground line-clamp-2 mt-1">
                            {c.description}
                          </p>
                        )}
                        <p className="text-[11px] font-medium text-primary mt-1">
                          ~{formatVND(c.estimatedDayTotal)} / 1 ngày
                        </p>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Chi tiết & chọn số ngày */}
            <div className="md:col-span-7 space-y-3">
              {selectedCombo ? (
                <>
                  <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <Label className="text-xs font-semibold">
                        Chọn số ngày / số liều *
                      </Label>
                      <div className="flex items-center gap-1.5">
                        {QUICK_DAYS.map((d) => (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setDaysInput(String(d))}
                            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                              days === d
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-card text-muted-foreground hover:bg-muted"
                            }`}
                          >
                            {d} ngày
                          </button>
                        ))}
                        <Input
                          type="number"
                          min={1}
                          max={30}
                          step={1}
                          value={daysInput}
                          onChange={(e) => setDaysInput(e.target.value)}
                          onWheel={(e) => e.currentTarget.blur()}
                          className="h-7 w-16 text-center text-xs"
                          aria-label="Số ngày tự chọn"
                        />
                      </div>
                    </div>

                    {selectedCombo.description && (
                      <div className="space-y-1.5 pt-1 border-t border-border/60">
                        <p className="text-[11px] text-muted-foreground">
                          <span className="font-semibold text-foreground">
                            Cách dùng:{" "}
                          </span>
                          {selectedCombo.description}
                        </p>
                        <label className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer">
                          <input
                            type="checkbox"
                            checked={appendNote}
                            onChange={(e) => setAppendNote(e.target.checked)}
                            className="rounded border-input"
                          />
                          Tự điền hướng dẫn uống vào ghi chú hóa đơn
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Danh sách thuốc sau khi nhân số ngày */}
                  <div className="rounded-lg border border-border divide-y divide-border max-h-[220px] overflow-y-auto">
                    {previewRows.map((row) => (
                      <div
                        key={row.item.id}
                        className={`p-2.5 flex items-center justify-between gap-2 text-xs ${
                          row.isShort ? "bg-red-50/60" : ""
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            {row.isShort ? (
                              <AlertTriangle className="h-3.5 w-3.5 text-red-600 shrink-0" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                            )}
                            <span className="font-medium truncate">
                              {row.item.medicineName}
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground pl-5">
                            1 ngày: {row.item.quantity} {row.item.medicineUnit}{" "}
                            × {days} ngày ={" "}
                            <strong className="text-foreground">
                              {row.neededBaseQty} {row.item.medicineUnit}
                            </strong>
                            {row.med ? (
                              <span
                                className={
                                  row.isShort
                                    ? " text-red-600 font-medium"
                                    : " text-emerald-700"
                                }
                              >
                                {" "}
                                • Tồn khả dụng còn: {row.availableRemaining}{" "}
                                {row.item.medicineUnit}
                              </span>
                            ) : (
                              <span className="text-red-600 font-medium">
                                {" "}
                                • Thuốc ngừng KD / hết hàng
                              </span>
                            )}
                          </p>
                        </div>
                        <span className="font-semibold whitespace-nowrap shrink-0">
                          {formatVND(row.linePrice)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between rounded-md bg-primary/5 border border-primary/20 px-3 py-2 text-xs">
                    <span className="text-muted-foreground">
                      Tạm tính ({days} ngày — {selectedCombo.items.length} loại
                      thuốc):
                    </span>
                    <span className="text-sm font-bold text-primary">
                      {formatVND(estimatedTotal)}
                    </span>
                  </div>

                  {shortCount > 0 && (
                    <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
                      Có {shortCount} thuốc không đủ tồn kho cho {days} ngày. Khi
                      thêm vào giỏ, hệ thống sẽ báo chi tiết từng thuốc thiếu.
                    </p>
                  )}
                </>
              ) : (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  Chọn một đơn liều mẫu bên trái để xem chi tiết.
                </div>
              )}
            </div>
          </div>
        )}
      </DialogBody>

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
        >
          Đóng
        </Button>
        <Button
          type="button"
          disabled={!selectedCombo}
          onClick={handleConfirm}
        >
          <ShoppingCart className="h-4 w-4" />
          Thêm vào giỏ ({days} ngày)
        </Button>
      </DialogFooter>
    </>
  );
}

"use client";

import React, { useState } from "react";
import { Plus, Trash2, Layers } from "lucide-react";
import {
  COMMON_UNITS,
  MAX_CONVERSION_UNITS,
  type MedicineWithStockDTO,
} from "@/lib/validations/medicine";
import { formatVND } from "@/lib/utils";
import {
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Label } from "@/components/ui/label";

interface MedicineFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingMedicine: MedicineWithStockDTO | null;
  suggestedCode: string;
  onSaved: (message: string) => Promise<void> | void;
}

interface DraftConversionUnit {
  key: string;
  name: string;
  conversionRate: string;
  sellPrice: string;
  barcode: string;
}

function createDraftUnit(
  preset?: Partial<Omit<DraftConversionUnit, "key">>
): DraftConversionUnit {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: preset?.name ?? "",
    conversionRate: preset?.conversionRate ?? "10",
    sellPrice: preset?.sellPrice ?? "0",
    barcode: preset?.barcode ?? "",
  };
}

export function MedicineFormDialog(props: MedicineFormDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange} size="lg">
      {props.open && (
        <MedicineFormDialogContent
          key={props.editingMedicine?.id ?? `new-${props.suggestedCode}`}
          {...props}
        />
      )}
    </Dialog>
  );
}

function MedicineFormDialogContent({
  onOpenChange,
  editingMedicine,
  suggestedCode,
  onSaved,
}: MedicineFormDialogProps) {
  const isEditing = Boolean(editingMedicine);
  const isUnitLocked = Boolean(editingMedicine?.hasActivity);

  const [code, setCode] = useState(
    () => editingMedicine?.code ?? suggestedCode
  );
  const [barcode, setBarcode] = useState(
    () => editingMedicine?.barcode ?? ""
  );
  const [name, setName] = useState(() => editingMedicine?.name ?? "");
  const [activeIngredient, setActiveIngredient] = useState(
    () => editingMedicine?.activeIngredient ?? ""
  );
  const [unit, setUnit] = useState(() => editingMedicine?.unit ?? "Viên");
  const [importPrice, setImportPrice] = useState(() =>
    String(editingMedicine?.importPrice ?? 0)
  );
  const [sellPrice, setSellPrice] = useState(() =>
    String(editingMedicine?.sellPrice ?? 0)
  );
  const [minStock, setMinStock] = useState(() =>
    String(editingMedicine?.minStock ?? 10)
  );
  const [conversionUnits, setConversionUnits] = useState<DraftConversionUnit[]>(
    () =>
      (editingMedicine?.units ?? []).map((u) =>
        createDraftUnit({
          name: u.name,
          conversionRate: String(u.conversionRate),
          sellPrice: String(u.sellPrice),
          barcode: u.barcode ?? "",
        })
      )
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleAddConversionUnit() {
    if (conversionUnits.length >= MAX_CONVERSION_UNITS) return;
    const basePrice = Number(sellPrice || 0);
    const defaultName =
      conversionUnits.length === 0
        ? "Vỉ"
        : conversionUnits.length === 1
          ? "Hộp"
          : "Thùng";
    const defaultRate =
      conversionUnits.length === 0
        ? 10
        : conversionUnits.length === 1
          ? 100
          : 1000;

    setConversionUnits((prev) => [
      ...prev,
      createDraftUnit({
        name:
          defaultName.toLowerCase() === unit.trim().toLowerCase()
            ? ""
            : defaultName,
        conversionRate: String(defaultRate),
        sellPrice: String(basePrice * defaultRate),
        barcode: "",
      }),
    ]);
  }

  function updateConversionUnit(
    key: string,
    patch: Partial<DraftConversionUnit>
  ) {
    setConversionUnits((prev) =>
      prev.map((u) => (u.key === key ? { ...u, ...patch } : u))
    );
  }

  function removeConversionUnit(key: string) {
    setConversionUnits((prev) => prev.filter((u) => u.key !== key));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const baseUnitTrim = unit.trim();
    const cleanedUnits = conversionUnits.map((u) => ({
      name: u.name.trim(),
      conversionRate: Number(u.conversionRate || 0),
      sellPrice: Number(u.sellPrice || 0),
      barcode: u.barcode.trim() || null,
    }));

    for (let i = 0; i < cleanedUnits.length; i++) {
      const u = cleanedUnits[i];
      if (!u.name) {
        setError(`Đơn vị quy đổi #${i + 1}: Vui lòng nhập tên đơn vị.`);
        return;
      }
      if (u.name.toLowerCase() === baseUnitTrim.toLowerCase()) {
        setError(
          `Đơn vị quy đổi "${u.name}" không được trùng với đơn vị cơ bản "${baseUnitTrim}".`
        );
        return;
      }
      if (!Number.isInteger(u.conversionRate) || u.conversionRate < 2) {
        setError(
          `Đơn vị quy đổi "${u.name}": Hệ số quy đổi phải là số nguyên lớn hơn 1.`
        );
        return;
      }
    }

    setSubmitting(true);

    try {
      const payload = {
        code: code.trim().toUpperCase(),
        barcode: barcode.trim() || null,
        name: name.trim(),
        activeIngredient: activeIngredient.trim(),
        unit: baseUnitTrim,
        importPrice: Number(importPrice || 0),
        sellPrice: Number(sellPrice || 0),
        minStock: Number(minStock || 0),
        units: cleanedUnits,
      };

      const url = editingMedicine
        ? `/api/medicines/${editingMedicine.id}`
        : "/api/medicines";
      const method = editingMedicine ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Đã có lỗi xảy ra, vui lòng thử lại.");
        return;
      }

      onOpenChange(false);
      await onSaved(
        isEditing
          ? `Đã cập nhật thuốc "${payload.name}".`
          : `Đã thêm thuốc mới "${payload.name}".`
      );
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <DialogHeader onClose={() => onOpenChange(false)}>
        <DialogTitle>
          {isEditing ? "Sửa thuốc" : "Thêm thuốc mới"}
        </DialogTitle>
      </DialogHeader>

      <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
        <DialogBody className="space-y-4">
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="med-code">Mã thuốc *</Label>
              <Input
                id="med-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="VD: TH0009"
                required
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="med-name">Tên thuốc *</Label>
              <Input
                id="med-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Panadol Extra 500mg"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="med-ingredient">Hoạt chất *</Label>
              <Input
                id="med-ingredient"
                value={activeIngredient}
                onChange={(e) => setActiveIngredient(e.target.value)}
                placeholder="VD: Paracetamol 500mg, Caffeine 65mg"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="med-barcode">Mã vạch gốc (tùy chọn)</Label>
              <Input
                id="med-barcode"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                  }
                }}
                placeholder="Quét mã vạch EAN-13 hoặc để trống..."
                maxLength={64}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="med-unit">
              Đơn vị cơ bản (nhỏ nhất — lưu tồn kho &amp; giá vốn) *
            </Label>
            <Input
              id="med-unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="Viên, Gói, Chai, Ống..."
              disabled={isUnitLocked}
              required
            />
            {isUnitLocked ? (
              <p className="text-[11px] text-amber-700">
                Đã khóa đơn vị cơ bản vì thuốc đã có lô hàng hoặc giao dịch phát
                sinh (tránh lệch sổ sách cũ). Bạn vẫn có thể thêm/sửa đơn vị quy
                đổi bên dưới.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {COMMON_UNITS.map((u) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => setUnit(u)}
                    className={`rounded-md border px-2 py-0.5 text-xs transition-colors cursor-pointer ${
                      unit === u
                        ? "border-primary bg-primary/10 text-primary font-medium"
                        : "border-border text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {u}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="med-import-price">
                Giá nhập / {unit || "ĐV gốc"} (VNĐ) *
              </Label>
              <CurrencyInput
                id="med-import-price"
                value={importPrice}
                onValueChange={setImportPrice}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="med-sell-price">
                Giá bán / {unit || "ĐV gốc"} (VNĐ) *
              </Label>
              <CurrencyInput
                id="med-sell-price"
                value={sellPrice}
                onValueChange={setSellPrice}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="med-min-stock">
                Ngưỡng tồn tối thiểu ({unit || "ĐV gốc"}) *
              </Label>
              <Input
                id="med-min-stock"
                type="number"
                min={0}
                step={1}
                value={minStock}
                onChange={(e) => setMinStock(e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
                required
              />
            </div>
          </div>

          {/* Đơn vị quy đổi (tùy chọn, tối đa 3 đơn vị lớn hơn) */}
          <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <p className="text-xs font-semibold flex items-center gap-1.5 text-foreground">
                  <Layers className="h-3.5 w-3.5 text-primary" />
                  Đơn vị quy đổi (tùy chọn — tối đa {MAX_CONVERSION_UNITS} đơn
                  vị)
                </p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  VD: Đơn vị cơ bản là <strong>{unit || "Viên"}</strong> → thêm{" "}
                  <strong>Vỉ = 10 {unit || "Viên"}</strong>,{" "}
                  <strong>Hộp = 100 {unit || "Viên"}</strong> để nhập theo Hộp
                  và bán lẻ theo Vỉ/Viên.
                </p>
              </div>
              {conversionUnits.length < MAX_CONVERSION_UNITS && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddConversionUnit}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm đơn vị quy đổi
                </Button>
              )}
            </div>

            {conversionUnits.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">
                Chưa cấu hình đơn vị quy đổi (thuốc sẽ chỉ nhập/bán theo đơn vị
                cơ bản &quot;{unit || "ĐV gốc"}&quot;).
              </p>
            ) : (
              <div className="space-y-2.5">
                {conversionUnits.map((u, idx) => {
                  const rateNum = Number(u.conversionRate) || 0;
                  const priceNum = Number(u.sellPrice) || 0;
                  const unitPricePerBase =
                    rateNum > 0 ? Math.round(priceNum / rateNum) : 0;

                  return (
                    <div
                      key={u.key}
                      className="rounded-md border border-border bg-card p-2.5 space-y-2"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                        <div className="sm:col-span-3 space-y-1">
                          <Label className="text-[11px]">
                            Tên đơn vị #{idx + 1} *
                          </Label>
                          <Input
                            value={u.name}
                            onChange={(e) =>
                              updateConversionUnit(u.key, {
                                name: e.target.value,
                              })
                            }
                            placeholder="VD: Vỉ, Hộp"
                            className="h-8 text-xs"
                            required
                          />
                        </div>

                        <div className="sm:col-span-3 space-y-1">
                          <Label className="text-[11px]">
                            Quy đổi (= ? {unit || "ĐV gốc"}) *
                          </Label>
                          <Input
                            type="number"
                            min={2}
                            max={100000}
                            step={1}
                            value={u.conversionRate}
                            onChange={(e) =>
                              updateConversionUnit(u.key, {
                                conversionRate: e.target.value,
                              })
                            }
                            onWheel={(e) => e.currentTarget.blur()}
                            className="h-8 text-xs"
                            required
                          />
                        </div>

                        <div className="sm:col-span-3 space-y-1">
                          <Label className="text-[11px]">
                            Giá bán / {u.name || "ĐV"} (VNĐ) *
                          </Label>
                          <CurrencyInput
                            value={u.sellPrice}
                            onValueChange={(val) =>
                              updateConversionUnit(u.key, { sellPrice: val })
                            }
                            className="h-8 text-xs"
                            required
                          />
                        </div>

                        <div className="sm:col-span-2 space-y-1">
                          <Label className="text-[11px]">
                            Mã vạch riêng
                          </Label>
                          <Input
                            value={u.barcode}
                            onChange={(e) =>
                              updateConversionUnit(u.key, {
                                barcode: e.target.value,
                              })
                            }
                            onKeyDown={(e) => {
                              if (e.key === "Enter") e.preventDefault();
                            }}
                            placeholder="Tùy chọn"
                            className="h-8 text-xs"
                            maxLength={64}
                          />
                        </div>

                        <div className="sm:col-span-1 flex justify-end">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50"
                            onClick={() => removeConversionUnit(u.key)}
                            title="Xóa đơn vị quy đổi"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>

                      {u.name.trim() && rateNum >= 2 && (
                        <p className="text-[11px] text-emerald-700">
                          1 {u.name.trim()} = {rateNum.toLocaleString("vi-VN")}{" "}
                          {unit || "ĐV gốc"} • Giá bán: {formatVND(priceNum)} (≈{" "}
                          {formatVND(unitPricePerBase)}/{unit || "ĐV gốc"})
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </DialogBody>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Hủy
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting
              ? "Đang lưu..."
              : isEditing
                ? "Lưu thay đổi"
                : "Thêm thuốc"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

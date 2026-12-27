"use client";

import React, { useEffect, useState } from "react";
import {
  COMMON_UNITS,
  type MedicineWithStockDTO,
} from "@/lib/validations/medicine";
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

export function MedicineFormDialog({
  open,
  onOpenChange,
  editingMedicine,
  suggestedCode,
  onSaved,
}: MedicineFormDialogProps) {
  const isEditing = Boolean(editingMedicine);
  const isUnitLocked = Boolean(editingMedicine?.hasActivity);

  const [code, setCode] = useState("");
  const [barcode, setBarcode] = useState("");
  const [name, setName] = useState("");
  const [activeIngredient, setActiveIngredient] = useState("");
  const [unit, setUnit] = useState("Hộp");
  const [importPrice, setImportPrice] = useState("0");
  const [sellPrice, setSellPrice] = useState("0");
  const [minStock, setMinStock] = useState("10");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingMedicine) {
      setCode(editingMedicine.code);
      setBarcode(editingMedicine.barcode ?? "");
      setName(editingMedicine.name);
      setActiveIngredient(editingMedicine.activeIngredient);
      setUnit(editingMedicine.unit);
      setImportPrice(String(editingMedicine.importPrice ?? 0));
      setSellPrice(String(editingMedicine.sellPrice));
      setMinStock(String(editingMedicine.minStock));
    } else {
      setCode(suggestedCode);
      setBarcode("");
      setName("");
      setActiveIngredient("");
      setUnit("Hộp");
      setImportPrice("0");
      setSellPrice("0");
      setMinStock("10");
    }
  }, [open, editingMedicine, suggestedCode]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const payload = {
        code: code.trim().toUpperCase(),
        barcode: barcode.trim() || null,
        name: name.trim(),
        activeIngredient: activeIngredient.trim(),
        unit: unit.trim(),
        importPrice: Number(importPrice || 0),
        sellPrice: Number(sellPrice || 0),
        minStock: Number(minStock || 0),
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
    <Dialog open={open} onOpenChange={onOpenChange}>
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

          <div className="space-y-1.5">
            <Label htmlFor="med-barcode">Mã vạch (Barcode — tùy chọn)</Label>
            <Input
              id="med-barcode"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                }
              }}
              placeholder="Quét mã vạch EAN-13 trên vỏ hộp hoặc để trống..."
              maxLength={64}
            />
          </div>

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
            <Label htmlFor="med-unit">Đơn vị tính chuẩn *</Label>
            <Input
              id="med-unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="Hộp, Vỉ, Viên..."
              disabled={isUnitLocked}
              required
            />
            {isUnitLocked ? (
              <p className="text-[11px] text-amber-700">
                Đã khóa đơn vị tính vì thuốc đã có lô hàng hoặc giao dịch phát
                sinh (tránh lệch sổ sách cũ).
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
              <Label htmlFor="med-import-price">Giá nhập (VNĐ) *</Label>
              <CurrencyInput
                id="med-import-price"
                value={importPrice}
                onValueChange={setImportPrice}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="med-sell-price">Giá bán (VNĐ) *</Label>
              <CurrencyInput
                id="med-sell-price"
                value={sellPrice}
                onValueChange={setSellPrice}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="med-min-stock">Ngưỡng tồn tối thiểu *</Label>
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
    </Dialog>
  );
}

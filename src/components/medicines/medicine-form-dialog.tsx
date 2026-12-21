"use client";

import React, { useEffect, useState } from "react";
import {
  COMMON_UNITS,
  type MedicineWithStockDTO,
} from "@/lib/validations/medicine";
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

  const [code, setCode] = useState("");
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
      setName(editingMedicine.name);
      setActiveIngredient(editingMedicine.activeIngredient);
      setUnit(editingMedicine.unit);
      setImportPrice(String(editingMedicine.importPrice));
      setSellPrice(String(editingMedicine.sellPrice));
      setMinStock(String(editingMedicine.minStock));
    } else {
      setCode(suggestedCode);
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
        name: name.trim(),
        activeIngredient: activeIngredient.trim(),
        unit: unit.trim(),
        importPrice: Number(importPrice),
        sellPrice: Number(sellPrice),
        minStock: Number(minStock),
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
          {isEditing ? "Chỉnh sửa thông tin thuốc" : "Thêm thuốc mới vào danh mục"}
        </DialogTitle>
        <DialogDescription>
          {isEditing
            ? "Cập nhật thông tin danh mục, giá tham khảo và ngưỡng cảnh báo tồn kho."
            : "Tạo mặt hàng thuốc mới. Số lượng tồn kho sẽ được cộng khi lập Phiếu nhập kho."}
        </DialogDescription>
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
              required
            />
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="med-import-price">Giá nhập (VNĐ) *</Label>
              <Input
                id="med-import-price"
                type="number"
                min={0}
                step={500}
                value={importPrice}
                onChange={(e) => setImportPrice(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="med-sell-price">Giá bán (VNĐ) *</Label>
              <Input
                id="med-sell-price"
                type="number"
                min={0}
                step={500}
                value={sellPrice}
                onChange={(e) => setSellPrice(e.target.value)}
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

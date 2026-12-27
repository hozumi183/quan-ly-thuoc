"use client";

import React, { useMemo, useState } from "react";
import { Plus, Trash2, Package } from "lucide-react";
import type { DoseComboDTO } from "@/lib/validations/combo";
import type { MedicineOptionDTO } from "@/lib/validations/import";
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
import { Label } from "@/components/ui/label";
import { MedicineCombobox } from "@/components/ui/medicine-combobox";

export interface ComboMedicineOption extends MedicineOptionDTO {
  sellPrice: number;
}

interface ComboFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingCombo: DoseComboDTO | null;
  medicines: ComboMedicineOption[];
  onSaved: (message: string) => Promise<void> | void;
}

interface DraftComboRow {
  key: string;
  medicineId: string;
  inputQuantity: string;
  unitName: string;
  conversionRate: number;
}

function createEmptyRow(): DraftComboRow {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    medicineId: "",
    inputQuantity: "2",
    unitName: "",
    conversionRate: 1,
  };
}

export function ComboFormDialog(props: ComboFormDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange} size="lg">
      {props.open && (
        <ComboFormDialogContent
          key={props.editingCombo?.id ?? "new"}
          {...props}
        />
      )}
    </Dialog>
  );
}

function ComboFormDialogContent({
  onOpenChange,
  editingCombo,
  medicines,
  onSaved,
}: ComboFormDialogProps) {
  const isEditing = Boolean(editingCombo);

  const [name, setName] = useState(() => editingCombo?.name ?? "");
  const [description, setDescription] = useState(
    () => editingCombo?.description ?? ""
  );
  const [isActive, setIsActive] = useState(
    () => editingCombo?.isActive ?? true
  );
  const [rows, setRows] = useState<DraftComboRow[]>(() =>
    editingCombo && editingCombo.items.length > 0
      ? editingCombo.items.map((item) => ({
          key: item.id,
          medicineId: item.medicineId,
          inputQuantity: String(item.displayQuantity),
          unitName: item.unitName ?? item.medicineUnit,
          conversionRate: item.conversionRate || 1,
        }))
      : [createEmptyRow()]
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const medicineMap = useMemo(
    () => new Map(medicines.map((m) => [m.id, m])),
    [medicines]
  );

  function updateRow(key: string, patch: Partial<DraftComboRow>) {
    setRows((prev) =>
      prev.map((r) => (r.key === key ? { ...r, ...patch } : r))
    );
  }

  function handleMedicineChange(key: string, medicineId: string) {
    const med = medicineMap.get(medicineId);
    updateRow(key, {
      medicineId,
      unitName: med?.unit ?? "",
      conversionRate: 1,
    });
  }

  function handleUnitChange(key: string, nextUnitName: string) {
    setRows((prev) =>
      prev.map((r) => {
        if (r.key !== key) return r;
        const med = medicineMap.get(r.medicineId);
        if (!med) return r;
        const matched = (med.units ?? []).find((u) => u.name === nextUnitName);
        if (matched) {
          return {
            ...r,
            unitName: matched.name,
            conversionRate: matched.conversionRate,
          };
        }
        return {
          ...r,
          unitName: med.unit,
          conversionRate: 1,
        };
      })
    );
  }

  function addRow() {
    setRows((prev) => [...prev, createEmptyRow()]);
  }

  function removeRow(key: string) {
    setRows((prev) =>
      prev.length > 1 ? prev.filter((r) => r.key !== key) : prev
    );
  }

  const estimatedDayTotal = useMemo(() => {
    return rows.reduce((sum, r) => {
      const med = medicineMap.get(r.medicineId);
      if (!med) return sum;
      const qty = Number(r.inputQuantity) || 0;
      if (qty <= 0) return sum;
      if (r.conversionRate > 1) {
        const matched = (med.units ?? []).find((u) => u.name === r.unitName);
        if (matched) return sum + qty * matched.sellPrice;
      }
      return sum + qty * (r.conversionRate || 1) * med.sellPrice;
    }, 0);
  }, [rows, medicineMap]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (name.trim().length < 2) {
      setError("Tên đơn liều mẫu phải có ít nhất 2 ký tự.");
      return;
    }

    const itemsPayload: {
      medicineId: string;
      quantity: number;
      unitName: string | null;
      conversionRate: number;
    }[] = [];

    const seenMeds = new Set<string>();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.medicineId) {
        setError(`Dòng ${i + 1}: Vui lòng chọn thuốc.`);
        return;
      }
      if (seenMeds.has(r.medicineId)) {
        setError(
          `Dòng ${i + 1}: Thuốc bị trùng lặp trong cùng đơn liều mẫu. Vui lòng gộp số lượng lại.`
        );
        return;
      }
      seenMeds.add(r.medicineId);

      const inputQty = Number.parseInt(r.inputQuantity, 10);
      if (Number.isNaN(inputQty) || inputQty < 1) {
        setError(`Dòng ${i + 1}: Số lượng phải là số nguyên lớn hơn 0.`);
        return;
      }

      const med = medicineMap.get(r.medicineId);
      const rate = r.conversionRate || 1;
      const baseQty = inputQty * rate;

      itemsPayload.push({
        medicineId: r.medicineId,
        quantity: baseQty,
        unitName:
          rate > 1 && r.unitName && r.unitName !== med?.unit
            ? r.unitName
            : null,
        conversionRate: rate,
      });
    }

    setSubmitting(true);
    try {
      const payload = {
        ...(editingCombo ? { id: editingCombo.id } : {}),
        name: name.trim(),
        description: description.trim() || null,
        isActive,
        items: itemsPayload,
      };

      const res = await fetch("/api/combos", {
        method: editingCombo ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Không thể lưu đơn liều mẫu.");
        return;
      }

      onOpenChange(false);
      await onSaved(
        isEditing
          ? `Đã cập nhật đơn liều mẫu "${payload.name}".`
          : `Đã tạo đơn liều mẫu "${payload.name}".`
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
        <DialogTitle className="flex items-center gap-2">
          <Package className="h-4 w-4 text-primary" />
          {isEditing ? "Chỉnh sửa đơn liều mẫu" : "Tạo đơn liều mẫu mới"}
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
            <div className="sm:col-span-2 space-y-1.5">
              <Label htmlFor="combo-name">Tên đơn liều mẫu *</Label>
              <Input
                id="combo-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Liều cảm cúm người lớn, Liều đau họng..."
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Trạng thái</Label>
              <label className="flex h-9 items-center gap-2 rounded-md border border-input bg-card px-3 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                <span>Hiển thị trên POS</span>
              </label>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="combo-desc">
              Hướng dẫn uống / Cách dùng (tùy chọn)
            </Label>
            <Input
              id="combo-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="VD: Uống sáng 1 liều, tối 1 liều sau ăn no 30 phút..."
              maxLength={600}
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label>Thành phần thuốc cho 1 ngày / 1 liều *</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addRow}
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm thuốc
              </Button>
            </div>

            <div className="space-y-2.5">
              {rows.map((row) => {
                const med = medicineMap.get(row.medicineId);
                const unitOptions = med ? med.units ?? [] : [];
                const qtyNum = Number(row.inputQuantity) || 0;
                const baseQty = qtyNum * (row.conversionRate || 1);

                return (
                  <div
                    key={row.key}
                    className="rounded-lg border border-border bg-muted/20 p-2.5 space-y-1.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-6">
                        <MedicineCombobox
                          medicines={medicines}
                          value={row.medicineId}
                          onChange={(medId) =>
                            handleMedicineChange(row.key, medId)
                          }
                          placeholder="Chọn thuốc trong liều..."
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <Input
                          type="number"
                          min={1}
                          max={1000}
                          step={1}
                          value={row.inputQuantity}
                          onChange={(e) =>
                            updateRow(row.key, {
                              inputQuantity: e.target.value,
                            })
                          }
                          onWheel={(e) => e.currentTarget.blur()}
                          className="h-9 text-center text-xs"
                          placeholder="SL"
                          required
                        />
                      </div>

                      <div className="sm:col-span-3">
                        {!med ? (
                          <div className="h-9 flex items-center text-xs text-muted-foreground px-2">
                            Đơn vị
                          </div>
                        ) : unitOptions.length > 0 ? (
                          <select
                            value={row.unitName || med.unit}
                            onChange={(e) =>
                              handleUnitChange(row.key, e.target.value)
                            }
                            className="flex h-9 w-full rounded-md border border-input bg-card px-2 py-1 text-xs shadow-xs"
                          >
                            <option value={med.unit}>{med.unit} (gốc)</option>
                            {unitOptions.map((u) => (
                              <option key={u.id} value={u.name}>
                                {u.name} (x{u.conversionRate})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="h-9 flex items-center text-xs font-medium text-muted-foreground px-2">
                            {med.unit}
                          </div>
                        )}
                      </div>

                      <div className="sm:col-span-1 flex justify-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-red-600 hover:bg-red-50"
                          onClick={() => removeRow(row.key)}
                          disabled={rows.length === 1}
                          title="Xóa dòng thuốc"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>

                    {med && (
                      <p className="text-[11px] text-muted-foreground flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>{med.activeIngredient}</span>
                        {row.conversionRate > 1 && qtyNum > 0 && (
                          <span className="text-emerald-700 font-medium">
                            = {baseQty} {med.unit} / ngày
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-md bg-primary/5 border border-primary/20 px-3 py-2 text-xs">
            <span className="text-muted-foreground">
              Giá ước tính cho 1 ngày / 1 liều:
            </span>
            <span className="text-sm font-bold text-primary">
              {formatVND(estimatedDayTotal)}
            </span>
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
                : "Tạo đơn mẫu"}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

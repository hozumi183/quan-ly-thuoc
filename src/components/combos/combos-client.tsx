"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Search, Pencil, Trash2, Package, Pill } from "lucide-react";
import type { DoseComboDTO } from "@/lib/validations/combo";
import { formatVND, normalizeVietnamese } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ComboFormDialog,
  type ComboMedicineOption,
} from "@/components/combos/combo-form-dialog";

interface CombosClientProps {
  initialCombos: DoseComboDTO[];
  medicines: ComboMedicineOption[];
  isAdmin: boolean;
}

export function CombosClient({
  initialCombos,
  medicines,
  isAdmin,
}: CombosClientProps) {
  const router = useRouter();
  const [combos, setCombos] = useState<DoseComboDTO[]>(initialCombos);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingCombo, setEditingCombo] = useState<DoseComboDTO | null>(null);
  const [deletingCombo, setDeletingCombo] = useState<DoseComboDTO | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function refreshCombos() {
    setLoading(true);
    try {
      const url = isAdmin
        ? "/api/combos?includeInactive=true"
        : "/api/combos";
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setCombos(data.combos ?? []);
    } catch {
      toast.error("Không thể làm mới danh sách đơn liều mẫu.");
    } finally {
      setLoading(false);
    }
  }

  const filteredCombos = useMemo(() => {
    const nq = normalizeVietnamese(search);
    if (!nq) return combos;
    return combos.filter((c) => {
      const hay = normalizeVietnamese(
        `${c.name} ${c.description ?? ""} ${c.items
          .map((i) => `${i.medicineCode} ${i.medicineName}`)
          .join(" ")}`
      );
      return hay.includes(nq);
    });
  }, [combos, search]);

  async function handleConfirmDelete() {
    if (!deletingCombo) return;
    setDeleting(true);
    try {
      const res = await fetch(
        `/api/combos?id=${encodeURIComponent(deletingCombo.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Không thể xóa đơn liều mẫu.");
        return;
      }
      const deletedName = deletingCombo.name;
      setDeletingCombo(null);
      await refreshCombos();
      router.refresh();
      toast.success(`Đã xóa đơn liều mẫu "${deletedName}".`);
    } catch {
      toast.error("Lỗi kết nối khi xóa đơn liều mẫu.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <Card>
        <CardContent className="p-4 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên đơn mẫu, hướng dẫn uống, tên thuốc..."
              className="pl-9"
            />
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="secondary">{combos.length} đơn mẫu</Badge>
            {isAdmin && (
              <Button
                onClick={() => {
                  setEditingCombo(null);
                  setFormOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                Tạo đơn liều mẫu
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Danh sách đơn mẫu dạng lưới thẻ trực quan */}
      {filteredCombos.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center space-y-2">
            <Package className="h-8 w-8 mx-auto text-muted-foreground/60" />
            <p className="text-sm font-medium text-foreground">
              {loading
                ? "Đang tải danh sách đơn liều mẫu..."
                : "Chưa có đơn liều mẫu nào phù hợp."}
            </p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Tạo sẵn công thức cắt liều cho 1 ngày (VD: 4 viên Paracetamol + 2
              viên Vitamin C + 2 viên Cetirizin) để nhân viên bán nhanh combo 2–3
              ngày ngay trên POS.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredCombos.map((combo) => (
            <Card key={combo.id} className={!combo.isActive ? "opacity-75" : ""}>
              <CardContent className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-semibold text-foreground">
                        {combo.name}
                      </h3>
                      {combo.isActive ? (
                        <Badge variant="success" className="text-[10px]">
                          Đang dùng
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="text-[10px]">
                          Đang ẩn
                        </Badge>
                      )}
                    </div>
                    {combo.description && (
                      <p className="text-xs text-muted-foreground mt-1">
                        {combo.description}
                      </p>
                    )}
                  </div>

                  {isAdmin && (
                    <div className="inline-flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => {
                          setEditingCombo(combo);
                          setFormOpen(true);
                        }}
                        title="Chỉnh sửa đơn mẫu"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-red-600 hover:bg-red-50 hover:text-red-700"
                        onClick={() => setDeletingCombo(combo)}
                        title="Xóa đơn mẫu"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-border bg-muted/20 divide-y divide-border/70">
                  {combo.items.map((item) => (
                    <div
                      key={item.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-1.5">
                        <Pill className="h-3.5 w-3.5 text-primary shrink-0" />
                        <span className="font-medium truncate">
                          {item.medicineName}
                        </span>
                        <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                          ({item.medicineCode})
                        </span>
                      </div>
                      <div className="shrink-0 text-right whitespace-nowrap">
                        <span className="font-semibold text-foreground">
                          {item.unitName && item.conversionRate > 1
                            ? `${item.displayQuantity} ${item.unitName} (${item.quantity} ${item.medicineUnit})`
                            : `${item.quantity} ${item.medicineUnit}`}
                        </span>
                        <span className="text-muted-foreground ml-2">
                          {formatVND(item.estimatedDayPrice)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between text-xs pt-1 border-t border-border">
                  <span className="text-muted-foreground">
                    Giá ước tính / 1 ngày ({combo.items.length} thuốc):
                  </span>
                  <span className="font-bold text-primary text-sm">
                    {formatVND(combo.estimatedDayTotal)}
                  </span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Modal tạo / sửa đơn liều mẫu */}
      <ComboFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editingCombo={editingCombo}
        medicines={medicines}
        onSaved={async (msg) => {
          await refreshCombos();
          router.refresh();
          toast.success(msg);
        }}
      />

      {/* Modal xác nhận xóa */}
      <Dialog
        open={Boolean(deletingCombo)}
        onOpenChange={(open) => !open && !deleting && setDeletingCombo(null)}
        size="sm"
      >
        <DialogHeader onClose={() => !deleting && setDeletingCombo(null)}>
          <DialogTitle>Xác nhận xóa đơn liều mẫu</DialogTitle>
          <DialogDescription>
            Thao tác này sẽ xóa vĩnh viễn đơn mẫu khỏi danh sách cắt liều (không
            ảnh hưởng hóa đơn đã bán trước đó).
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="text-sm">
          Bạn có chắc muốn xóa đơn liều mẫu{" "}
          <strong>{deletingCombo?.name}</strong> không?
        </DialogBody>
        <DialogFooter>
          <Button
            variant="outline"
            disabled={deleting}
            onClick={() => setDeletingCombo(null)}
          >
            Hủy
          </Button>
          <Button
            variant="destructive"
            disabled={deleting}
            onClick={() => void handleConfirmDelete()}
          >
            {deleting ? "Đang xóa..." : "Xác nhận xóa"}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}

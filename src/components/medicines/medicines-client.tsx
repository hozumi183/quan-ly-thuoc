"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Plus,
  Search,
  Layers,
  Pencil,
  Trash2,
  RotateCcw,
  AlertCircle,
} from "lucide-react";
import type {
  MedicineWithStockDTO,
  StockStatus,
} from "@/lib/validations/medicine";
import { formatDate, formatVND, normalizeVietnamese } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MedicineFormDialog } from "@/components/medicines/medicine-form-dialog";
import { MedicineBatchesDialog } from "@/components/medicines/medicine-batches-dialog";

interface MedicinesClientProps {
  initialMedicines: MedicineWithStockDTO[];
  initialSuggestedCode: string;
  isAdmin: boolean;
}

type StatusFilter = "all" | StockStatus | "no_price" | "inactive";

export function MedicinesClient({
  initialMedicines,
  initialSuggestedCode,
  isAdmin,
}: MedicinesClientProps) {
  const router = useRouter();
  const [medicines, setMedicines] =
    useState<MedicineWithStockDTO[]>(initialMedicines);
  const [suggestedCode, setSuggestedCode] = useState(initialSuggestedCode);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [loading, setLoading] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingMedicine, setEditingMedicine] =
    useState<MedicineWithStockDTO | null>(null);
  const [viewingBatches, setViewingBatches] =
    useState<MedicineWithStockDTO | null>(null);
  const [deletingMedicine, setDeletingMedicine] =
    useState<MedicineWithStockDTO | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  async function refreshMedicines() {
    setLoading(true);
    try {
      const url = isAdmin
        ? "/api/medicines?includeInactive=true"
        : "/api/medicines";
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setMedicines(data.medicines);
      setSuggestedCode(data.nextSuggestedCode);
    } catch {
      toast.error("Không thể làm mới danh sách thuốc.");
    } finally {
      setLoading(false);
    }
  }

  const counts = useMemo(() => {
    let activeTotal = 0;
    let inStock = 0;
    let lowStock = 0;
    let outOfStock = 0;
    let noPrice = 0;
    let inactive = 0;

    for (const m of medicines) {
      if (!m.isActive) {
        inactive++;
        continue;
      }
      activeTotal++;
      if (m.sellPrice <= 0) noPrice++;
      if (m.stockStatus === "in_stock") inStock++;
      else if (m.stockStatus === "low_stock") lowStock++;
      else outOfStock++;
    }
    return {
      all: activeTotal,
      in_stock: inStock,
      low_stock: lowStock,
      out_of_stock: outOfStock,
      no_price: noPrice,
      inactive,
    };
  }, [medicines]);

  const filteredMedicines = useMemo(() => {
    const nq = normalizeVietnamese(search);
    return medicines.filter((m) => {
      if (statusFilter === "inactive") {
        if (m.isActive) return false;
      } else if (statusFilter === "no_price") {
        if (!m.isActive || m.sellPrice > 0) return false;
      } else {
        if (!m.isActive) return false;
        if (statusFilter !== "all" && m.stockStatus !== statusFilter) {
          return false;
        }
      }
      if (!nq) return true;
      const unitBarcodes = (m.units ?? [])
        .map((u) => u.barcode ?? "")
        .join(" ");
      return normalizeVietnamese(
        `${m.code} ${m.barcode ?? ""} ${unitBarcodes} ${m.name} ${m.activeIngredient}`
      ).includes(nq);
    });
  }, [medicines, search, statusFilter]);

  function openCreateDialog() {
    setEditingMedicine(null);
    setFormOpen(true);
  }

  function openEditDialog(med: MedicineWithStockDTO) {
    setEditingMedicine(med);
    setFormOpen(true);
  }

  async function handleConfirmDelete() {
    if (!deletingMedicine) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/medicines/${deletingMedicine.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setDeleteError(data.error ?? "Không thể xóa thuốc.");
        return;
      }
      const deletedName = deletingMedicine.name;
      setDeletingMedicine(null);
      setDeleteError(null);
      await refreshMedicines();
      router.refresh();
      toast.success(`Đã ngừng kinh doanh (xóa mềm) thuốc "${deletedName}".`);
    } catch {
      setDeleteError("Lỗi kết nối khi xóa thuốc.");
    } finally {
      setDeleting(false);
    }
  }

  async function handleRestore(med: MedicineWithStockDTO) {
    setRestoringId(med.id);
    try {
      const res = await fetch(`/api/medicines/${med.id}/restore`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Không thể khôi phục thuốc.");
        return;
      }
      await refreshMedicines();
      router.refresh();
      toast.success(`Đã khôi phục kinh doanh thuốc "${med.name}" (${med.code}).`);
    } catch {
      toast.error("Lỗi kết nối khi khôi phục thuốc.");
    } finally {
      setRestoringId(null);
    }
  }

  const filterTabs: { key: StatusFilter; label: string; count: number }[] = [
    { key: "all", label: "Tất cả", count: counts.all },
    { key: "in_stock", label: "Đủ hàng", count: counts.in_stock },
    { key: "low_stock", label: "Sắp hết hàng", count: counts.low_stock },
    { key: "out_of_stock", label: "Hết hàng", count: counts.out_of_stock },
    { key: "no_price", label: "Chưa có giá bán", count: counts.no_price },
    ...(isAdmin
      ? [
          {
            key: "inactive" as const,
            label: "Đã ngừng kinh doanh",
            count: counts.inactive,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm mã thuốc, mã vạch, tên thuốc, hoạt chất..."
                className="pl-9"
              />
            </div>

            {isAdmin && (
              <Button onClick={openCreateDialog}>
                <Plus className="h-4 w-4" />
                Thêm thuốc mới
              </Button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {filterTabs.map((tab) => {
              const active = statusFilter === tab.key;
              const isNoPriceHighlight = tab.key === "no_price" && tab.count > 0;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? isNoPriceHighlight
                        ? "border-orange-600 bg-orange-600 text-white"
                        : "border-primary bg-primary text-primary-foreground"
                      : isNoPriceHighlight
                        ? "border-orange-300 bg-orange-50 text-orange-800 hover:bg-orange-100"
                        : "border-border bg-card text-muted-foreground hover:bg-muted"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] ${
                      active
                        ? "bg-white/20 text-white"
                        : isNoPriceHighlight
                          ? "bg-orange-200/80 text-orange-900"
                          : "bg-muted text-foreground"
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mã thuốc</TableHead>
                <TableHead>Tên thuốc &amp; Hoạt chất</TableHead>
                <TableHead>ĐVT</TableHead>
                {isAdmin && (
                  <TableHead className="text-right">Giá nhập</TableHead>
                )}
                <TableHead className="text-right">Giá bán</TableHead>
                <TableHead className="text-right">Tồn khả dụng</TableHead>
                <TableHead>Hạn sử dụng</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredMedicines.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={isAdmin ? 9 : 8}
                    className="h-28 text-center text-muted-foreground"
                  >
                    {loading
                      ? "Đang tải danh mục thuốc..."
                      : "Không tìm thấy mặt hàng thuốc nào phù hợp."}
                  </TableCell>
                </TableRow>
              ) : (
                filteredMedicines.map((med) => (
                  <TableRow key={med.id}>
                    <TableCell className="font-mono text-xs font-semibold text-primary">
                      <div>{med.code}</div>
                      {med.barcode && (
                        <div className="text-[10px] font-normal text-muted-foreground">
                          BC: {med.barcode}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-foreground">
                        {med.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {med.activeIngredient}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-medium">{med.unit}</div>
                      {med.units && med.units.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {med.units.map((u) => (
                            <span
                              key={u.id}
                              className="inline-block rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground whitespace-nowrap"
                              title={`1 ${u.name} = ${u.conversionRate} ${med.unit} • Giá bán: ${formatVND(u.sellPrice)}`}
                            >
                              1 {u.name} = {u.conversionRate}
                            </span>
                          ))}
                        </div>
                      )}
                    </TableCell>
                    {isAdmin && (
                      <TableCell className="text-right text-xs whitespace-nowrap">
                        {formatVND(med.importPrice ?? 0)}
                      </TableCell>
                    )}
                    <TableCell className="text-right text-xs font-medium whitespace-nowrap">
                      {med.sellPrice > 0 ? (
                        formatVND(med.sellPrice)
                      ) : isAdmin && med.isActive ? (
                        <button
                          type="button"
                          onClick={() => openEditDialog(med)}
                          title="Bấm để cập nhật giá bán ngay"
                          className="inline-flex cursor-pointer"
                        >
                          <Badge
                            variant="warning"
                            className="bg-orange-100 text-orange-800 border-orange-200 hover:bg-orange-200 transition-colors"
                          >
                            Chưa có giá
                          </Badge>
                        </button>
                      ) : (
                        <Badge
                          variant="warning"
                          className="bg-orange-100 text-orange-800 border-orange-200"
                        >
                          Chưa có giá
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <div className="font-semibold">
                        {med.validStock}{" "}
                        <span className="text-xs font-normal text-muted-foreground">
                          / min {med.minStock}
                        </span>
                      </div>
                      {med.expiredStock > 0 && (
                        <div className="text-[11px] text-red-600">
                          +{med.expiredStock} hết hạn
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {!med.nearestExpiryDate ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <div className="space-y-0.5">
                          <div
                            className={`text-xs font-medium ${
                              med.nearestDaysUntilExpiry !== null &&
                              med.nearestDaysUntilExpiry <= 30
                                ? "text-red-600"
                                : med.nearestDaysUntilExpiry !== null &&
                                    med.nearestDaysUntilExpiry <= 60
                                  ? "text-amber-700"
                                  : "text-foreground"
                            }`}
                          >
                            {formatDate(med.nearestExpiryDate)}
                          </div>
                          {med.nearestDaysUntilExpiry !== null &&
                            med.nearestDaysUntilExpiry <= 60 && (
                              <Badge
                                variant={
                                  med.nearestDaysUntilExpiry <= 30
                                    ? "destructive"
                                    : "warning"
                                }
                                className="text-[10px] px-1.5 py-0"
                              >
                                Còn {med.nearestDaysUntilExpiry} ngày
                              </Badge>
                            )}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      {!med.isActive ? (
                        <Badge variant="secondary">Ngừng kinh doanh</Badge>
                      ) : med.stockStatus === "out_of_stock" ? (
                        <Badge variant="destructive">Hết hàng</Badge>
                      ) : med.stockStatus === "low_stock" ? (
                        <Badge variant="warning">Sắp hết hàng</Badge>
                      ) : (
                        <Badge variant="success">Đủ hàng</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setViewingBatches(med)}
                          title="Xem các lô tồn kho"
                        >
                          <Layers className="h-4 w-4" />
                          <span className="hidden xl:inline">Lô</span>
                        </Button>
                        {isAdmin && med.isActive && (
                          <>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              onClick={() => openEditDialog(med)}
                              title="Chỉnh sửa thuốc"
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50"
                              onClick={() => {
                                setDeleteError(null);
                                setDeletingMedicine(med);
                              }}
                              title="Xóa thuốc"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                        {isAdmin && !med.isActive && (
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={restoringId === med.id}
                            onClick={() => void handleRestore(med)}
                            className="text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            {restoringId === med.id
                              ? "Đang khôi phục..."
                              : "Khôi phục"}
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Modal Thêm / Sửa thuốc */}
      <MedicineFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editingMedicine={editingMedicine}
        suggestedCode={suggestedCode}
        onSaved={async (msg) => {
          await refreshMedicines();
          router.refresh();
          toast.success(msg);
        }}
      />

      {/* Modal Xem chi tiết lô FEFO */}
      <MedicineBatchesDialog
        medicine={viewingBatches}
        isAdmin={isAdmin}
        onClose={() => setViewingBatches(null)}
      />

      {/* Modal Xác nhận xóa mềm */}
      <Dialog
        open={Boolean(deletingMedicine)}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingMedicine(null);
            setDeleteError(null);
          }
        }}
      >
        <DialogHeader
          onClose={() => {
            setDeletingMedicine(null);
            setDeleteError(null);
          }}
        >
          <DialogTitle>Xác nhận xóa thuốc</DialogTitle>
          <DialogDescription>
            Thao tác này sẽ ẩn thuốc khỏi danh mục kinh doanh (xóa mềm) và vẫn
            bảo toàn toàn bộ lịch sử phiếu nhập/hóa đơn cũ.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3 text-sm">
          {deleteError && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{deleteError}</span>
            </div>
          )}
          <p>
            Bạn có chắc muốn ngừng kinh doanh thuốc{" "}
            <span className="font-semibold">
              {deletingMedicine?.name} ({deletingMedicine?.code})
            </span>{" "}
            không?
          </p>
        </DialogBody>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              setDeletingMedicine(null);
              setDeleteError(null);
            }}
            disabled={deleting}
          >
            Hủy
          </Button>
          <Button
            variant="destructive"
            onClick={handleConfirmDelete}
            disabled={deleting}
          >
            {deleting ? "Đang xóa..." : "Xác nhận xóa"}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}

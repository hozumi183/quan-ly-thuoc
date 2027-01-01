"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Plus,
  Trash2,
  PackagePlus,
  Eye,
  Calendar,
  ScanBarcode,
} from "lucide-react";
import type {
  ImportReceiptDTO,
  MedicineOptionDTO,
  SupplierDTO,
} from "@/lib/validations/import";
import { formatDate, formatVND } from "@/lib/utils";
import { getTodayInputValueVn } from "@/lib/date-vn";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
import { MedicineCombobox } from "@/components/ui/medicine-combobox";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { TransactionTypeBadge } from "@/components/ui/transaction-type-badge";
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
import { ExcelImportCard } from "@/components/imports/excel-import-card";

interface ImportsClientProps {
  initialReceipts: ImportReceiptDTO[];
  initialSuppliers: SupplierDTO[];
  medicines: MedicineOptionDTO[];
}

interface DraftImportRow {
  key: string;
  medicineId: string;
  unitName: string;
  conversionRate: number;
  batchNumber: string;
  expiryDate: string;
  quantity: string;
  unitPrice: string;
}

function createEmptyRow(): DraftImportRow {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    medicineId: "",
    unitName: "",
    conversionRate: 1,
    batchNumber: "",
    expiryDate: "",
    quantity: "10",
    unitPrice: "0",
  };
}

export function ImportsClient({
  initialReceipts,
  initialSuppliers,
  medicines: initialMedicines,
}: ImportsClientProps) {
  const router = useRouter();
  const [receipts, setReceipts] = useState<ImportReceiptDTO[]>(initialReceipts);
  const [suppliers, setSuppliers] = useState<SupplierDTO[]>(initialSuppliers);
  const [medicines, setMedicines] =
    useState<MedicineOptionDTO[]>(initialMedicines);

  const [supplierName, setSupplierName] = useState(
    initialSuppliers[0]?.name ?? ""
  );
  const [importDate, setImportDate] = useState(getTodayInputValueVn);
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<DraftImportRow[]>([createEmptyRow()]);
  const [barcodeScan, setBarcodeScan] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [viewingReceipt, setViewingReceipt] = useState<ImportReceiptDTO | null>(
    null
  );

  // Cảnh báo beforeunload khi phiếu nhập đang nhập dở
  const isDirty = useMemo(
    () =>
      note.trim().length > 0 ||
      rows.length > 1 ||
      rows.some(
        (r) =>
          Boolean(r.medicineId) ||
          r.batchNumber.trim().length > 0 ||
          Boolean(r.expiryDate)
      ),
    [note, rows]
  );

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);
  const [receiptTypeFilter, setReceiptTypeFilter] = useState<
    "ALL" | "IMPORT" | "OPENING_AND_AUDIT"
  >("ALL");

  const filteredReceipts = useMemo(() => {
    if (receiptTypeFilter === "IMPORT") {
      return receipts.filter((r) => r.type === "IMPORT");
    }
    if (receiptTypeFilter === "OPENING_AND_AUDIT") {
      return receipts.filter(
        (r) => r.type === "OPENING_STOCK" || r.type === "AUDIT"
      );
    }
    return receipts;
  }, [receipts, receiptTypeFilter]);

  const medicineMap = useMemo(
    () => new Map(medicines.map((m) => [m.id, m])),
    [medicines]
  );

  const totalAmount = useMemo(() => {
    return rows.reduce((sum, row) => {
      const qty = Number(row.quantity) || 0;
      const price = Number(row.unitPrice) || 0;
      return sum + qty * price;
    }, 0);
  }, [rows]);

  function updateRow(key: string, patch: Partial<DraftImportRow>) {
    setRows((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
  }

  function handleMedicineChange(key: string, medicineId: string) {
    const med = medicineMap.get(medicineId);
    updateRow(key, {
      medicineId,
      unitName: med?.unit ?? "",
      conversionRate: 1,
      unitPrice: med ? String(med.importPrice) : "0",
    });
  }

  function handleUnitChange(key: string, nextUnitName: string) {
    setRows((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        const med = medicineMap.get(row.medicineId);
        if (!med) return row;

        const oldRate = row.conversionRate || 1;
        const matchedUnit = (med.units ?? []).find(
          (u) => u.name === nextUnitName
        );
        const newRate = matchedUnit ? matchedUnit.conversionRate : 1;
        const resolvedName = matchedUnit ? matchedUnit.name : med.unit;
        const currentPrice = Number(row.unitPrice || 0);
        const nextPrice =
          currentPrice > 0
            ? Math.round((currentPrice / oldRate) * newRate)
            : med.importPrice * newRate;

        return {
          ...row,
          unitName: resolvedName,
          conversionRate: newRate,
          unitPrice: String(nextPrice),
        };
      })
    );
  }

  function addRow() {
    setRows((prev) => [...prev, createEmptyRow()]);
  }

  function handleBarcodeScanKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const raw = barcodeScan.trim().toLowerCase();
    if (!raw) return;

    let matched: MedicineOptionDTO | undefined;
    let matchedUnitName = "";
    let matchedRate = 1;

    for (const m of medicines) {
      if (
        (m.barcode && m.barcode.toLowerCase() === raw) ||
        m.code.toLowerCase() === raw
      ) {
        matched = m;
        matchedUnitName = m.unit;
        matchedRate = 1;
        break;
      }
      const unitMatch = (m.units ?? []).find(
        (u) => u.barcode && u.barcode.toLowerCase() === raw
      );
      if (unitMatch) {
        matched = m;
        matchedUnitName = unitMatch.name;
        matchedRate = unitMatch.conversionRate;
        break;
      }
    }

    if (!matched) {
      toast.error(`Không tìm thấy thuốc khớp mã vạch / mã "${barcodeScan.trim()}".`);
      return;
    }

    const picked = matched;
    const suggestedPrice = picked.importPrice * matchedRate;

    setRows((prev) => {
      const emptyIdx = prev.findIndex((r) => !r.medicineId);
      if (emptyIdx !== -1) {
        return prev.map((r, idx) =>
          idx === emptyIdx
            ? {
                ...r,
                medicineId: picked.id,
                unitName: matchedUnitName,
                conversionRate: matchedRate,
                unitPrice: String(suggestedPrice),
              }
            : r
        );
      }
      return [
        ...prev,
        {
          ...createEmptyRow(),
          medicineId: picked.id,
          unitName: matchedUnitName,
          conversionRate: matchedRate,
          unitPrice: String(suggestedPrice),
        },
      ];
    });
    setBarcodeScan("");
    toast.success(
      `Đã chọn "${picked.name}" (${matchedUnitName}${matchedRate > 1 ? ` = ${matchedRate} ${picked.unit}` : ""}) vào phiếu nhập.`
    );
  }

  function removeRow(key: string) {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.key !== key) : prev));
  }

  async function refreshData() {
    const res = await fetch("/api/imports", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setReceipts(data.receipts);
    setSuppliers(data.suppliers);
    if (Array.isArray(data.medicines)) {
      setMedicines(data.medicines);
    }
  }

  async function handleExcelImportSuccess() {
    await refreshData();
    router.refresh();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!supplierName.trim()) {
      toast.error("Vui lòng chọn hoặc nhập tên nhà cung cấp.");
      return;
    }

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.medicineId) {
        toast.error(`Dòng ${i + 1}: Vui lòng chọn mặt hàng thuốc.`);
        return;
      }
      if (!r.expiryDate) {
        toast.error(`Dòng ${i + 1}: Hạn sử dụng (Expiry Date) là bắt buộc.`);
        return;
      }
      if ((Number(r.quantity) || 0) <= 0) {
        toast.error(`Dòng ${i + 1}: Số lượng nhập phải lớn hơn 0.`);
        return;
      }
    }

    const matchedSupplier = suppliers.find(
      (s) => s.name.toLowerCase() === supplierName.trim().toLowerCase()
    );

    setSubmitting(true);
    try {
      const res = await fetch("/api/imports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: matchedSupplier?.id ?? null,
          supplierName: supplierName.trim(),
          importDate,
          note: note.trim() || null,
          items: rows.map((r) => {
            const rawBatch = r.batchNumber.trim();
            return {
              medicineId: r.medicineId,
              batchNumber:
                !rawBatch || /^[-—–\s]+$/.test(rawBatch)
                  ? "KHONG-LO"
                  : rawBatch.toUpperCase(),
              expiryDate: r.expiryDate,
              quantity: Number(r.quantity),
              unitPrice: Number(r.unitPrice || 0),
              unitName: r.unitName || undefined,
              conversionRate: r.conversionRate || 1,
            };
          }),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Không thể lưu phiếu nhập kho.");
        return;
      }

      setRows([createEmptyRow()]);
      setNote("");
      await refreshData();
      router.refresh();
      toast.success(
        `Đã lưu phiếu nhập ${data.receipt.code} và tự động cộng dồn vào tồn kho.`
      );
    } catch {
      toast.error("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Khối nhập nhanh từ Excel */}
      <ExcelImportCard
        mode="IMPORT"
        importDate={importDate}
        note={note}
        supplierName={supplierName}
        suppliers={suppliers}
        onSupplierNameChange={setSupplierName}
        onImportSuccess={handleExcelImportSuccess}
      />

      {/* Form Tạo phiếu nhập kho */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <PackagePlus className="h-4 w-4 text-primary" />
            Lập phiếu nhập kho
          </CardTitle>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Thông tin chung */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="supplier-input">Nhà cung cấp *</Label>
                <Input
                  id="supplier-input"
                  list="supplier-options"
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="Chọn hoặc nhập tên nhà cung cấp mới..."
                  required
                />
                <datalist id="supplier-options">
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.name} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="import-date">Ngày nhập *</Label>
                <Input
                  id="import-date"
                  type="date"
                  value={importDate}
                  onChange={(e) => setImportDate(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="import-note">Ghi chú phiếu nhập</Label>
                <Input
                  id="import-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Nhập bổ sung đợt tháng 12..."
                />
              </div>
            </div>

            {/* Bảng chi tiết các dòng thuốc nhập */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label>Danh sách thuốc nhập kho *</Label>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative w-64">
                    <ScanBarcode className="h-4 w-4 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      value={barcodeScan}
                      onChange={(e) => setBarcodeScan(e.target.value)}
                      onKeyDown={handleBarcodeScanKeyDown}
                      placeholder="Quét mã vạch / mã thuốc + Enter..."
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addRow}
                  >
                    <Plus className="h-4 w-4" />
                    Thêm dòng thuốc
                  </Button>
                </div>
              </div>

              <div className="rounded-lg border border-border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-[220px]">Thuốc *</TableHead>
                      <TableHead className="min-w-[120px]">Đơn vị *</TableHead>
                      <TableHead className="min-w-[160px]">Số lô</TableHead>
                      <TableHead className="min-w-[140px]">Hạn sử dụng *</TableHead>
                      <TableHead className="w-[95px]">Số lượng *</TableHead>
                      <TableHead className="min-w-[130px]">Giá nhập (VNĐ) *</TableHead>
                      <TableHead className="text-right min-w-[120px]">Thành tiền</TableHead>
                      <TableHead className="w-[44px]"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => {
                      const med = medicineMap.get(row.medicineId);
                      const qtyNum = Number(row.quantity) || 0;
                      const priceNum = Number(row.unitPrice) || 0;
                      const subtotal = qtyNum * priceNum;
                      const rate = row.conversionRate || 1;
                      const baseQty = qtyNum * rate;
                      const baseImportPrice =
                        rate > 0 ? Math.round(priceNum / rate) : priceNum;
                      const unitOptions = med ? med.units ?? [] : [];

                      return (
                        <TableRow key={row.key}>
                          <TableCell className="min-w-[240px] align-top">
                            <MedicineCombobox
                              medicines={medicines}
                              value={row.medicineId}
                              onChange={(medId) =>
                                handleMedicineChange(row.key, medId)
                              }
                            />
                            {med && (
                              <p className="text-[11px] text-muted-foreground mt-1 truncate">
                                {med.activeIngredient}
                              </p>
                            )}
                            {med && rate > 1 && qtyNum > 0 && (
                              <p className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5 mt-1.5 inline-block">
                                Quy đổi: {baseQty.toLocaleString("vi-VN")}{" "}
                                {med.unit} — Giá vốn:{" "}
                                {formatVND(baseImportPrice)}/{med.unit}
                              </p>
                            )}
                          </TableCell>
                          <TableCell className="align-top">
                            {!med ? (
                              <span className="text-xs text-muted-foreground">
                                —
                              </span>
                            ) : unitOptions.length > 0 ? (
                              <select
                                value={row.unitName || med.unit}
                                onChange={(e) =>
                                  handleUnitChange(row.key, e.target.value)
                                }
                                className="flex h-9 w-full rounded-md border border-input bg-card px-2 py-1 text-xs shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                <option value={med.unit}>
                                  {med.unit} (gốc)
                                </option>
                                {unitOptions.map((u) => (
                                  <option key={u.id} value={u.name}>
                                    {u.name} (x{u.conversionRate})
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <div className="h-9 flex items-center text-xs font-medium text-muted-foreground px-1">
                                {med.unit}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="align-top">
                            <Input
                              value={row.batchNumber}
                              onChange={(e) =>
                                updateRow(row.key, {
                                  batchNumber: e.target.value,
                                })
                              }
                              placeholder="Để trống nếu không có số lô"
                            />
                          </TableCell>
                          <TableCell className="align-top">
                            <Input
                              type="date"
                              value={row.expiryDate}
                              onChange={(e) =>
                                updateRow(row.key, {
                                  expiryDate: e.target.value,
                                })
                              }
                              required
                            />
                          </TableCell>
                          <TableCell className="align-top">
                            <Input
                              type="number"
                              min={1}
                              step={1}
                              value={row.quantity}
                              onChange={(e) =>
                                updateRow(row.key, { quantity: e.target.value })
                              }
                              onWheel={(e) => e.currentTarget.blur()}
                              required
                            />
                          </TableCell>
                          <TableCell className="align-top">
                            <CurrencyInput
                              value={row.unitPrice}
                              onValueChange={(val) =>
                                updateRow(row.key, {
                                  unitPrice: val,
                                })
                              }
                              required
                            />
                          </TableCell>
                          <TableCell className="text-right font-medium text-sm whitespace-nowrap align-top pt-3.5">
                            {formatVND(subtotal)}
                          </TableCell>
                          <TableCell className="align-top">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50"
                              onClick={() => removeRow(row.key)}
                              disabled={rows.length === 1}
                              title="Xóa dòng"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </div>

            {/* Footer tổng tiền & nút lưu */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-2 border-t border-border">
              <div className="text-sm">
                <span className="text-muted-foreground">
                  Tổng giá trị phiếu nhập ({rows.length} dòng):{" "}
                </span>
                <span className="text-lg font-bold text-primary">
                  {formatVND(totalAmount)}
                </span>
              </div>

              <Button type="submit" disabled={submitting} size="lg">
                <PackagePlus className="h-4 w-4" />
                {submitting ? "Đang lưu..." : "Lưu phiếu nhập"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Danh sách phiếu nhập gần đây */}
      <Card>
        <CardHeader className="space-y-3 pb-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <CardTitle className="text-base">
              Lịch sử phiếu nhập
            </CardTitle>
            <Badge variant="secondary">{filteredReceipts.length} phiếu</Badge>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { key: "ALL", label: "Tất cả phiếu" },
                { key: "IMPORT", label: "Nhập hàng mới" },
                { key: "OPENING_AND_AUDIT", label: "Tồn đầu kỳ / Kiểm kê" },
              ] as const
            ).map((tab) => {
              const active = receiptTypeFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setReceiptTypeFilter(tab.key)}
                  className={`rounded-lg border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mã phiếu</TableHead>
                <TableHead>Loại phiếu</TableHead>
                <TableHead>Ngày nhập</TableHead>
                <TableHead>Nhà cung cấp / Nguồn</TableHead>
                <TableHead className="text-right">Số dòng hàng</TableHead>
                <TableHead className="text-right">Tổng tiền</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredReceipts.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="h-24 text-center text-muted-foreground"
                  >
                    Chưa có phiếu nào thuộc loại này.
                  </TableCell>
                </TableRow>
              ) : (
                filteredReceipts.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-mono text-xs font-semibold text-primary">
                      {r.code}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <TransactionTypeBadge type={r.type} />
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                        {formatDate(r.importDate)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="text-sm font-medium">{r.supplierName}</div>
                      {r.note && (
                        <div className="text-xs text-muted-foreground truncate max-w-xs">
                          {r.note}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right text-xs">
                      {r.items.length} lô
                    </TableCell>
                    <TableCell className="text-right font-semibold text-sm whitespace-nowrap">
                      {formatVND(r.totalAmount)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setViewingReceipt(r)}
                      >
                        <Eye className="h-4 w-4" />
                        Chi tiết
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Dialog xem chi tiết phiếu nhập */}
      <Dialog
        open={Boolean(viewingReceipt)}
        onOpenChange={(open) => !open && setViewingReceipt(null)}
        size="lg"
      >
        <DialogHeader onClose={() => setViewingReceipt(null)}>
          <DialogTitle>
            Chi tiết phiếu nhập — {viewingReceipt?.code}
          </DialogTitle>
          <DialogDescription>
            Nhà cung cấp: {viewingReceipt?.supplierName} • Ngày nhập:{" "}
            {viewingReceipt ? formatDate(viewingReceipt.importDate) : ""}
            {viewingReceipt?.createdByName
              ? ` • Người lập: ${viewingReceipt.createdByName}`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {viewingReceipt?.note && (
            <div className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              Ghi chú: {viewingReceipt.note}
            </div>
          )}

          <div className="rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Thuốc</TableHead>
                  <TableHead>Số lô &amp; HSD</TableHead>
                  <TableHead className="text-right">SL</TableHead>
                  <TableHead className="text-right">Thành tiền</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {viewingReceipt?.items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <div className="text-xs font-medium">
                        {item.medicineName}
                      </div>
                      <div className="text-[11px] font-mono text-muted-foreground">
                        {item.medicineCode}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs">
                      <div className="font-mono font-medium">
                        {item.batchNumber}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        HSD: {formatDate(item.expiryDate)}
                      </div>
                    </TableCell>
                    <TableCell className="text-right text-xs whitespace-nowrap">
                      {item.conversionRate > 1 &&
                      item.inputQuantity &&
                      item.unitName ? (
                        <div>
                          <div className="font-medium">
                            {item.inputQuantity} {item.unitName}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            = {item.quantity.toLocaleString("vi-VN")}{" "}
                            {item.medicineUnit} (
                            {formatVND(item.unitPrice)}/{item.medicineUnit})
                          </div>
                        </div>
                      ) : (
                        <div>
                          <div>
                            {item.quantity.toLocaleString("vi-VN")}{" "}
                            {item.medicineUnit}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {formatVND(item.unitPrice)}/{item.medicineUnit}
                          </div>
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right text-xs font-medium whitespace-nowrap">
                      {formatVND(item.subtotal)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="flex justify-between items-center pt-2 border-t border-border text-sm">
            <span className="font-medium">Tổng giá trị phiếu nhập:</span>
            <span className="text-base font-bold text-primary">
              {viewingReceipt ? formatVND(viewingReceipt.totalAmount) : ""}
            </span>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => setViewingReceipt(null)}>
            Đóng
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}

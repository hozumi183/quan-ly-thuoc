"use client";

import React, { useMemo, useState } from "react";
import {
  Plus,
  Trash2,
  PackagePlus,
  Eye,
  CheckCircle2,
  AlertCircle,
  Calendar,
} from "lucide-react";
import {
  RECEIPT_TYPE_LABELS,
  type ImportReceiptDTO,
  type MedicineOptionDTO,
  type SupplierDTO,
} from "@/lib/validations/import";
import { formatDate, formatVND } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

interface ImportsClientProps {
  initialReceipts: ImportReceiptDTO[];
  initialSuppliers: SupplierDTO[];
  medicines: MedicineOptionDTO[];
}

interface DraftImportRow {
  key: string;
  medicineId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: string;
  unitPrice: string;
}

function getTodayInputValue(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function createEmptyRow(): DraftImportRow {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    medicineId: "",
    batchNumber: "",
    expiryDate: "",
    quantity: "10",
    unitPrice: "0",
  };
}

export function ImportsClient({
  initialReceipts,
  initialSuppliers,
  medicines,
}: ImportsClientProps) {
  const [receipts, setReceipts] = useState<ImportReceiptDTO[]>(initialReceipts);
  const [suppliers, setSuppliers] = useState<SupplierDTO[]>(initialSuppliers);

  const [supplierName, setSupplierName] = useState(
    initialSuppliers[0]?.name ?? ""
  );
  const [importDate, setImportDate] = useState(getTodayInputValue);
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<DraftImportRow[]>([createEmptyRow()]);

  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [viewingReceipt, setViewingReceipt] = useState<ImportReceiptDTO | null>(
    null
  );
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
      unitPrice: med ? String(med.importPrice) : "0",
    });
  }

  function addRow() {
    setRows((prev) => [...prev, createEmptyRow()]);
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
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);

    if (!supplierName.trim()) {
      setNotice({
        type: "error",
        text: "Vui lòng chọn hoặc nhập tên nhà cung cấp.",
      });
      return;
    }

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.medicineId) {
        setNotice({
          type: "error",
          text: `Dòng ${i + 1}: Vui lòng chọn mặt hàng thuốc.`,
        });
        return;
      }
      if (!r.batchNumber.trim()) {
        setNotice({
          type: "error",
          text: `Dòng ${i + 1}: Số lô (Batch) là bắt buộc.`,
        });
        return;
      }
      if (!r.expiryDate) {
        setNotice({
          type: "error",
          text: `Dòng ${i + 1}: Hạn sử dụng (Expiry Date) là bắt buộc.`,
        });
        return;
      }
      if ((Number(r.quantity) || 0) <= 0) {
        setNotice({
          type: "error",
          text: `Dòng ${i + 1}: Số lượng nhập phải lớn hơn 0.`,
        });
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
          items: rows.map((r) => ({
            medicineId: r.medicineId,
            batchNumber: r.batchNumber.trim().toUpperCase(),
            expiryDate: r.expiryDate,
            quantity: Number(r.quantity),
            unitPrice: Number(r.unitPrice),
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error ?? "Không thể lưu phiếu nhập kho.",
        });
        return;
      }

      setRows([createEmptyRow()]);
      setNote("");
      await refreshData();
      setNotice({
        type: "success",
        text: `Đã lưu phiếu nhập ${data.receipt.code} và tự động cộng dồn vào tồn kho.`,
      });
    } catch {
      setNotice({
        type: "error",
        text: "Không thể kết nối máy chủ. Vui lòng thử lại.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm ${
            notice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs underline cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Form Tạo phiếu nhập kho */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <PackagePlus className="h-4 w-4 text-primary" />
                Lập phiếu nhập kho mới
              </CardTitle>
              <CardDescription>
                Bắt buộc nhập Số lô (Batch) và Hạn sử dụng cho từng mặt hàng.
                Khi lưu, hệ thống tự động cộng dồn vào lô tồn kho tương ứng.
              </CardDescription>
            </div>
          </div>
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
              <div className="flex items-center justify-between">
                <Label>Danh sách thuốc nhập kho *</Label>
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

              <div className="rounded-lg border border-border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-[220px]">Thuốc *</TableHead>
                      <TableHead className="min-w-[130px]">Số lô *</TableHead>
                      <TableHead className="min-w-[145px]">Hạn sử dụng *</TableHead>
                      <TableHead className="w-[100px]">Số lượng *</TableHead>
                      <TableHead className="min-w-[130px]">Giá nhập (VNĐ) *</TableHead>
                      <TableHead className="text-right min-w-[120px]">Thành tiền</TableHead>
                      <TableHead className="w-[48px]"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => {
                      const med = medicineMap.get(row.medicineId);
                      const subtotal =
                        (Number(row.quantity) || 0) *
                        (Number(row.unitPrice) || 0);

                      return (
                        <TableRow key={row.key}>
                          <TableCell>
                            <select
                              value={row.medicineId}
                              onChange={(e) =>
                                handleMedicineChange(row.key, e.target.value)
                              }
                              required
                              className="flex h-9 w-full rounded-md border border-input bg-card px-2.5 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <option value="">-- Chọn thuốc --</option>
                              {medicines.map((m) => (
                                <option key={m.id} value={m.id}>
                                  [{m.code}] {m.name} ({m.unit})
                                </option>
                              ))}
                            </select>
                            {med && (
                              <p className="text-[11px] text-muted-foreground mt-1 truncate">
                                {med.activeIngredient}
                              </p>
                            )}
                          </TableCell>
                          <TableCell>
                            <Input
                              value={row.batchNumber}
                              onChange={(e) =>
                                updateRow(row.key, {
                                  batchNumber: e.target.value,
                                })
                              }
                              placeholder="VD: LOT-2612"
                              required
                            />
                          </TableCell>
                          <TableCell>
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
                          <TableCell>
                            <Input
                              type="number"
                              min={1}
                              step={1}
                              value={row.quantity}
                              onChange={(e) =>
                                updateRow(row.key, { quantity: e.target.value })
                              }
                              required
                            />
                          </TableCell>
                          <TableCell>
                            <Input
                              type="number"
                              min={0}
                              step={500}
                              value={row.unitPrice}
                              onChange={(e) =>
                                updateRow(row.key, {
                                  unitPrice: e.target.value,
                                })
                              }
                              required
                            />
                          </TableCell>
                          <TableCell className="text-right font-medium text-sm whitespace-nowrap">
                            {formatVND(subtotal)}
                          </TableCell>
                          <TableCell>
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
                {submitting
                  ? "Đang lưu phiếu nhập..."
                  : "Lưu phiếu nhập & Cộng tồn kho"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Danh sách phiếu nhập gần đây */}
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <CardTitle className="text-base">
                Lịch sử phiếu nhập kho &amp; tồn đầu kỳ
              </CardTitle>
              <CardDescription>
                Hiển thị tối đa 60 phiếu mới nhất, phân biệt rõ hàng nhập mới và
                tồn đầu kỳ / kiểm kê.
              </CardDescription>
            </div>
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
                      {r.type === "IMPORT" ? (
                        <Badge variant="success">
                          {RECEIPT_TYPE_LABELS[r.type]}
                        </Badge>
                      ) : r.type === "OPENING_STOCK" ? (
                        <Badge variant="secondary">
                          {RECEIPT_TYPE_LABELS[r.type]}
                        </Badge>
                      ) : (
                        <Badge variant="warning">
                          {RECEIPT_TYPE_LABELS[r.type]}
                        </Badge>
                      )}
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
      >
        <DialogHeader onClose={() => setViewingReceipt(null)}>
          <DialogTitle>
            Chi tiết phiếu nhập — {viewingReceipt?.code}
          </DialogTitle>
          <DialogDescription>
            Nhà cung cấp: {viewingReceipt?.supplierName} • Ngày nhập:{" "}
            {viewingReceipt ? formatDate(viewingReceipt.importDate) : ""}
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
                      {item.quantity} {item.medicineUnit}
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

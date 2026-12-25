"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Plus,
  Trash2,
  ClipboardCheck,
  Download,
  Upload,
  Eye,
  CheckCircle2,
  AlertCircle,
  Calendar,
} from "lucide-react";
import {
  RECEIPT_TYPE_LABELS,
  type ImportReceiptDTO,
  type MedicineOptionDTO,
} from "@/lib/validations/import";
import { formatDate, formatDateTime, formatVND } from "@/lib/utils";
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

interface OpeningStockClientProps {
  initialReceipts: ImportReceiptDTO[];
  initialMedicines: MedicineOptionDTO[];
}

interface DraftAuditRow {
  key: string;
  medicineId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: string;
  unitPrice: string;
}

type AuditMode = "OPENING_STOCK" | "AUDIT";

function getTodayInputValue(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function createEmptyRow(): DraftAuditRow {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    medicineId: "",
    batchNumber: "",
    expiryDate: "",
    quantity: "10",
    unitPrice: "0",
  };
}

export function OpeningStockClient({
  initialReceipts,
  initialMedicines,
}: OpeningStockClientProps) {
  const [receipts, setReceipts] = useState<ImportReceiptDTO[]>(initialReceipts);
  const [medicines, setMedicines] =
    useState<MedicineOptionDTO[]>(initialMedicines);

  const [mode, setMode] = useState<AuditMode>("OPENING_STOCK");
  const [importDate, setImportDate] = useState(getTodayInputValue);
  const [note, setNote] = useState("Kiểm kê tồn cuối năm 2026");
  const [rows, setRows] = useState<DraftAuditRow[]>([createEmptyRow()]);

  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
    details?: string[];
  } | null>(null);

  const [viewingReceipt, setViewingReceipt] = useState<ImportReceiptDTO | null>(
    null
  );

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

  function updateRow(key: string, patch: Partial<DraftAuditRow>) {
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
    const res = await fetch("/api/imports?types=OPENING_STOCK,AUDIT", {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = await res.json();
    setReceipts(data.receipts);
    setMedicines(data.medicines);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);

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
          text: `Dòng ${i + 1}: Hạn sử dụng (HSD) là bắt buộc.`,
        });
        return;
      }
      if ((Number(r.quantity) || 0) <= 0) {
        setNotice({
          type: "error",
          text: `Dòng ${i + 1}: Số lượng tồn thực tế phải lớn hơn 0.`,
        });
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/imports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: mode,
          supplierName:
            mode === "AUDIT" ? "Điều chỉnh kiểm kê" : "Tồn kho đầu kỳ",
          importDate,
          note: note.trim() || "Kiểm kê tồn cuối năm 2026",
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
          text: data.error ?? "Không thể lưu phiếu tồn đầu kỳ.",
        });
        return;
      }

      setRows([createEmptyRow()]);
      await refreshData();
      setNotice({
        type: "success",
        text: `Đã lưu phiếu ${RECEIPT_TYPE_LABELS[mode]} ${data.receipt.code} và cộng dồn tồn kho theo đúng Lô + HSD (sẵn sàng bán FEFO).`,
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

  async function handleExcelUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setNotice(null);
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("type", mode);
      formData.append("importDate", importDate);
      formData.append("note", note.trim() || "Kiểm kê tồn cuối năm 2026");

      const res = await fetch("/api/opening-stock/import-excel", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        setNotice({
          type: "error",
          text: data.error ?? "Không thể nhập dữ liệu từ file Excel.",
          details: Array.isArray(data.details) ? data.details : undefined,
        });
        return;
      }

      await refreshData();
      const extraMsg =
        data.createdMedicinesCount > 0
          ? ` (đã tự động tạo mới ${data.createdMedicinesCount} thuốc chưa có trong danh mục)`
          : "";
      setNotice({
        type: "success",
        text: `Đã nhập thành công ${data.importedRows} dòng từ Excel vào phiếu ${data.receipt.code}${extraMsg}.`,
      });
    } catch {
      setNotice({
        type: "error",
        text: "Lỗi kết nối khi tải file Excel lên máy chủ.",
      });
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm space-y-1.5 ${
            notice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 font-medium">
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
              className="text-xs underline cursor-pointer shrink-0"
            >
              Đóng
            </button>
          </div>
          {notice.details && notice.details.length > 0 && (
            <ul className="list-disc pl-6 text-xs space-y-0.5">
              {notice.details.map((d, idx) => (
                <li key={idx}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Khối nhập nhanh từ Excel */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-base">
                Nhập hàng loạt từ Excel (.xlsx)
              </CardTitle>
              <CardDescription>
                Tải file mẫu, điền danh sách tồn đầu kỳ (Mã/Tên thuốc, Số lô,
                HSD, Số lượng, Giá vốn) rồi tải lên 1 lần. Thuốc chưa có trong
                danh mục sẽ tự động được tạo mới nếu có Tên thuốc.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  window.location.href = "/api/opening-stock/template";
                }}
              >
                <Download className="h-4 w-4" />
                Tải file Excel mẫu
              </Button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                onChange={handleExcelUpload}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-4 w-4" />
                {uploading ? "Đang xử lý Excel..." : "Nhập từ Excel (.xlsx)"}
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* Form nhập nhanh nhiều dòng trực tiếp */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <ClipboardCheck className="h-4 w-4 text-primary" />
                Lập phiếu Kiểm kê / Tồn đầu kỳ
              </CardTitle>
              <CardDescription>
                Ghi nhận số lượng tồn thực tế theo từng Lô + HSD. Dữ liệu sẽ
                được cộng dồn vào kho để POS bán theo nguyên tắc FEFO.
              </CardDescription>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMode("OPENING_STOCK");
                  if (note === "Điều chỉnh kiểm kê kho") {
                    setNote("Kiểm kê tồn cuối năm 2026");
                  }
                }}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  mode === "OPENING_STOCK"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-muted-foreground hover:bg-muted"
                }`}
              >
                Tồn đầu kỳ
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("AUDIT");
                  if (note === "Kiểm kê tồn cuối năm 2026") {
                    setNote("Điều chỉnh kiểm kê kho");
                  }
                }}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  mode === "AUDIT"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-muted-foreground hover:bg-muted"
                }`}
              >
                Điều chỉnh kiểm kê
              </button>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="audit-date">Ngày ghi nhận *</Label>
                <Input
                  id="audit-date"
                  type="date"
                  value={importDate}
                  onChange={(e) => setImportDate(e.target.value)}
                  required
                />
              </div>

              <div className="md:col-span-2 space-y-1.5">
                <Label htmlFor="audit-note">Ghi chú đợt kiểm kê</Label>
                <Input
                  id="audit-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="VD: Kiểm kê tồn cuối năm 2026"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Danh sách lô tồn thực tế *</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addRow}
                >
                  <Plus className="h-4 w-4" />
                  Thêm dòng
                </Button>
              </div>

              <div className="rounded-lg border border-border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="min-w-[220px]">Thuốc *</TableHead>
                      <TableHead className="min-w-[130px]">Số lô *</TableHead>
                      <TableHead className="min-w-[145px]">
                        Hạn sử dụng *
                      </TableHead>
                      <TableHead className="w-[115px]">
                        SL tồn thực tế *
                      </TableHead>
                      <TableHead className="min-w-[130px]">
                        Giá vốn (VNĐ) *
                      </TableHead>
                      <TableHead className="text-right min-w-[120px]">
                        Thành tiền
                      </TableHead>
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
                              placeholder="VD: LOT-TDK-01"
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

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-2 border-t border-border">
              <div className="text-sm">
                <span className="text-muted-foreground">
                  Tổng giá trị tồn ({rows.length} dòng):{" "}
                </span>
                <span className="text-lg font-bold text-primary">
                  {formatVND(totalAmount)}
                </span>
              </div>

              <Button type="submit" disabled={submitting} size="lg">
                <ClipboardCheck className="h-4 w-4" />
                {submitting
                  ? "Đang lưu phiếu..."
                  : mode === "AUDIT"
                    ? "Lưu phiếu kiểm kê"
                    : "Lưu phiếu tồn đầu kỳ"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Lịch sử phiếu Tồn đầu kỳ / Kiểm kê */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">
                Phiếu Tồn đầu kỳ &amp; Kiểm kê gần đây
              </CardTitle>
              <CardDescription>
                Tách biệt khỏi phiếu nhập hàng mới từ nhà cung cấp để dễ đối
                chiếu sổ sách.
              </CardDescription>
            </div>
            <Badge variant="secondary">{receipts.length} phiếu</Badge>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mã phiếu</TableHead>
                <TableHead>Loại phiếu</TableHead>
                <TableHead>Thời gian</TableHead>
                <TableHead>Ghi chú</TableHead>
                <TableHead className="text-right">Số dòng</TableHead>
                <TableHead className="text-right">Tổng giá trị</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {receipts.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="h-24 text-center text-muted-foreground"
                  >
                    Chưa có phiếu tồn đầu kỳ hoặc điều chỉnh kiểm kê nào.
                  </TableCell>
                </TableRow>
              ) : (
                receipts.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-mono text-xs font-semibold text-primary">
                      {r.code}
                    </TableCell>
                    <TableCell>
                      {r.type === "AUDIT" ? (
                        <Badge variant="warning">
                          {RECEIPT_TYPE_LABELS[r.type]}
                        </Badge>
                      ) : (
                        <Badge variant="secondary">
                          {RECEIPT_TYPE_LABELS[r.type]}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                        {formatDateTime(r.importDate)}
                      </span>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-xs truncate">
                      {r.note || r.supplierName}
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

      {/* Dialog xem chi tiết phiếu */}
      <Dialog
        open={Boolean(viewingReceipt)}
        onOpenChange={(open) => !open && setViewingReceipt(null)}
      >
        <DialogHeader onClose={() => setViewingReceipt(null)}>
          <DialogTitle>
            Chi tiết phiếu — {viewingReceipt?.code}
          </DialogTitle>
          <DialogDescription>
            {viewingReceipt ? RECEIPT_TYPE_LABELS[viewingReceipt.type] : ""} •{" "}
            {viewingReceipt ? formatDateTime(viewingReceipt.importDate) : ""}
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
            <span className="font-medium">Tổng giá trị:</span>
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

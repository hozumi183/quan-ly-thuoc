"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Plus,
  Trash2,
  ClipboardCheck,
  Download,
  Upload,
  Eye,
  Calendar,
  Search,
  FileSpreadsheet,
  Package,
  Layers,
  Wallet,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import {
  RECEIPT_TYPE_LABELS,
  type ImportReceiptDTO,
  type MedicineOptionDTO,
} from "@/lib/validations/import";
import type {
  OpeningStockExpiryFilter,
  OpeningStockReportDTO,
} from "@/lib/services/opening-stock-service";
import { formatDate, formatVND, normalizeVietnamese } from "@/lib/utils";
import { downloadFileFromApi } from "@/lib/download";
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

interface OpeningStockClientProps {
  initialReceipts: ImportReceiptDTO[];
  initialMedicines: MedicineOptionDTO[];
  initialReport: OpeningStockReportDTO;
  dataVersion: number;
  onDataChanged: () => void;
}

interface DraftOpeningRow {
  key: string;
  medicineId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: string;
  unitPrice: string;
}

interface ExcelPreviewData {
  dryRun: true;
  canImport: boolean;
  validRowsCount: number;
  errorCount: number;
  errors: string[];
  newMedicines: { code: string; name: string; unit: string }[];
  restoredMedicines: { code: string; name: string }[];
  totalQty: number;
  totalValue: number;
  sampleRows: {
    rowNum: number;
    code: string;
    name: string;
    unit: string;
    batchNumber: string;
    expiryDate: string;
    quantity: number;
    unitPrice: number;
  }[];
}

function createEmptyRow(): DraftOpeningRow {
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
  initialReport,
  dataVersion,
  onDataChanged,
}: OpeningStockClientProps) {
  const router = useRouter();
  const [receipts, setReceipts] = useState<ImportReceiptDTO[]>(initialReceipts);
  const [medicines, setMedicines] =
    useState<MedicineOptionDTO[]>(initialMedicines);
  const [report, setReport] = useState<OpeningStockReportDTO>(initialReport);

  const [importDate, setImportDate] = useState(getTodayInputValueVn);
  const [note, setNote] = useState("Kiểm kê tồn đầu kỳ");
  const [rows, setRows] = useState<DraftOpeningRow[]>([createEmptyRow()]);

  const [submitting, setSubmitting] = useState(false);
  const [previewingExcel, setPreviewingExcel] = useState(false);
  const [committingExcel, setCommittingExcel] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [pendingExcelFile, setPendingExcelFile] = useState<File | null>(null);
  const [excelPreview, setExcelPreview] = useState<ExcelPreviewData | null>(
    null
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isFirstRenderRef = useRef(true);

  // Bộ lọc cho phần Check / Đối chiếu tồn đầu kỳ
  const [checkSearch, setCheckSearch] = useState("");
  const [checkExpiry, setCheckExpiry] =
    useState<OpeningStockExpiryFilter>("all");

  const [viewingReceipt, setViewingReceipt] = useState<ImportReceiptDTO | null>(
    null
  );

  async function refreshData() {
    const [impRes, repRes] = await Promise.all([
      fetch("/api/imports?types=OPENING_STOCK", { cache: "no-store" }),
      fetch("/api/opening-stock/report", { cache: "no-store" }),
    ]);
    if (impRes.ok) {
      const data = await impRes.json();
      setReceipts(data.receipts);
      setMedicines(data.medicines);
    }
    if (repRes.ok) {
      const repData = await repRes.json();
      setReport(repData);
    }
  }

  // Đồng bộ lại tồn hiện tại khi tab Kiểm kê thực tế vừa chốt phiếu
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    void refreshData();
  }, [dataVersion]);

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

  // Lọc bảng Check tồn đầu kỳ phía client không dấu
  const filteredCheckRows = useMemo(() => {
    const nq = normalizeVietnamese(checkSearch);
    return report.rows.filter((row) => {
      if (checkExpiry === "expiring") {
        if (row.isExpired || row.daysUntilExpiry > 60) return false;
      } else if (checkExpiry === "expired") {
        if (!row.isExpired) return false;
      }

      if (!nq) return true;
      return normalizeVietnamese(
        `${row.medicineName} ${row.medicineCode} ${row.batchNumber} ${row.receiptCode}`
      ).includes(nq);
    });
  }, [report.rows, checkSearch, checkExpiry]);

  const filteredCheckTotals = useMemo(() => {
    let totalQty = 0;
    let totalValue = 0;
    for (const r of filteredCheckRows) {
      totalQty += r.quantity;
      totalValue += r.subtotal;
    }
    return { totalQty, totalValue };
  }, [filteredCheckRows]);

  function updateRow(key: string, patch: Partial<DraftOpeningRow>) {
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
    setRows((prev) =>
      prev.length > 1 ? prev.filter((r) => r.key !== key) : prev
    );
  }

  async function handleExportOpeningReport() {
    const params = new URLSearchParams();
    if (checkSearch.trim()) params.set("q", checkSearch.trim());
    if (checkExpiry !== "all") params.set("expiry", checkExpiry);
    setExporting(true);
    try {
      await downloadFileFromApi(
        `/api/opening-stock/export?${params.toString()}`,
        "bao-cao-ton-dau-ky.xlsx"
      );
      toast.success("Đã tải xuống báo cáo tồn đầu kỳ (.xlsx).");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể xuất báo cáo Excel."
      );
    } finally {
      setExporting(false);
    }
  }

  async function handleDownloadTemplate() {
    setExporting(true);
    try {
      await downloadFileFromApi(
        "/api/opening-stock/template",
        "mau-ton-dau-ky.xlsx"
      );
      toast.success("Đã tải file mẫu Excel tồn đầu kỳ.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể tải file mẫu Excel."
      );
    } finally {
      setExporting(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (!r.medicineId) {
        toast.error(`Dòng ${i + 1}: Vui lòng chọn mặt hàng thuốc.`);
        return;
      }
      if (!r.batchNumber.trim()) {
        toast.error(`Dòng ${i + 1}: Số lô (Batch) là bắt buộc.`);
        return;
      }
      if (!r.expiryDate) {
        toast.error(`Dòng ${i + 1}: Hạn sử dụng (HSD) là bắt buộc.`);
        return;
      }
      if ((Number(r.quantity) || 0) <= 0) {
        toast.error(`Dòng ${i + 1}: Số lượng tồn đầu kỳ phải lớn hơn 0.`);
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/imports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "OPENING_STOCK",
          supplierName: "Tồn kho đầu kỳ",
          importDate,
          note: note.trim() || "Kiểm kê tồn đầu kỳ",
          items: rows.map((r) => ({
            medicineId: r.medicineId,
            batchNumber: r.batchNumber.trim().toUpperCase(),
            expiryDate: r.expiryDate,
            quantity: Number(r.quantity),
            unitPrice: Number(r.unitPrice || 0),
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Không thể lưu phiếu tồn đầu kỳ.");
        return;
      }

      setRows([createEmptyRow()]);
      await refreshData();
      onDataChanged();
      router.refresh();
      toast.success(
        `Đã lưu phiếu Tồn đầu kỳ ${data.receipt.code} và cộng dồn tồn kho theo Lô + HSD.`
      );
    } catch {
      toast.error("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  // Bước 1: Xem trước file Excel (?dryRun=true) trước khi ghi DB
  async function handleExcelSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setPreviewingExcel(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("importDate", importDate);
      formData.append("note", note.trim() || "Kiểm kê tồn đầu kỳ");

      const res = await fetch("/api/opening-stock/import-excel?dryRun=true", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "File Excel không hợp lệ.");
        return;
      }

      setPendingExcelFile(file);
      setExcelPreview(data as ExcelPreviewData);
    } catch {
      toast.error("Lỗi kết nối khi kiểm tra file Excel.");
    } finally {
      setPreviewingExcel(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  // Bước 2: Người dùng bấm "Xác nhận nhập vào kho" sau khi kiểm tra Preview
  async function handleConfirmExcelImport() {
    if (!pendingExcelFile) return;

    setCommittingExcel(true);
    try {
      const formData = new FormData();
      formData.append("file", pendingExcelFile);
      formData.append("importDate", importDate);
      formData.append("note", note.trim() || "Kiểm kê tồn đầu kỳ");

      const res = await fetch("/api/opening-stock/import-excel", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Không thể nhập dữ liệu từ file Excel.");
        return;
      }

      setExcelPreview(null);
      setPendingExcelFile(null);
      await refreshData();
      onDataChanged();
      router.refresh();

      const extra: string[] = [];
      if (data.createdMedicinesCount > 0) {
        extra.push(`tạo mới ${data.createdMedicinesCount} thuốc`);
      }
      if (data.restoredMedicinesCount > 0) {
        extra.push(`khôi phục ${data.restoredMedicinesCount} thuốc`);
      }
      toast.success(
        `Đã nhập ${data.importedRows} dòng vào phiếu ${data.receipt.code}${extra.length ? ` (${extra.join(", ")})` : ""}.`
      );
    } catch {
      toast.error("Lỗi kết nối khi ghi file Excel vào kho.");
    } finally {
      setCommittingExcel(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. Khối Check / Đối chiếu Tồn đầu kỳ */}
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Mã thuốc &amp; Lô
              </CardTitle>
              <Layers className="h-4 w-4 text-violet-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {report.overallSummary.medicineCount}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  mã • {report.overallSummary.batchCount} lô
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Tổng SL đầu kỳ
              </CardTitle>
              <Package className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {report.overallSummary.totalQty.toLocaleString("vi-VN")}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium text-muted-foreground">
                Tổng vốn đầu kỳ
              </CardTitle>
              <Wallet className="h-4 w-4 text-violet-600" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-violet-700">
                {formatVND(report.overallSummary.totalValue)}
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader className="space-y-3 pb-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <CardTitle className="text-base">
                Đối chiếu Tồn đầu kỳ
              </CardTitle>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleExportOpeningReport()}
                disabled={filteredCheckRows.length === 0 || exporting}
              >
                <FileSpreadsheet className="h-4 w-4" />
                {exporting ? "Đang xuất..." : "Xuất Excel"}
              </Button>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={checkSearch}
                  onChange={(e) => setCheckSearch(e.target.value)}
                  placeholder="Tìm mã, tên thuốc, số lô..."
                  className="pl-9"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { key: "all", label: "Tất cả" },
                    { key: "expiring", label: "Sắp hết hạn (≤ 60 ngày)" },
                    { key: "expired", label: "Đã hết hạn" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setCheckExpiry(tab.key)}
                    className={`rounded-lg border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                      checkExpiry === tab.key
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mã thuốc</TableHead>
                  <TableHead>Tên thuốc</TableHead>
                  <TableHead>Số lô</TableHead>
                  <TableHead>HSD</TableHead>
                  <TableHead className="text-right">SL đầu kỳ</TableHead>
                  <TableHead className="text-right">Giá vốn</TableHead>
                  <TableHead className="text-right">Thành tiền</TableHead>
                  <TableHead className="text-right">Tồn hiện tại</TableHead>
                  <TableHead>Ngày ghi nhận</TableHead>
                  <TableHead>Ghi chú</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredCheckRows.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={10}
                      className="h-24 text-center text-muted-foreground"
                    >
                      Chưa có dòng dữ liệu tồn đầu kỳ nào phù hợp bộ lọc.
                    </TableCell>
                  </TableRow>
                ) : (
                  <>
                    {filteredCheckRows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="font-mono text-xs font-semibold text-primary whitespace-nowrap">
                          {row.medicineCode}
                        </TableCell>
                        <TableCell>
                          <div className="text-sm font-medium">
                            {row.medicineName}
                          </div>
                          <div className="text-[11px] font-mono text-muted-foreground">
                            {row.receiptCode}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs whitespace-nowrap">
                          {row.batchNumber}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <div className="text-xs font-medium">
                            {formatDate(row.expiryDate)}
                          </div>
                          {row.isExpired ? (
                            <Badge
                              variant="destructive"
                              className="text-[10px] px-1.5 py-0 mt-0.5"
                            >
                              Đã hết hạn
                            </Badge>
                          ) : row.daysUntilExpiry <= 60 ? (
                            <Badge
                              variant={
                                row.daysUntilExpiry <= 30
                                  ? "destructive"
                                  : "warning"
                              }
                              className="text-[10px] px-1.5 py-0 mt-0.5"
                            >
                              Còn {row.daysUntilExpiry} ngày
                            </Badge>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right text-sm font-medium whitespace-nowrap">
                          {row.quantity} {row.unit}
                        </TableCell>
                        <TableCell className="text-right text-xs whitespace-nowrap">
                          {formatVND(row.unitPrice)}
                        </TableCell>
                        <TableCell className="text-right text-xs font-semibold whitespace-nowrap">
                          {formatVND(row.subtotal)}
                        </TableCell>
                        <TableCell className="text-right text-xs font-medium whitespace-nowrap">
                          {row.currentRemainingQty} {row.unit}
                        </TableCell>
                        <TableCell className="text-xs whitespace-nowrap">
                          {formatDate(row.importDate)}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground max-w-[180px] truncate">
                          {row.note || "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="bg-muted/40 font-semibold">
                      <TableCell colSpan={4} className="text-xs">
                        Tổng cộng ({filteredCheckRows.length} dòng đang hiển
                        thị)
                      </TableCell>
                      <TableCell className="text-right text-sm whitespace-nowrap">
                        {filteredCheckTotals.totalQty.toLocaleString("vi-VN")}
                      </TableCell>
                      <TableCell />
                      <TableCell className="text-right text-sm text-violet-700 whitespace-nowrap">
                        {formatVND(filteredCheckTotals.totalValue)}
                      </TableCell>
                      <TableCell colSpan={3} />
                    </TableRow>
                  </>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* 2. Khối nhập nhanh từ Excel */}
      <Card>
        <CardHeader className="py-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <CardTitle className="text-base">
              Nhập tồn đầu kỳ từ Excel (.xlsx)
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={exporting}
                onClick={() => void handleDownloadTemplate()}
              >
                <Download className="h-4 w-4" />
                Tải mẫu Excel
              </Button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx"
                className="hidden"
                onChange={handleExcelSelect}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={previewingExcel || committingExcel}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-4 w-4" />
                {previewingExcel ? "Đang kiểm tra file..." : "Chọn file Excel (Xem trước)"}
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* 3. Form nhập nhanh nhiều dòng trực tiếp */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-primary" />
            Nhập tồn đầu kỳ trực tiếp
          </CardTitle>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="opening-date">Ngày ghi nhận *</Label>
                <Input
                  id="opening-date"
                  type="date"
                  value={importDate}
                  onChange={(e) => setImportDate(e.target.value)}
                  required
                />
              </div>

              <div className="md:col-span-2 space-y-1.5">
                <Label htmlFor="opening-note">Ghi chú tồn đầu kỳ</Label>
                <Input
                  id="opening-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={`VD: Kiểm kê tồn đầu kỳ ${new Date().getFullYear()}`}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Danh sách lô tồn đầu kỳ *</Label>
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
                          <TableCell className="min-w-[240px]">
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
                              onWheel={(e) => e.currentTarget.blur()}
                              required
                            />
                          </TableCell>
                          <TableCell>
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
                  Tổng giá trị tồn đầu kỳ ({rows.length} dòng):{" "}
                </span>
                <span className="text-lg font-bold text-primary">
                  {formatVND(totalAmount)}
                </span>
              </div>

              <Button type="submit" disabled={submitting} size="lg">
                <ClipboardCheck className="h-4 w-4" />
                {submitting ? "Đang lưu..." : "Lưu phiếu"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* 4. Lịch sử phiếu Tồn đầu kỳ */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">
              Phiếu Tồn đầu kỳ gần đây
            </CardTitle>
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
                    Chưa có phiếu tồn đầu kỳ nào.
                  </TableCell>
                </TableRow>
              ) : (
                receipts.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-mono text-xs font-semibold text-primary">
                      {r.code}
                    </TableCell>
                    <TableCell>
                      <TransactionTypeBadge type={r.type} />
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                        {formatDate(r.importDate)}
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

      {/* Dialog xem trước & xác nhận Import Excel */}
      <Dialog
        open={Boolean(excelPreview)}
        onOpenChange={(open) => {
          if (!open && !committingExcel) {
            setExcelPreview(null);
            setPendingExcelFile(null);
          }
        }}
        size="xl"
      >
        <DialogHeader
          onClose={() => {
            if (!committingExcel) {
              setExcelPreview(null);
              setPendingExcelFile(null);
            }
          }}
        >
          <DialogTitle>Xem trước dữ liệu Import Excel tồn đầu kỳ</DialogTitle>
          <DialogDescription>
            File: {pendingExcelFile?.name} — Kiểm tra kết quả đối chiếu trước
            khi xác nhận ghi vào kho.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4 text-xs">
          {excelPreview && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-md bg-emerald-50 border border-emerald-200 p-3">
                  <p className="text-emerald-700">Dòng hợp lệ</p>
                  <p className="text-lg font-bold text-emerald-800 mt-0.5">
                    {excelPreview.validRowsCount}
                  </p>
                </div>
                <div
                  className={`rounded-md border p-3 ${
                    excelPreview.errorCount > 0
                      ? "bg-red-50 border-red-200 text-red-700"
                      : "bg-muted/40 border-border text-muted-foreground"
                  }`}
                >
                  <p>Dòng lỗi</p>
                  <p className="text-lg font-bold mt-0.5">
                    {excelPreview.errorCount}
                  </p>
                </div>
                <div className="rounded-md bg-muted/40 border border-border p-3">
                  <p className="text-muted-foreground">Tổng số lượng</p>
                  <p className="text-lg font-bold mt-0.5">
                    {excelPreview.totalQty.toLocaleString("vi-VN")}
                  </p>
                </div>
                <div className="rounded-md bg-muted/40 border border-border p-3">
                  <p className="text-muted-foreground">Tổng giá trị vốn</p>
                  <p className="text-lg font-bold text-primary mt-0.5">
                    {formatVND(excelPreview.totalValue)}
                  </p>
                </div>
              </div>

              {excelPreview.errors.length > 0 && (
                <div className="rounded-md border border-red-200 bg-red-50 p-3 text-red-700 space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    Cần sửa {excelPreview.errorCount} lỗi trong file Excel trước
                    khi nhập:
                  </p>
                  <ul className="list-disc pl-5 space-y-0.5 max-h-40 overflow-y-auto">
                    {excelPreview.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}

              {excelPreview.restoredMedicines.length > 0 && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-800">
                  <p className="font-semibold">
                    Sẽ tự động khôi phục {excelPreview.restoredMedicines.length}{" "}
                    mã thuốc từng ngừng kinh doanh:
                  </p>
                  <p className="mt-1">
                    {excelPreview.restoredMedicines
                      .map((m) => `${m.code} (${m.name})`)
                      .join(", ")}
                  </p>
                </div>
              )}

              {excelPreview.newMedicines.length > 0 && (
                <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-blue-800">
                  <p className="font-semibold">
                    Sẽ tự động tạo mới {excelPreview.newMedicines.length} mặt
                    hàng chưa có trong danh mục:
                  </p>
                  <p className="mt-1">
                    {excelPreview.newMedicines
                      .slice(0, 12)
                      .map((m) => `${m.code} — ${m.name} (${m.unit})`)
                      .join("; ")}
                    {excelPreview.newMedicines.length > 12
                      ? ` ...và ${excelPreview.newMedicines.length - 12} thuốc khác`
                      : ""}
                  </p>
                </div>
              )}

              {excelPreview.sampleRows.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-medium text-muted-foreground">
                    Xem trước {excelPreview.sampleRows.length} dòng đầu tiên:
                  </p>
                  <div className="rounded-lg border border-border overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Dòng</TableHead>
                          <TableHead>Mã / Tên thuốc</TableHead>
                          <TableHead>Số lô</TableHead>
                          <TableHead>HSD</TableHead>
                          <TableHead className="text-right">SL</TableHead>
                          <TableHead className="text-right">Giá vốn</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {excelPreview.sampleRows.map((row) => (
                          <TableRow key={row.rowNum}>
                            <TableCell className="text-muted-foreground">
                              #{row.rowNum}
                            </TableCell>
                            <TableCell>
                              <span className="font-mono font-semibold text-primary">
                                {row.code || "(Tự sinh)"}
                              </span>{" "}
                              {row.name}
                            </TableCell>
                            <TableCell className="font-mono">
                              {row.batchNumber}
                            </TableCell>
                            <TableCell>{formatDate(row.expiryDate)}</TableCell>
                            <TableCell className="text-right">
                              {row.quantity} {row.unit}
                            </TableCell>
                            <TableCell className="text-right">
                              {formatVND(row.unitPrice)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}
            </>
          )}
        </DialogBody>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={committingExcel}
            onClick={() => {
              setExcelPreview(null);
              setPendingExcelFile(null);
            }}
          >
            Hủy
          </Button>
          <Button
            type="button"
            disabled={!excelPreview?.canImport || committingExcel}
            onClick={() => void handleConfirmExcelImport()}
          >
            <CheckCircle2 className="h-4 w-4" />
            {committingExcel
              ? "Đang nhập vào kho..."
              : `Xác nhận nhập vào kho (${excelPreview?.validRowsCount ?? 0} dòng)`}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Dialog xem chi tiết phiếu */}
      <Dialog
        open={Boolean(viewingReceipt)}
        onOpenChange={(open) => !open && setViewingReceipt(null)}
        size="lg"
      >
        <DialogHeader onClose={() => setViewingReceipt(null)}>
          <DialogTitle>
            Chi tiết phiếu — {viewingReceipt?.code}
          </DialogTitle>
          <DialogDescription>
            {viewingReceipt ? RECEIPT_TYPE_LABELS[viewingReceipt.type] : ""} •{" "}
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

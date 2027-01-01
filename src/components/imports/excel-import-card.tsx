"use client";

import React, { useRef, useState } from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Info,
  Layers,
  Upload,
} from "lucide-react";
import type { ExcelImportPreviewDTO } from "@/lib/services/excel-import-service";
import type {
  CreatableReceiptType,
  SupplierDTO,
} from "@/lib/validations/import";
import { formatVND } from "@/lib/utils";
import { downloadFileFromApi } from "@/lib/download";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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

const EXPIRY_FORMAT_NOTE =
  "Hạn sử dụng hỗ trợ: dd/mm/yyyy, dd/mm/yy, mm/yyyy, mm/yy";

interface ExcelImportCardProps {
  mode: CreatableReceiptType;
  importDate: string;
  note: string;
  supplierName?: string;
  suppliers?: SupplierDTO[];
  onSupplierNameChange?: (name: string) => void;
  onImportSuccess: () => Promise<void> | void;
}

export function ExcelImportCard({
  mode,
  importDate,
  note,
  supplierName = "",
  suppliers = [],
  onSupplierNameChange,
  onImportSuccess,
}: ExcelImportCardProps) {
  const isOpeningStock = mode === "OPENING_STOCK";
  const templateEndpoint = isOpeningStock
    ? "/api/opening-stock/template"
    : "/api/imports/template";
  const templateFilename = isOpeningStock
    ? "mau-ton-dau-ky.xlsx"
    : "mau-nhap-kho.xlsx";
  const importEndpoint = isOpeningStock
    ? "/api/opening-stock/import-excel"
    : "/api/imports/import-excel";

  const [downloading, setDownloading] = useState(false);
  const [previewingExcel, setPreviewingExcel] = useState(false);
  const [committingExcel, setCommittingExcel] = useState(false);
  const [pendingExcelFile, setPendingExcelFile] = useState<File | null>(null);
  const [excelPreview, setExcelPreview] =
    useState<ExcelImportPreviewDTO | null>(null);
  const [dialogSupplierName, setDialogSupplierName] = useState(supplierName);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeSupplierName = isOpeningStock
    ? "Tồn kho đầu kỳ"
    : dialogSupplierName.trim();

  async function handleDownloadTemplate() {
    setDownloading(true);
    try {
      await downloadFileFromApi(templateEndpoint, templateFilename);
      toast.success(
        isOpeningStock
          ? "Đã tải file mẫu Excel tồn đầu kỳ."
          : "Đã tải file mẫu Excel nhập kho."
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể tải file mẫu Excel."
      );
    } finally {
      setDownloading(false);
    }
  }

  async function handleExcelSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setPreviewingExcel(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("type", mode);
      formData.append("importDate", importDate);
      formData.append(
        "note",
        note.trim() ||
          (isOpeningStock ? "Kiểm kê tồn đầu kỳ" : "Nhập kho từ Excel")
      );
      if (!isOpeningStock && supplierName.trim()) {
        formData.append("supplierName", supplierName.trim());
      }

      const res = await fetch(`${importEndpoint}?dryRun=true`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "File Excel không hợp lệ.");
        return;
      }

      setDialogSupplierName(supplierName);
      setPendingExcelFile(file);
      setExcelPreview(data as ExcelImportPreviewDTO);
    } catch {
      toast.error("Lỗi kết nối khi kiểm tra file Excel.");
    } finally {
      setPreviewingExcel(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function handleConfirmExcelImport() {
    if (!pendingExcelFile) return;

    if (!isOpeningStock && activeSupplierName.length < 2) {
      toast.error("Vui lòng chọn hoặc nhập tên nhà cung cấp (tối thiểu 2 ký tự).");
      return;
    }

    setCommittingExcel(true);
    try {
      const formData = new FormData();
      formData.append("file", pendingExcelFile);
      formData.append("type", mode);
      formData.append("importDate", importDate);
      formData.append(
        "note",
        note.trim() ||
          (isOpeningStock
            ? "Kiểm kê tồn đầu kỳ (nhập từ Excel)"
            : "Nhập kho từ Excel")
      );

      if (!isOpeningStock) {
        const matchedSupplier = suppliers.find(
          (s) => s.name.toLowerCase() === activeSupplierName.toLowerCase()
        );
        if (matchedSupplier) {
          formData.append("supplierId", matchedSupplier.id);
        }
        formData.append("supplierName", activeSupplierName);
      }

      const res = await fetch(importEndpoint, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Không thể nhập dữ liệu từ file Excel.");
        return;
      }

      if (!isOpeningStock && onSupplierNameChange) {
        onSupplierNameChange(activeSupplierName);
      }

      setExcelPreview(null);
      setPendingExcelFile(null);
      await onImportSuccess();

      const extra: string[] = [];
      if (data.createdMedicinesCount > 0) {
        extra.push(`tạo mới ${data.createdMedicinesCount} thuốc`);
      }
      if (data.updatedSellPriceCount > 0) {
        extra.push(`cập nhật giá bán ${data.updatedSellPriceCount} thuốc`);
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

  function closeDialog() {
    if (!committingExcel) {
      setExcelPreview(null);
      setPendingExcelFile(null);
    }
  }

  const canConfirm =
    Boolean(excelPreview?.canImport) &&
    !committingExcel &&
    (isOpeningStock || activeSupplierName.length >= 2);

  return (
    <>
      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <CardTitle className="text-base flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 text-primary" />
              {isOpeningStock
                ? "Nhập tồn đầu kỳ từ Excel (.xlsx)"
                : "Nhập kho nhanh từ Excel (.xlsx)"}
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={downloading}
                onClick={() => void handleDownloadTemplate()}
              >
                <Download className="h-4 w-4" />
                {downloading ? "Đang tải..." : "Tải mẫu Excel"}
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
                {previewingExcel
                  ? "Đang kiểm tra file..."
                  : "Chọn file Excel (Xem trước)"}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="pt-0 pb-4">
          <div className="flex flex-col gap-1 text-xs text-muted-foreground">
            <p className="flex items-center gap-1.5 font-medium text-foreground/80">
              <Info className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>{EXPIRY_FORMAT_NOTE}</span>
            </p>
            <p>
              Mẫu 9 cột: <span className="font-medium">Mã hàng hóa</span> (tùy
              chọn), <span className="font-medium">Tên hàng hóa</span>,{" "}
              <span className="font-medium">Số lô</span> (tùy chọn, giữ số 0 đầu),{" "}
              <span className="font-medium">Hạn sử dụng</span>,{" "}
              <span className="font-medium">Số lượng</span>,{" "}
              <span className="font-medium">Đơn vị nhập</span>,{" "}
              <span className="font-medium">Đơn giá (Giá bán)</span>,{" "}
              <span className="font-medium">Tổng chiết khấu</span>,{" "}
              <span className="font-medium">VAT %</span>. Giá nhập mặc định =
              0đ (cập nhật sau). Hỗ trợ tự động đọc tất cả các sheet dữ liệu
              trong cùng 1 file Excel.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Dialog xem trước & xác nhận Import Excel */}
      <Dialog
        open={Boolean(excelPreview)}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
        size="xl"
        className="max-w-6xl"
      >
        <DialogHeader onClose={closeDialog}>
          <DialogTitle>
            {isOpeningStock
              ? "Xem trước dữ liệu Import Excel tồn đầu kỳ"
              : "Xem trước dữ liệu Import Excel nhập kho"}
          </DialogTitle>
          <DialogDescription>
            File: {pendingExcelFile?.name} — Kiểm tra Hạn sử dụng, Giá bán (từ
            Excel) và đối chiếu danh mục trước khi xác nhận ghi vào kho.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4 text-xs">
          {excelPreview && (
            <>
              {!isOpeningStock && (
                <div className="rounded-md border border-border bg-muted/30 p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div className="sm:col-span-2 space-y-1">
                    <Label
                      htmlFor="excel-import-supplier"
                      className="text-xs font-medium"
                    >
                      Nhà cung cấp cho phiếu nhập *
                    </Label>
                    <Input
                      id="excel-import-supplier"
                      list="excel-import-supplier-options"
                      value={dialogSupplierName}
                      onChange={(e) => setDialogSupplierName(e.target.value)}
                      placeholder="Chọn hoặc nhập tên nhà cung cấp..."
                      className="h-8 text-xs"
                    />
                    <datalist id="excel-import-supplier-options">
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.name} />
                      ))}
                    </datalist>
                  </div>
                  <div className="text-xs text-muted-foreground space-y-0.5">
                    <p>
                      Ngày nhập:{" "}
                      <span className="font-medium text-foreground">
                        {importDate}
                      </span>
                    </p>
                    <p className="truncate">
                      Ghi chú:{" "}
                      <span className="font-medium text-foreground">
                        {note.trim() || "Nhập kho từ Excel"}
                      </span>
                    </p>
                  </div>
                </div>
              )}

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
                  <p className="text-muted-foreground">Giá trị theo giá bán</p>
                  <p className="text-lg font-bold text-primary mt-0.5">
                    {formatVND(excelPreview.totalSellValue)}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Tổng phiếu nhập: {formatVND(excelPreview.totalImportValue)}
                  </p>
                </div>
              </div>

              <div className="rounded-md border border-blue-200 bg-blue-50/70 px-3 py-2 text-blue-900 flex items-start gap-2">
                <Info className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
                <p>
                  Giá trong file Excel được lưu làm{" "}
                  <span className="font-semibold">Giá bán</span>;{" "}
                  <span className="font-semibold">Giá nhập mặc định = 0đ</span>{" "}
                  (có thể cập nhật sau trong Danh mục thuốc / Lô hàng).
                </p>
              </div>

              {excelPreview.sheetsSummary.length > 0 && (
                <div className="rounded-md border border-border bg-muted/30 px-3 py-2 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                    <Layers className="h-3.5 w-3.5 text-primary shrink-0" />
                    Đã đọc {excelPreview.sheetsSummary.length} sheet:
                  </span>
                  <span className="text-muted-foreground">
                    {excelPreview.sheetsSummary
                      .map((s) => `${s.sheetName} (${s.rowCount})`)
                      .join(", ")}
                  </span>
                </div>
              )}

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
                <div className="rounded-md border border-blue-200 bg-blue-50/60 p-3 text-blue-900 space-y-1">
                  <p className="font-semibold">
                    Sẽ tự động tạo mới {excelPreview.newMedicines.length} mặt
                    hàng chưa có trong danh mục:
                  </p>
                  <p className="text-[11px] text-blue-800/90">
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

              {excelPreview.previewRows.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
                    <p className="font-medium">
                      Xem trước {excelPreview.previewRows.length}
                      {excelPreview.hasMorePreviewRows
                        ? ` / ${excelPreview.validRowsCount}`
                        : ""}{" "}
                      dòng dữ liệu đã chuẩn hóa:
                    </p>
                    <p className="text-[11px]">{EXPIRY_FORMAT_NOTE}</p>
                  </div>

                  <div className="rounded-lg border border-border overflow-auto max-h-80">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="whitespace-nowrap">
                            Sheet / Dòng
                          </TableHead>
                          <TableHead className="min-w-[200px]">
                            Mã / Tên hàng hóa
                          </TableHead>
                          <TableHead className="whitespace-nowrap">
                            Số lô
                          </TableHead>
                          <TableHead className="whitespace-nowrap">
                            Hạn sử dụng
                          </TableHead>
                          <TableHead className="text-right whitespace-nowrap">
                            SL &amp; ĐVT
                          </TableHead>
                          <TableHead className="text-right whitespace-nowrap">
                            Giá bán (từ Excel)
                          </TableHead>
                          <TableHead className="text-right whitespace-nowrap">
                            Chiết khấu
                          </TableHead>
                          <TableHead className="text-right whitespace-nowrap">
                            VAT %
                          </TableHead>
                          <TableHead className="text-right whitespace-nowrap">
                            Giá nhập
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {excelPreview.previewRows.map((row) => (
                          <TableRow key={`${row.sheetName}-${row.rowNum}`}>
                            <TableCell className="whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <Badge
                                  variant="secondary"
                                  className="text-[10px] px-1.5 py-0 font-medium max-w-[96px] truncate"
                                  title={row.sheetName}
                                >
                                  {row.sheetName}
                                </Badge>
                                <span className="text-muted-foreground font-mono text-[11px]">
                                  #{row.rowNum}
                                </span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono font-semibold text-primary">
                                  {row.matchedCode}
                                </span>
                                {row.isNewMedicine && (
                                  <Badge
                                    variant="secondary"
                                    className="text-[10px] px-1.5 py-0"
                                  >
                                    Mới
                                  </Badge>
                                )}
                              </div>
                              <div className="text-xs text-foreground mt-0.5">
                                {row.name}
                              </div>
                            </TableCell>
                            <TableCell className="font-mono whitespace-nowrap">
                              {row.isMissingBatch ? (
                                <Badge
                                  variant="secondary"
                                  className="text-[10px] px-1.5 py-0 font-sans font-normal"
                                  title="Tự động gán: KHONG-LO"
                                >
                                  Không lô
                                </Badge>
                              ) : (
                                row.batchNumber
                              )}
                            </TableCell>
                            <TableCell className="font-mono whitespace-nowrap">
                              {row.expiryDateDisplay}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap">
                              {row.quantity.toLocaleString("vi-VN")} {row.unit}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap font-semibold">
                              {row.sellPrice > 0 ? (
                                <span className="text-emerald-700">
                                  {formatVND(row.sellPrice)}
                                </span>
                              ) : (
                                <Badge
                                  variant="warning"
                                  className="bg-orange-100 text-orange-800 border-orange-200 text-[10px] px-1.5 py-0 font-medium"
                                >
                                  Chưa có giá bán
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap text-muted-foreground">
                              {row.totalDiscount > 0
                                ? formatVND(Math.round(row.totalDiscount))
                                : "—"}
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap text-muted-foreground">
                              {row.vatPercent}%
                            </TableCell>
                            <TableCell className="text-right whitespace-nowrap text-muted-foreground">
                              {formatVND(row.importUnitPrice)}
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
            onClick={closeDialog}
          >
            Hủy
          </Button>
          <Button
            type="button"
            disabled={!canConfirm}
            onClick={() => void handleConfirmExcelImport()}
          >
            <CheckCircle2 className="h-4 w-4" />
            {committingExcel
              ? "Đang nhập vào kho..."
              : `Xác nhận nhập vào kho (${excelPreview?.validRowsCount ?? 0} dòng)`}
          </Button>
        </DialogFooter>
      </Dialog>
    </>
  );
}

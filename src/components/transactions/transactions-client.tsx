"use client";

import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Search,
  Download,
  FileSpreadsheet,
  RotateCcw,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type {
  StockTransactionDTO,
  TransactionPaginationDTO,
  TransactionSummaryDTO,
} from "@/lib/services/transaction-service";
import { formatDate, formatDateTime, formatVND } from "@/lib/utils";
import { downloadFileFromApi } from "@/lib/download";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TransactionTypeBadge } from "@/components/ui/transaction-type-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface TransactionsClientProps {
  initialTransactions: StockTransactionDTO[];
  initialSummary: TransactionSummaryDTO;
  initialPagination: TransactionPaginationDTO;
  isAdmin: boolean;
}

type TypeFilter =
  | "ALL"
  | "IMPORT"
  | "OPENING_STOCK"
  | "AUDIT"
  | "EXPORT"
  | "VOID";

export function TransactionsClient({
  initialTransactions,
  initialSummary,
  initialPagination,
  isAdmin,
}: TransactionsClientProps) {
  const [transactions, setTransactions] =
    useState<StockTransactionDTO[]>(initialTransactions);
  const [summary, setSummary] = useState<TransactionSummaryDTO>(initialSummary);
  const [pagination, setPagination] =
    useState<TransactionPaginationDTO>(initialPagination);

  const [q, setQ] = useState("");
  const [type, setType] = useState<TypeFilter>("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const exportFilterQuery = useMemo(() => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    return params.toString();
  }, [q, from, to]);

  async function applyFilters(next?: {
    q?: string;
    type?: TypeFilter;
    from?: string;
    to?: string;
    page?: number;
  }) {
    const fQ = next?.q ?? q;
    const fType = next?.type ?? type;
    const fFrom = next?.from ?? from;
    const fTo = next?.to ?? to;
    const fPage = next?.page ?? 1;

    const params = new URLSearchParams();
    if (fQ.trim()) params.set("q", fQ.trim());
    if (fType !== "ALL") params.set("type", fType);
    if (fFrom) params.set("from", fFrom);
    if (fTo) params.set("to", fTo);
    params.set("page", String(fPage));
    params.set("pageSize", String(pagination.pageSize));

    setLoading(true);
    try {
      const res = await fetch(`/api/transactions?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) {
        let errMsg = "Không thể tải lịch sử giao dịch. Vui lòng thử lại.";
        try {
          const errData = await res.json();
          if (typeof errData?.error === "string") errMsg = errData.error;
        } catch {
          // ignore
        }
        toast.error(errMsg);
        return;
      }
      const data = await res.json();
      setTransactions(data.transactions);
      setSummary(data.summary);
      if (data.pagination) {
        setPagination(data.pagination);
      }
    } catch {
      toast.error("Lỗi kết nối máy chủ khi lọc lịch sử giao dịch.");
    } finally {
      setLoading(false);
    }
  }

  function handleReset() {
    setQ("");
    setType("ALL");
    setFrom("");
    setTo("");
    void applyFilters({ q: "", type: "ALL", from: "", to: "", page: 1 });
  }

  async function handleExportCsv(scope: "import" | "export") {
    const params = new URLSearchParams(exportFilterQuery);
    params.set("format", "csv");
    params.set("scope", scope);
    setExporting(true);
    try {
      await downloadFileFromApi(
        `/api/transactions/export?${params.toString()}`,
        scope === "import" ? "lich-su-nhap-kho.csv" : "lich-su-xuat-ban.csv"
      );
      toast.success(
        scope === "import"
          ? "Đã tải xuống file CSV lịch sử nhập kho."
          : "Đã tải xuống file CSV lịch sử xuất bán."
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể xuất file CSV."
      );
    } finally {
      setExporting(false);
    }
  }

  async function handleExportExcel() {
    const params = new URLSearchParams(exportFilterQuery);
    params.set("format", "xlsx");
    setExporting(true);
    try {
      await downloadFileFromApi(
        `/api/transactions/export?${params.toString()}`,
        "lich-su-giao-dich.xlsx"
      );
      toast.success("Đã tải xuống báo cáo Excel (.xlsx).");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Không thể xuất file Excel."
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Thanh bộ lọc & Xuất file */}
      <Card>
        <CardContent className="p-4 space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void applyFilters();
            }}
            className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-6 lg:col-span-4 space-y-1">
              <Label htmlFor="tx-search">Tìm kiếm</Label>
              <div className="relative">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  id="tx-search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Tên thuốc, mã thuốc, mã phiếu, số lô..."
                  className="pl-9"
                />
              </div>
            </div>

            <div className="md:col-span-3 lg:col-span-2 space-y-1">
              <Label htmlFor="tx-from">Từ ngày</Label>
              <Input
                id="tx-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </div>

            <div className="md:col-span-3 lg:col-span-2 space-y-1">
              <Label htmlFor="tx-to">Đến ngày</Label>
              <Input
                id="tx-to"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </div>

            <div className="md:col-span-12 lg:col-span-4 flex flex-wrap items-center gap-2">
              <Button type="submit" disabled={loading}>
                {loading ? "Đang lọc..." : "Lọc dữ liệu"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleReset}
                disabled={loading}
              >
                <RotateCcw className="h-4 w-4" />
                Đặt lại
              </Button>
            </div>
          </form>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-border">
            <div className="flex flex-wrap gap-2">
              {(
                isAdmin
                  ? [
                      { key: "ALL", label: "Tất cả" },
                      { key: "IMPORT", label: "Nhập mới" },
                      { key: "OPENING_STOCK", label: "Tồn đầu kỳ" },
                      { key: "AUDIT", label: "Kiểm kê" },
                      { key: "EXPORT", label: "Xuất bán" },
                      { key: "VOID", label: "Hủy hóa đơn" },
                    ]
                  : [
                      { key: "ALL", label: "Tất cả" },
                      { key: "EXPORT", label: "Xuất bán" },
                      { key: "VOID", label: "Hủy hóa đơn" },
                    ]
              ).map((tab: { key: string; label: string }) => {
                const tabKey = tab.key as TypeFilter;
                const active = type === tabKey;
                return (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => {
                      setType(tabKey);
                      void applyFilters({ type: tabKey });
                    }}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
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

            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleExportCsv("import")}
                  disabled={loading || exporting}
                >
                  <Download className="h-4 w-4" />
                  CSV Nhập
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleExportCsv("export")}
                  disabled={loading || exporting}
                >
                  <Download className="h-4 w-4" />
                  CSV Xuất
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleExportExcel()}
                  disabled={loading || exporting}
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  {exporting ? "Đang xuất..." : "Excel (.xlsx)"}
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Tóm tắt theo bộ lọc hiện tại */}
      <div
        className={`grid gap-3 sm:grid-cols-2 ${
          isAdmin ? "lg:grid-cols-4" : "lg:grid-cols-2"
        }`}
      >
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">
              {isAdmin
                ? "Tổng số dòng giao dịch"
                : "Tổng số dòng giao dịch của bạn"}
            </p>
            <p className="text-xl font-bold mt-1">{summary.totalCount}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {isAdmin ? (
                <>
                  {summary.importCount} nhập mới • {summary.openingCount} đầu kỳ
                  {" • "}
                  {summary.auditCount} kiểm kê • {summary.exportCount} xuất bán
                  {summary.voidCount > 0 ? ` • ${summary.voidCount} hủy HĐ` : ""}
                </>
              ) : (
                <>
                  {summary.exportCount} xuất bán
                  {summary.voidCount > 0 ? ` • ${summary.voidCount} hủy HĐ` : ""}
                </>
              )}
            </p>
            {isAdmin &&
              summary.auditCount > 0 &&
              summary.totalAuditAmount !== null && (
                <p className="text-[11px] text-amber-700 mt-0.5 font-medium">
                  Lệch kiểm kê: {summary.totalAuditAmount > 0 ? "+" : ""}
                  {formatVND(summary.totalAuditAmount)}
                </p>
              )}
          </CardContent>
        </Card>
        {isAdmin && (
          <>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Nhập hàng mới</p>
                <p className="text-xl font-bold text-blue-700 mt-1">
                  {formatVND(summary.totalImportAmount ?? 0)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-muted-foreground">Tồn đầu kỳ</p>
                <p className="text-xl font-bold text-violet-700 mt-1">
                  {formatVND(summary.totalOpeningAmount ?? 0)}
                </p>
              </CardContent>
            </Card>
          </>
        )}
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">
              {isAdmin ? "Xuất bán (ròng)" : "Doanh thu bán hàng của bạn"}
            </p>
            <p className="text-xl font-bold text-primary mt-1">
              {formatVND(summary.totalExportAmount)}
            </p>
            {summary.voidCount > 0 && (
              <p className="text-[11px] text-red-600 mt-0.5 font-medium">
                Đã hủy: {summary.voidCount} dòng ({formatVND(summary.totalVoidAmount)})
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Bảng lịch sử giao dịch */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Thời gian</TableHead>
                <TableHead>Loại</TableHead>
                <TableHead>Mã phiếu</TableHead>
                <TableHead>Thuốc</TableHead>
                <TableHead>Số lô &amp; HSD</TableHead>
                <TableHead className="text-right">Số lượng</TableHead>
                <TableHead className="text-right">Thành tiền</TableHead>
                <TableHead className="text-right">Tồn sau GD</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {transactions.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="h-28 text-center text-muted-foreground"
                  >
                    Không có giao dịch nào phù hợp với điều kiện lọc.
                  </TableCell>
                </TableRow>
              ) : (
                transactions.map((tx) => {
                  const isExport = tx.type === "EXPORT";
                  return (
                    <TableRow key={tx.id}>
                      <TableCell className="text-xs whitespace-nowrap">
                        {formatDateTime(tx.createdAt)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <TransactionTypeBadge type={tx.type} className="gap-1">
                          {isExport ? (
                            <ArrowUpRight className="h-3 w-3" />
                          ) : (
                            <ArrowDownLeft className="h-3 w-3" />
                          )}
                        </TransactionTypeBadge>
                      </TableCell>
                      <TableCell className="font-mono text-xs font-medium text-primary whitespace-nowrap">
                        {tx.referenceCode}
                      </TableCell>
                      <TableCell>
                        <div className="text-sm font-medium">
                          {tx.medicineName}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          <span className="font-mono">{tx.medicineCode}</span>
                          {tx.note ? ` • ${tx.note}` : ""}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        <div className="font-mono font-medium">
                          {tx.batchNumber}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          HSD: {formatDate(tx.expiryDate)}
                        </div>
                      </TableCell>
                      <TableCell
                        className={`text-right font-semibold text-sm whitespace-nowrap ${
                          tx.quantityChange > 0
                            ? "text-emerald-700"
                            : "text-red-600"
                        }`}
                      >
                        {tx.quantityChange > 0 ? "+" : ""}
                        {tx.quantityChange} {tx.medicineUnit}
                      </TableCell>
                      <TableCell className="text-right text-xs font-medium whitespace-nowrap">
                        <div>{formatVND(tx.totalAmount)}</div>
                        <div className="text-[11px] text-muted-foreground font-normal">
                          {formatVND(tx.unitPrice)}/{tx.medicineUnit}
                        </div>
                      </TableCell>
                      <TableCell className="text-right text-xs font-medium whitespace-nowrap">
                        {tx.balanceAfter} {tx.medicineUnit}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>

          {pagination.totalCount > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-t border-border px-4 py-3 text-xs text-muted-foreground">
              <span>
                Hiển thị{" "}
                <strong>
                  {(pagination.page - 1) * pagination.pageSize + 1}–
                  {Math.min(
                    pagination.page * pagination.pageSize,
                    pagination.totalCount
                  )}
                </strong>{" "}
                / <strong>{pagination.totalCount.toLocaleString("vi-VN")}</strong>{" "}
                giao dịch (Trang {pagination.page}/{pagination.totalPages})
              </span>
              {pagination.totalPages > 1 && (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loading || pagination.page <= 1}
                    onClick={() =>
                      void applyFilters({ page: pagination.page - 1 })
                    }
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Trang trước
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={
                      loading || pagination.page >= pagination.totalPages
                    }
                    onClick={() =>
                      void applyFilters({ page: pagination.page + 1 })
                    }
                  >
                    Trang sau
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

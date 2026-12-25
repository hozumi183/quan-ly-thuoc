"use client";

import React, { useMemo, useState } from "react";
import {
  Search,
  Download,
  FileSpreadsheet,
  RotateCcw,
  ArrowDownLeft,
  ArrowUpRight,
} from "lucide-react";
import type {
  StockTransactionDTO,
  TransactionSummaryDTO,
} from "@/lib/services/transaction-service";
import { formatDate, formatDateTime, formatVND } from "@/lib/utils";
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
}

type TypeFilter =
  | "ALL"
  | "IMPORT"
  | "OPENING_STOCK"
  | "AUDIT"
  | "EXPORT";

export function TransactionsClient({
  initialTransactions,
  initialSummary,
}: TransactionsClientProps) {
  const [transactions, setTransactions] =
    useState<StockTransactionDTO[]>(initialTransactions);
  const [summary, setSummary] = useState<TransactionSummaryDTO>(initialSummary);

  const [q, setQ] = useState("");
  const [type, setType] = useState<TypeFilter>("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [loading, setLoading] = useState(false);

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
  }) {
    const fQ = next?.q ?? q;
    const fType = next?.type ?? type;
    const fFrom = next?.from ?? from;
    const fTo = next?.to ?? to;

    const params = new URLSearchParams();
    if (fQ.trim()) params.set("q", fQ.trim());
    if (fType !== "ALL") params.set("type", fType);
    if (fFrom) params.set("from", fFrom);
    if (fTo) params.set("to", fTo);

    setLoading(true);
    try {
      const res = await fetch(`/api/transactions?${params.toString()}`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      setTransactions(data.transactions);
      setSummary(data.summary);
    } finally {
      setLoading(false);
    }
  }

  function handleReset() {
    setQ("");
    setType("ALL");
    setFrom("");
    setTo("");
    void applyFilters({ q: "", type: "ALL", from: "", to: "" });
  }

  function handleExportCsv(scope: "import" | "export") {
    const params = new URLSearchParams(exportFilterQuery);
    params.set("format", "csv");
    params.set("scope", scope);
    window.location.href = `/api/transactions/export?${params.toString()}`;
  }

  function handleExportExcel() {
    const params = new URLSearchParams(exportFilterQuery);
    params.set("format", "xlsx");
    window.location.href = `/api/transactions/export?${params.toString()}`;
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
            <div className="md:col-span-4 space-y-1">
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

            <div className="md:col-span-2 space-y-1">
              <Label htmlFor="tx-from">Từ ngày</Label>
              <Input
                id="tx-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </div>

            <div className="md:col-span-2 space-y-1">
              <Label htmlFor="tx-to">Đến ngày</Label>
              <Input
                id="tx-to"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </div>

            <div className="md:col-span-4 flex flex-wrap items-center gap-2">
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
                [
                  { key: "ALL", label: "Tất cả giao dịch" },
                  { key: "IMPORT", label: "Nhập hàng mới" },
                  { key: "OPENING_STOCK", label: "Tồn đầu kỳ" },
                  { key: "AUDIT", label: "Kiểm kê điều chỉnh" },
                  { key: "EXPORT", label: "Xuất bán" },
                ] as { key: TypeFilter; label: string }[]
              ).map((tab) => {
                const active = type === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setType(tab.key);
                      void applyFilters({ type: tab.key });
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

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleExportCsv("import")}
                disabled={loading}
              >
                <Download className="h-4 w-4" />
                Xuất CSV Nhập kho
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleExportCsv("export")}
                disabled={loading}
              >
                <Download className="h-4 w-4" />
                Xuất CSV Xuất bán
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleExportExcel}
                disabled={loading}
              >
                <FileSpreadsheet className="h-4 w-4" />
                Xuất Excel (.xlsx)
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tóm tắt theo bộ lọc hiện tại */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">
              Tổng số dòng giao dịch
            </p>
            <p className="text-xl font-bold mt-1">{summary.totalCount}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {summary.importCount} nhập mới • {summary.openingCount} đầu kỳ •{" "}
              {summary.auditCount} kiểm kê • {summary.exportCount} xuất bán
            </p>
            {summary.auditCount > 0 && (
              <p className="text-[11px] text-amber-700 mt-0.5 font-medium">
                Lệch kiểm kê: {summary.totalAuditAmount > 0 ? "+" : ""}
                {formatVND(summary.totalAuditAmount)}
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">
              Tổng tiền Nhập hàng mới
            </p>
            <p className="text-xl font-bold text-blue-700 mt-1">
              {formatVND(summary.totalImportAmount)}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Chỉ tính phiếu nhập từ NCC
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">
              Giá trị Tồn đầu kỳ
            </p>
            <p className="text-xl font-bold text-violet-700 mt-1">
              {formatVND(summary.totalOpeningAmount)}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Tách biệt khỏi chi phí nhập mới
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">
              Tổng giá trị Xuất bán
            </p>
            <p className="text-xl font-bold text-primary mt-1">
              {formatVND(summary.totalExportAmount)}
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Doanh thu bán lẻ (POS)
            </p>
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
        </CardContent>
      </Card>
    </div>
  );
}

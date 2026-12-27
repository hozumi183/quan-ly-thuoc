"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  FileSpreadsheet,
  RefreshCw,
  Search,
  Package,
  ArrowDownLeft,
  ArrowUpRight,
  Scale,
} from "lucide-react";
import type { InventorySummaryReportDTO } from "@/lib/services/report-service";
import {
  formatDateKeyVn,
  getStartOfDayOffsetVn,
  getStartOfMonthVn,
  getVnDateParts,
  pad2,
} from "@/lib/date-vn";
import { downloadFileFromApi } from "@/lib/download";
import { formatVND, normalizeVietnamese } from "@/lib/utils";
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

function getDefaultMonthRange(): { from: string; to: string } {
  const now = new Date();
  return {
    from: formatDateKeyVn(getStartOfMonthVn(now), "-"),
    to: formatDateKeyVn(now, "-"),
  };
}

function getPreviousMonthRange(): { from: string; to: string } {
  const { year, month } = getVnDateParts(new Date());
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  const lastDay = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate();
  return {
    from: `${prevYear}-${pad2(prevMonth)}-01`,
    to: `${prevYear}-${pad2(prevMonth)}-${pad2(lastDay)}`,
  };
}

export function InventorySummaryTab() {
  const defaultRange = useMemo(() => getDefaultMonthRange(), []);
  const [from, setFrom] = useState(defaultRange.from);
  const [to, setTo] = useState(defaultRange.to);
  const [search, setSearch] = useState("");
  const [onlyActiveOrMoving, setOnlyActiveOrMoving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [report, setReport] = useState<InventorySummaryReportDTO | null>(null);

  const fetchReport = useCallback(async (fromVal: string, toVal: string) => {
    const params = new URLSearchParams();
    if (fromVal) params.set("from", fromVal);
    if (toVal) params.set("to", toVal);
    const res = await fetch(
      `/api/reports/inventory-summary?${params.toString()}`,
      { cache: "no-store" }
    );
    const data = await res.json();
    if (!res.ok) {
      throw new Error(
        data.error ?? "Không thể tải báo cáo Xuất - Nhập - Tồn."
      );
    }
    return data as InventorySummaryReportDTO;
  }, []);

  const loadReport = useCallback(
    async (fromVal: string, toVal: string) => {
      setLoading(true);
      try {
        const data = await fetchReport(fromVal, toVal);
        setReport(data);
      } catch (err) {
        toast.error(
          err instanceof Error
            ? err.message
            : "Lỗi kết nối máy chủ khi tải báo cáo XNT."
        );
      } finally {
        setLoading(false);
      }
    },
    [fetchReport]
  );

  useEffect(() => {
    let cancelled = false;
    fetchReport(defaultRange.from, defaultRange.to)
      .then((data) => {
        if (!cancelled) setReport(data);
      })
      .catch((err) => {
        if (!cancelled) {
          toast.error(
            err instanceof Error
              ? err.message
              : "Lỗi kết nối máy chủ khi tải báo cáo XNT."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [defaultRange.from, defaultRange.to, fetchReport]);

  function applyPreset(preset: "today" | "7days" | "this_month" | "prev_month") {
    const now = new Date();
    const todayKey = formatDateKeyVn(now, "-");
    let nextFrom = todayKey;
    let nextTo = todayKey;

    if (preset === "7days") {
      nextFrom = formatDateKeyVn(getStartOfDayOffsetVn(-6, now), "-");
    } else if (preset === "this_month") {
      nextFrom = formatDateKeyVn(getStartOfMonthVn(now), "-");
    } else if (preset === "prev_month") {
      const prev = getPreviousMonthRange();
      nextFrom = prev.from;
      nextTo = prev.to;
    }

    setFrom(nextFrom);
    setTo(nextTo);
    void loadReport(nextFrom, nextTo);
  }

  async function handleExportExcel() {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      params.set("format", "xlsx");

      await downloadFileFromApi(
        `/api/reports/inventory-summary?${params.toString()}`,
        `bao-cao-xnt-${from}-${to}.xlsx`
      );
      toast.success("Đã xuất file Excel Báo cáo Xuất - Nhập - Tồn.");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Không thể xuất file Excel báo cáo XNT."
      );
    } finally {
      setExporting(false);
    }
  }

  const filteredItems = useMemo(() => {
    const items = report?.items ?? [];
    const nq = normalizeVietnamese(search);

    return items.filter((item) => {
      if (
        onlyActiveOrMoving &&
        item.openingQty === 0 &&
        item.importQty === 0 &&
        item.exportQty === 0 &&
        item.auditQty === 0 &&
        item.closingQty === 0
      ) {
        return false;
      }
      if (!nq) return true;
      return normalizeVietnamese(
        `${item.medicineCode} ${item.medicineName}`
      ).includes(nq);
    });
  }, [report, search, onlyActiveOrMoving]);

  const summary = report?.summary;

  return (
    <div className="space-y-5">
      {/* Bộ lọc & nút xuất Excel */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadReport(from, to);
            }}
            className="flex flex-wrap items-end gap-3"
          >
            <div className="space-y-1">
              <Label htmlFor="xnt-from" className="text-xs">
                Từ ngày
              </Label>
              <Input
                id="xnt-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="w-40"
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="xnt-to" className="text-xs">
                Đến ngày
              </Label>
              <Input
                id="xnt-to"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="w-40"
                required
              />
            </div>

            <Button type="submit" disabled={loading}>
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />
              {loading ? "Đang tính..." : "Xem báo cáo"}
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={exporting || loading}
              onClick={() => void handleExportExcel()}
              className="border-emerald-300 text-emerald-700 hover:bg-emerald-50"
            >
              <FileSpreadsheet className="h-4 w-4" />
              {exporting ? "Đang xuất..." : "Xuất Excel (.xlsx)"}
            </Button>

            <div className="flex flex-wrap items-center gap-1.5 ml-auto">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applyPreset("today")}
              >
                Hôm nay
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applyPreset("7days")}
              >
                7 ngày
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applyPreset("this_month")}
              >
                Tháng này
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applyPreset("prev_month")}
              >
                Tháng trước
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* 4 Thẻ tổng hợp XNT */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Tổng SL tồn đầu kỳ
            </CardTitle>
            <Package className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {(summary?.totalOpeningQty ?? 0).toLocaleString("vi-VN")}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {summary?.medicineCount ?? 0} mặt hàng thuốc
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Nhập / Xuất trong kỳ
            </CardTitle>
            <div className="flex items-center gap-1">
              <ArrowDownLeft className="h-4 w-4 text-blue-600" />
              <ArrowUpRight className="h-4 w-4 text-sky-600" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-2.5">
              <span className="text-xl font-bold text-blue-700">
                +{(summary?.totalImportQty ?? 0).toLocaleString("vi-VN")}
              </span>
              <span className="text-muted-foreground/50">/</span>
              <span className="text-xl font-bold text-sky-700">
                -{(summary?.totalExportQty ?? 0).toLocaleString("vi-VN")}
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Nhập kho &amp; Tồn đầu / Xuất bán ròng
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Điều chỉnh kiểm kê
            </CardTitle>
            <Scale className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold ${
                (summary?.totalAuditQty ?? 0) > 0
                  ? "text-emerald-700"
                  : (summary?.totalAuditQty ?? 0) < 0
                    ? "text-red-600"
                    : "text-foreground"
              }`}
            >
              {(summary?.totalAuditQty ?? 0) > 0 ? "+" : ""}
              {(summary?.totalAuditQty ?? 0).toLocaleString("vi-VN")}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Chênh lệch ròng từ các phiên kiểm kê
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Tồn cuối kỳ &amp; Giá trị
            </CardTitle>
            <Package className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">
              {formatVND(summary?.totalClosingValue ?? 0)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Tổng SL tồn cuối:{" "}
              <strong className="text-foreground">
                {(summary?.totalClosingQty ?? 0).toLocaleString("vi-VN")}
              </strong>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Bảng chi tiết XNT */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-base">
                Bảng tổng hợp Xuất – Nhập – Tồn theo kỳ
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Tồn cuối kỳ = Tồn đầu kỳ + Nhập trong kỳ − Xuất trong kỳ + Điều
                chỉnh kiểm kê
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={onlyActiveOrMoving}
                  onChange={(e) => setOnlyActiveOrMoving(e.target.checked)}
                  className="rounded border-input"
                />
                Ẩn thuốc tồn = 0 &amp; không phát sinh
              </label>
              <div className="relative w-full sm:w-60">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Lọc mã, tên thuốc..."
                  className="pl-9 h-9 text-xs"
                />
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mã thuốc</TableHead>
                <TableHead>Tên thuốc</TableHead>
                <TableHead>ĐVT</TableHead>
                <TableHead className="text-right">Tồn đầu kỳ</TableHead>
                <TableHead className="text-right">Nhập trong kỳ</TableHead>
                <TableHead className="text-right">Xuất trong kỳ</TableHead>
                <TableHead className="text-right">Điều chỉnh KK</TableHead>
                <TableHead className="text-right">Tồn cuối kỳ</TableHead>
                <TableHead className="text-right">Giá trị tồn cuối kỳ</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && !report ? (
                <TableRow>
                  <TableCell
                    colSpan={9}
                    className="h-28 text-center text-sm text-muted-foreground"
                  >
                    Đang tính toán sổ Xuất - Nhập - Tồn...
                  </TableCell>
                </TableRow>
              ) : filteredItems.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={9}
                    className="h-28 text-center text-sm text-muted-foreground"
                  >
                    Không có mặt hàng thuốc nào phù hợp bộ lọc.
                  </TableCell>
                </TableRow>
              ) : (
                <>
                  {filteredItems.map((item) => (
                    <TableRow key={item.medicineId}>
                      <TableCell className="font-mono text-xs font-semibold text-primary whitespace-nowrap">
                        {item.medicineCode}
                      </TableCell>
                      <TableCell>
                        <div className="text-sm font-medium flex items-center gap-1.5">
                          <span>{item.medicineName}</span>
                          {!item.isActive && (
                            <Badge variant="secondary" className="text-[10px]">
                              Ngừng KD
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        {item.medicineUnit}
                      </TableCell>
                      <TableCell className="text-right text-xs whitespace-nowrap">
                        {item.openingQty.toLocaleString("vi-VN")}
                      </TableCell>
                      <TableCell className="text-right text-xs font-medium text-blue-700 whitespace-nowrap">
                        {item.importQty > 0
                          ? `+${item.importQty.toLocaleString("vi-VN")}`
                          : "0"}
                      </TableCell>
                      <TableCell className="text-right text-xs font-medium text-sky-700 whitespace-nowrap">
                        {item.exportQty !== 0
                          ? item.exportQty.toLocaleString("vi-VN")
                          : "0"}
                      </TableCell>
                      <TableCell
                        className={`text-right text-xs font-medium whitespace-nowrap ${
                          item.auditQty > 0
                            ? "text-emerald-700"
                            : item.auditQty < 0
                              ? "text-red-600"
                              : "text-muted-foreground"
                        }`}
                      >
                        {item.auditQty > 0 ? `+${item.auditQty}` : item.auditQty}
                      </TableCell>
                      <TableCell className="text-right text-xs font-semibold whitespace-nowrap">
                        {item.closingQty.toLocaleString("vi-VN")}
                      </TableCell>
                      <TableCell className="text-right text-xs font-semibold text-primary whitespace-nowrap">
                        {formatVND(item.closingValue)}
                      </TableCell>
                    </TableRow>
                  ))}
                  {summary && !search.trim() && !onlyActiveOrMoving && (
                    <TableRow className="bg-muted/40 font-semibold">
                      <TableCell colSpan={3} className="text-xs">
                        Tổng cộng ({summary.medicineCount} mặt hàng)
                      </TableCell>
                      <TableCell className="text-right text-xs whitespace-nowrap">
                        {summary.totalOpeningQty.toLocaleString("vi-VN")}
                      </TableCell>
                      <TableCell className="text-right text-xs text-blue-700 whitespace-nowrap">
                        +{summary.totalImportQty.toLocaleString("vi-VN")}
                      </TableCell>
                      <TableCell className="text-right text-xs text-sky-700 whitespace-nowrap">
                        {summary.totalExportQty.toLocaleString("vi-VN")}
                      </TableCell>
                      <TableCell className="text-right text-xs whitespace-nowrap">
                        {summary.totalAuditQty > 0
                          ? `+${summary.totalAuditQty}`
                          : summary.totalAuditQty}
                      </TableCell>
                      <TableCell className="text-right text-xs whitespace-nowrap">
                        {summary.totalClosingQty.toLocaleString("vi-VN")}
                      </TableCell>
                      <TableCell className="text-right text-xs text-primary whitespace-nowrap">
                        {formatVND(summary.totalClosingValue)}
                      </TableCell>
                    </TableRow>
                  )}
                </>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

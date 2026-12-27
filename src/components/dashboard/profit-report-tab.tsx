"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  TrendingUp,
  Wallet,
  BadgePercent,
  CircleDollarSign,
  Search,
  RefreshCw,
} from "lucide-react";
import type { ProfitReportDTO } from "@/lib/services/report-service";
import {
  formatDateKeyVn,
  getStartOfDayOffsetVn,
  getStartOfMonthVn,
  getVnDateParts,
  pad2,
} from "@/lib/date-vn";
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

export function ProfitReportTab() {
  const defaultRange = useMemo(() => getDefaultMonthRange(), []);
  const [from, setFrom] = useState(defaultRange.from);
  const [to, setTo] = useState(defaultRange.to);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<ProfitReportDTO | null>(null);

  const fetchReport = useCallback(async (fromVal: string, toVal: string) => {
    const params = new URLSearchParams();
    if (fromVal) params.set("from", fromVal);
    if (toVal) params.set("to", toVal);
    const res = await fetch(`/api/reports/profit?${params.toString()}`, {
      cache: "no-store",
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error ?? "Không thể tải báo cáo lợi nhuận gộp.");
    }
    return data as ProfitReportDTO;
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
            : "Lỗi kết nối máy chủ khi tải báo cáo lãi gộp."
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
              : "Lỗi kết nối máy chủ khi tải báo cáo lãi gộp."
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

  const filteredItems = useMemo(() => {
    const items = report?.items ?? [];
    const nq = normalizeVietnamese(search);
    if (!nq) return items;
    return items.filter((item) =>
      normalizeVietnamese(`${item.medicineCode} ${item.medicineName}`).includes(
        nq
      )
    );
  }, [report, search]);

  const summary = report?.summary;

  return (
    <div className="space-y-5">
      {/* Bộ lọc khoảng ngày */}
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
              <Label htmlFor="profit-from" className="text-xs">
                Từ ngày
              </Label>
              <Input
                id="profit-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="w-40"
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="profit-to" className="text-xs">
                Đến ngày
              </Label>
              <Input
                id="profit-to"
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

      {/* 4 Thẻ tổng hợp Lãi gộp */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Tổng doanh thu
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatVND(summary?.totalRevenue ?? 0)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {summary?.invoiceCount ?? 0} hóa đơn hợp lệ •{" "}
              {(summary?.totalSoldQty ?? 0).toLocaleString("vi-VN")} sản phẩm
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Tổng giá vốn (COGS)
            </CardTitle>
            <Wallet className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-700">
              {formatVND(summary?.totalCogs ?? 0)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Tính theo giá vốn từng lô FEFO
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Lợi nhuận gộp
            </CardTitle>
            <CircleDollarSign className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold ${
                (summary?.totalGrossProfit ?? 0) >= 0
                  ? "text-emerald-700"
                  : "text-red-600"
              }`}
            >
              {formatVND(summary?.totalGrossProfit ?? 0)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Doanh thu trừ giá vốn (đã loại hóa đơn hủy)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Tỷ suất lãi gộp (%)
            </CardTitle>
            <BadgePercent className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-primary">
              {(summary?.grossMarginPct ?? 0).toFixed(2)}%
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Lợi nhuận gộp / Tổng doanh thu
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Bảng chi tiết lãi gộp theo từng mặt hàng */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-base">
                Chi tiết lợi nhuận gộp theo mặt hàng (Top lãi cao nhất)
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                {filteredItems.length} mặt hàng có phát sinh bán hàng trong kỳ
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Lọc mã, tên thuốc..."
                className="pl-9 h-9 text-xs"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12 text-center">#</TableHead>
                <TableHead>Mã thuốc</TableHead>
                <TableHead>Tên thuốc</TableHead>
                <TableHead>ĐVT</TableHead>
                <TableHead className="text-right">SL bán</TableHead>
                <TableHead className="text-right">Doanh thu</TableHead>
                <TableHead className="text-right">Giá vốn</TableHead>
                <TableHead className="text-right">Lợi nhuận gộp</TableHead>
                <TableHead className="text-right">Tỷ suất lãi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && !report ? (
                <TableRow>
                  <TableCell
                    colSpan={9}
                    className="h-28 text-center text-sm text-muted-foreground"
                  >
                    Đang tổng hợp báo cáo lợi nhuận gộp...
                  </TableCell>
                </TableRow>
              ) : filteredItems.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={9}
                    className="h-28 text-center text-sm text-muted-foreground"
                  >
                    Không có dữ liệu bán hàng trong khoảng ngày đã chọn.
                  </TableCell>
                </TableRow>
              ) : (
                <>
                  {filteredItems.map((item, idx) => (
                    <TableRow key={item.medicineId}>
                      <TableCell className="text-center text-xs text-muted-foreground font-mono">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="font-mono text-xs font-semibold text-primary">
                        {item.medicineCode}
                      </TableCell>
                      <TableCell className="text-sm font-medium">
                        {item.medicineName}
                      </TableCell>
                      <TableCell className="text-xs">
                        {item.medicineUnit}
                      </TableCell>
                      <TableCell className="text-right text-xs font-medium whitespace-nowrap">
                        {item.soldQty.toLocaleString("vi-VN")}
                      </TableCell>
                      <TableCell className="text-right text-xs whitespace-nowrap">
                        {formatVND(item.revenue)}
                      </TableCell>
                      <TableCell className="text-right text-xs text-muted-foreground whitespace-nowrap">
                        {formatVND(item.cogs)}
                      </TableCell>
                      <TableCell
                        className={`text-right text-xs font-semibold whitespace-nowrap ${
                          item.grossProfit >= 0
                            ? "text-emerald-700"
                            : "text-red-600"
                        }`}
                      >
                        {formatVND(item.grossProfit)}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Badge
                          variant={
                            item.grossMarginPct >= 20
                              ? "success"
                              : item.grossMarginPct >= 0
                                ? "secondary"
                                : "destructive"
                          }
                          className="text-[11px]"
                        >
                          {item.grossMarginPct.toFixed(1)}%
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                  {summary && !search.trim() && (
                    <TableRow className="bg-muted/40 font-semibold">
                      <TableCell colSpan={4} className="text-xs">
                        Tổng cộng kỳ báo cáo
                      </TableCell>
                      <TableCell className="text-right text-xs whitespace-nowrap">
                        {summary.totalSoldQty.toLocaleString("vi-VN")}
                      </TableCell>
                      <TableCell className="text-right text-xs whitespace-nowrap">
                        {formatVND(summary.totalRevenue)}
                      </TableCell>
                      <TableCell className="text-right text-xs whitespace-nowrap">
                        {formatVND(summary.totalCogs)}
                      </TableCell>
                      <TableCell className="text-right text-xs text-emerald-700 whitespace-nowrap">
                        {formatVND(summary.totalGrossProfit)}
                      </TableCell>
                      <TableCell className="text-right text-xs text-primary whitespace-nowrap">
                        {summary.grossMarginPct.toFixed(1)}%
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

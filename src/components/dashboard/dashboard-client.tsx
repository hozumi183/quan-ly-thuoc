"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Pill,
  TrendingUp,
  CalendarRange,
  AlertTriangle,
  Clock,
  ArrowRight,
  PackagePlus,
  ArrowDownLeft,
  ArrowUpRight,
  CircleDollarSign,
  Warehouse,
  LayoutDashboard,
  FileSpreadsheet,
  User as UserIcon,
} from "lucide-react";
import type { DashboardDataDTO } from "@/lib/services/dashboard-service";
import { formatDate, formatDateTime, formatVND } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { TransactionTypeBadge } from "@/components/ui/transaction-type-badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ProfitReportTab } from "@/components/dashboard/profit-report-tab";
import { InventorySummaryTab } from "@/components/dashboard/inventory-summary-tab";

type ExpiryFilterTab = "60" | "30" | "expired";
type DashboardTab = "overview" | "profit" | "xnt";

export function DashboardClient({
  data,
  userFullName,
}: {
  data: DashboardDataDTO;
  userFullName: string;
}) {
  const isAdmin = data.viewerRole === "ADMIN";
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const [expiryTab, setExpiryTab] = useState<ExpiryFilterTab>("60");
  const {
    kpis,
    lowStockMedicines,
    expiringBatches,
    dailyTrend,
    recentActivities,
  } = data;

  const filteredExpiryBatches = useMemo(() => {
    if (expiryTab === "expired") {
      return expiringBatches.filter((b) => b.status === "expired");
    }
    if (expiryTab === "30") {
      return expiringBatches.filter((b) => b.status === "urgent_30");
    }
    return expiringBatches.filter((b) => b.status !== "expired");
  }, [expiringBatches, expiryTab]);

  const maxChartValue = useMemo(() => {
    const maxVal = dailyTrend.reduce(
      (max, p) => Math.max(max, p.revenue, p.importAmount),
      0
    );
    return maxVal > 0 ? maxVal : 1;
  }, [dailyTrend]);

  const todayMarginPct =
    kpis.todayRevenue > 0 && kpis.todayGrossProfit !== null
      ? ((kpis.todayGrossProfit / kpis.todayRevenue) * 100).toFixed(1)
      : "0.0";

  const monthMarginPct =
    kpis.monthRevenue &&
    kpis.monthRevenue > 0 &&
    kpis.monthGrossProfit !== null
      ? ((kpis.monthGrossProfit / kpis.monthRevenue) * 100).toFixed(1)
      : "0.0";

  return (
    <div className="space-y-6">
      {/* Thanh chuyển tab nghiệp vụ — chỉ hiển thị cho ADMIN */}
      {isAdmin && (
        <div className="flex flex-wrap gap-2 border-b border-border pb-3">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
              activeTab === "overview"
                ? "border-primary bg-primary text-primary-foreground shadow-xs"
                : "border-border bg-card text-muted-foreground hover:bg-muted"
            }`}
          >
            <LayoutDashboard className="h-4 w-4" />
            Tổng quan
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("profit")}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
              activeTab === "profit"
                ? "border-primary bg-primary text-primary-foreground shadow-xs"
                : "border-border bg-card text-muted-foreground hover:bg-muted"
            }`}
          >
            <CircleDollarSign className="h-4 w-4" />
            Báo cáo Lãi gộp
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("xnt")}
            className={`inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-colors cursor-pointer ${
              activeTab === "xnt"
                ? "border-primary bg-primary text-primary-foreground shadow-xs"
                : "border-border bg-card text-muted-foreground hover:bg-muted"
            }`}
          >
            <FileSpreadsheet className="h-4 w-4" />
            Báo cáo Xuất – Nhập – Tồn
          </button>
        </div>
      )}

      {isAdmin && activeTab === "profit" ? (
        <ProfitReportTab />
      ) : isAdmin && activeTab === "xnt" ? (
        <InventorySummaryTab />
      ) : (
        <div className="space-y-6">
          {/* KPI Cards — phân tách rõ giao diện ADMIN vs STAFF */}
          {isAdmin ? (
            <div className="space-y-4">
              {/* Hàng 1: Tài chính Doanh thu & Lợi nhuận gộp */}
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Doanh thu hôm nay
                    </CardTitle>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                      <TrendingUp className="h-4 w-4" />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold tracking-tight tabular-nums text-emerald-700">
                      {formatVND(kpis.todayRevenue)}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                      {kpis.todayInvoiceCount} hóa đơn hợp lệ
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
                      <span>
                        TM:{" "}
                        <strong className="text-foreground">
                          {formatVND(kpis.todayCashRevenue)}
                        </strong>{" "}
                        ({kpis.todayCashCount})
                      </span>
                      <span>•</span>
                      <span>
                        CK:{" "}
                        <strong className="text-foreground">
                          {formatVND(kpis.todayTransferRevenue)}
                        </strong>{" "}
                        ({kpis.todayTransferCount})
                      </span>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Lợi nhuận gộp hôm nay
                    </CardTitle>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                      <CircleDollarSign className="h-4 w-4" />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div
                      className={`text-2xl font-bold tracking-tight tabular-nums ${
                        (kpis.todayGrossProfit ?? 0) >= 0
                          ? "text-emerald-700"
                          : "text-red-600"
                      }`}
                    >
                      {formatVND(kpis.todayGrossProfit ?? 0)}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                      Tỷ suất lãi:{" "}
                      <strong className="text-foreground">
                        {todayMarginPct}%
                      </strong>
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
                      Giá vốn: {formatVND(kpis.todayCogs ?? 0)}
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Doanh thu tháng này
                    </CardTitle>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
                      <CalendarRange className="h-4 w-4" />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold tracking-tight tabular-nums text-slate-900">
                      {formatVND(kpis.monthRevenue ?? 0)}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                      {kpis.monthInvoiceCount ?? 0} hóa đơn hợp lệ
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Lợi nhuận gộp tháng này
                    </CardTitle>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
                      <CircleDollarSign className="h-4 w-4" />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div
                      className={`text-2xl font-bold tracking-tight tabular-nums ${
                        (kpis.monthGrossProfit ?? 0) >= 0
                          ? "text-teal-700"
                          : "text-red-600"
                      }`}
                    >
                      {formatVND(kpis.monthGrossProfit ?? 0)}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                      Tỷ suất lãi:{" "}
                      <strong className="text-foreground">
                        {monthMarginPct}%
                      </strong>
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5 tabular-nums">
                      Giá vốn: {formatVND(kpis.monthCogs ?? 0)}
                    </p>
                  </CardContent>
                </Card>
              </div>

              {/* Hàng 2: Giá trị vốn tồn kho, Mặt hàng thuốc & Cảnh báo */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Tổng giá trị vốn tồn kho hiện tại
                    </CardTitle>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
                      <Warehouse className="h-4 w-4" />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold tracking-tight tabular-nums text-teal-700">
                      {formatVND(kpis.inventoryCostValue ?? 0)}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                      Tính trên {kpis.activeBatchesCount} lô còn hạn &amp; tồn &gt; 0
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Tổng mặt hàng thuốc
                    </CardTitle>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
                      <Pill className="h-4 w-4" />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold tracking-tight tabular-nums text-slate-900">
                      {kpis.totalMedicines}
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                      {kpis.activeBatchesCount} lô đang tồn khả dụng
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <CardTitle className="text-xs font-medium uppercase tracking-wide text-slate-500">
                      Cảnh báo kho &amp; hạn dùng
                    </CardTitle>
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                      <AlertTriangle className="h-4 w-4" />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="flex items-baseline gap-3 tabular-nums">
                      <span className="text-2xl font-bold text-amber-700">
                        {kpis.lowStockCount}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        sắp hết hàng
                      </span>
                      <span className="text-muted-foreground/40">|</span>
                      <span className="text-2xl font-bold text-red-600">
                        {kpis.expiring60Count}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        lô cận hạn
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                      {kpis.expiredBatchesCount > 0
                        ? `${kpis.expiredBatchesCount} lô quá hạn`
                        : "Không có lô quá hạn"}
                    </p>
                  </CardContent>
                </Card>
              </div>
            </div>
          ) : (
            /* Giao diện gọn cho STAFF: chỉ Doanh thu hôm nay của chính nhân viên + Mặt hàng & Cảnh báo kho */
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Doanh thu hôm nay của bạn
                  </CardTitle>
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                    <UserIcon className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold tracking-tight tabular-nums text-emerald-700">
                    {formatVND(kpis.todayRevenue)}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                    {kpis.todayInvoiceCount} hóa đơn do{" "}
                    <strong className="text-foreground">{userFullName}</strong>{" "}
                    lập
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
                    <span>
                      TM:{" "}
                      <strong className="text-foreground">
                        {formatVND(kpis.todayCashRevenue)}
                      </strong>{" "}
                      ({kpis.todayCashCount})
                    </span>
                    <span>•</span>
                    <span>
                      CK:{" "}
                      <strong className="text-foreground">
                        {formatVND(kpis.todayTransferRevenue)}
                      </strong>{" "}
                      ({kpis.todayTransferCount})
                    </span>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Danh mục thuốc đang bán
                  </CardTitle>
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
                    <Pill className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold tracking-tight tabular-nums text-slate-900">
                    {kpis.totalMedicines}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                    {kpis.activeBatchesCount} lô đang tồn khả dụng
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Cảnh báo kho &amp; hạn dùng
                  </CardTitle>
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                    <AlertTriangle className="h-4 w-4" />
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="flex items-baseline gap-3 tabular-nums">
                    <span className="text-2xl font-bold text-amber-700">
                      {kpis.lowStockCount}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      sắp hết hàng
                    </span>
                    <span className="text-muted-foreground/40">|</span>
                    <span className="text-2xl font-bold text-red-600">
                      {kpis.expiring60Count}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      lô cận hạn
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                    {kpis.expiredBatchesCount > 0
                      ? `${kpis.expiredBatchesCount} lô quá hạn (chặn bán)`
                      : "Không có lô quá hạn"}
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Biểu đồ 7 ngày + Hoạt động gần đây (chỉ hiển thị cho ADMIN) */}
          {isAdmin && (
            <div className="grid gap-5 lg:grid-cols-12">
              <Card className="lg:col-span-7">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <CardTitle className="text-base">
                      Doanh thu &amp; Nhập mới (7 ngày)
                    </CardTitle>
                    <div className="flex items-center gap-3 text-xs">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-xs bg-primary" />
                        Doanh thu
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-xs bg-amber-400" />
                        Nhập mới
                      </span>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="h-56 flex items-end justify-between gap-2 pt-4">
                    {dailyTrend.map((point) => {
                      const revPct = Math.round(
                        (point.revenue / maxChartValue) * 100
                      );
                      const impPct = Math.round(
                        (point.importAmount / maxChartValue) * 100
                      );

                      return (
                        <div
                          key={point.dateKey}
                          className="flex-1 flex flex-col items-center gap-2 h-full justify-end group"
                        >
                          <div className="w-full flex items-end justify-center gap-1.5 h-44">
                            <div
                              className="w-4 sm:w-5 rounded-t bg-primary/90 hover:bg-primary transition-all relative"
                              style={{
                                height: `${point.revenue > 0 ? Math.max(revPct, 6) : 2}%`,
                              }}
                              title={`Ngày ${point.label} — Doanh thu bán: ${formatVND(point.revenue)}`}
                            />
                            <div
                              className="w-4 sm:w-5 rounded-t bg-amber-400/90 hover:bg-amber-400 transition-all relative"
                              style={{
                                height: `${point.importAmount > 0 ? Math.max(impPct, 6) : 2}%`,
                              }}
                              title={`Ngày ${point.label} — Giá trị nhập hàng mới: ${formatVND(point.importAmount)}`}
                            />
                          </div>
                          <span className="text-[11px] text-muted-foreground font-medium">
                            {point.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>

              <Card className="lg:col-span-5">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">
                      Biến động gần đây
                    </CardTitle>
                    <Link
                      href="/transactions"
                      className={buttonVariants({
                        variant: "ghost",
                        size: "sm",
                      })}
                    >
                      Tất cả <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </CardHeader>
                <CardContent className="pt-0">
                  {recentActivities.length === 0 ? (
                    <div className="py-10 text-center text-sm text-muted-foreground">
                      Chưa có giao dịch kho nào.
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      {recentActivities.map((act) => {
                        const isExport = act.type === "EXPORT";
                        const iconStyle =
                          act.type === "EXPORT"
                            ? "bg-sky-100 text-sky-700"
                            : act.type === "VOID"
                              ? "bg-red-100 text-red-700"
                              : act.type === "OPENING_STOCK"
                                ? "bg-violet-100 text-violet-700"
                                : act.type === "AUDIT"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-blue-100 text-blue-700";

                        return (
                          <div
                            key={act.id}
                            className="py-2.5 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${iconStyle}`}
                              >
                                {isExport ? (
                                  <ArrowUpRight className="h-4 w-4" />
                                ) : (
                                  <ArrowDownLeft className="h-4 w-4" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="text-xs font-medium truncate">
                                    {act.medicineName}
                                  </p>
                                  <TransactionTypeBadge
                                    type={act.type}
                                    className="text-[10px] px-1.5 py-0"
                                  />
                                </div>
                                <p className="text-[11px] text-muted-foreground truncate">
                                  <span className="font-mono">
                                    {act.referenceCode}
                                  </span>{" "}
                                  • Lô {act.batchNumber}
                                </p>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <p
                                className={`text-xs font-semibold ${
                                  act.quantityChange > 0
                                    ? "text-emerald-700"
                                    : "text-red-600"
                                }`}
                              >
                                {act.quantityChange > 0 ? "+" : ""}
                                {act.quantityChange} {act.medicineUnit}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {formatDateTime(act.createdAt)}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* 2 Bảng Cảnh báo: Sắp hết hàng & Sắp hết hạn (Hiển thị cho cả ADMIN & STAFF để phục vụ bán hàng) */}
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Bảng 1: Thuốc sắp hết hàng */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <CardTitle className="text-base flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    Thuốc sắp hết hàng
                  </CardTitle>
                  {isAdmin && (
                    <Link
                      href="/imports"
                      className={buttonVariants({
                        variant: "outline",
                        size: "sm",
                      })}
                    >
                      <PackagePlus className="h-4 w-4" />
                      Nhập hàng
                    </Link>
                  )}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Thuốc</TableHead>
                      <TableHead className="text-right">Tồn / Ngưỡng</TableHead>
                      <TableHead>Trạng thái</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lowStockMedicines.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={3}
                          className="h-24 text-center text-sm text-muted-foreground"
                        >
                          Tất cả mặt hàng đều đang đủ tồn kho tối thiểu.
                        </TableCell>
                      </TableRow>
                    ) : (
                      lowStockMedicines.map((med) => (
                        <TableRow key={med.id}>
                          <TableCell>
                            <div className="text-sm font-medium">
                              {med.name}
                            </div>
                            <div className="text-xs font-mono text-muted-foreground">
                              {med.code}
                            </div>
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <span className="font-semibold text-sm">
                              {med.validStock}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {" "}
                              / {med.minStock} {med.unit}
                            </span>
                          </TableCell>
                          <TableCell>
                            {med.validStock === 0 ? (
                              <Badge variant="destructive">Hết hàng</Badge>
                            ) : (
                              <Badge variant="warning">Sắp hết</Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

            {/* Bảng 2: Lô thuốc sắp hết hạn / quá hạn */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Clock className="h-4 w-4 text-red-600" />
                    Lô sắp hết hạn
                  </CardTitle>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExpiryTab("30")}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                        expiryTab === "30"
                          ? "border-red-600 bg-red-600 text-white"
                          : "border-border text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      ≤ 30 ngày ({kpis.expiring30Count})
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpiryTab("60")}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                        expiryTab === "60"
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      ≤ 60 ngày ({kpis.expiring60Count})
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpiryTab("expired")}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                        expiryTab === "expired"
                          ? "border-red-700 bg-red-700 text-white"
                          : "border-border text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      Quá hạn ({kpis.expiredBatchesCount})
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Thuốc &amp; Số lô</TableHead>
                      <TableHead>Hạn sử dụng</TableHead>
                      <TableHead className="text-right">Còn tồn</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredExpiryBatches.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={3}
                          className="h-24 text-center text-sm text-muted-foreground"
                        >
                          Không có lô thuốc nào trong nhóm cảnh báo này.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredExpiryBatches.map((batch) => (
                        <TableRow key={batch.id}>
                          <TableCell>
                            <div className="text-sm font-medium">
                              {batch.medicineName}
                            </div>
                            <div className="text-xs font-mono text-muted-foreground">
                              {batch.batchNumber}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <div className="text-xs font-medium">
                              {formatDate(batch.expiryDate)}
                            </div>
                            {batch.status === "expired" ? (
                              <Badge
                                variant="destructive"
                                className="text-[10px] mt-0.5"
                              >
                                Quá hạn {Math.abs(batch.daysUntilExpiry)} ngày
                              </Badge>
                            ) : batch.status === "urgent_30" ? (
                              <Badge
                                variant="destructive"
                                className="text-[10px] mt-0.5"
                              >
                                Còn {batch.daysUntilExpiry} ngày
                              </Badge>
                            ) : (
                              <Badge
                                variant="warning"
                                className="text-[10px] mt-0.5"
                              >
                                Còn {batch.daysUntilExpiry} ngày
                              </Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right text-sm font-semibold whitespace-nowrap">
                            {batch.remainingQty} {batch.medicineUnit}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

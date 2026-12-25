"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  Scale,
  CheckCircle2,
  AlertCircle,
  Eye,
  Calendar,
  CopyCheck,
} from "lucide-react";
import type {
  AuditBatchDTO,
  InventoryAuditDTO,
} from "@/lib/validations/audit";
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

interface AuditClientProps {
  initialBatches: AuditBatchDTO[];
  initialAudits: InventoryAuditDTO[];
  dataVersion: number;
  onDataChanged: () => void;
}

const AUDIT_REASON_SUGGESTIONS = [
  "Hư hỏng/vỡ hộp",
  "Đếm sót",
  "Hao hụt",
  "Hết hạn tiêu hủy",
  "Nhập sai số liệu",
];

function getTodayInputValue(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function formatSignedNumber(n: number): string {
  if (n > 0) return `+${n}`;
  return String(n);
}

export function AuditClient({
  initialBatches,
  initialAudits,
  dataVersion,
  onDataChanged,
}: AuditClientProps) {
  const [batches, setBatches] = useState<AuditBatchDTO[]>(initialBatches);
  const [audits, setAudits] = useState<InventoryAuditDTO[]>(initialAudits);

  const [search, setSearch] = useState("");
  const [showZeroStock, setShowZeroStock] = useState(false);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [auditDate, setAuditDate] = useState(getTodayInputValue);
  const [note, setNote] = useState("Kiểm kê định kỳ");

  // Map batchId -> { actual: string (trống = chưa đếm), reason: string }
  const [entries, setEntries] = useState<
    Record<string, { actual: string; reason: string }>
  >({});

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [viewingAudit, setViewingAudit] = useState<InventoryAuditDTO | null>(
    null
  );
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const isFirstRenderRef = useRef(true);

  async function refreshAuditData() {
    const res = await fetch("/api/audits", { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    setBatches(data.batches);
    setAudits(data.audits);
  }

  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    void refreshAuditData();
  }, [dataVersion]);

  function setBatchEntry(
    batchId: string,
    patch: Partial<{ actual: string; reason: string }>
  ) {
    setEntries((prev) => {
      const current = prev[batchId] ?? { actual: "", reason: "" };
      return {
        ...prev,
        [batchId]: { ...current, ...patch },
      };
    });
  }

  // Tính toán tổng hợp các dòng đã đếm & có chênh lệch
  const evaluation = useMemo(() => {
    let countedCount = 0;
    let diffCount = 0;
    let surplusQty = 0;
    let deficitQty = 0;
    let totalDiffValue = 0;
    let hasInvalid = false;

    const diffItems: {
      batch: AuditBatchDTO;
      actualQty: number;
      diff: number;
      reason: string;
    }[] = [];

    for (const batch of batches) {
      const entry = entries[batch.batchId];
      if (!entry || entry.actual.trim() === "") continue;

      const num = Number(entry.actual);
      if (!Number.isInteger(num) || num < 0) {
        hasInvalid = true;
        continue;
      }

      countedCount++;
      const diff = num - batch.systemQty;
      if (diff !== 0) {
        diffCount++;
        if (diff > 0) surplusQty += diff;
        else deficitQty += diff; // số âm
        totalDiffValue += diff * batch.importPrice;
        diffItems.push({
          batch,
          actualQty: num,
          diff,
          reason: entry.reason.trim(),
        });
      }
    }

    return {
      countedCount,
      diffCount,
      surplusQty,
      deficitQty,
      totalDiffValue,
      hasInvalid,
      diffItems,
    };
  }, [batches, entries]);

  const visibleBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return batches.filter((b) => {
      if (!showZeroStock && b.systemQty === 0) {
        const entry = entries[b.batchId];
        if (!entry || entry.actual.trim() === "") return false;
      }

      if (onlyDiff) {
        const entry = entries[b.batchId];
        if (!entry || entry.actual.trim() === "") return false;
        const num = Number(entry.actual);
        if (!Number.isInteger(num) || num === b.systemQty) return false;
      }

      if (!q) return true;
      return (
        b.medicineName.toLowerCase().includes(q) ||
        b.medicineCode.toLowerCase().includes(q) ||
        b.batchNumber.toLowerCase().includes(q)
      );
    });
  }, [batches, entries, search, showZeroStock, onlyDiff]);

  function handleQuickFillSystemQty() {
    setEntries((prev) => {
      const next = { ...prev };
      for (const b of visibleBatches) {
        const cur = next[b.batchId];
        if (!cur || cur.actual.trim() === "") {
          next[b.batchId] = {
            actual: String(b.systemQty),
            reason: cur?.reason ?? "",
          };
        }
      }
      return next;
    });
  }

  function handleOpenConfirm() {
    setNotice(null);
    if (evaluation.hasInvalid) {
      setNotice({
        type: "error",
        text: "Có ô Tồn thực tế không hợp lệ (phải là số nguyên không âm ≥ 0).",
      });
      return;
    }
    if (evaluation.diffCount === 0) {
      setNotice({
        type: "error",
        text: "Chưa có dòng nào chênh lệch giữa tồn thực tế và tồn hệ thống để cân bằng.",
      });
      return;
    }
    setConfirmOpen(true);
  }

  async function handleConfirmAudit() {
    setSubmitting(true);
    setNotice(null);

    try {
      const payload = {
        auditDate,
        note: note.trim() || "Kiểm kê định kỳ",
        items: evaluation.diffItems.map((d) => ({
          batchId: d.batch.batchId,
          actualQty: d.actualQty,
          reason: d.reason || null,
        })),
      };

      const res = await fetch("/api/audits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setConfirmOpen(false);
        setNotice({
          type: "error",
          text: data.error ?? "Không thể chốt phiếu kiểm kê.",
        });
        await refreshAuditData();
        return;
      }

      setConfirmOpen(false);
      setEntries({});
      await refreshAuditData();
      onDataChanged();
      setNotice({
        type: "success",
        text: `Đã chốt phiếu kiểm kê ${data.audit.code} (${data.audit.totalItems} lô được cân bằng về đúng tồn thực tế).`,
      });
    } catch {
      setConfirmOpen(false);
      setNotice({
        type: "error",
        text: "Lỗi kết nối máy chủ khi chốt kiểm kê.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <datalist id="audit-reason-suggestions">
        {AUDIT_REASON_SUGGESTIONS.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>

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

      {/* Bảng kiểm kê thực tế */}
      <Card>
        <CardHeader className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Scale className="h-4 w-4 text-amber-600" />
                Kiểm kê thực tế &amp; Cân bằng kho (AUDIT)
              </CardTitle>
              <CardDescription>
                Nhập số lượng thực tế đếm được trên kệ. Khi chốt, hệ thống chỉ
                điều chỉnh các lô có chênh lệch ≠ 0 và ghi nhận loại Kiểm kê
                điều chỉnh (không ảnh hưởng tiền Nhập hàng mới hay Doanh thu).
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleQuickFillSystemQty}
            >
              <CopyCheck className="h-4 w-4" />
              Điền nhanh = tồn hệ thống
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5 space-y-1">
              <Label htmlFor="audit-search">Tìm thuốc / số lô</Label>
              <div className="relative">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  id="audit-search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm theo mã thuốc, tên thuốc hoặc số lô..."
                  className="pl-9"
                />
              </div>
            </div>

            <div className="md:col-span-3 space-y-1">
              <Label htmlFor="audit-session-date">Ngày kiểm kê</Label>
              <Input
                id="audit-session-date"
                type="date"
                value={auditDate}
                onChange={(e) => setAuditDate(e.target.value)}
              />
            </div>

            <div className="md:col-span-4 space-y-1">
              <Label htmlFor="audit-session-note">Ghi chú đợt kiểm kê</Label>
              <Input
                id="audit-session-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="VD: Kiểm kê định kỳ cuối tháng"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs text-muted-foreground">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showZeroStock}
                onChange={(e) => setShowZeroStock(e.target.checked)}
                className="rounded border-input"
              />
              Hiện cả lô tồn hệ thống = 0
            </label>

            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyDiff}
                onChange={(e) => setOnlyDiff(e.target.checked)}
                className="rounded border-input"
              />
              Chỉ hiện dòng có chênh lệch
            </label>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="rounded-lg border border-border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[200px]">Thuốc</TableHead>
                  <TableHead className="min-w-[120px]">Số lô</TableHead>
                  <TableHead className="min-w-[115px]">HSD</TableHead>
                  <TableHead className="text-right min-w-[115px]">
                    Tồn trên web
                  </TableHead>
                  <TableHead className="w-[130px]">
                    Tồn thực tế đếm được
                  </TableHead>
                  <TableHead className="text-right min-w-[100px]">
                    Chênh lệch
                  </TableHead>
                  <TableHead className="min-w-[200px]">
                    Lý do chênh lệch
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleBatches.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="h-24 text-center text-muted-foreground"
                    >
                      Không có lô thuốc nào phù hợp bộ lọc hiện tại.
                    </TableCell>
                  </TableRow>
                ) : (
                  visibleBatches.map((batch) => {
                    const entry = entries[batch.batchId] ?? {
                      actual: "",
                      reason: "",
                    };
                    const hasVal = entry.actual.trim() !== "";
                    const parsedNum = hasVal ? Number(entry.actual) : NaN;
                    const isValid =
                      hasVal && Number.isInteger(parsedNum) && parsedNum >= 0;
                    const diff = isValid ? parsedNum - batch.systemQty : null;

                    return (
                      <TableRow key={batch.batchId}>
                        <TableCell>
                          <div className="text-sm font-medium">
                            {batch.medicineName}
                          </div>
                          <div className="text-xs font-mono text-muted-foreground">
                            {batch.medicineCode} • {batch.unit}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs whitespace-nowrap">
                          {batch.batchNumber}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <div className="text-xs">
                            {formatDate(batch.expiryDate)}
                          </div>
                          {batch.isExpired ? (
                            <Badge
                              variant="destructive"
                              className="text-[10px] px-1.5 py-0 mt-0.5"
                            >
                              Hết hạn
                            </Badge>
                          ) : batch.daysUntilExpiry <= 60 ? (
                            <Badge
                              variant="warning"
                              className="text-[10px] px-1.5 py-0 mt-0.5"
                            >
                              Còn {batch.daysUntilExpiry} ngày
                            </Badge>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-sm whitespace-nowrap">
                          {batch.systemQty} {batch.unit}
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min={0}
                            step={1}
                            placeholder="Chưa đếm"
                            value={entry.actual}
                            onChange={(e) =>
                              setBatchEntry(batch.batchId, {
                                actual: e.target.value,
                              })
                            }
                            className={
                              hasVal && !isValid
                                ? "border-red-500 focus-visible:ring-red-500"
                                : undefined
                            }
                          />
                        </TableCell>
                        <TableCell className="text-right font-semibold text-sm whitespace-nowrap">
                          {diff === null ? (
                            <span className="text-xs font-normal text-muted-foreground">
                              —
                            </span>
                          ) : diff > 0 ? (
                            <span className="text-emerald-700">
                              +{diff} {batch.unit}
                            </span>
                          ) : diff < 0 ? (
                            <span className="text-red-600">
                              {diff} {batch.unit}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Input
                            list="audit-reason-suggestions"
                            value={entry.reason}
                            onChange={(e) =>
                              setBatchEntry(batch.batchId, {
                                reason: e.target.value,
                              })
                            }
                            placeholder="VD: Hư hỏng, Đếm sót, Hao hụt..."
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          {/* Thanh tổng kết & nút chốt kiểm kê */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 rounded-lg border border-border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
              <span>
                Đã đếm: <strong>{evaluation.countedCount}</strong> lô
              </span>
              <span>
                Có chênh lệch:{" "}
                <strong className="text-amber-700">
                  {evaluation.diffCount}
                </strong>{" "}
                lô
              </span>
              <span>
                Thừa:{" "}
                <strong className="text-emerald-700">
                  +{evaluation.surplusQty}
                </strong>
              </span>
              <span>
                Thiếu:{" "}
                <strong className="text-red-600">
                  {evaluation.deficitQty}
                </strong>
              </span>
              <span>
                Giá trị chênh lệch:{" "}
                <strong
                  className={
                    evaluation.totalDiffValue > 0
                      ? "text-emerald-700"
                      : evaluation.totalDiffValue < 0
                        ? "text-red-600"
                        : "text-foreground"
                  }
                >
                  {evaluation.totalDiffValue > 0 ? "+" : ""}
                  {formatVND(evaluation.totalDiffValue)}
                </strong>
              </span>
            </div>

            <Button
              type="button"
              size="lg"
              disabled={
                submitting || evaluation.diffCount === 0 || evaluation.hasInvalid
              }
              onClick={handleOpenConfirm}
            >
              <Scale className="h-4 w-4" />
              Chốt kiểm kê &amp; Cân bằng kho ({evaluation.diffCount})
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Lịch sử kiểm kê */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">
                Lịch sử kiểm kê &amp; cân bằng kho
              </CardTitle>
              <CardDescription>
                Hiển thị tối đa 30 phiên kiểm kê điều chỉnh gần nhất.
              </CardDescription>
            </div>
            <Badge variant="secondary">{audits.length} phiếu</Badge>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mã phiếu</TableHead>
                <TableHead>Loại phiếu</TableHead>
                <TableHead>Thời gian</TableHead>
                <TableHead className="text-right">Số lô lệch</TableHead>
                <TableHead className="text-right">Tổng chênh lệch SL</TableHead>
                <TableHead className="text-right">Giá trị lệch</TableHead>
                <TableHead>Ghi chú</TableHead>
                <TableHead className="text-right">Thao tác</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {audits.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="h-24 text-center text-muted-foreground"
                  >
                    Chưa có phiên kiểm kê điều chỉnh nào.
                  </TableCell>
                </TableRow>
              ) : (
                audits.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-mono text-xs font-semibold text-primary">
                      {a.code}
                    </TableCell>
                    <TableCell>
                      <TransactionTypeBadge type="AUDIT" />
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                        {formatDateTime(a.auditDate)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right text-xs">
                      {a.totalItems} lô
                    </TableCell>
                    <TableCell
                      className={`text-right font-semibold text-sm whitespace-nowrap ${
                        a.totalDifferenceQty > 0
                          ? "text-emerald-700"
                          : a.totalDifferenceQty < 0
                            ? "text-red-600"
                            : "text-muted-foreground"
                      }`}
                    >
                      {formatSignedNumber(a.totalDifferenceQty)}
                    </TableCell>
                    <TableCell
                      className={`text-right text-xs font-semibold whitespace-nowrap ${
                        a.totalDifferenceValue > 0
                          ? "text-emerald-700"
                          : a.totalDifferenceValue < 0
                            ? "text-red-600"
                            : "text-muted-foreground"
                      }`}
                    >
                      {a.totalDifferenceValue > 0 ? "+" : ""}
                      {formatVND(a.totalDifferenceValue)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground max-w-xs truncate">
                      {a.note || "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setViewingAudit(a)}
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

      {/* Dialog Xác nhận chốt kiểm kê */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogHeader onClose={() => setConfirmOpen(false)}>
          <DialogTitle>Xác nhận Chốt kiểm kê &amp; Cân bằng kho</DialogTitle>
          <DialogDescription>
            Hệ thống sẽ cập nhật tồn kho của {evaluation.diffCount} lô có chênh
            lệch bằng đúng số Tồn thực tế và ghi nhận lịch sử loại Kiểm kê điều
            chỉnh.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="rounded-md bg-muted/50 p-3">
              <p className="text-muted-foreground">Số lô được điều chỉnh</p>
              <p className="text-base font-bold mt-0.5">
                {evaluation.diffCount} lô
              </p>
            </div>
            <div className="rounded-md bg-muted/50 p-3">
              <p className="text-muted-foreground">Tổng chênh lệch (Thừa / Thiếu)</p>
              <p className="text-base font-bold mt-0.5">
                <span className="text-emerald-700">
                  +{evaluation.surplusQty}
                </span>{" "}
                /{" "}
                <span className="text-red-600">{evaluation.deficitQty}</span>
              </p>
            </div>
          </div>

          <div className="rounded-md border border-border max-h-56 overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Thuốc / Lô</TableHead>
                  <TableHead className="text-right">Hệ thống → Thực tế</TableHead>
                  <TableHead className="text-right">Lệch</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {evaluation.diffItems.map((item) => (
                  <TableRow key={item.batch.batchId}>
                    <TableCell className="text-xs">
                      <div className="font-medium">
                        {item.batch.medicineName}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {item.batch.batchNumber}
                        {item.reason ? ` • ${item.reason}` : ""}
                      </div>
                    </TableCell>
                    <TableCell className="text-right text-xs whitespace-nowrap">
                      {item.batch.systemQty} → <strong>{item.actualQty}</strong>
                    </TableCell>
                    <TableCell
                      className={`text-right text-xs font-semibold whitespace-nowrap ${
                        item.diff > 0 ? "text-emerald-700" : "text-red-600"
                      }`}
                    >
                      {formatSignedNumber(item.diff)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirmOpen(false)}
            disabled={submitting}
          >
            Hủy
          </Button>
          <Button
            type="button"
            onClick={handleConfirmAudit}
            disabled={submitting}
          >
            {submitting ? "Đang cân bằng kho..." : "Xác nhận chốt kiểm kê"}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Dialog Chi tiết phiên kiểm kê */}
      <Dialog
        open={Boolean(viewingAudit)}
        onOpenChange={(open) => !open && setViewingAudit(null)}
      >
        <DialogHeader onClose={() => setViewingAudit(null)}>
          <DialogTitle>Chi tiết kiểm kê — {viewingAudit?.code}</DialogTitle>
          <DialogDescription>
            Thời gian:{" "}
            {viewingAudit ? formatDateTime(viewingAudit.auditDate) : ""} •{" "}
            {viewingAudit?.totalItems ?? 0} lô điều chỉnh
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {viewingAudit?.note && (
            <div className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              Ghi chú: {viewingAudit.note}
            </div>
          )}

          <div className="rounded-lg border border-border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Thuốc &amp; Lô</TableHead>
                  <TableHead>HSD</TableHead>
                  <TableHead className="text-right">Hệ thống</TableHead>
                  <TableHead className="text-right">Thực tế</TableHead>
                  <TableHead className="text-right">Chênh lệch</TableHead>
                  <TableHead>Lý do</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {viewingAudit?.items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="text-xs">
                      <div className="font-medium">{item.medicineName}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {item.medicineCode} • {item.batchNumber}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      {formatDate(item.expiryDate)}
                    </TableCell>
                    <TableCell className="text-right text-xs whitespace-nowrap">
                      {item.systemQty} {item.unit}
                    </TableCell>
                    <TableCell className="text-right text-xs font-medium whitespace-nowrap">
                      {item.actualQty} {item.unit}
                    </TableCell>
                    <TableCell
                      className={`text-right text-xs font-semibold whitespace-nowrap ${
                        item.differenceQty > 0
                          ? "text-emerald-700"
                          : "text-red-600"
                      }`}
                    >
                      {formatSignedNumber(item.differenceQty)} {item.unit}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {item.reason || "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => setViewingAudit(null)}>
            Đóng
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}

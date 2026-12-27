"use client";

import React, { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  User,
  UserPlus,
  History,
  AlertTriangle,
  X,
  Search,
  RotateCcw,
  Pencil,
  Phone,
} from "lucide-react";
import type {
  CustomerDTO,
  CustomerInvoiceHistoryDTO,
} from "@/lib/validations/customer";
import { PAYMENT_METHOD_LABELS } from "@/lib/validations/sale";
import { formatDateTime, formatVND } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface SelectedCustomerState {
  customerId: string | null;
  customerName: string;
  customerPhone: string | null;
  customerNote: string | null;
}

interface CustomerSelectorProps {
  value: SelectedCustomerState;
  onChange: (next: SelectedCustomerState) => void;
  onRebuyInvoice: (invoice: CustomerInvoiceHistoryDTO) => void;
}

export function CustomerSelector({
  value,
  onChange,
  onRebuyInvoice,
}: CustomerSelectorProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [results, setResults] = useState<CustomerDTO[]>([]);
  const [searching, setSearching] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Modal tạo mới / sửa nhanh khách quen
  const [formOpen, setFormOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(
    null
  );
  const [formName, setFormName] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formNote, setFormNote] = useState("");
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Modal lịch sử mua hàng (3-5 đơn gần nhất)
  const [historyOpen, setHistoryOpen] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyInvoices, setHistoryInvoices] = useState<
    CustomerInvoiceHistoryDTO[]
  >([]);

  const isRegistered = Boolean(value.customerId);

  useEffect(() => {
    if (!dropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [dropdownOpen]);

  useEffect(() => {
    if (!dropdownOpen) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearching(true);
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      params.set("limit", "15");

      fetch(`/api/customers?${params.toString()}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : { customers: [] }))
        .then((data) => {
          if (!cancelled) {
            setResults((data.customers as CustomerDTO[]) ?? []);
          }
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [dropdownOpen, searchQuery]);

  function selectCustomer(c: CustomerDTO) {
    onChange({
      customerId: c.id,
      customerName: c.name,
      customerPhone: c.phone,
      customerNote: c.note,
    });
    setDropdownOpen(false);
    setSearchQuery("");
  }

  function clearSelectedCustomer() {
    onChange({
      customerId: null,
      customerName: "",
      customerPhone: null,
      customerNote: null,
    });
  }

  function openCreateModal() {
    setEditingCustomerId(null);
    setFormName(searchQuery.trim() && !/^\d+$/.test(searchQuery.trim()) ? searchQuery.trim() : "");
    setFormPhone(/^[0-9+\-().\s]{6,}$/.test(searchQuery.trim()) ? searchQuery.trim() : "");
    setFormNote("");
    setFormError(null);
    setDropdownOpen(false);
    setFormOpen(true);
  }

  function openEditModal() {
    if (!value.customerId) return;
    setEditingCustomerId(value.customerId);
    setFormName(value.customerName);
    setFormPhone(value.customerPhone ?? "");
    setFormNote(value.customerNote ?? "");
    setFormError(null);
    setFormOpen(true);
  }

  async function handleSaveCustomer(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setSavingCustomer(true);

    try {
      const isEditing = Boolean(editingCustomerId);
      const res = await fetch("/api/customers", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEditing ? { id: editingCustomerId } : {}),
          name: formName.trim(),
          phone: formPhone.trim() || null,
          note: formNote.trim() || null,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error ?? "Không thể lưu hồ sơ khách hàng.");
        return;
      }

      const saved = data.customer as CustomerDTO;
      onChange({
        customerId: saved.id,
        customerName: saved.name,
        customerPhone: saved.phone,
        customerNote: saved.note,
      });
      setFormOpen(false);
      toast.success(
        isEditing
          ? `Đã cập nhật hồ sơ khách "${saved.name}".`
          : `Đã thêm khách quen "${saved.name}".`
      );
    } catch {
      setFormError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSavingCustomer(false);
    }
  }

  async function openHistoryModal() {
    if (!value.customerId) return;
    setHistoryOpen(true);
    setLoadingHistory(true);
    setHistoryInvoices([]);
    try {
      const res = await fetch(
        `/api/customers/${value.customerId}/invoices?limit=5`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Không thể tải lịch sử mua hàng.");
        return;
      }
      setHistoryInvoices((data.invoices as CustomerInvoiceHistoryDTO[]) ?? []);
    } catch {
      toast.error("Lỗi kết nối máy chủ khi tải lịch sử mua hàng.");
    } finally {
      setLoadingHistory(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs">Khách hàng (Khách quen / Khách lẻ)</Label>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={openCreateModal}
          className="h-6 px-2 text-[11px] text-primary hover:text-primary"
        >
          <UserPlus className="h-3.5 w-3.5" />
          Thêm nhanh khách
        </Button>
      </div>

      {isRegistered ? (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-2.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <User className="h-3.5 w-3.5 text-primary shrink-0" />
                <span className="text-sm font-semibold text-foreground truncate">
                  {value.customerName}
                </span>
                {value.customerPhone && (
                  <span className="inline-flex items-center gap-1 text-xs font-mono text-muted-foreground">
                    <Phone className="h-3 w-3" />
                    {value.customerPhone}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onClick={openEditModal}
                title="Sửa ghi chú / thông tin khách"
              >
                <Pencil className="h-3 w-3" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-muted-foreground hover:text-destructive"
                onClick={clearSelectedCustomer}
                title="Chuyển về Khách lẻ"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {value.customerNote && (
            <div className="flex items-start gap-1.5 rounded-md border border-amber-300/80 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span className="leading-snug">
                <strong>Lưu ý dị ứng / bệnh nền:</strong> {value.customerNote}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void openHistoryModal()}
              className="h-7 text-xs bg-card"
            >
              <History className="h-3.5 w-3.5 text-primary" />
              Lịch sử mua (3–5 đơn gần nhất)
            </Button>
          </div>
        </div>
      ) : (
        <div ref={containerRef} className="relative">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={dropdownOpen ? searchQuery : value.customerName}
              onFocus={() => {
                setDropdownOpen(true);
                setSearchQuery(value.customerName);
              }}
              onChange={(e) => {
                const v = e.target.value;
                setSearchQuery(v);
                onChange({
                  customerId: null,
                  customerName: v,
                  customerPhone: null,
                  customerNote: null,
                });
                if (!dropdownOpen) setDropdownOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                } else if (e.key === "Escape") {
                  setDropdownOpen(false);
                }
              }}
              placeholder="Khách lẻ — gõ SĐT hoặc tên tìm khách quen..."
              className="pl-8 text-xs h-9"
            />
            {value.customerName && (
              <button
                type="button"
                onClick={clearSelectedCustomer}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label="Xóa tên khách"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {dropdownOpen && (
            <div className="absolute left-0 right-0 z-50 mt-1 rounded-lg border border-border bg-popover text-popover-foreground shadow-lg overflow-hidden">
              <div className="max-h-56 overflow-y-auto divide-y divide-border/60">
                <button
                  type="button"
                  onClick={() => {
                    clearSelectedCustomer();
                    setDropdownOpen(false);
                    setSearchQuery("");
                  }}
                  className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-accent cursor-pointer"
                >
                  <span className="font-medium text-muted-foreground">
                    Khách lẻ (mặc định)
                  </span>
                </button>

                {searching ? (
                  <div className="px-3 py-3 text-center text-xs text-muted-foreground">
                    Đang tìm hồ sơ khách hàng...
                  </div>
                ) : results.length === 0 ? (
                  <div className="px-3 py-3 text-center text-xs text-muted-foreground">
                    {searchQuery.trim()
                      ? `Chưa có khách quen khớp "${searchQuery.trim()}".`
                      : "Chưa có hồ sơ khách quen nào."}
                  </div>
                ) : (
                  results.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => selectCustomer(c)}
                      className="flex w-full items-start justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-accent cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-foreground truncate">
                            {c.name}
                          </span>
                          {c.phone && (
                            <span className="font-mono text-[11px] text-muted-foreground shrink-0">
                              {c.phone}
                            </span>
                          )}
                        </div>
                        {c.note && (
                          <p className="text-[11px] text-amber-700 truncate mt-0.5">
                            Lưu ý: {c.note}
                          </p>
                        )}
                      </div>
                      {c.invoiceCount > 0 && (
                        <Badge variant="secondary" className="text-[10px] shrink-0">
                          {c.invoiceCount} đơn
                        </Badge>
                      )}
                    </button>
                  ))
                )}
              </div>

              <div className="border-t border-border bg-muted/30 p-1.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={openCreateModal}
                  className="w-full h-7 text-xs text-primary"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  + Thêm hồ sơ khách quen mới
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Thêm / Sửa nhanh khách quen */}
      <Dialog
        open={formOpen}
        onOpenChange={(open) => !savingCustomer && setFormOpen(open)}
        size="sm"
      >
        <DialogHeader onClose={() => !savingCustomer && setFormOpen(false)}>
          <DialogTitle>
            {editingCustomerId
              ? "Cập nhật hồ sơ khách quen"
              : "Thêm nhanh khách quen"}
          </DialogTitle>
          <DialogDescription>
            Lưu SĐT và ghi chú dị ứng/bệnh nền để cảnh báo tự động khi bán thuốc
            và xem lại đơn cũ nhanh chóng.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSaveCustomer}>
          <DialogBody className="space-y-3">
            {formError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {formError}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="cust-name">Họ tên khách hàng *</Label>
              <Input
                id="cust-name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="VD: Cô Lan (gần chợ)"
                autoFocus
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cust-phone">Số điện thoại (tùy chọn)</Label>
              <Input
                id="cust-phone"
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                placeholder="VD: 0912345678"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cust-note">
                Ghi chú dị ứng / bệnh nền / thói quen dùng thuốc
              </Label>
              <textarea
                id="cust-note"
                rows={3}
                value={formNote}
                onChange={(e) => setFormNote(e.target.value)}
                placeholder="VD: Dị ứng kháng sinh Penicillin, huyết áp cao, thường mua Amlodipine 5mg..."
                className="flex w-full rounded-md border border-input bg-card px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={savingCustomer}
              onClick={() => setFormOpen(false)}
            >
              Hủy
            </Button>
            <Button type="submit" disabled={savingCustomer}>
              {savingCustomer
                ? "Đang lưu..."
                : editingCustomerId
                  ? "Lưu thay đổi"
                  : "Lưu & Chọn khách"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>

      {/* Modal Lịch sử mua hàng của khách quen & nút Bán lại đơn này */}
      <Dialog open={historyOpen} onOpenChange={setHistoryOpen} size="lg">
        <DialogHeader onClose={() => setHistoryOpen(false)}>
          <DialogTitle>
            Lịch sử mua hàng — {value.customerName}
          </DialogTitle>
          <DialogDescription>
            {value.customerPhone ? `SĐT: ${value.customerPhone} • ` : ""}
            Hiển thị tối đa 5 hóa đơn hợp lệ gần nhất. Bấm &ldquo;Bán lại đơn
            này&rdquo; để nạp nhanh vào giỏ POS hiện tại.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          {value.customerNote && (
            <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>Lưu ý dị ứng / bệnh nền:</strong> {value.customerNote}
              </span>
            </div>
          )}

          {loadingHistory ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              Đang tải lịch sử mua hàng...
            </div>
          ) : historyInvoices.length === 0 ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              Khách hàng này chưa có hóa đơn mua hàng nào trước đây.
            </div>
          ) : (
            <div className="space-y-3">
              {historyInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="rounded-lg border border-border bg-muted/20 p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-semibold text-primary">
                        {inv.code}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(inv.saleDate)}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {PAYMENT_METHOD_LABELS[inv.paymentMethod]}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-foreground">
                        {formatVND(inv.totalAmount)}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          onRebuyInvoice(inv);
                          setHistoryOpen(false);
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Bán lại đơn này
                      </Button>
                    </div>
                  </div>

                  {inv.note && (
                    <p className="text-[11px] text-muted-foreground">
                      Ghi chú đơn: {inv.note}
                    </p>
                  )}

                  <div className="rounded border border-border/70 bg-card divide-y divide-border/60">
                    {inv.items.map((item, idx) => (
                      <div
                        key={`${item.medicineId}-${item.unitName}-${item.conversionRate}-${idx}`}
                        className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] text-primary mr-1.5">
                            {item.medicineCode}
                          </span>
                          <span className="font-medium">
                            {item.medicineName}
                          </span>
                        </div>
                        <div className="shrink-0 text-right whitespace-nowrap">
                          <span className="font-semibold">
                            {item.inputQuantity} {item.unitName}
                          </span>
                          {item.conversionRate > 1 && (
                            <span className="text-[11px] text-muted-foreground ml-1">
                              ({item.quantity} {item.medicineUnit})
                            </span>
                          )}
                          <span className="text-muted-foreground ml-2">
                            {formatVND(item.subtotal)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => setHistoryOpen(false)}>
            Đóng
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}

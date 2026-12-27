"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Eye,
  Printer,
  Receipt,
  Banknote,
  Landmark,
  Ban,
  QrCode,
} from "lucide-react";
import { allocateFefoBatches } from "@/lib/fefo";
import { getTodayDateOnlyUtc } from "@/lib/date-vn";
import {
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
  type PosMedicineDTO,
  type SaleInvoiceDTO,
} from "@/lib/validations/sale";
import {
  buildVietQrUrl,
  hasVietQrConfig,
  type PharmacySettingDTO,
} from "@/lib/validations/settings";
import {
  formatDate,
  formatDateTime,
  formatVND,
  normalizeVietnamese,
} from "@/lib/utils";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CurrencyInput } from "@/components/ui/currency-input";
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

interface PosClientProps {
  initialMedicines: PosMedicineDTO[];
  initialInvoices: SaleInvoiceDTO[];
  pharmacySetting: PharmacySettingDTO;
  isAdmin: boolean;
}

interface CartItem {
  medicineId: string;
  quantity: number;
}

const QUICK_CASH_AMOUNTS = [50_000, 100_000, 200_000, 500_000] as const;
const POS_MEDICINE_PAGE_SIZE = 80;

export function PosClient({
  initialMedicines,
  initialInvoices,
  pharmacySetting,
  isAdmin,
}: PosClientProps) {
  const [medicines, setMedicines] = useState<PosMedicineDTO[]>(initialMedicines);
  const [invoices, setInvoices] = useState<SaleInvoiceDTO[]>(initialInvoices);

  const [search, setSearch] = useState("");
  const [displayLimit, setDisplayLimit] = useState(POS_MEDICINE_PAGE_SIZE);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const [customerName, setCustomerName] = useState("");
  const [note, setNote] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [customerPaid, setCustomerPaid] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [viewingInvoice, setViewingInvoice] = useState<SaleInvoiceDTO | null>(
    null
  );
  const [voidTarget, setVoidTarget] = useState<SaleInvoiceDTO | null>(null);
  const [voidReason, setVoidReason] = useState("");
  const [voidError, setVoidError] = useState<string | null>(null);
  const [voiding, setVoiding] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const checkoutFormRef = useRef<HTMLFormElement | null>(null);

  const medicineMap = useMemo(
    () => new Map(medicines.map((m) => [m.id, m])),
    [medicines]
  );

  const cartQtyMap = useMemo(
    () => new Map(cart.map((c) => [c.medicineId, c.quantity])),
    [cart]
  );

  const indexedMedicines = useMemo(
    () =>
      medicines.map((m) => ({
        med: m,
        searchBlob: normalizeVietnamese(
          `${m.code} ${m.name} ${m.activeIngredient}`
        ),
      })),
    [medicines]
  );

  const filteredMedicines = useMemo(() => {
    const nq = normalizeVietnamese(search);
    if (!nq) return medicines;
    return indexedMedicines
      .filter((item) => item.searchBlob.includes(nq))
      .map((item) => item.med);
  }, [medicines, indexedMedicines, search]);

  const visibleMedicines = useMemo(
    () => filteredMedicines.slice(0, displayLimit),
    [filteredMedicines, displayLimit]
  );

  const vietQrConfigured = hasVietQrConfig(pharmacySetting);

  const cartDetails = useMemo(() => {
    const today = getTodayDateOnlyUtc();

    return cart
      .map((item) => {
        const med = medicineMap.get(item.medicineId);
        if (!med) return null;

        let fefoAllocations: {
          batchNumber: string;
          expiryDate: Date;
          quantity: number;
        }[] = [];
        let stockError: string | null = null;

        try {
          const result = allocateFefoBatches(
            med.validBatches,
            item.quantity,
            today,
            med.name,
            med.unit
          );
          fefoAllocations = result.allocations;
        } catch (err) {
          stockError =
            err instanceof Error ? err.message : "Vượt quá tồn kho khả dụng";
        }

        return {
          medicine: med,
          quantity: item.quantity,
          subtotal: item.quantity * med.sellPrice,
          fefoAllocations,
          stockError,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [cart, medicineMap]);

  const totalAmount = useMemo(
    () => cartDetails.reduce((sum, line) => sum + line.subtotal, 0),
    [cartDetails]
  );

  const hasStockError = cartDetails.some((line) => Boolean(line.stockError));

  const paidAmount = customerPaid ? Number(customerPaid) : 0;
  const hasPaidInput = customerPaid.trim() !== "";
  const changeAmount = hasPaidInput ? paidAmount - totalAmount : 0;

  const checkoutQrAddInfo = useMemo(() => {
    const customerSlug = normalizeVietnamese(customerName || "")
      .replace(/[^a-z0-9 ]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 24);
    return customerSlug
      ? `Thanh toan don thuoc ${customerSlug}`
      : "Thanh toan don thuoc";
  }, [customerName]);

  const checkoutVietQrUrl = useMemo(() => {
    if (
      paymentMethod !== "TRANSFER" ||
      totalAmount <= 0 ||
      !vietQrConfigured ||
      !pharmacySetting.bankId ||
      !pharmacySetting.bankAccountNumber
    ) {
      return null;
    }
    return buildVietQrUrl({
      bankId: pharmacySetting.bankId,
      bankAccountNumber: pharmacySetting.bankAccountNumber,
      bankAccountName: pharmacySetting.bankAccountName,
      amount: totalAmount,
      addInfo: checkoutQrAddInfo,
    });
  }, [
    paymentMethod,
    totalAmount,
    vietQrConfigured,
    pharmacySetting.bankId,
    pharmacySetting.bankAccountNumber,
    pharmacySetting.bankAccountName,
    checkoutQrAddInfo,
  ]);

  const viewingInvoiceQrUrl = useMemo(() => {
    if (
      !viewingInvoice ||
      viewingInvoice.paymentMethod !== "TRANSFER" ||
      viewingInvoice.status !== "COMPLETED" ||
      viewingInvoice.totalAmount <= 0 ||
      !vietQrConfigured ||
      !pharmacySetting.bankId ||
      !pharmacySetting.bankAccountNumber
    ) {
      return null;
    }
    return buildVietQrUrl({
      bankId: pharmacySetting.bankId,
      bankAccountNumber: pharmacySetting.bankAccountNumber,
      bankAccountName: pharmacySetting.bankAccountName,
      amount: viewingInvoice.totalAmount,
      addInfo: `Thanh toan ${viewingInvoice.code}`,
    });
  }, [
    viewingInvoice,
    vietQrConfigured,
    pharmacySetting.bankId,
    pharmacySetting.bankAccountNumber,
    pharmacySetting.bankAccountName,
  ]);

  // Phím tắt tại quầy: F2 (tìm thuốc), F9 (thanh toán), Esc (đóng dialog / bỏ focus)
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "F2") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (e.key === "F9") {
        e.preventDefault();
        if (
          !viewingInvoice &&
          !voidTarget &&
          !submitting &&
          cart.length > 0 &&
          !hasStockError
        ) {
          checkoutFormRef.current?.requestSubmit();
        }
        return;
      }

      if (e.key === "Escape") {
        if (voidTarget) {
          setVoidTarget(null);
          return;
        }
        if (viewingInvoice) {
          setViewingInvoice(null);
          return;
        }
        if (document.activeElement === searchInputRef.current && search) {
          setSearch("");
          return;
        }
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [viewingInvoice, voidTarget, submitting, cart.length, hasStockError, search]);

  function clearQtyDraft(medicineId: string) {
    setQtyDrafts((prev) => {
      if (!(medicineId in prev)) return prev;
      const next = { ...prev };
      delete next[medicineId];
      return next;
    });
  }

  function addToCart(med: PosMedicineDTO) {
    if (med.validStock <= 0) {
      toast.error(`Thuốc "${med.name}" hiện đã hết tồn kho khả dụng.`);
      return;
    }

    clearQtyDraft(med.id);
    setCart((prev) => {
      const existing = prev.find((c) => c.medicineId === med.id);
      if (existing) {
        if (existing.quantity >= med.validStock) {
          toast.error(
            `Không thể thêm tiếp: "${med.name}" chỉ còn ${med.validStock} ${med.unit} khả dụng.`
          );
          return prev;
        }
        return prev.map((c) =>
          c.medicineId === med.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { medicineId: med.id, quantity: 1 }];
    });
  }

  function updateCartQty(medicineId: string, nextQty: number) {
    const med = medicineMap.get(medicineId);
    if (!med) return;

    clearQtyDraft(medicineId);

    if (nextQty <= 0) {
      setCart((prev) => prev.filter((c) => c.medicineId !== medicineId));
      return;
    }

    if (nextQty > med.validStock) {
      toast.error(
        `Thuốc "${med.name}" chỉ còn ${med.validStock} ${med.unit} khả dụng (đã chặn vượt tồn).`
      );
      setCart((prev) =>
        prev.map((c) =>
          c.medicineId === medicineId ? { ...c, quantity: med.validStock } : c
        )
      );
      return;
    }

    setCart((prev) =>
      prev.map((c) =>
        c.medicineId === medicineId ? { ...c, quantity: nextQty } : c
      )
    );
  }

  function handleQtyInputChange(medicineId: string, rawValue: string) {
    const med = medicineMap.get(medicineId);
    if (!med) return;

    const trimmed = rawValue.trim();
    if (trimmed === "") {
      // Cho phép giữ chuỗi rỗng khi nhân viên bấm Backspace để gõ số mới (không xóa thuốc khỏi giỏ)
      setQtyDrafts((prev) => ({ ...prev, [medicineId]: "" }));
      return;
    }

    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isNaN(parsed) || parsed < 1) {
      setQtyDrafts((prev) => ({ ...prev, [medicineId]: rawValue }));
      return;
    }

    if (parsed > med.validStock) {
      toast.error(
        `Thuốc "${med.name}" chỉ còn ${med.validStock} ${med.unit} khả dụng (đã chặn vượt tồn).`
      );
      setQtyDrafts((prev) => ({
        ...prev,
        [medicineId]: String(med.validStock),
      }));
      setCart((prev) =>
        prev.map((c) =>
          c.medicineId === medicineId ? { ...c, quantity: med.validStock } : c
        )
      );
      return;
    }

    setQtyDrafts((prev) => ({ ...prev, [medicineId]: rawValue }));
    setCart((prev) =>
      prev.map((c) =>
        c.medicineId === medicineId ? { ...c, quantity: parsed } : c
      )
    );
  }

  function handleQtyInputBlur(medicineId: string) {
    const draft = qtyDrafts[medicineId];
    clearQtyDraft(medicineId);
    if (draft === undefined) return;

    const med = medicineMap.get(medicineId);
    if (!med) return;

    const parsed = Number.parseInt(draft.trim(), 10);
    const normalized =
      Number.isNaN(parsed) || parsed < 1
        ? 1
        : Math.min(parsed, med.validStock);

    setCart((prev) =>
      prev.map((c) =>
        c.medicineId === medicineId ? { ...c, quantity: normalized } : c
      )
    );
  }

  function removeFromCart(medicineId: string) {
    clearQtyDraft(medicineId);
    setCart((prev) => prev.filter((c) => c.medicineId !== medicineId));
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const raw = search.trim();
    if (!raw) return;

    const exactCodeMatch = medicines.find(
      (m) => m.code.toLowerCase() === raw.toLowerCase()
    );
    const target =
      exactCodeMatch ??
      (filteredMedicines.length === 1 ? filteredMedicines[0] : null);

    if (target) {
      addToCart(target);
      setSearch("");
    }
  }

  function preventEnterSubmit(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
    }
  }

  async function refreshPosData() {
    try {
      const res = await fetch("/api/sales", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setMedicines(data.medicines);
      setInvoices(data.recentInvoices);
    } catch {
      // Giữ nguyên dữ liệu hiện tại nếu refresh lỗi tạm thời
    }
  }

  /**
   * Cập nhật tồn kho tức thì ở client chỉ cho các thuốc vừa bán
   * (tránh tải lại toàn bộ 1.500–3.000 thuốc sau mỗi đơn hàng).
   */
  function applySoldInvoiceLocally(createdInvoice: SaleInvoiceDTO) {
    const deductedByMedicine = new Map<string, Map<string, number>>();
    for (const item of createdInvoice.items) {
      let batchDeducts = deductedByMedicine.get(item.medicineId);
      if (!batchDeducts) {
        batchDeducts = new Map<string, number>();
        deductedByMedicine.set(item.medicineId, batchDeducts);
      }
      const key = item.batchId || item.batchNumber;
      batchDeducts.set(key, (batchDeducts.get(key) ?? 0) + item.quantity);
    }

    setMedicines((prev) =>
      prev.map((med) => {
        const batchDeducts = deductedByMedicine.get(med.id);
        if (!batchDeducts) return med;

        const nextValidBatches = med.validBatches
          .map((batch) => {
            const deducted =
              batchDeducts.get(batch.id) ??
              batchDeducts.get(batch.batchNumber) ??
              0;
            if (deducted <= 0) return batch;
            return {
              ...batch,
              remainingQty: Math.max(0, batch.remainingQty - deducted),
            };
          })
          .filter((batch) => batch.remainingQty > 0);

        const nextValidStock = nextValidBatches.reduce(
          (sum, b) => sum + b.remainingQty,
          0
        );

        return {
          ...med,
          validStock: nextValidStock,
          validBatches: nextValidBatches,
        };
      })
    );

    setInvoices((prev) =>
      [createdInvoice, ...prev.filter((inv) => inv.id !== createdInvoice.id)].slice(
        0,
        30
      )
    );
  }

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();

    if (cart.length === 0) {
      toast.error("Giỏ hàng đang trống. Vui lòng chọn ít nhất 1 loại thuốc.");
      return;
    }

    if (hasStockError) {
      toast.error(
        "Có mặt hàng vượt quá số lượng tồn kho khả dụng. Vui lòng điều chỉnh lại."
      );
      return;
    }

    const normalizedCart = cart.map((item) => {
      const draft = qtyDrafts[item.medicineId];
      if (draft === undefined) return item;
      const med = medicineMap.get(item.medicineId);
      const parsed = Number.parseInt(draft.trim(), 10);
      const safeQty =
        Number.isNaN(parsed) || parsed < 1
          ? 1
          : med
            ? Math.min(parsed, med.validStock)
            : parsed;
      return { ...item, quantity: safeQty };
    });

    if (Object.keys(qtyDrafts).length > 0) {
      setCart(normalizedCart);
      setQtyDrafts({});
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: customerName.trim() || "Khách lẻ",
          paymentMethod,
          note: note.trim() || null,
          items: normalizedCart,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error ?? "Không thể hoàn tất hóa đơn bán hàng.");
        await refreshPosData();
        return;
      }

      const createdInvoice = data.invoice as SaleInvoiceDTO;
      setCart([]);
      setQtyDrafts({});
      setCustomerName("");
      setNote("");
      setPaymentMethod("CASH");
      setCustomerPaid("");
      applySoldInvoiceLocally(createdInvoice);
      setViewingInvoice(createdInvoice);
      toast.success(
        `Đã lập hóa đơn ${createdInvoice.code} (${PAYMENT_METHOD_LABELS[createdInvoice.paymentMethod] ?? "Tiền mặt"}) và tự động trừ kho theo FEFO.`
      );
    } catch {
      toast.error("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }

  function openVoidDialog(inv: SaleInvoiceDTO) {
    setVoidTarget(inv);
    setVoidReason("");
    setVoidError(null);
  }

  async function handleConfirmVoid(e: React.FormEvent) {
    e.preventDefault();
    if (!voidTarget) return;

    const trimmed = voidReason.trim();
    if (trimmed.length < 3) {
      setVoidError("Vui lòng nhập lý do hủy hóa đơn (tối thiểu 3 ký tự).");
      return;
    }

    setVoiding(true);
    setVoidError(null);

    try {
      const res = await fetch(`/api/sales/${voidTarget.id}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voidReason: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error ?? "Không thể hủy hóa đơn này.";
        setVoidError(msg);
        toast.error(msg);
        return;
      }

      const voidedInv = data.invoice as SaleInvoiceDTO;
      setVoidTarget(null);
      setVoidReason("");
      if (viewingInvoice?.id === voidedInv.id) {
        setViewingInvoice(voidedInv);
      }
      await refreshPosData();
      toast.success(
        `Đã hủy hóa đơn ${voidedInv.code} và hoàn tồn kho về đúng từng lô đã xuất.`
      );
    } catch {
      setVoidError("Lỗi kết nối máy chủ. Vui lòng thử lại.");
      toast.error("Lỗi kết nối máy chủ.");
    } finally {
      setVoiding(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-6 print:hidden">
        {/* Khu vực POS 2 cột (tối ưu tablet md 6/6 và desktop lg 7/5) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* Cột trái: Danh sách thuốc chọn bán */}
          <Card className="md:col-span-6 lg:col-span-7">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">Chọn thuốc</CardTitle>
                <span className="hidden sm:inline-block text-[11px] text-muted-foreground">
                  Phím tắt: <kbd className="rounded border px-1 py-0.5 font-mono">F2</kbd> tìm •{" "}
                  <kbd className="rounded border px-1 py-0.5 font-mono">F9</kbd> thanh toán
                </span>
              </div>
              <div className="relative mt-2">
                <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  ref={searchInputRef}
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setDisplayLimit(POS_MEDICINE_PAGE_SIZE);
                  }}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Tìm mã, tên thuốc, hoạt chất (gõ không dấu, Enter để thêm)..."
                  className="pl-9"
                />
              </div>
            </CardHeader>

            <CardContent className="pt-0">
              <div className="divide-y divide-border max-h-[540px] overflow-y-auto pr-1">
                {visibleMedicines.length === 0 ? (
                  <div className="py-10 text-center text-sm text-muted-foreground">
                    Không tìm thấy thuốc phù hợp.
                  </div>
                ) : (
                  <>
                    {visibleMedicines.map((med) => {
                      const inCartQty = cartQtyMap.get(med.id) ?? 0;
                      const nearestBatch = med.validBatches[0];
                      const isOutOfStock = med.validStock <= 0;

                      return (
                        <div
                          key={med.id}
                          className="py-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono text-xs font-semibold text-primary">
                                {med.code}
                              </span>
                              <span className="font-medium text-sm truncate">
                                {med.name}
                              </span>
                              {inCartQty > 0 && (
                                <Badge variant="default">
                                  Trong giỏ: {inCartQty}
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground truncate mt-0.5">
                              {med.activeIngredient}
                            </p>
                            <div className="flex items-center gap-3 mt-1 text-xs flex-wrap">
                              <span className="font-semibold text-foreground">
                                {formatVND(med.sellPrice)} / {med.unit}
                              </span>
                              {isOutOfStock ? (
                                <Badge variant="destructive">Hết hàng</Badge>
                              ) : (
                                <span
                                  className={
                                    med.validStock < med.minStock
                                      ? "text-amber-700 font-medium"
                                      : "text-emerald-700"
                                  }
                                >
                                  Tồn khả dụng: {med.validStock} {med.unit}
                                </span>
                              )}
                              {nearestBatch && (
                                <span className="text-muted-foreground">
                                  Lô xuất tiếp: {nearestBatch.batchNumber} (HSD{" "}
                                  {formatDate(nearestBatch.expiryDate)})
                                </span>
                              )}
                            </div>
                          </div>

                          <Button
                            type="button"
                            size="sm"
                            variant={inCartQty > 0 ? "secondary" : "outline"}
                            disabled={isOutOfStock || inCartQty >= med.validStock}
                            onClick={() => addToCart(med)}
                            className="shrink-0"
                          >
                            <Plus className="h-4 w-4" />
                            Thêm
                          </Button>
                        </div>
                      );
                    })}
                    {filteredMedicines.length > displayLimit && (
                      <div className="py-3 text-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setDisplayLimit((n) => n + POS_MEDICINE_PAGE_SIZE)
                          }
                        >
                          Hiển thị thêm ({visibleMedicines.length}/
                          {filteredMedicines.length} thuốc)
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Cột phải: Giỏ hàng & Thanh toán FEFO */}
          <Card className="md:col-span-6 lg:col-span-5 md:sticky md:top-20">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-primary" />
                  Hóa đơn bán lẻ
                </CardTitle>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCart([]);
                      setQtyDrafts({});
                      setCustomerPaid("");
                    }}
                    className="text-xs text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    Xóa giỏ
                  </button>
                )}
              </div>
            </CardHeader>

            <CardContent>
              <form
                ref={checkoutFormRef}
                onSubmit={handleCheckout}
                className="space-y-4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="pos-customer">Khách hàng</Label>
                    <Input
                      id="pos-customer"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      onKeyDown={preventEnterSubmit}
                      placeholder="Khách lẻ"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="pos-note">Ghi chú</Label>
                    <Input
                      id="pos-note"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      onKeyDown={preventEnterSubmit}
                      placeholder="VD: Đơn bác sĩ kê..."
                    />
                  </div>
                </div>

                {/* Danh sách mặt hàng trong giỏ */}
                {cartDetails.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
                    Chưa có thuốc nào trong hóa đơn.
                    <br />
                    Chọn thuốc ở danh sách bên trái (hoặc nhấn F2) để thêm vào
                    giỏ.
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
                    {cartDetails.map((line) => (
                      <div
                        key={line.medicine.id}
                        className="rounded-lg border border-border bg-muted/20 p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-medium leading-tight">
                              {line.medicine.name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {formatVND(line.medicine.sellPrice)} /{" "}
                              {line.medicine.unit} • Tồn:{" "}
                              {line.medicine.validStock}
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-red-600 hover:bg-red-50 shrink-0"
                            onClick={() => removeFromCart(line.medicine.id)}
                            aria-label="Xóa khỏi giỏ"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              onClick={() =>
                                updateCartQty(
                                  line.medicine.id,
                                  line.quantity - 1
                                )
                              }
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </Button>
                            <Input
                              type="number"
                              min={1}
                              max={line.medicine.validStock}
                              step={1}
                              value={
                                qtyDrafts[line.medicine.id] ??
                                String(line.quantity)
                              }
                              onChange={(e) =>
                                handleQtyInputChange(
                                  line.medicine.id,
                                  e.target.value
                                )
                              }
                              onBlur={() =>
                                handleQtyInputBlur(line.medicine.id)
                              }
                              onWheel={(e) => e.currentTarget.blur()}
                              className="h-7 w-16 text-center px-1 text-xs"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              disabled={
                                line.quantity >= line.medicine.validStock
                              }
                              onClick={() =>
                                updateCartQty(
                                  line.medicine.id,
                                  line.quantity + 1
                                )
                              }
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </Button>
                          </div>

                          <span className="text-sm font-semibold">
                            {formatVND(line.subtotal)}
                          </span>
                        </div>

                        {/* Xem trước phân bổ lô FEFO */}
                        {line.stockError ? (
                          <p className="text-xs text-red-600 font-medium">
                            {line.stockError}
                          </p>
                        ) : (
                          <div className="rounded bg-secondary/60 px-2 py-1 text-[11px] text-secondary-foreground">
                            <span className="font-semibold">FEFO: </span>
                            {line.fefoAllocations
                              .map(
                                (a) =>
                                  `${a.batchNumber} (${a.quantity} ${line.medicine.unit} - HSD ${formatDate(a.expiryDate)})`
                              )
                              .join(" → ")}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Tổng tiền, Phương thức thanh toán, Khách đưa / Tiền thừa & Nút thanh toán */}
                <div className="border-t border-border pt-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-muted-foreground">
                      Tổng thanh toán
                    </span>
                    <span className="text-xl font-bold text-primary">
                      {formatVND(totalAmount)}
                    </span>
                  </div>

                  {/* Chọn nhanh phương thức thanh toán */}
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">
                      Phương thức thanh toán
                    </Label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPaymentMethod("CASH")}
                        className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                          paymentMethod === "CASH"
                            ? "border-primary bg-primary text-primary-foreground shadow-xs"
                            : "border-border bg-card text-muted-foreground hover:bg-muted"
                        }`}
                      >
                        <Banknote className="h-4 w-4" />
                        Tiền mặt
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentMethod("TRANSFER");
                          setCustomerPaid("");
                        }}
                        className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                          paymentMethod === "TRANSFER"
                            ? "border-primary bg-primary text-primary-foreground shadow-xs"
                            : "border-border bg-card text-muted-foreground hover:bg-muted"
                        }`}
                      >
                        <Landmark className="h-4 w-4" />
                        Chuyển khoản
                      </button>
                    </div>
                  </div>

                  {cart.length > 0 && paymentMethod === "CASH" && (
                    <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label
                          htmlFor="pos-customer-paid"
                          className="text-xs flex items-center gap-1.5 shrink-0"
                        >
                          <Banknote className="h-3.5 w-3.5 text-emerald-700" />
                          Khách đưa (tùy chọn)
                        </Label>
                        <CurrencyInput
                          id="pos-customer-paid"
                          value={customerPaid}
                          onValueChange={setCustomerPaid}
                          onKeyDown={preventEnterSubmit}
                          placeholder="0"
                          className="h-8 w-36 text-xs font-medium"
                        />
                      </div>

                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() => setCustomerPaid(String(totalAmount))}
                          className="rounded border border-border bg-card px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-muted cursor-pointer"
                        >
                          Đủ
                        </button>
                        {QUICK_CASH_AMOUNTS.map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setCustomerPaid(String(amt))}
                            className="rounded border border-border bg-card px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-muted cursor-pointer"
                          >
                            {amt / 1000}k
                          </button>
                        ))}
                        {hasPaidInput && (
                          <button
                            type="button"
                            onClick={() => setCustomerPaid("")}
                            className="rounded px-1.5 py-0.5 text-[11px] text-muted-foreground underline hover:text-foreground cursor-pointer"
                          >
                            Xóa
                          </button>
                        )}
                      </div>

                      {hasPaidInput && (
                        <div className="flex items-center justify-between border-t border-border/70 pt-2 text-xs">
                          <span className="text-muted-foreground">
                            {changeAmount >= 0
                              ? "Tiền thừa trả khách:"
                              : "Khách còn thiếu:"}
                          </span>
                          <span
                            className={`font-bold text-sm ${
                              changeAmount >= 0
                                ? "text-emerald-700"
                                : "text-red-600"
                            }`}
                          >
                            {formatVND(Math.abs(changeAmount))}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {paymentMethod === "TRANSFER" && totalAmount > 0 && (
                    <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-primary flex items-center gap-1.5">
                          <QrCode className="h-4 w-4" />
                          Mã VietQR chuyển khoản nhanh
                        </span>
                        {vietQrConfigured && pharmacySetting.bankId && (
                          <Badge variant="secondary" className="text-[10px]">
                            {pharmacySetting.bankId}
                          </Badge>
                        )}
                      </div>

                      {checkoutVietQrUrl ? (
                        <div className="flex flex-col sm:flex-row items-center gap-3">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={checkoutVietQrUrl}
                            alt="Mã VietQR thanh toán chuyển khoản"
                            className="w-40 h-auto rounded-md border border-border bg-white p-1 shrink-0 shadow-xs"
                          />
                          <div className="text-xs space-y-1 text-center sm:text-left min-w-0">
                            <p className="font-semibold text-foreground">
                              {pharmacySetting.bankId} —{" "}
                              <span className="font-mono">
                                {pharmacySetting.bankAccountNumber}
                              </span>
                            </p>
                            {pharmacySetting.bankAccountName && (
                              <p className="text-muted-foreground uppercase">
                                {pharmacySetting.bankAccountName}
                              </p>
                            )}
                            <p className="text-primary font-bold text-sm">
                              {formatVND(totalAmount)}
                            </p>
                            <p className="text-[11px] text-muted-foreground break-words">
                              Nội dung: <span>{checkoutQrAddInfo}</span>
                            </p>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          Chưa cấu hình tài khoản ngân hàng VietQR.{" "}
                          {isAdmin ? (
                            <Link
                              href="/settings"
                              className="text-primary underline font-medium"
                            >
                              Cấu hình ngay tại Cài đặt
                            </Link>
                          ) : (
                            "Liên hệ quản trị viên để bật QR chuyển khoản tự động."
                          )}
                        </p>
                      )}
                    </div>
                  )}

                  <Button
                    type="submit"
                    className="w-full"
                    size="lg"
                    disabled={submitting || cart.length === 0 || hasStockError}
                  >
                    <Receipt className="h-4 w-4" />
                    {submitting ? "Đang xử lý..." : "Thanh toán (F9)"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Bảng Hóa đơn bán lẻ gần đây */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Hóa đơn gần đây</CardTitle>
              <Badge variant="secondary">{invoices.length} hóa đơn</Badge>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mã hóa đơn</TableHead>
                  <TableHead>Thời gian</TableHead>
                  <TableHead>Khách hàng</TableHead>
                  <TableHead>Thanh toán</TableHead>
                  <TableHead className="text-right">Số dòng lô</TableHead>
                  <TableHead className="text-right">Tổng tiền</TableHead>
                  <TableHead className="text-right">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={7}
                      className="h-24 text-center text-muted-foreground"
                    >
                      Chưa có hóa đơn bán lẻ nào.
                    </TableCell>
                  </TableRow>
                ) : (
                  invoices.map((inv) => {
                    const isVoided = inv.status === "VOIDED";
                    return (
                      <TableRow
                        key={inv.id}
                        className={isVoided ? "bg-red-50/40" : undefined}
                      >
                        <TableCell className="whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`font-mono text-xs font-semibold ${
                                isVoided
                                  ? "line-through text-muted-foreground"
                                  : "text-primary"
                              }`}
                            >
                              {inv.code}
                            </span>
                            {isVoided && (
                              <Badge
                                variant="destructive"
                                className="text-[10px] px-1.5 py-0"
                              >
                                Đã hủy
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs whitespace-nowrap">
                          {formatDateTime(inv.saleDate)}
                        </TableCell>
                        <TableCell>
                          <div className="text-sm font-medium">
                            {inv.customerName}
                          </div>
                          {inv.note && (
                            <div className="text-xs text-muted-foreground truncate max-w-xs">
                              {inv.note}
                            </div>
                          )}
                          {isVoided && inv.voidReason && (
                            <div className="text-xs text-red-600 truncate max-w-xs">
                              Lý do hủy: {inv.voidReason}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge
                            variant={
                              inv.paymentMethod === "TRANSFER"
                                ? "secondary"
                                : "outline"
                            }
                            className="text-[11px]"
                          >
                            {PAYMENT_METHOD_LABELS[inv.paymentMethod]}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right text-xs">
                          {inv.items.length} dòng
                        </TableCell>
                        <TableCell
                          className={`text-right font-semibold text-sm whitespace-nowrap ${
                            isVoided ? "line-through text-muted-foreground" : ""
                          }`}
                        >
                          {formatVND(inv.totalAmount)}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setViewingInvoice(inv)}
                          >
                            <Eye className="h-4 w-4" />
                            Chi tiết
                          </Button>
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

      {/* Khu vực in hóa đơn chuyên biệt (khổ K80 / A5), chỉ hiển thị khi in */}
      {viewingInvoice && (
        <section className="hidden print:block print-receipt">
          <div className="text-center pb-2 mb-2 border-b border-dashed border-black">
            <h1 className="text-sm font-bold uppercase tracking-wide">
              {pharmacySetting.name}
            </h1>
            {pharmacySetting.address && (
              <p className="text-[10px] mt-0.5">{pharmacySetting.address}</p>
            )}
            {(pharmacySetting.phone || pharmacySetting.gppCode) && (
              <p className="text-[10px]">
                {[
                  pharmacySetting.phone ? `ĐT: ${pharmacySetting.phone}` : "",
                  pharmacySetting.gppCode
                    ? `GPP: ${pharmacySetting.gppCode}`
                    : "",
                ]
                  .filter(Boolean)
                  .join(" • ")}
              </p>
            )}
            <p className="text-xs font-semibold uppercase mt-1">
              Hóa đơn bán lẻ
              {viewingInvoice.status === "VOIDED" ? " (ĐÃ HỦY)" : ""}
            </p>
          </div>

          <div className="space-y-0.5 pb-2 mb-2 border-b border-dashed border-black text-[11px]">
            <div className="flex justify-between gap-2">
              <span>Mã hóa đơn:</span>
              <span className="font-mono font-semibold">
                {viewingInvoice.code}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Thời gian:</span>
              <span>{formatDateTime(viewingInvoice.saleDate)}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Khách hàng:</span>
              <span className="font-medium">{viewingInvoice.customerName}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Thanh toán:</span>
              <span>
                {PAYMENT_METHOD_LABELS[viewingInvoice.paymentMethod]}
              </span>
            </div>
            {viewingInvoice.createdByName && (
              <div className="flex justify-between gap-2">
                <span>Người lập:</span>
                <span>{viewingInvoice.createdByName}</span>
              </div>
            )}
            {viewingInvoice.note && (
              <div className="flex justify-between gap-2">
                <span>Ghi chú:</span>
                <span className="text-right">{viewingInvoice.note}</span>
              </div>
            )}
            {viewingInvoice.status === "VOIDED" && viewingInvoice.voidReason && (
              <div className="flex justify-between gap-2 font-semibold">
                <span>Lý do hủy:</span>
                <span className="text-right">{viewingInvoice.voidReason}</span>
              </div>
            )}
          </div>

          <table className="w-full text-[11px] mb-2">
            <thead>
              <tr className="border-b border-black">
                <th className="py-1 text-left font-semibold">Thuốc / Lô</th>
                <th className="py-1 text-right font-semibold whitespace-nowrap">
                  SL
                </th>
                <th className="py-1 text-right font-semibold whitespace-nowrap">
                  Đ.Giá
                </th>
                <th className="py-1 text-right font-semibold whitespace-nowrap">
                  T.Tiền
                </th>
              </tr>
            </thead>
            <tbody>
              {viewingInvoice.items.map((item) => (
                <tr
                  key={item.id}
                  className="border-b border-dashed border-black/40"
                >
                  <td className="py-1 pr-2 align-top">
                    <div className="font-medium">{item.medicineName}</div>
                    <div className="text-[10px]">
                      Lô: {item.batchNumber} • HSD: {formatDate(item.expiryDate)}
                    </div>
                  </td>
                  <td className="py-1 px-1 text-right align-top whitespace-nowrap">
                    {item.quantity} {item.medicineUnit}
                  </td>
                  <td className="py-1 px-1 text-right align-top whitespace-nowrap">
                    {item.unitPrice.toLocaleString("vi-VN")}
                  </td>
                  <td className="py-1 pl-1 text-right align-top font-medium whitespace-nowrap">
                    {item.subtotal.toLocaleString("vi-VN")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex justify-between items-center pt-2 border-t border-black text-xs font-bold">
            <span>TỔNG THANH TOÁN:</span>
            <span>{formatVND(viewingInvoice.totalAmount)}</span>
          </div>

          {viewingInvoiceQrUrl && (
            <div className="text-center mt-3 pt-2 border-t border-dashed border-black">
              <p className="text-[10px] font-semibold uppercase mb-1">
                Quét mã VietQR để chuyển khoản
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={viewingInvoiceQrUrl}
                alt="Mã VietQR hóa đơn"
                className="w-36 h-auto mx-auto"
              />
            </div>
          )}

          <div className="text-center mt-4 pt-2 border-t border-dashed border-black text-[10px] space-y-0.5">
            {pharmacySetting.footerNote
              .split("\n")
              .filter((line) => line.trim().length > 0)
              .map((line, index) => (
                <p key={index}>{line}</p>
              ))}
          </div>
        </section>
      )}

      {/* Dialog Chi tiết hóa đơn & In nhanh */}
      <Dialog
        open={Boolean(viewingInvoice)}
        onOpenChange={(open) => !open && setViewingInvoice(null)}
        size="lg"
      >
        <DialogHeader onClose={() => setViewingInvoice(null)}>
          <div className="flex items-center gap-2 flex-wrap">
            <DialogTitle>
              Hóa đơn bán lẻ — {viewingInvoice?.code}
            </DialogTitle>
            {viewingInvoice && (
              <Badge
                variant={
                  viewingInvoice.paymentMethod === "TRANSFER"
                    ? "secondary"
                    : "outline"
                }
              >
                {PAYMENT_METHOD_LABELS[viewingInvoice.paymentMethod]}
              </Badge>
            )}
            {viewingInvoice?.status === "VOIDED" && (
              <Badge variant="destructive">Đã hủy</Badge>
            )}
          </div>
          <DialogDescription>
            Khách hàng: {viewingInvoice?.customerName} • Thời gian:{" "}
            {viewingInvoice ? formatDateTime(viewingInvoice.saleDate) : ""}
            {viewingInvoice?.createdByName
              ? ` • Người lập: ${viewingInvoice.createdByName}`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {viewingInvoice?.status === "VOIDED" && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700 space-y-1">
              <p className="font-semibold">
                Hóa đơn đã được hủy và hoàn tồn kho về đúng các lô đã xuất.
              </p>
              {viewingInvoice.voidReason && (
                <p>Lý do: {viewingInvoice.voidReason}</p>
              )}
              <p className="text-[11px] text-red-600/90">
                {viewingInvoice.voidedByName
                  ? `Người hủy: ${viewingInvoice.voidedByName}`
                  : ""}
                {viewingInvoice.voidedByName && viewingInvoice.voidedAt
                  ? " • "
                  : ""}
                {viewingInvoice.voidedAt
                  ? `Thời điểm hủy: ${formatDateTime(viewingInvoice.voidedAt)}`
                  : ""}
              </p>
            </div>
          )}

          {viewingInvoice?.note && (
            <div className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
              Ghi chú: {viewingInvoice.note}
            </div>
          )}

          <div className="rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Thuốc</TableHead>
                  <TableHead>Lô xuất (FEFO)</TableHead>
                  <TableHead className="text-right">SL</TableHead>
                  <TableHead className="text-right">Thành tiền</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {viewingInvoice?.items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <div className="text-xs font-medium">
                        {item.medicineName}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {formatVND(item.unitPrice)} / {item.medicineUnit}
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
            <span className="font-medium">Tổng tiền thanh toán:</span>
            <span
              className={`text-base font-bold ${
                viewingInvoice?.status === "VOIDED"
                  ? "line-through text-muted-foreground"
                  : "text-primary"
              }`}
            >
              {viewingInvoice ? formatVND(viewingInvoice.totalAmount) : ""}
            </span>
          </div>

          {viewingInvoiceQrUrl && viewingInvoice && (
            <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 flex flex-col sm:flex-row items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={viewingInvoiceQrUrl}
                alt={`Mã VietQR hóa đơn ${viewingInvoice.code}`}
                className="w-44 h-auto rounded-md border border-border bg-white p-1 shrink-0 shadow-xs"
              />
              <div className="text-xs space-y-1 text-center sm:text-left">
                <p className="font-semibold text-primary flex items-center justify-center sm:justify-start gap-1.5">
                  <QrCode className="h-4 w-4" />
                  Quét mã VietQR thanh toán hóa đơn
                </p>
                <p className="font-semibold text-foreground">
                  {pharmacySetting.bankId} —{" "}
                  <span className="font-mono">
                    {pharmacySetting.bankAccountNumber}
                  </span>
                </p>
                {pharmacySetting.bankAccountName && (
                  <p className="text-muted-foreground uppercase">
                    {pharmacySetting.bankAccountName}
                  </p>
                )}
                <p className="text-sm font-bold text-primary">
                  {formatVND(viewingInvoice.totalAmount)}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Nội dung CK:{" "}
                  <strong className="font-mono text-foreground">
                    Thanh toan {viewingInvoice.code}
                  </strong>
                </p>
              </div>
            </div>
          )}
        </DialogBody>
        <DialogFooter className="flex-wrap justify-between gap-2">
          <div>
            {isAdmin && viewingInvoice?.status === "COMPLETED" && (
              <Button
                type="button"
                variant="outline"
                className="border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700"
                onClick={() => openVoidDialog(viewingInvoice)}
              >
                <Ban className="h-4 w-4" />
                Hủy hóa đơn
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => window.print()}
            >
              <Printer className="h-4 w-4" />
              In hóa đơn
            </Button>
            <Button onClick={() => setViewingInvoice(null)}>Đóng</Button>
          </div>
        </DialogFooter>
      </Dialog>

      {/* Dialog Xác nhận Hủy hóa đơn (chỉ ADMIN) */}
      <Dialog
        open={Boolean(voidTarget)}
        onOpenChange={(open) => !open && !voiding && setVoidTarget(null)}
        size="sm"
      >
        <DialogHeader onClose={() => !voiding && setVoidTarget(null)}>
          <DialogTitle>Xác nhận hủy hóa đơn</DialogTitle>
          <DialogDescription>
            Hủy hóa đơn <strong className="font-mono">{voidTarget?.code}</strong>{" "}
            sẽ hoàn trả toàn bộ số lượng thuốc về đúng từng lô đã xuất và loại
            trừ khỏi doanh thu.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleConfirmVoid}>
          <DialogBody className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="void-reason">Lý do hủy hóa đơn *</Label>
              <Input
                id="void-reason"
                value={voidReason}
                onChange={(e) => {
                  setVoidReason(e.target.value);
                  if (voidError) setVoidError(null);
                }}
                placeholder="VD: Khách đổi/trả hàng, lập nhầm số lượng..."
                maxLength={300}
                autoFocus
                required
              />
            </div>

            {voidError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {voidError}
              </div>
            )}
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={voiding}
              onClick={() => setVoidTarget(null)}
            >
              Đóng
            </Button>
            <Button type="submit" variant="destructive" disabled={voiding}>
              <Ban className="h-4 w-4" />
              {voiding ? "Đang hủy..." : "Xác nhận hủy"}
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </div>
  );
}

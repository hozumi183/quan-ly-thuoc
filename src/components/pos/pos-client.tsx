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
  ScanBarcode,
  X,
  Tag,
  Package,
  AlertTriangle,
} from "lucide-react";
import { allocateFefoBatches } from "@/lib/fefo";
import { getTodayDateOnlyUtc } from "@/lib/date-vn";
import {
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
  type PosMedicineDTO,
  type SaleInvoiceDTO,
} from "@/lib/validations/sale";
import type { DoseComboDTO } from "@/lib/validations/combo";
import type { CustomerInvoiceHistoryDTO } from "@/lib/validations/customer";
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
import {
  CustomerSelector,
  type SelectedCustomerState,
} from "@/components/pos/customer-selector";
import { ComboPickerDialog } from "@/components/pos/combo-picker-dialog";

interface PosClientProps {
  initialMedicines: PosMedicineDTO[];
  initialInvoices: SaleInvoiceDTO[];
  initialCombos: DoseComboDTO[];
  pharmacySetting: PharmacySettingDTO;
  isAdmin: boolean;
}

interface CartItem {
  medicineId: string;
  /** Số lượng theo đơn vị đang chọn (inputQuantity) */
  quantity: number;
  /** Tên đơn vị bán đang chọn (mặc định = đơn vị cơ bản med.unit) */
  unitName?: string;
  /** Hệ số quy đổi về đơn vị cơ bản (mặc định = 1) */
  conversionRate?: number;
  /** Đơn giá nhập trực tiếp tại quầy khi thuốc chưa có giá bán trong DB (sellPrice <= 0) */
  customUnitPrice?: string;
  /** Tự động lưu giá nhập tay làm giá bán mặc định cho thuốc trong DB */
  savePriceToMedicine?: boolean;
}

function resolveCartUnit(
  med: PosMedicineDTO,
  item: Pick<CartItem, "unitName" | "conversionRate">
): {
  unitName: string;
  conversionRate: number;
  unitSellPrice: number;
} {
  if (
    item.unitName &&
    item.unitName.trim().toLowerCase() !== med.unit.toLowerCase()
  ) {
    const matched = (med.units ?? []).find(
      (u) => u.name.toLowerCase() === item.unitName!.trim().toLowerCase()
    );
    if (matched) {
      return {
        unitName: matched.name,
        conversionRate: matched.conversionRate,
        unitSellPrice: matched.sellPrice,
      };
    }
  }
  return {
    unitName: med.unit,
    conversionRate: 1,
    unitSellPrice: med.sellPrice,
  };
}

interface HeldOrderTab {
  id: string;
  label: string;
  cart: CartItem[];
  customerId: string | null;
  customerName: string;
  customerPhone: string | null;
  customerNote: string | null;
  discountAmount: string;
  paymentMethod: PaymentMethod;
  customerPaid: string;
  note: string;
}

const QUICK_CASH_AMOUNTS = [50_000, 100_000, 200_000, 500_000] as const;
const POS_MEDICINE_PAGE_SIZE = 80;
const MAX_HELD_ORDERS = 5;
const HELD_ORDERS_STORAGE_KEY = "pharmastock_pos_held_orders_v1";

function createOrderTab(id: string, label: string): HeldOrderTab {
  return {
    id,
    label,
    cart: [],
    customerId: null,
    customerName: "",
    customerPhone: null,
    customerNote: null,
    discountAmount: "0",
    paymentMethod: "CASH",
    customerPaid: "",
    note: "",
  };
}

function getNextTabLabel(existingTabs: HeldOrderTab[]): string {
  const usedLabels = new Set(existingTabs.map((t) => t.label));
  for (let i = 1; i <= MAX_HELD_ORDERS; i++) {
    const candidate = `Đơn ${i}`;
    if (!usedLabels.has(candidate)) return candidate;
  }
  return `Đơn ${existingTabs.length + 1}`;
}

export function PosClient({
  initialMedicines,
  initialInvoices,
  initialCombos,
  pharmacySetting,
  isAdmin,
}: PosClientProps) {
  const [medicines, setMedicines] = useState<PosMedicineDTO[]>(initialMedicines);
  const [invoices, setInvoices] = useState<SaleInvoiceDTO[]>(initialInvoices);
  const [combos, setCombos] = useState<DoseComboDTO[]>(initialCombos);
  const [comboDialogOpen, setComboDialogOpen] = useState(false);

  const [search, setSearch] = useState("");
  const [displayLimit, setDisplayLimit] = useState(POS_MEDICINE_PAGE_SIZE);

  // Treo đơn: nhiều giỏ hàng song song (tối đa 5 tab), lưu tạm trong localStorage
  const [orderTabs, setOrderTabs] = useState<HeldOrderTab[]>(() => [
    createOrderTab("order-1", "Đơn 1"),
  ]);
  const [activeTabId, setActiveTabId] = useState<string>("order-1");
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});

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
  const hydratedTabsRef = useRef(false);

  const medicineMap = useMemo(
    () => new Map(medicines.map((m) => [m.id, m])),
    [medicines]
  );

  // Khôi phục đơn treo từ localStorage sau khi mount (tránh lệch hydration SSR)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(HELD_ORDERS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            tabs?: HeldOrderTab[];
            activeTabId?: string;
          };
          if (Array.isArray(parsed?.tabs) && parsed.tabs.length > 0) {
            const validIds = new Set(initialMedicines.map((m) => m.id));
            const sanitizedTabs: HeldOrderTab[] = parsed.tabs
              .slice(0, MAX_HELD_ORDERS)
              .map((t, idx) => ({
                id:
                  typeof t.id === "string" && t.id
                    ? t.id
                    : `order-${idx + 1}`,
                label:
                  typeof t.label === "string" && t.label
                    ? t.label
                    : `Đơn ${idx + 1}`,
                cart: Array.isArray(t.cart)
                  ? t.cart
                      .filter(
                        (c) =>
                          c &&
                          typeof c.medicineId === "string" &&
                          validIds.has(c.medicineId) &&
                          Number.isInteger(c.quantity) &&
                          c.quantity > 0
                      )
                      .map((c) => ({
                        medicineId: c.medicineId,
                        quantity: c.quantity,
                        ...(typeof c.unitName === "string" && c.unitName
                          ? { unitName: c.unitName }
                          : {}),
                        ...(Number.isInteger(c.conversionRate) &&
                        (c.conversionRate ?? 0) >= 1
                          ? { conversionRate: c.conversionRate }
                          : {}),
                        ...(typeof c.customUnitPrice === "string"
                          ? { customUnitPrice: c.customUnitPrice }
                          : {}),
                        ...(typeof c.savePriceToMedicine === "boolean"
                          ? { savePriceToMedicine: c.savePriceToMedicine }
                          : {}),
                      }))
                  : [],
                customerId:
                  typeof t.customerId === "string" && t.customerId
                    ? t.customerId
                    : null,
                customerName:
                  typeof t.customerName === "string" ? t.customerName : "",
                customerPhone:
                  typeof t.customerPhone === "string" ? t.customerPhone : null,
                customerNote:
                  typeof t.customerNote === "string" ? t.customerNote : null,
                discountAmount:
                  typeof t.discountAmount === "string"
                    ? t.discountAmount
                    : "0",
                paymentMethod:
                  t.paymentMethod === "TRANSFER" ? "TRANSFER" : "CASH",
                customerPaid:
                  typeof t.customerPaid === "string" ? t.customerPaid : "",
                note: typeof t.note === "string" ? t.note : "",
              }));

            if (sanitizedTabs.length > 0) {
              setOrderTabs(sanitizedTabs);
              const nextActive = sanitizedTabs.some(
                (t) => t.id === parsed.activeTabId
              )
                ? (parsed.activeTabId as string)
                : sanitizedTabs[0].id;
              setActiveTabId(nextActive);
            }
          }
        }
      } catch {
        // Bỏ qua nếu localStorage bị tắt hoặc dữ liệu cũ hỏng
      } finally {
        hydratedTabsRef.current = true;
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, [initialMedicines]);

  // Đồng bộ đơn treo vào localStorage mỗi khi thay đổi
  useEffect(() => {
    if (!hydratedTabsRef.current) return;
    try {
      window.localStorage.setItem(
        HELD_ORDERS_STORAGE_KEY,
        JSON.stringify({ tabs: orderTabs, activeTabId })
      );
    } catch {
      // Bỏ qua lỗi quota localStorage
    }
  }, [orderTabs, activeTabId]);

  const activeTab = useMemo(
    () => orderTabs.find((t) => t.id === activeTabId) ?? orderTabs[0],
    [orderTabs, activeTabId]
  );

  const cart = activeTab.cart;
  const customerId = activeTab.customerId;
  const customerName = activeTab.customerName;
  const customerPhone = activeTab.customerPhone;
  const customerNote = activeTab.customerNote;
  const discountAmountStr = activeTab.discountAmount;
  const paymentMethod = activeTab.paymentMethod;
  const customerPaid = activeTab.customerPaid;
  const note = activeTab.note;

  function patchActiveTab(
    updater:
      | Partial<HeldOrderTab>
      | ((current: HeldOrderTab) => Partial<HeldOrderTab>)
  ) {
    setOrderTabs((prev) =>
      prev.map((tab) => {
        if (tab.id !== activeTab.id) return tab;
        const patch = typeof updater === "function" ? updater(tab) : updater;
        return { ...tab, ...patch };
      })
    );
  }

  function handleAddHeldTab() {
    if (orderTabs.length >= MAX_HELD_ORDERS) {
      toast.error(`Chỉ hỗ trợ treo tối đa ${MAX_HELD_ORDERS} đơn hàng song song.`);
      return;
    }
    const newId = `order-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newLabel = getNextTabLabel(orderTabs);
    const newTab = createOrderTab(newId, newLabel);
    setOrderTabs((prev) => [...prev, newTab]);
    setActiveTabId(newId);
    setQtyDrafts({});
  }

  function handleSwitchTab(tabId: string) {
    if (tabId === activeTab.id) return;
    setActiveTabId(tabId);
    setQtyDrafts({});
  }

  function handleCloseTab(tabId: string) {
    setQtyDrafts({});
    if (orderTabs.length <= 1) {
      setOrderTabs([createOrderTab("order-1", "Đơn 1")]);
      setActiveTabId("order-1");
      return;
    }
    const idx = orderTabs.findIndex((t) => t.id === tabId);
    const remaining = orderTabs.filter((t) => t.id !== tabId);
    setOrderTabs(remaining);
    if (activeTabId === tabId) {
      const fallback = remaining[Math.max(0, idx - 1)] ?? remaining[0];
      setActiveTabId(fallback.id);
    }
  }

  const barcodeMap = useMemo(() => {
    const map = new Map<
      string,
      { med: PosMedicineDTO; unitName: string; conversionRate: number }
    >();
    for (const m of medicines) {
      if (m.barcode) {
        map.set(m.barcode.trim().toLowerCase(), {
          med: m,
          unitName: m.unit,
          conversionRate: 1,
        });
      }
      for (const u of m.units ?? []) {
        if (u.barcode) {
          map.set(u.barcode.trim().toLowerCase(), {
            med: m,
            unitName: u.name,
            conversionRate: u.conversionRate,
          });
        }
      }
    }
    return map;
  }, [medicines]);

  const codeMap = useMemo(() => {
    const map = new Map<string, PosMedicineDTO>();
    for (const m of medicines) {
      map.set(m.code.trim().toLowerCase(), m);
    }
    return map;
  }, [medicines]);

  const cartBaseQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of cart) {
      const med = medicineMap.get(c.medicineId);
      if (!med) continue;
      const { conversionRate } = resolveCartUnit(med, c);
      map.set(c.medicineId, (map.get(c.medicineId) ?? 0) + c.quantity * conversionRate);
    }
    return map;
  }, [cart, medicineMap]);

  const indexedMedicines = useMemo(
    () =>
      medicines.map((m) => ({
        med: m,
        searchBlob: normalizeVietnamese(
          `${m.code} ${m.barcode ?? ""} ${(m.units ?? []).map((u) => u.barcode ?? "").join(" ")} ${m.name} ${m.activeIngredient}`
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

        const { unitName, conversionRate, unitSellPrice: dbUnitSellPrice } =
          resolveCartUnit(med, item);
        const isMissingDbPrice = dbUnitSellPrice <= 0;
        const parsedCustomPrice = item.customUnitPrice
          ? Number.parseInt(item.customUnitPrice, 10)
          : 0;
        const effectiveUnitSellPrice = isMissingDbPrice
          ? Number.isFinite(parsedCustomPrice) && parsedCustomPrice > 0
            ? parsedCustomPrice
            : 0
          : dbUnitSellPrice;
        const savePriceToMedicine = item.savePriceToMedicine ?? true;
        const priceError =
          effectiveUnitSellPrice <= 0
            ? "Thuốc chưa có giá bán — vui lòng nhập đơn giá > 0"
            : null;
        const baseQty = item.quantity * conversionRate;
        const maxInputQty = Math.floor(med.validStock / conversionRate);

        let fefoAllocations: {
          batchNumber: string;
          expiryDate: Date;
          quantity: number;
        }[] = [];
        let stockError: string | null = null;

        try {
          const result = allocateFefoBatches(
            med.validBatches,
            baseQty,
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
          unitName,
          conversionRate,
          dbUnitSellPrice,
          isMissingDbPrice,
          customUnitPrice: item.customUnitPrice ?? "",
          savePriceToMedicine,
          unitSellPrice: effectiveUnitSellPrice,
          priceError,
          baseQty,
          maxInputQty,
          subtotal: item.quantity * effectiveUnitSellPrice,
          fefoAllocations,
          stockError,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [cart, medicineMap]);

  const subtotalAmount = useMemo(
    () => cartDetails.reduce((sum, line) => sum + line.subtotal, 0),
    [cartDetails]
  );

  const rawDiscountAmount = useMemo(() => {
    const parsed = Number.parseInt(discountAmountStr || "0", 10);
    if (Number.isNaN(parsed) || parsed < 0) return 0;
    return parsed;
  }, [discountAmountStr]);

  const discountError =
    rawDiscountAmount > subtotalAmount && subtotalAmount > 0
      ? `Giảm giá không được vượt quá tạm tính (${formatVND(subtotalAmount)})`
      : null;

  const effectiveDiscount =
    subtotalAmount > 0
      ? Math.min(rawDiscountAmount, subtotalAmount)
      : 0;
  const totalAmount = Math.max(0, subtotalAmount - effectiveDiscount);

  const roundDownThousandDiscount = useMemo(() => {
    if (subtotalAmount <= 0) return 0;
    const mod1000 = subtotalAmount % 1000;
    if (mod1000 > 0) return mod1000;
    const mod5000 = subtotalAmount % 5000;
    if (subtotalAmount >= 5000 && mod5000 > 0) return mod5000;
    return 0;
  }, [subtotalAmount]);

  const roundDown5kDiscount = useMemo(() => {
    if (subtotalAmount < 5000) return 0;
    const mod1000 = subtotalAmount % 1000;
    const mod5000 = subtotalAmount % 5000;
    if (mod1000 > 0 && mod5000 > mod1000) return mod5000;
    return 0;
  }, [subtotalAmount]);

  const hasStockError = cartDetails.some((line) => Boolean(line.stockError));
  const hasMissingPriceError = cartDetails.some(
    (line) => line.unitSellPrice <= 0
  );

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

  // Phím tắt tại quầy: F2 (tìm/quét thuốc), F9 (thanh toán), Esc (đóng dialog / bỏ focus)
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
          !comboDialogOpen &&
          !submitting &&
          cart.length > 0 &&
          !hasStockError &&
          !hasMissingPriceError &&
          !discountError
        ) {
          checkoutFormRef.current?.requestSubmit();
        }
        return;
      }

      if (e.key === "Escape") {
        if (comboDialogOpen) {
          setComboDialogOpen(false);
          return;
        }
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
  }, [
    viewingInvoice,
    voidTarget,
    comboDialogOpen,
    submitting,
    cart.length,
    hasStockError,
    hasMissingPriceError,
    discountError,
    search,
  ]);

  function clearQtyDraft(medicineId: string) {
    setQtyDrafts((prev) => {
      if (!(medicineId in prev)) return prev;
      const next = { ...prev };
      delete next[medicineId];
      return next;
    });
  }

  function addToCart(
    med: PosMedicineDTO,
    preferredUnit?: { unitName: string; conversionRate: number }
  ) {
    if (med.validStock <= 0) {
      toast.error(`Thuốc "${med.name}" hiện đã hết tồn kho khả dụng.`);
      return;
    }

    const targetUnitName = preferredUnit?.unitName ?? med.unit;
    const targetRate = preferredUnit?.conversionRate ?? 1;
    const targetUnitInfo = resolveCartUnit(med, {
      unitName: targetUnitName,
      conversionRate: targetRate,
    });
    if (targetUnitInfo.unitSellPrice <= 0) {
      toast.warning(
        `Thuốc "${med.name}" chưa có giá bán — vui lòng nhập trực tiếp giá bán trong giỏ hàng.`
      );
    }

    clearQtyDraft(med.id);
    patchActiveTab((tab) => {
      const existing = tab.cart.find((c) => c.medicineId === med.id);
      if (existing) {
        const currentUnit = resolveCartUnit(med, existing);
        const currentBaseQty = existing.quantity * currentUnit.conversionRate;
        const nextBaseQty = currentBaseQty + targetRate;

        if (nextBaseQty > med.validStock) {
          toast.error(
            `Không thể thêm tiếp: "${med.name}" chỉ còn ${med.validStock} ${med.unit} khả dụng.`
          );
          return {};
        }

        // Nếu cùng đơn vị đang chọn trong giỏ -> tăng số lượng đơn vị đó
        if (
          currentUnit.unitName.toLowerCase() === targetUnitName.toLowerCase()
        ) {
          return {
            cart: tab.cart.map((c) =>
              c.medicineId === med.id
                ? {
                    ...c,
                    quantity: c.quantity + 1,
                    unitName: currentUnit.unitName,
                    conversionRate: currentUnit.conversionRate,
                  }
                : c
            ),
          };
        }

        // Khác đơn vị (VD: đang có Viên rồi quét mã vạch Hộp) -> quy đổi về đơn vị giữ nguyên tổng baseQty
        if (targetRate > 1 && nextBaseQty % targetRate === 0) {
          return {
            cart: tab.cart.map((c) =>
              c.medicineId === med.id
                ? {
                    ...c,
                    quantity: nextBaseQty / targetRate,
                    unitName: targetUnitName,
                    conversionRate: targetRate,
                  }
                : c
            ),
          };
        }
        return {
          cart: tab.cart.map((c) =>
            c.medicineId === med.id
              ? {
                  ...c,
                  quantity: nextBaseQty,
                  unitName: med.unit,
                  conversionRate: 1,
                }
              : c
          ),
        };
      }

      if (targetRate > med.validStock) {
        toast.error(
          `Không đủ tồn kho cho 1 ${targetUnitName} "${med.name}" (cần ${targetRate} ${med.unit}, chỉ còn ${med.validStock} ${med.unit}).`
        );
        return {};
      }

      return {
        cart: [
          ...tab.cart,
          {
            medicineId: med.id,
            quantity: 1,
            unitName: targetUnitName,
            conversionRate: targetRate,
            ...(targetUnitInfo.unitSellPrice <= 0
              ? { customUnitPrice: "", savePriceToMedicine: true }
              : {}),
          },
        ],
      };
    });
  }

  function updateCartCustomPrice(medicineId: string, priceValue: string) {
    patchActiveTab((tab) => ({
      cart: tab.cart.map((c) =>
        c.medicineId === medicineId
          ? { ...c, customUnitPrice: priceValue }
          : c
      ),
    }));
  }

  function updateCartSavePriceFlag(medicineId: string, checked: boolean) {
    patchActiveTab((tab) => ({
      cart: tab.cart.map((c) =>
        c.medicineId === medicineId
          ? { ...c, savePriceToMedicine: checked }
          : c
      ),
    }));
  }

  function updateCartUnit(medicineId: string, nextUnitName: string) {
    const med = medicineMap.get(medicineId);
    if (!med) return;

    const resolved = resolveCartUnit(med, { unitName: nextUnitName });
    if (med.validStock < resolved.conversionRate) {
      toast.error(
        `Tồn khả dụng của "${med.name}" chỉ còn ${med.validStock} ${med.unit}, không đủ 1 ${resolved.unitName} (${resolved.conversionRate} ${med.unit}).`
      );
      return;
    }

    if (resolved.unitSellPrice <= 0) {
      toast.warning(
        `Đơn vị "${resolved.unitName}" của "${med.name}" chưa có giá bán — vui lòng nhập đơn giá trong giỏ hàng.`
      );
    }

    const maxInputQty = Math.floor(med.validStock / resolved.conversionRate);
    clearQtyDraft(medicineId);

    patchActiveTab((tab) => ({
      cart: tab.cart.map((c) => {
        if (c.medicineId !== medicineId) return c;
        const safeQty = Math.max(1, Math.min(c.quantity, maxInputQty));
        return {
          ...c,
          quantity: safeQty,
          unitName: resolved.unitName,
          conversionRate: resolved.conversionRate,
          customUnitPrice: resolved.unitSellPrice <= 0 ? "" : undefined,
          savePriceToMedicine:
            resolved.unitSellPrice <= 0
              ? (c.savePriceToMedicine ?? true)
              : undefined,
        };
      }),
    }));
  }

  function updateCartQty(medicineId: string, nextQty: number) {
    const med = medicineMap.get(medicineId);
    if (!med) return;

    clearQtyDraft(medicineId);

    if (nextQty <= 0) {
      patchActiveTab((tab) => ({
        cart: tab.cart.filter((c) => c.medicineId !== medicineId),
      }));
      return;
    }

    const currentItem = activeTab.cart.find((c) => c.medicineId === medicineId);
    const { unitName, conversionRate } = resolveCartUnit(
      med,
      currentItem ?? {}
    );
    const maxInputQty = Math.floor(med.validStock / conversionRate);

    if (nextQty > maxInputQty) {
      toast.error(
        conversionRate > 1
          ? `Thuốc "${med.name}" chỉ còn ${med.validStock} ${med.unit} khả dụng (tối đa ${maxInputQty} ${unitName}).`
          : `Thuốc "${med.name}" chỉ còn ${med.validStock} ${med.unit} khả dụng (đã chặn vượt tồn).`
      );
      patchActiveTab((tab) => ({
        cart: tab.cart.map((c) =>
          c.medicineId === medicineId
            ? { ...c, quantity: Math.max(1, maxInputQty) }
            : c
        ),
      }));
      return;
    }

    patchActiveTab((tab) => ({
      cart: tab.cart.map((c) =>
        c.medicineId === medicineId ? { ...c, quantity: nextQty } : c
      ),
    }));
  }

  function handleQtyInputChange(medicineId: string, rawValue: string) {
    const med = medicineMap.get(medicineId);
    if (!med) return;

    const currentItem = activeTab.cart.find((c) => c.medicineId === medicineId);
    const { unitName, conversionRate } = resolveCartUnit(
      med,
      currentItem ?? {}
    );
    const maxInputQty = Math.max(1, Math.floor(med.validStock / conversionRate));

    const trimmed = rawValue.trim();
    if (trimmed === "") {
      setQtyDrafts((prev) => ({ ...prev, [medicineId]: "" }));
      return;
    }

    const parsed = Number.parseInt(trimmed, 10);
    if (Number.isNaN(parsed) || parsed < 1) {
      setQtyDrafts((prev) => ({ ...prev, [medicineId]: rawValue }));
      return;
    }

    if (parsed * conversionRate > med.validStock) {
      toast.error(
        conversionRate > 1
          ? `Thuốc "${med.name}" chỉ còn ${med.validStock} ${med.unit} khả dụng (tối đa ${maxInputQty} ${unitName}).`
          : `Thuốc "${med.name}" chỉ còn ${med.validStock} ${med.unit} khả dụng (đã chặn vượt tồn).`
      );
      setQtyDrafts((prev) => ({
        ...prev,
        [medicineId]: String(maxInputQty),
      }));
      patchActiveTab((tab) => ({
        cart: tab.cart.map((c) =>
          c.medicineId === medicineId ? { ...c, quantity: maxInputQty } : c
        ),
      }));
      return;
    }

    setQtyDrafts((prev) => ({ ...prev, [medicineId]: rawValue }));
    patchActiveTab((tab) => ({
      cart: tab.cart.map((c) =>
        c.medicineId === medicineId ? { ...c, quantity: parsed } : c
      ),
    }));
  }

  function handleQtyInputBlur(medicineId: string) {
    const draft = qtyDrafts[medicineId];
    clearQtyDraft(medicineId);
    if (draft === undefined) return;

    const med = medicineMap.get(medicineId);
    if (!med) return;

    const currentItem = activeTab.cart.find((c) => c.medicineId === medicineId);
    const { conversionRate } = resolveCartUnit(med, currentItem ?? {});
    const maxInputQty = Math.max(1, Math.floor(med.validStock / conversionRate));

    const parsed = Number.parseInt(draft.trim(), 10);
    const normalized =
      Number.isNaN(parsed) || parsed < 1
        ? 1
        : Math.min(parsed, maxInputQty);

    patchActiveTab((tab) => ({
      cart: tab.cart.map((c) =>
        c.medicineId === medicineId ? { ...c, quantity: normalized } : c
      ),
    }));
  }

  function removeFromCart(medicineId: string) {
    clearQtyDraft(medicineId);
    patchActiveTab((tab) => ({
      cart: tab.cart.filter((c) => c.medicineId !== medicineId),
    }));
  }

  function handleApplyCombo(params: {
    combo: DoseComboDTO;
    days: number;
    appendDescriptionToNote: boolean;
  }) {
    const { combo, days, appendDescriptionToNote } = params;
    const nextCart = activeTab.cart.map((c) => ({ ...c }));
    const shortages: string[] = [];
    let addedCount = 0;

    for (const item of combo.items) {
      const med = medicineMap.get(item.medicineId);
      const neededBaseQty = item.quantity * days;

      if (!med || med.validStock <= 0) {
        shortages.push(
          `${item.medicineName} (hết tồn kho, cần ${neededBaseQty} ${item.medicineUnit})`
        );
        continue;
      }

      const existingIdx = nextCart.findIndex((c) => c.medicineId === med.id);
      const existing = existingIdx >= 0 ? nextCart[existingIdx] : null;
      const existingUnit = existing ? resolveCartUnit(med, existing) : null;
      const existingBaseQty =
        existing && existingUnit
          ? existing.quantity * existingUnit.conversionRate
          : 0;
      const availableRemaining = Math.max(0, med.validStock - existingBaseQty);

      let addedBaseQty = neededBaseQty;
      if (neededBaseQty > availableRemaining) {
        shortages.push(
          `${med.name} (cần ${neededBaseQty} ${med.unit}, chỉ còn ${availableRemaining} ${med.unit})`
        );
        if (availableRemaining <= 0) {
          continue;
        }
        addedBaseQty = availableRemaining;
      }

      const totalBaseQty = existingBaseQty + addedBaseQty;

      if (existing && existingUnit) {
        if (
          existingUnit.conversionRate > 1 &&
          totalBaseQty % existingUnit.conversionRate === 0
        ) {
          nextCart[existingIdx] = {
            ...existing,
            quantity: totalBaseQty / existingUnit.conversionRate,
            unitName: existingUnit.unitName,
            conversionRate: existingUnit.conversionRate,
          };
        } else {
          nextCart[existingIdx] = {
            ...existing,
            quantity: totalBaseQty,
            unitName: med.unit,
            conversionRate: 1,
          };
        }
      } else {
        const comboUnit =
          item.unitName && item.conversionRate > 1
            ? med.units.find(
                (u) => u.name.toLowerCase() === item.unitName!.toLowerCase()
              )
            : undefined;
        if (comboUnit && totalBaseQty % comboUnit.conversionRate === 0) {
          nextCart.push({
            medicineId: med.id,
            quantity: totalBaseQty / comboUnit.conversionRate,
            unitName: comboUnit.name,
            conversionRate: comboUnit.conversionRate,
          });
        } else {
          nextCart.push({
            medicineId: med.id,
            quantity: totalBaseQty,
            unitName: med.unit,
            conversionRate: 1,
          });
        }
      }

      addedCount++;
    }

    if (addedCount > 0) {
      setQtyDrafts({});
      let nextNote = activeTab.note;
      if (appendDescriptionToNote && combo.description) {
        const comboNoteTag = `[${combo.name} - ${days} ngày]: ${combo.description}`;
        if (!nextNote.includes(comboNoteTag)) {
          nextNote = nextNote.trim()
            ? `${nextNote.trim()} | ${comboNoteTag}`
            : comboNoteTag;
        }
      }
      patchActiveTab({
        cart: nextCart,
        note: nextNote,
      });
    }

    if (addedCount > 0 && shortages.length === 0) {
      toast.success(
        `Đã thêm "${combo.name}" (${days} ngày • ${addedCount} thuốc) vào ${activeTab.label}.`
      );
    } else if (addedCount > 0 && shortages.length > 0) {
      toast.warning(
        `Đã thêm ${addedCount} thuốc từ "${combo.name}" (${days} ngày). Không đủ tồn kho: ${shortages.join("; ")}.`
      );
    } else {
      toast.error(
        `Không thể thêm "${combo.name}" (${days} ngày) vì thiếu tồn kho: ${shortages.join("; ")}.`
      );
    }
  }

  function handleRebuyInvoice(historyInv: CustomerInvoiceHistoryDTO) {
    const skippedNames: string[] = [];
    const clampedNotes: string[] = [];
    let addedCount = 0;

    const nextCart = activeTab.cart.map((c) => ({ ...c }));

    for (const item of historyInv.items) {
      const med = medicineMap.get(item.medicineId);
      if (!med || med.validStock <= 0) {
        skippedNames.push(item.medicineName);
        continue;
      }

      // Ưu tiên giữ đúng đơn vị khách từng mua nếu đơn vị đó vẫn còn trong danh mục thuốc hiện tại
      const matchedUnit =
        item.conversionRate > 1 && item.unitName
          ? (med.units ?? []).find(
              (u) => u.name.toLowerCase() === item.unitName.toLowerCase()
            )
          : undefined;

      const targetUnitName = matchedUnit ? matchedUnit.name : med.unit;
      const targetRate = matchedUnit ? matchedUnit.conversionRate : 1;
      const desiredAddBaseQty = matchedUnit
        ? item.inputQuantity * matchedUnit.conversionRate
        : item.quantity;

      const existingIdx = nextCart.findIndex((c) => c.medicineId === med.id);
      const existing = existingIdx >= 0 ? nextCart[existingIdx] : null;
      const existingUnit = existing ? resolveCartUnit(med, existing) : null;
      const existingBaseQty =
        existing && existingUnit
          ? existing.quantity * existingUnit.conversionRate
          : 0;
      const availableRemaining = Math.max(0, med.validStock - existingBaseQty);

      if (availableRemaining <= 0) {
        skippedNames.push(`${item.medicineName} (đã đủ tồn tối đa)`);
        continue;
      }

      const addedBaseQty = Math.min(desiredAddBaseQty, availableRemaining);
      if (desiredAddBaseQty > availableRemaining) {
        clampedNotes.push(
          `${med.name} (chỉ còn ${med.validStock} ${med.unit})`
        );
      }

      const totalBaseQty = existingBaseQty + addedBaseQty;

      if (existing && existingUnit) {
        if (
          existingUnit.conversionRate > 1 &&
          totalBaseQty % existingUnit.conversionRate === 0
        ) {
          nextCart[existingIdx] = {
            ...existing,
            quantity: totalBaseQty / existingUnit.conversionRate,
            unitName: existingUnit.unitName,
            conversionRate: existingUnit.conversionRate,
          };
        } else if (targetRate > 1 && totalBaseQty % targetRate === 0) {
          nextCart[existingIdx] = {
            ...existing,
            quantity: totalBaseQty / targetRate,
            unitName: targetUnitName,
            conversionRate: targetRate,
          };
        } else {
          nextCart[existingIdx] = {
            ...existing,
            quantity: totalBaseQty,
            unitName: med.unit,
            conversionRate: 1,
          };
        }
      } else if (targetRate > 1 && totalBaseQty % targetRate === 0) {
        nextCart.push({
          medicineId: med.id,
          quantity: totalBaseQty / targetRate,
          unitName: targetUnitName,
          conversionRate: targetRate,
        });
      } else {
        nextCart.push({
          medicineId: med.id,
          quantity: totalBaseQty,
          unitName: med.unit,
          conversionRate: 1,
        });
      }

      addedCount++;
    }

    if (addedCount > 0) {
      setQtyDrafts({});
      patchActiveTab({
        cart: nextCart,
      });
    }

    if (addedCount > 0 && skippedNames.length === 0 && clampedNotes.length === 0) {
      toast.success(
        `Đã nạp ${addedCount} mặt hàng từ đơn ${historyInv.code} vào ${activeTab.label}.`
      );
    } else if (addedCount > 0) {
      const warnings: string[] = [];
      if (skippedNames.length > 0) {
        warnings.push(`Bỏ qua (hết tồn / ngừng KD): ${skippedNames.join(", ")}`);
      }
      if (clampedNotes.length > 0) {
        warnings.push(`Điều chỉnh theo tồn: ${clampedNotes.join(", ")}`);
      }
      toast.warning(
        `Đã nạp ${addedCount} món từ đơn ${historyInv.code}. ${warnings.join(" • ")}`
      );
    } else {
      toast.error(
        `Không thể nạp lại đơn ${historyInv.code}: các thuốc (${skippedNames.join(", ")}) đã hết tồn hoặc ngừng kinh doanh.`
      );
    }
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const raw = search.trim();
    if (!raw) return;

    const rawLower = raw.toLowerCase();
    // Ưu tiên khớp chính xác mã vạch (gốc hoặc đơn vị quy đổi) -> mã thuốc (code) -> kết quả lọc duy nhất
    const barcodeHit = barcodeMap.get(rawLower);
    if (barcodeHit) {
      addToCart(barcodeHit.med, {
        unitName: barcodeHit.unitName,
        conversionRate: barcodeHit.conversionRate,
      });
      setSearch("");
      setDisplayLimit(POS_MEDICINE_PAGE_SIZE);
      searchInputRef.current?.focus();
      return;
    }

    const target =
      codeMap.get(rawLower) ??
      (filteredMedicines.length === 1 ? filteredMedicines[0] : null);

    if (target) {
      addToCart(target);
      setSearch("");
      setDisplayLimit(POS_MEDICINE_PAGE_SIZE);
      searchInputRef.current?.focus();
    } else {
      toast.error(`Không tìm thấy thuốc khớp mã "${raw}".`);
      searchInputRef.current?.select();
    }
  }

  function preventEnterSubmit(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
    }
  }

  async function refreshCombos() {
    try {
      const res = await fetch("/api/combos", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.combos)) {
        setCombos(data.combos);
      }
    } catch {
      // Giữ nguyên danh sách hiện tại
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
  function applySoldInvoiceLocally(
    createdInvoice: SaleInvoiceDTO,
    savedPrices?: {
      medicineId: string;
      unitName: string;
      conversionRate: number;
      sellPrice: number;
    }[]
  ) {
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

    const savedPriceMap = new Map<
      string,
      { unitName: string; conversionRate: number; sellPrice: number }
    >();
    for (const sp of savedPrices ?? []) {
      savedPriceMap.set(sp.medicineId, sp);
    }

    setMedicines((prev) =>
      prev.map((med) => {
        const batchDeducts = deductedByMedicine.get(med.id);
        const savedPrice = savedPriceMap.get(med.id);
        if (!batchDeducts && !savedPrice) return med;

        const nextValidBatches = batchDeducts
          ? med.validBatches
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
              .filter((batch) => batch.remainingQty > 0)
          : med.validBatches;

        const nextValidStock = nextValidBatches.reduce(
          (sum, b) => sum + b.remainingQty,
          0
        );

        let nextSellPrice = med.sellPrice;
        let nextUnits = med.units;
        if (savedPrice && savedPrice.sellPrice > 0) {
          if (savedPrice.conversionRate <= 1) {
            nextSellPrice = savedPrice.sellPrice;
          } else {
            nextUnits = med.units.map((u) =>
              u.name.toLowerCase() === savedPrice.unitName.toLowerCase()
                ? { ...u, sellPrice: savedPrice.sellPrice }
                : u
            );
          }
        }

        return {
          ...med,
          sellPrice: nextSellPrice,
          units: nextUnits,
          validStock: nextValidStock,
          validBatches: nextValidBatches,
        };
      })
    );

    setInvoices((prev) =>
      [
        createdInvoice,
        ...prev.filter((inv) => inv.id !== createdInvoice.id),
      ].slice(0, 30)
    );
  }

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();

    if (cart.length === 0) {
      toast.error("Giỏ hàng đang trống. Vui lòng chọn ít nhất 1 loại thuốc.");
      return;
    }

    if (hasMissingPriceError) {
      toast.error(
        "Trong giỏ hàng vẫn còn thuốc chưa có giá bán (đơn giá ≤ 0đ). Vui lòng nhập giá bán trước khi thanh toán."
      );
      return;
    }

    if (hasStockError) {
      toast.error(
        "Có mặt hàng vượt quá số lượng tồn kho khả dụng. Vui lòng điều chỉnh lại."
      );
      return;
    }

    if (discountError) {
      toast.error(discountError);
      return;
    }

    const savedPricesToSync: {
      medicineId: string;
      unitName: string;
      conversionRate: number;
      sellPrice: number;
    }[] = [];

    const normalizedCart = cart.map((item) => {
      const med = medicineMap.get(item.medicineId);
      const resolved = med
        ? resolveCartUnit(med, item)
        : {
            unitName: item.unitName ?? "",
            conversionRate: item.conversionRate ?? 1,
            unitSellPrice: 0,
          };
      const isMissingDbPrice = med ? resolved.unitSellPrice <= 0 : false;
      const customPriceNum =
        isMissingDbPrice && item.customUnitPrice
          ? Number.parseInt(item.customUnitPrice, 10)
          : 0;
      const shouldUpdateMedPrice =
        isMissingDbPrice &&
        customPriceNum > 0 &&
        (item.savePriceToMedicine ?? true);

      if (shouldUpdateMedPrice && med) {
        savedPricesToSync.push({
          medicineId: med.id,
          unitName: resolved.unitName,
          conversionRate: resolved.conversionRate,
          sellPrice: customPriceNum,
        });
      }

      const draft = qtyDrafts[item.medicineId];
      let safeQty = item.quantity;
      if (draft !== undefined) {
        const parsed = Number.parseInt(draft.trim(), 10);
        const maxInputQty = med
          ? Math.max(1, Math.floor(med.validStock / resolved.conversionRate))
          : parsed;
        safeQty =
          Number.isNaN(parsed) || parsed < 1
            ? 1
            : Math.min(parsed, maxInputQty);
      }

      return {
        medicineId: item.medicineId,
        quantity: safeQty,
        unitName: resolved.unitName || undefined,
        conversionRate: resolved.conversionRate,
        ...(isMissingDbPrice && customPriceNum > 0
          ? {
              customUnitPrice: customPriceNum,
              updateMedicineSellPrice: shouldUpdateMedPrice,
            }
          : {}),
      };
    });

    if (Object.keys(qtyDrafts).length > 0) {
      patchActiveTab({
        cart: cart.map((c, i) => ({
          ...c,
          quantity: normalizedCart[i]?.quantity ?? c.quantity,
        })),
      });
      setQtyDrafts({});
    }

    const completedTabId = activeTab.id;
    const finalDiscount = Math.max(0, Math.trunc(rawDiscountAmount));

    setSubmitting(true);
    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: customerId ?? null,
          customerName: customerName.trim() || "Khách lẻ",
          discountAmount: finalDiscount,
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
      setQtyDrafts({});
      applySoldInvoiceLocally(createdInvoice, savedPricesToSync);

      // Xóa tab đã thanh toán & chuyển sang tab còn lại (hoặc reset Đơn 1)
      setOrderTabs((prev) => {
        if (prev.length <= 1) {
          setActiveTabId("order-1");
          return [createOrderTab("order-1", "Đơn 1")];
        }
        const remaining = prev.filter((t) => t.id !== completedTabId);
        setActiveTabId(remaining[0].id);
        return remaining;
      });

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

  // Gom dòng in hóa đơn K80 theo đơn vị khách mua (kể cả khi FEFO trừ tách nhiều lô)
  const printReceiptLines = useMemo(() => {
    if (!viewingInvoice) return [];
    const grouped = new Map<
      string,
      {
        key: string;
        medicineName: string;
        medicineUnit: string;
        unitName: string;
        conversionRate: number;
        unitPrice: number;
        totalBaseQty: number;
        subtotal: number;
        batches: { batchNumber: string; expiryDate: string }[];
      }
    >();

    for (const item of viewingInvoice.items) {
      const uName = item.unitName || item.medicineUnit;
      const rate = item.conversionRate || 1;
      const key = `${item.medicineId}|${uName}|${rate}|${item.unitPrice}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.totalBaseQty += item.quantity;
        existing.subtotal += item.subtotal;
        if (!existing.batches.some((b) => b.batchNumber === item.batchNumber)) {
          existing.batches.push({
            batchNumber: item.batchNumber,
            expiryDate: item.expiryDate,
          });
        }
      } else {
        grouped.set(key, {
          key,
          medicineName: item.medicineName,
          medicineUnit: item.medicineUnit,
          unitName: uName,
          conversionRate: rate,
          unitPrice: item.unitPrice,
          totalBaseQty: item.quantity,
          subtotal: item.subtotal,
          batches: [
            { batchNumber: item.batchNumber, expiryDate: item.expiryDate },
          ],
        });
      }
    }

    return Array.from(grouped.values()).map((g) => {
      const isWholeConverted =
        g.conversionRate > 1 && g.totalBaseQty % g.conversionRate === 0;
      const displayQty = isWholeConverted
        ? g.totalBaseQty / g.conversionRate
        : g.totalBaseQty;
      const displayUnit = isWholeConverted ? g.unitName : g.medicineUnit;
      const displayPrice = isWholeConverted
        ? g.unitPrice
        : g.totalBaseQty > 0
          ? Math.round(g.subtotal / g.totalBaseQty)
          : g.unitPrice;
      return {
        ...g,
        isWholeConverted,
        displayQty,
        displayUnit,
        displayPrice,
      };
    });
  }, [viewingInvoice]);

  const selectedCustomerState: SelectedCustomerState = {
    customerId,
    customerName,
    customerPhone,
    customerNote,
  };

  return (
    <div className="space-y-6">
      <div className="space-y-6 print:hidden">
        {/* Khu vực POS 2 cột (tối ưu tablet md 6/6 và desktop lg 7/5) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* Cột trái: Danh sách thuốc chọn bán & Quét mã vạch */}
          <Card className="md:col-span-6 lg:col-span-7">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <CardTitle className="text-base flex items-center gap-2">
                  <ScanBarcode className="h-4 w-4 text-primary" />
                  Chọn thuốc / Quét mã vạch
                </CardTitle>
                <span className="hidden sm:inline-block text-[11px] text-muted-foreground">
                  Phím tắt:{" "}
                  <kbd className="rounded border px-1 py-0.5 font-mono">F2</kbd>{" "}
                  quét/tìm •{" "}
                  <kbd className="rounded border px-1 py-0.5 font-mono">F9</kbd>{" "}
                  thanh toán
                </span>
              </div>
              <div className="flex flex-col sm:flex-row gap-2 mt-2">
                <div className="relative flex-1">
                  <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    ref={searchInputRef}
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setDisplayLimit(POS_MEDICINE_PAGE_SIZE);
                    }}
                    onKeyDown={handleSearchKeyDown}
                    placeholder="Quét mã vạch (Barcode), nhập mã thuốc, tên hoặc hoạt chất + Enter..."
                    className="pl-9"
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setComboDialogOpen(true);
                    void refreshCombos();
                  }}
                  className="shrink-0 gap-1.5 border border-primary/25 text-primary hover:bg-primary/10"
                >
                  <Package className="h-4 w-4" />
                  Bán cắt liều (Combo)
                </Button>
              </div>
            </CardHeader>

            <CardContent className="pt-0">
              <div className="divide-y divide-border max-h-[580px] overflow-y-auto pr-1">
                {visibleMedicines.length === 0 ? (
                  <div className="py-10 text-center text-sm text-muted-foreground">
                    Không tìm thấy thuốc phù hợp.
                  </div>
                ) : (
                  <>
                    {visibleMedicines.map((med) => {
                      const inCartBaseQty = cartBaseQtyMap.get(med.id) ?? 0;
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
                              {med.barcode && (
                                <span className="font-mono text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                                  {med.barcode}
                                </span>
                              )}
                              {inCartBaseQty > 0 && (
                                <Badge variant="default">
                                  Trong giỏ: {inCartBaseQty} {med.unit}
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground truncate mt-0.5">
                              {med.activeIngredient}
                            </p>
                            <div className="flex items-center gap-3 mt-1 text-xs flex-wrap">
                              {med.sellPrice > 0 ? (
                                <span className="font-semibold text-foreground">
                                  {formatVND(med.sellPrice)} / {med.unit}
                                </span>
                              ) : (
                                <Badge
                                  variant="warning"
                                  className="bg-orange-100 text-orange-800 border-orange-200 text-[10px] px-1.5 py-0"
                                >
                                  Thuốc chưa có giá bán
                                </Badge>
                              )}
                              {med.units && med.units.length > 0 && (
                                <span className="text-[11px] text-primary/90">
                                  {med.units
                                    .map(
                                      (u) =>
                                        `${u.name}: ${formatVND(u.sellPrice)}`
                                    )
                                    .join(" • ")}
                                </span>
                              )}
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
                            variant={inCartBaseQty > 0 ? "secondary" : "outline"}
                            disabled={
                              isOutOfStock || inCartBaseQty >= med.validStock
                            }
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

          {/* Cột phải: Treo đơn (Tabs) + Giỏ hàng + Khách quen + Giảm giá & Thanh toán */}
          <Card className="md:col-span-6 lg:col-span-5 md:sticky md:top-20">
            <CardHeader className="pb-3 space-y-2.5">
              {/* Thanh Tab Treo đơn */}
              <div className="flex items-center gap-1.5 flex-wrap border-b border-border pb-2.5">
                {orderTabs.map((tab) => {
                  const isActive = tab.id === activeTab.id;
                  const itemCount = tab.cart.reduce(
                    (sum, c) => sum + c.quantity,
                    0
                  );
                  return (
                    <div
                      key={tab.id}
                      className={`inline-flex items-center rounded-md border text-xs font-medium transition-colors ${
                        isActive
                          ? "border-primary bg-primary text-primary-foreground shadow-xs"
                          : "border-border bg-muted/40 text-muted-foreground hover:bg-muted"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSwitchTab(tab.id)}
                        className="px-2.5 py-1 flex items-center gap-1.5 cursor-pointer"
                        title={
                          tab.customerName
                            ? `${tab.label} — ${tab.customerName}`
                            : tab.label
                        }
                      >
                        <span>{tab.label}</span>
                        {itemCount > 0 && (
                          <span
                            className={`rounded-full px-1.5 py-0 text-[10px] font-semibold ${
                              isActive
                                ? "bg-white/25 text-primary-foreground"
                                : "bg-primary/15 text-primary"
                            }`}
                          >
                            {itemCount}
                          </span>
                        )}
                      </button>
                      {(orderTabs.length > 1 || itemCount > 0) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCloseTab(tab.id);
                          }}
                          className={`pr-1.5 pl-0.5 py-1 cursor-pointer transition-opacity ${
                            isActive
                              ? "text-primary-foreground/80 hover:text-primary-foreground"
                              : "text-muted-foreground hover:text-destructive"
                          }`}
                          aria-label={`Đóng ${tab.label}`}
                          title={
                            orderTabs.length > 1
                              ? `Đóng ${tab.label}`
                              : `Xóa trắng ${tab.label}`
                          }
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}

                {orderTabs.length < MAX_HELD_ORDERS && (
                  <button
                    type="button"
                    onClick={handleAddHeldTab}
                    className="inline-flex items-center gap-1 rounded-md border border-dashed border-primary/50 px-2 py-1 text-xs font-medium text-primary hover:bg-primary/5 cursor-pointer transition-colors"
                    title="Treo đơn hiện tại và mở thêm giỏ mới (tối đa 5 đơn)"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Treo đơn
                  </button>
                )}
              </div>

              <div className="flex items-center justify-between">
                <CardTitle className="text-base flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-primary" />
                  Hóa đơn bán lẻ ({activeTab.label})
                </CardTitle>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setQtyDrafts({});
                      patchActiveTab({
                        cart: [],
                        discountAmount: "0",
                        customerPaid: "",
                      });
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
                {/* Bộ chọn Khách quen / Khách lẻ + Cảnh báo dị ứng + Lịch sử mua */}
                <CustomerSelector
                  value={selectedCustomerState}
                  onChange={(nextCustomer) => patchActiveTab(nextCustomer)}
                  onRebuyInvoice={handleRebuyInvoice}
                />

                <div className="space-y-1">
                  <Label htmlFor="pos-note" className="text-xs">
                    Ghi chú đơn hàng
                  </Label>
                  <Input
                    id="pos-note"
                    value={note}
                    onChange={(e) => patchActiveTab({ note: e.target.value })}
                    onKeyDown={preventEnterSubmit}
                    placeholder="VD: Đơn bác sĩ kê, uống sau ăn..."
                    className="h-8 text-xs"
                  />
                </div>

                {/* Danh sách mặt hàng trong giỏ */}
                {cartDetails.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
                    Chưa có thuốc nào trong {activeTab.label}.
                    <br />
                    Quét mã vạch hoặc chọn thuốc bên trái (phím F2).
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                    {cartDetails.map((line) => {
                      const hasExtraUnits =
                        line.medicine.units && line.medicine.units.length > 0;
                      const unitChoices = hasExtraUnits
                        ? [
                            {
                              name: line.medicine.unit,
                              conversionRate: 1,
                              sellPrice: line.medicine.sellPrice,
                            },
                            ...line.medicine.units.map((u) => ({
                              name: u.name,
                              conversionRate: u.conversionRate,
                              sellPrice: u.sellPrice,
                            })),
                          ]
                        : [];

                      return (
                        <div
                          key={line.medicine.id}
                          className={`rounded-lg border p-3 space-y-2 ${
                            line.unitSellPrice <= 0
                              ? "border-orange-300 bg-orange-50/40"
                              : "border-border bg-muted/20"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-medium leading-tight">
                                {line.medicine.name}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {line.unitSellPrice > 0 ? (
                                  <>
                                    {formatVND(line.unitSellPrice)} /{" "}
                                    {line.unitName}
                                  </>
                                ) : (
                                  <span className="text-orange-700 font-medium">
                                    Chưa có giá bán / {line.unitName}
                                  </span>
                                )}{" "}
                                • Tồn: {line.medicine.validStock}{" "}
                                {line.medicine.unit}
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

                          {/* Nhập trực tiếp giá bán khi thuốc chưa có giá bán (sellPrice <= 0) */}
                          {line.isMissingDbPrice && (
                            <div className="rounded-md border border-orange-200 bg-orange-50/80 p-2.5 space-y-2">
                              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-orange-800">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-orange-600" />
                                <span>
                                  Thuốc chưa có giá bán — nhập đơn giá để bán:
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <CurrencyInput
                                  value={line.customUnitPrice}
                                  onValueChange={(val) =>
                                    updateCartCustomPrice(line.medicine.id, val)
                                  }
                                  onKeyDown={preventEnterSubmit}
                                  placeholder={`Nhập giá bán / ${line.unitName}...`}
                                  className="h-8 text-xs font-semibold bg-white"
                                />
                                <span className="text-[11px] text-muted-foreground whitespace-nowrap">
                                  đ / {line.unitName}
                                </span>
                              </div>
                              <label className="flex items-center gap-1.5 text-[11px] text-orange-900 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={line.savePriceToMedicine}
                                  onChange={(e) =>
                                    updateCartSavePriceFlag(
                                      line.medicine.id,
                                      e.target.checked
                                    )
                                  }
                                  className="h-3.5 w-3.5 rounded border-orange-400 accent-primary"
                                />
                                <span>
                                  Tự động cập nhật làm giá bán cho thuốc này
                                </span>
                              </label>
                            </div>
                          )}

                          {/* Chọn nhanh đơn vị bán (nếu thuốc có đơn vị quy đổi) */}
                          {hasExtraUnits && (
                            <div className="flex flex-wrap items-center gap-1">
                              {unitChoices.map((choice) => {
                                const isActiveUnit =
                                  choice.name.toLowerCase() ===
                                  line.unitName.toLowerCase();
                                const insufficientForOne =
                                  line.medicine.validStock <
                                  choice.conversionRate;
                                return (
                                  <button
                                    key={choice.name}
                                    type="button"
                                    disabled={insufficientForOne}
                                    onClick={() =>
                                      updateCartUnit(
                                        line.medicine.id,
                                        choice.name
                                      )
                                    }
                                    title={
                                      insufficientForOne
                                        ? `Không đủ tồn kho cho 1 ${choice.name} (cần ${choice.conversionRate} ${line.medicine.unit})`
                                        : `${choice.name}: ${formatVND(choice.sellPrice)}${choice.conversionRate > 1 ? ` (= ${choice.conversionRate} ${line.medicine.unit})` : ""}`
                                    }
                                    className={`rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                                      isActiveUnit
                                        ? "border-primary bg-primary text-primary-foreground"
                                        : insufficientForOne
                                          ? "border-border bg-muted/50 text-muted-foreground/50 cursor-not-allowed"
                                          : "border-border bg-card text-foreground hover:bg-muted cursor-pointer"
                                    }`}
                                  >
                                    {choice.name}
                                    {choice.conversionRate > 1
                                      ? ` (${choice.conversionRate})`
                                      : ""}
                                  </button>
                                );
                              })}
                            </div>
                          )}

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
                                max={Math.max(1, line.maxInputQty)}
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
                                disabled={line.quantity >= line.maxInputQty}
                                onClick={() =>
                                  updateCartQty(
                                    line.medicine.id,
                                    line.quantity + 1
                                  )
                                }
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </Button>
                              <span className="text-[11px] text-muted-foreground ml-1">
                                {line.unitName}
                              </span>
                            </div>

                            <span className="text-sm font-semibold tabular-nums">
                              {formatVND(line.subtotal)}
                            </span>
                          </div>

                          {line.conversionRate > 1 && (
                            <p className="text-[11px] text-emerald-700 font-medium">
                              Quy đổi trừ kho: {line.quantity} {line.unitName} ={" "}
                              {line.baseQty.toLocaleString("vi-VN")}{" "}
                              {line.medicine.unit}
                            </p>
                          )}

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
                      );
                    })}
                  </div>
                )}

                {/* Tạm tính, Giảm giá/Làm tròn, Thành tiền, Phương thức TT, VietQR & Nút thanh toán */}
                <div className="border-t border-border pt-3 space-y-3">
                  {/* Tạm tính & Giảm giá / Làm tròn */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>Tạm tính</span>
                      <span className="font-medium text-foreground">
                        {formatVND(subtotalAmount)}
                      </span>
                    </div>

                    {cart.length > 0 && (
                      <div className="rounded-lg border border-border bg-muted/20 p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Label
                            htmlFor="pos-discount"
                            className="text-xs flex items-center gap-1.5 shrink-0"
                          >
                            <Tag className="h-3.5 w-3.5 text-primary" />
                            Giảm giá / Làm tròn
                          </Label>
                          <CurrencyInput
                            id="pos-discount"
                            value={discountAmountStr}
                            onValueChange={(v) =>
                              patchActiveTab({ discountAmount: v })
                            }
                            onKeyDown={preventEnterSubmit}
                            placeholder="0"
                            className="h-8 w-36 text-xs font-medium"
                          />
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {roundDownThousandDiscount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                patchActiveTab({
                                  discountAmount: String(
                                    roundDownThousandDiscount
                                  ),
                                })
                              }
                              className="rounded border border-primary/40 bg-primary/5 px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10 cursor-pointer"
                            >
                              Làm tròn xuống nghìn (-
                              {roundDownThousandDiscount.toLocaleString("vi-VN")}
                              đ →{" "}
                              {(
                                subtotalAmount - roundDownThousandDiscount
                              ).toLocaleString("vi-VN")}
                              đ)
                            </button>
                          )}

                          {roundDown5kDiscount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                patchActiveTab({
                                  discountAmount: String(roundDown5kDiscount),
                                })
                              }
                              className="rounded border border-border bg-card px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-muted cursor-pointer"
                            >
                              Tròn 5k (-
                              {roundDown5kDiscount.toLocaleString("vi-VN")}đ)
                            </button>
                          )}

                          {rawDiscountAmount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                patchActiveTab({ discountAmount: "0" })
                              }
                              className="rounded px-1.5 py-0.5 text-[11px] text-muted-foreground underline hover:text-foreground cursor-pointer"
                            >
                              Bỏ giảm
                            </button>
                          )}
                        </div>

                        {discountError && (
                          <p className="text-[11px] text-red-600 font-medium">
                            {discountError}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-1">
                      <span className="text-sm font-medium text-muted-foreground">
                        Thành tiền
                      </span>
                      <span className="text-xl font-bold text-primary tabular-nums">
                        {formatVND(totalAmount)}
                      </span>
                    </div>
                  </div>

                  {/* Chọn nhanh phương thức thanh toán */}
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground">
                      Phương thức thanh toán
                    </Label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          patchActiveTab({ paymentMethod: "CASH" })
                        }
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
                        onClick={() =>
                          patchActiveTab({
                            paymentMethod: "TRANSFER",
                            customerPaid: "",
                          })
                        }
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
                          onValueChange={(v) =>
                            patchActiveTab({ customerPaid: v })
                          }
                          onKeyDown={preventEnterSubmit}
                          placeholder="0"
                          className="h-8 w-36 text-xs font-medium"
                        />
                      </div>

                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            patchActiveTab({
                              customerPaid: String(totalAmount),
                            })
                          }
                          className="rounded border border-border bg-card px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-muted cursor-pointer"
                        >
                          Đủ
                        </button>
                        {QUICK_CASH_AMOUNTS.map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() =>
                              patchActiveTab({ customerPaid: String(amt) })
                            }
                            className="rounded border border-border bg-card px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-muted cursor-pointer"
                          >
                            {amt / 1000}k
                          </button>
                        ))}
                        {hasPaidInput && (
                          <button
                            type="button"
                            onClick={() =>
                              patchActiveTab({ customerPaid: "" })
                            }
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

                  {hasMissingPriceError && (
                    <div className="rounded-md border border-orange-200 bg-orange-50 px-3 py-2 text-xs text-orange-800 flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 text-orange-600 shrink-0 mt-0.5" />
                      <span>
                        Trong giỏ vẫn còn mặt hàng{" "}
                        <span className="font-semibold">
                          chưa có giá bán (đơn giá ≤ 0đ)
                        </span>
                        . Vui lòng nhập giá bán trước khi thanh toán.
                      </span>
                    </div>
                  )}

                  <Button
                    type="submit"
                    className="w-full"
                    size="lg"
                    disabled={
                      submitting ||
                      cart.length === 0 ||
                      hasStockError ||
                      hasMissingPriceError ||
                      Boolean(discountError)
                    }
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
                            {inv.customerPhone && (
                              <span className="ml-1.5 text-xs font-mono font-normal text-muted-foreground">
                                ({inv.customerPhone})
                              </span>
                            )}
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
                        <TableCell className="text-right whitespace-nowrap">
                          <div
                            className={`font-semibold text-sm ${
                              isVoided
                                ? "line-through text-muted-foreground"
                                : ""
                            }`}
                          >
                            {formatVND(inv.totalAmount)}
                          </div>
                          {inv.discountAmount > 0 && (
                            <div className="text-[10px] text-amber-700">
                              Đã giảm {formatVND(inv.discountAmount)}
                            </div>
                          )}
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
              {pharmacySetting.name || "Nhà thuốc Trường Thọ"}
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
              <span className="font-medium">
                {viewingInvoice.customerName}
                {viewingInvoice.customerPhone
                  ? ` (${viewingInvoice.customerPhone})`
                  : ""}
              </span>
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
              {printReceiptLines.map((line) => (
                <tr
                  key={line.key}
                  className="border-b border-dashed border-black/40"
                >
                  <td className="py-1 pr-2 align-top">
                    <div className="font-medium">{line.medicineName}</div>
                    <div className="text-[10px]">
                      {line.displayQty} {line.displayUnit} x{" "}
                      {line.displayPrice.toLocaleString("vi-VN")}đ
                      {line.isWholeConverted
                        ? ` (${line.totalBaseQty} ${line.medicineUnit})`
                        : ""}
                    </div>
                    <div className="text-[9px]">
                      Lô:{" "}
                      {line.batches
                        .map(
                          (b) =>
                            `${b.batchNumber} (HSD ${formatDate(b.expiryDate)})`
                        )
                        .join(", ")}
                    </div>
                  </td>
                  <td className="py-1 px-1 text-right align-top whitespace-nowrap">
                    {line.displayQty} {line.displayUnit}
                  </td>
                  <td className="py-1 px-1 text-right align-top whitespace-nowrap">
                    {line.displayPrice.toLocaleString("vi-VN")}
                  </td>
                  <td className="py-1 pl-1 text-right align-top font-medium whitespace-nowrap">
                    {line.subtotal.toLocaleString("vi-VN")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="pt-2 border-t border-black space-y-0.5 text-[11px]">
            <div className="flex justify-between items-center">
              <span>Tạm tính:</span>
              <span>{formatVND(viewingInvoice.subtotalAmount)}</span>
            </div>
            {viewingInvoice.discountAmount > 0 && (
              <div className="flex justify-between items-center">
                <span>Giảm giá:</span>
                <span>-{formatVND(viewingInvoice.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between items-center pt-1 text-xs font-bold">
              <span>THÀNH TIỀN:</span>
              <span>{formatVND(viewingInvoice.totalAmount)}</span>
            </div>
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
            Khách hàng: {viewingInvoice?.customerName}
            {viewingInvoice?.customerPhone
              ? ` (${viewingInvoice.customerPhone})`
              : ""}{" "}
            • Thời gian:{" "}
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
                {viewingInvoice?.items.map((item) => {
                  const isConverted = (item.conversionRate ?? 1) > 1;
                  const soldUnitLabel = item.unitName || item.medicineUnit;
                  const wholeInputQty =
                    isConverted &&
                    item.inputQuantity &&
                    item.inputQuantity > 0
                      ? item.inputQuantity
                      : null;

                  return (
                    <TableRow key={item.id}>
                      <TableCell>
                        <div className="text-xs font-medium">
                          {item.medicineName}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {formatVND(item.unitPrice)} / {soldUnitLabel}
                          {isConverted
                            ? ` (1 ${soldUnitLabel} = ${item.conversionRate} ${item.medicineUnit})`
                            : ""}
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
                        {wholeInputQty ? (
                          <div>
                            <div className="font-medium">
                              {wholeInputQty} {soldUnitLabel}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              = {item.quantity} {item.medicineUnit}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div>
                              {item.quantity} {item.medicineUnit}
                            </div>
                            {isConverted && (
                              <div className="text-[10px] text-muted-foreground">
                                Bán theo {soldUnitLabel}
                              </div>
                            )}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right text-xs font-medium whitespace-nowrap">
                        {formatVND(item.subtotal)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <div className="pt-2 border-t border-border space-y-1 text-sm">
            <div className="flex justify-between items-center text-xs text-muted-foreground">
              <span>Tạm tính:</span>
              <span>
                {viewingInvoice ? formatVND(viewingInvoice.subtotalAmount) : ""}
              </span>
            </div>
            {viewingInvoice && viewingInvoice.discountAmount > 0 && (
              <div className="flex justify-between items-center text-xs text-amber-700">
                <span>Giảm giá / Làm tròn:</span>
                <span>-{formatVND(viewingInvoice.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between items-center pt-1">
              <span className="font-medium">Thành tiền thanh toán:</span>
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

      {/* Dialog Chọn Đơn liều mẫu / Bán cắt liều (Combo) */}
      <ComboPickerDialog
        open={comboDialogOpen}
        onOpenChange={setComboDialogOpen}
        combos={combos}
        medicineMap={medicineMap}
        cartBaseQtyMap={cartBaseQtyMap}
        isAdmin={isAdmin}
        onApplyCombo={handleApplyCombo}
      />

      {/* Dialog Xác nhận Hủy hóa đơn (chỉ ADMIN) */}
      <Dialog
        open={Boolean(voidTarget)}
        onOpenChange={(open) => !open && !voiding && setVoidTarget(null)}
        size="sm"
      >
        <DialogHeader onClose={() => !voiding && setVoidTarget(null)}>
          <DialogTitle>Xác nhận hủy hóa đơn</DialogTitle>
          <DialogDescription>
            Hủy hóa đơn{" "}
            <strong className="font-mono">{voidTarget?.code}</strong> sẽ hoàn
            trả toàn bộ số lượng thuốc về đúng từng lô đã xuất và loại trừ khỏi
            doanh thu.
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

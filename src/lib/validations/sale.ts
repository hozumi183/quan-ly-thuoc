import { z } from "zod";
import type { MedicineUnitDTO } from "@/lib/validations/medicine";

export const PAYMENT_METHODS = ["CASH", "TRANSFER"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Tiền mặt",
  TRANSFER: "Chuyển khoản",
};

export const INVOICE_STATUSES = ["COMPLETED", "VOIDED"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const saleItemInputSchema = z.object({
  medicineId: z
    .string()
    .min(1, "Vui lòng chọn thuốc")
    .max(50, "Mã định danh thuốc không hợp lệ"),
  quantity: z.coerce
    .number()
    .int("Số lượng bán phải là số nguyên")
    .min(1, "Số lượng bán phải lớn hơn 0")
    .max(1_000_000, "Số lượng bán tối đa 1.000.000"),
  unitName: z
    .string()
    .trim()
    .max(30, "Tên đơn vị bán quá dài")
    .optional()
    .nullable(),
  conversionRate: z.coerce
    .number()
    .int("Hệ số quy đổi phải là số nguyên")
    .min(1, "Hệ số quy đổi phải >= 1")
    .max(100_000, "Hệ số quy đổi quá lớn")
    .optional(),
  customUnitPrice: z.coerce
    .number()
    .int("Đơn giá bán nhập tay phải là số nguyên (VNĐ)")
    .min(1, "Đơn giá bán phải lớn hơn 0")
    .max(100_000_000, "Đơn giá bán tối đa 100.000.000 VNĐ")
    .optional()
    .nullable(),
  updateMedicineSellPrice: z.boolean().optional(),
});

export const createSaleInvoiceSchema = z.object({
  customerId: z
    .string()
    .trim()
    .max(50, "Mã định danh khách hàng không hợp lệ")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  customerName: z
    .string()
    .trim()
    .max(150, "Tên khách hàng quá dài")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : "Khách lẻ")),
  discountAmount: z.coerce
    .number()
    .int("Số tiền giảm giá phải là số nguyên (VNĐ)")
    .min(0, "Số tiền giảm giá không được âm")
    .max(1_000_000_000, "Số tiền giảm giá quá lớn")
    .optional()
    .default(0),
  paymentMethod: z.enum(PAYMENT_METHODS).optional().default("CASH"),
  note: z.string().trim().max(500).optional().nullable(),
  items: z
    .array(saleItemInputSchema)
    .min(1, "Hóa đơn phải có ít nhất 1 mặt hàng thuốc")
    .max(200, "Mỗi hóa đơn tối đa 200 mặt hàng"),
});

export const voidSaleInvoiceSchema = z.object({
  voidReason: z
    .string()
    .trim()
    .min(3, "Vui lòng nhập lý do hủy hóa đơn (tối thiểu 3 ký tự)")
    .max(300, "Lý do hủy hóa đơn tối đa 300 ký tự"),
});

export type CreateSaleInvoiceInput = Omit<
  z.infer<typeof createSaleInvoiceSchema>,
  "paymentMethod" | "discountAmount" | "customerId"
> & {
  customerId?: string | null;
  discountAmount?: number;
  paymentMethod?: PaymentMethod;
};

export interface PosBatchDTO {
  id: string;
  batchNumber: string;
  expiryDate: string;
  remainingQty: number;
  daysUntilExpiry: number;
  createdAt: string;
}

export interface PosMedicineDTO {
  id: string;
  code: string;
  barcode: string | null;
  name: string;
  activeIngredient: string;
  unit: string;
  units: MedicineUnitDTO[];
  sellPrice: number;
  minStock: number;
  validStock: number;
  expiredStock: number;
  validBatches: PosBatchDTO[];
}

export interface SaleInvoiceItemDTO {
  id: string;
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  medicineUnit: string;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  unitPrice: number;
  unitCost?: number;
  subtotal: number;
  unitName?: string | null;
  conversionRate: number;
  inputQuantity?: number | null;
}

export interface SaleInvoiceDTO {
  id: string;
  code: string;
  customerId: string | null;
  customerName: string;
  customerPhone?: string | null;
  saleDate: string;
  subtotalAmount: number;
  discountAmount: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  status: InvoiceStatus;
  voidedAt: string | null;
  voidReason: string | null;
  voidedByName?: string | null;
  note: string | null;
  createdByName?: string | null;
  items: SaleInvoiceItemDTO[];
}

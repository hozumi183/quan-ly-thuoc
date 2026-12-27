import { z } from "zod";

const phoneField = z
  .string()
  .trim()
  .max(30, "Số điện thoại tối đa 30 ký tự")
  .optional()
  .nullable()
  .transform((v) => {
    if (!v) return null;
    const cleaned = v.replace(/\s+/g, "");
    return cleaned.length > 0 ? cleaned : null;
  })
  .refine(
    (v) => v === null || /^[0-9+\-().]{7,20}$/.test(v),
    "Số điện thoại không hợp lệ (7–20 ký tự số)"
  );

const noteField = z
  .string()
  .trim()
  .max(500, "Ghi chú tối đa 500 ký tự")
  .optional()
  .nullable()
  .transform((v) => {
    if (!v) return null;
    const trimmed = v.trim();
    return trimmed.length > 0 ? trimmed : null;
  });

export const createCustomerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Tên khách hàng phải có ít nhất 2 ký tự")
    .max(150, "Tên khách hàng tối đa 150 ký tự"),
  phone: phoneField,
  note: noteField,
});

export const updateCustomerSchema = z.object({
  id: z.string().min(1, "Thiếu mã định danh khách hàng").max(50),
  name: z
    .string()
    .trim()
    .min(2, "Tên khách hàng phải có ít nhất 2 ký tự")
    .max(150, "Tên khách hàng tối đa 150 ký tự"),
  phone: phoneField,
  note: noteField,
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;

export interface CustomerDTO {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  invoiceCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerInvoiceHistoryItemDTO {
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  medicineUnit: string;
  /** Tổng số lượng theo đơn vị gốc (base unit) */
  quantity: number;
  /** Tên đơn vị đã chọn lúc mua (VD: "Hộp", "Vỉ", hoặc đơn vị gốc) */
  unitName: string;
  /** Hệ số quy đổi về đơn vị gốc (>= 1) */
  conversionRate: number;
  /** Số lượng theo đơn vị đã chọn lúc mua */
  inputQuantity: number;
  /** Đơn giá theo đúng đơn vị đã chọn lúc mua */
  unitPrice: number;
  subtotal: number;
}

export interface CustomerInvoiceHistoryDTO {
  id: string;
  code: string;
  saleDate: string;
  subtotalAmount: number;
  discountAmount: number;
  totalAmount: number;
  paymentMethod: "CASH" | "TRANSFER";
  note: string | null;
  items: CustomerInvoiceHistoryItemDTO[];
}

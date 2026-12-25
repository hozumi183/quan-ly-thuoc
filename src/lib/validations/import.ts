import { z } from "zod";

export const RECEIPT_TYPES = ["IMPORT", "OPENING_STOCK", "AUDIT"] as const;
export type ImportReceiptType = (typeof RECEIPT_TYPES)[number];

export const CREATABLE_RECEIPT_TYPES = ["IMPORT", "OPENING_STOCK"] as const;
export type CreatableReceiptType = (typeof CREATABLE_RECEIPT_TYPES)[number];

export const RECEIPT_TYPE_LABELS: Record<ImportReceiptType, string> = {
  IMPORT: "Nhập hàng mới",
  OPENING_STOCK: "Tồn đầu kỳ",
  AUDIT: "Kiểm kê điều chỉnh",
};

export const importItemInputSchema = z.object({
  medicineId: z.string().min(1, "Vui lòng chọn thuốc"),
  batchNumber: z
    .string()
    .trim()
    .min(1, "Số lô (Batch) là bắt buộc")
    .max(50, "Số lô quá dài")
    .transform((v) => v.toUpperCase()),
  expiryDate: z
    .string()
    .min(1, "Hạn sử dụng là bắt buộc")
    .refine((val) => !Number.isNaN(Date.parse(val)), "Hạn sử dụng không hợp lệ"),
  quantity: z.coerce
    .number()
    .int("Số lượng phải là số nguyên")
    .min(1, "Số lượng nhập phải lớn hơn 0"),
  unitPrice: z.coerce
    .number()
    .int("Giá nhập phải là số nguyên (VNĐ)")
    .min(0, "Giá nhập không được âm"),
});

export const createImportReceiptSchema = z
  .object({
    type: z.enum(CREATABLE_RECEIPT_TYPES).optional().default("IMPORT"),
    supplierId: z.string().optional().nullable(),
    supplierName: z
      .string()
      .trim()
      .max(150, "Tên nhà cung cấp quá dài")
      .optional()
      .default(""),
    importDate: z.string().optional(),
    note: z.string().trim().max(500).optional().nullable(),
    items: z
      .array(importItemInputSchema)
      .min(1, "Phiếu nhập phải có ít nhất 1 dòng thuốc"),
  })
  .superRefine((data, ctx) => {
    if (data.type === "IMPORT" && data.supplierName.trim().length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["supplierName"],
        message: "Vui lòng chọn hoặc nhập tên nhà cung cấp",
      });
    }
  });

export type CreateImportReceiptInput = Omit<
  z.infer<typeof createImportReceiptSchema>,
  "type" | "supplierName"
> & {
  type?: CreatableReceiptType;
  supplierName?: string;
};

export interface ImportReceiptItemDTO {
  id: string;
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  medicineUnit: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface ImportReceiptDTO {
  id: string;
  code: string;
  type: ImportReceiptType;
  supplierId: string | null;
  supplierName: string;
  importDate: string;
  totalAmount: number;
  note: string | null;
  createdAt: string;
  items: ImportReceiptItemDTO[];
}

export interface SupplierDTO {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
}

export interface MedicineOptionDTO {
  id: string;
  code: string;
  name: string;
  activeIngredient: string;
  unit: string;
  importPrice: number;
}

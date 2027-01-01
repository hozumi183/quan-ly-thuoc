import { z } from "zod";
import {
  formatDateKeyVn,
  getTodayDateOnlyUtc,
  isValidCalendarDate,
  normalizeExpiryDateUtc,
} from "@/lib/date-vn";
import type { MedicineUnitDTO } from "@/lib/validations/medicine";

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
  medicineId: z.string().min(1, "Vui lòng chọn thuốc").max(50, "Mã định danh thuốc không hợp lệ"),
  batchNumber: z
    .string()
    .trim()
    .max(50, "Số lô quá dài")
    .optional()
    .default("")
    .transform((v) => {
      const cleaned = v.trim();
      if (!cleaned || /^[-—–\s]+$/.test(cleaned)) {
        return "KHONG-LO";
      }
      return cleaned.toUpperCase();
    }),
  expiryDate: z
    .string()
    .min(1, "Hạn sử dụng là bắt buộc")
    .max(40, "Hạn sử dụng không hợp lệ")
    .refine((val) => {
      const trimmed = val.trim();
      const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
      if (ymd) {
        return isValidCalendarDate(
          Number(ymd[1]),
          Number(ymd[2]),
          Number(ymd[3])
        );
      }
      return !Number.isNaN(Date.parse(trimmed));
    }, "Hạn sử dụng không hợp lệ"),
  quantity: z.coerce
    .number()
    .int("Số lượng phải là số nguyên")
    .min(1, "Số lượng nhập phải lớn hơn 0")
    .max(1_000_000, "Số lượng nhập tối đa 1.000.000"),
  unitPrice: z.coerce
    .number()
    .int("Giá nhập phải là số nguyên (VNĐ)")
    .min(0, "Giá nhập không được âm")
    .max(1_000_000_000, "Giá nhập tối đa 1.000.000.000 VNĐ"),
  unitName: z
    .string()
    .trim()
    .max(30, "Tên đơn vị quá dài")
    .optional()
    .nullable(),
  conversionRate: z.coerce
    .number()
    .int("Hệ số quy đổi phải là số nguyên")
    .min(1, "Hệ số quy đổi phải >= 1")
    .max(100_000, "Hệ số quy đổi quá lớn")
    .optional(),
});

export const createImportReceiptSchema = z
  .object({
    type: z.enum(CREATABLE_RECEIPT_TYPES).optional().default("IMPORT"),
    supplierId: z.string().max(50).optional().nullable(),
    supplierName: z
      .string()
      .trim()
      .max(150, "Tên nhà cung cấp quá dài")
      .optional()
      .default(""),
    importDate: z.string().max(40).optional(),
    note: z.string().trim().max(500).optional().nullable(),
    items: z
      .array(importItemInputSchema)
      .min(1, "Phiếu nhập phải có ít nhất 1 dòng thuốc")
      .max(200, "Mỗi phiếu nhập tối đa 200 dòng thuốc"),
  })
  .superRefine((data, ctx) => {
    if (data.type === "IMPORT" && data.supplierName.trim().length < 2) {
      ctx.addIssue({
        code: "custom",
        path: ["supplierName"],
        message: "Vui lòng chọn hoặc nhập tên nhà cung cấp",
      });
    }

    const todayExpiry = getTodayDateOnlyUtc();
    const seenBatchKeys = new Set<string>();

    data.items.forEach((item, idx) => {
      const expiryUtc = normalizeExpiryDateUtc(item.expiryDate);

      // Chặn nhập hàng đã hết hạn đối với phiếu nhập hàng mới (IMPORT)
      if (data.type === "IMPORT" && expiryUtc < todayExpiry) {
        ctx.addIssue({
          code: "custom",
          path: ["items", idx, "expiryDate"],
          message: `Dòng ${idx + 1}: Không được nhập lô "${item.batchNumber}" đã hết hạn sử dụng vào phiếu nhập hàng mới.`,
        });
      }

      // Chặn trùng (Thuốc, Số lô, HSD) trong cùng một phiếu
      const key = `${item.medicineId}|${item.batchNumber.trim().toUpperCase()}|${formatDateKeyVn(expiryUtc, "-")}`;
      if (seenBatchKeys.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", idx, "batchNumber"],
          message: `Dòng ${idx + 1}: Trùng lặp cùng Thuốc, Số lô "${item.batchNumber}" và Hạn sử dụng trong cùng phiếu. Vui lòng gộp số lượng lại.`,
        });
      }
      seenBatchKeys.add(key);
    });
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
  unitName?: string | null;
  conversionRate: number;
  inputQuantity?: number | null;
  inputUnitPrice?: number;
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
  createdByName?: string | null;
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
  barcode?: string | null;
  name: string;
  activeIngredient: string;
  unit: string;
  importPrice: number;
  units?: MedicineUnitDTO[];
}

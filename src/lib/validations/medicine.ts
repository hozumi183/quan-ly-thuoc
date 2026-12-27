import { z } from "zod";

export const COMMON_UNITS = [
  "Hộp",
  "Vỉ",
  "Viên",
  "Chai",
  "Lọ",
  "Tuýp",
  "Gói",
  "Ống",
] as const;

export const medicineSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Mã thuốc phải có ít nhất 2 ký tự")
    .max(30, "Mã thuốc không được vượt quá 30 ký tự")
    .transform((v) => v.toUpperCase()),
  barcode: z
    .string()
    .trim()
    .max(64, "Mã vạch không được vượt quá 64 ký tự")
    .optional()
    .nullable()
    .transform((v) => {
      if (!v) return null;
      const cleaned = v.replace(/\s+/g, "");
      return cleaned.length > 0 ? cleaned : null;
    }),
  name: z
    .string()
    .trim()
    .min(2, "Tên thuốc phải có ít nhất 2 ký tự")
    .max(150, "Tên thuốc quá dài"),
  activeIngredient: z
    .string()
    .trim()
    .min(2, "Hoạt chất phải có ít nhất 2 ký tự")
    .max(200, "Tên hoạt chất quá dài"),
  unit: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập đơn vị tính")
    .max(30, "Đơn vị tính quá dài"),
  importPrice: z.coerce
    .number()
    .int("Giá nhập phải là số nguyên (VNĐ)")
    .min(0, "Giá nhập không được âm")
    .max(100_000_000, "Giá nhập tối đa 100.000.000 VNĐ"),
  sellPrice: z.coerce
    .number()
    .int("Giá bán phải là số nguyên (VNĐ)")
    .min(0, "Giá bán không được âm")
    .max(100_000_000, "Giá bán tối đa 100.000.000 VNĐ"),
  minStock: z.coerce
    .number()
    .int("Ngưỡng tồn tối thiểu phải là số nguyên")
    .min(0, "Ngưỡng tồn tối thiểu không được âm")
    .max(1_000_000, "Ngưỡng tồn tối thiểu tối đa 1.000.000"),
});

export type MedicineInput = z.infer<typeof medicineSchema>;

export type StockStatus = "in_stock" | "low_stock" | "out_of_stock";

export interface MedicineBatchDTO {
  id: string;
  batchNumber: string;
  expiryDate: string;
  initialQty: number;
  remainingQty: number;
  importPrice?: number;
  isExpired: boolean;
  isExpiringSoon: boolean;
  daysUntilExpiry: number;
}

export interface MedicineWithStockDTO {
  id: string;
  code: string;
  barcode: string | null;
  name: string;
  activeIngredient: string;
  unit: string;
  importPrice?: number;
  sellPrice: number;
  minStock: number;
  isActive: boolean;
  hasActivity: boolean;
  validStock: number;
  expiredStock: number;
  nearestExpiryDate: string | null;
  nearestDaysUntilExpiry: number | null;
  stockStatus: StockStatus;
  batches: MedicineBatchDTO[];
  createdAt: string;
  updatedAt: string;
}

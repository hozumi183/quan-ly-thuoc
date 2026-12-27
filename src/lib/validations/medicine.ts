import { z } from "zod";

export const COMMON_UNITS = [
  "Viên",
  "Gói",
  "Ống",
  "Vỉ",
  "Chai",
  "Lọ",
  "Tuýp",
  "Hộp",
] as const;

export const MAX_CONVERSION_UNITS = 3;

export const medicineUnitInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tên đơn vị quy đổi")
    .max(30, "Tên đơn vị quy đổi quá dài"),
  conversionRate: z.coerce
    .number()
    .int("Hệ số quy đổi phải là số nguyên")
    .min(2, "Hệ số quy đổi phải lớn hơn 1")
    .max(100_000, "Hệ số quy đổi tối đa 100.000"),
  sellPrice: z.coerce
    .number()
    .int("Giá bán đơn vị quy đổi phải là số nguyên (VNĐ)")
    .min(0, "Giá bán không được âm")
    .max(100_000_000, "Giá bán tối đa 100.000.000 VNĐ"),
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
});

export type MedicineUnitInput = z.infer<typeof medicineUnitInputSchema>;

export const medicineSchema = z
  .object({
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
      .min(1, "Vui lòng nhập đơn vị cơ bản")
      .max(30, "Đơn vị cơ bản quá dài"),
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
    units: z
      .array(medicineUnitInputSchema)
      .max(
        MAX_CONVERSION_UNITS,
        `Tối đa ${MAX_CONVERSION_UNITS} đơn vị quy đổi cho mỗi thuốc`
      )
      .optional()
      .default([]),
  })
  .superRefine((data, ctx) => {
    const baseUnitLower = data.unit.trim().toLowerCase();
    const seenNames = new Set<string>();
    const seenBarcodes = new Set<string>();

    if (data.barcode) {
      seenBarcodes.add(data.barcode.toLowerCase());
    }

    data.units.forEach((u, idx) => {
      const nameLower = u.name.trim().toLowerCase();
      if (nameLower === baseUnitLower) {
        ctx.addIssue({
          code: "custom",
          path: ["units", idx, "name"],
          message: `Đơn vị quy đổi "${u.name}" không được trùng với đơn vị cơ bản "${data.unit}".`,
        });
      }
      if (seenNames.has(nameLower)) {
        ctx.addIssue({
          code: "custom",
          path: ["units", idx, "name"],
          message: `Tên đơn vị quy đổi "${u.name}" bị trùng lặp.`,
        });
      }
      seenNames.add(nameLower);

      if (u.barcode) {
        const bcLower = u.barcode.toLowerCase();
        if (seenBarcodes.has(bcLower)) {
          ctx.addIssue({
            code: "custom",
            path: ["units", idx, "barcode"],
            message: `Mã vạch "${u.barcode}" của đơn vị "${u.name}" bị trùng với mã vạch khác của cùng thuốc.`,
          });
        }
        seenBarcodes.add(bcLower);
      }
    });
  });

export type MedicineInput = z.infer<typeof medicineSchema>;

export type StockStatus = "in_stock" | "low_stock" | "out_of_stock";

export interface MedicineUnitDTO {
  id: string;
  name: string;
  conversionRate: number;
  sellPrice: number;
  barcode: string | null;
}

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
  units: MedicineUnitDTO[];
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

import { z } from "zod";
import type { MedicineUnitDTO } from "@/lib/validations/medicine";

export const doseComboItemInputSchema = z.object({
  medicineId: z
    .string()
    .trim()
    .min(1, "Vui lòng chọn thuốc")
    .max(50, "Mã định danh thuốc không hợp lệ"),
  quantity: z.coerce
    .number()
    .int("Số lượng mỗi liều phải là số nguyên")
    .min(1, "Số lượng mỗi liều phải lớn hơn 0")
    .max(10_000, "Số lượng mỗi liều quá lớn"),
  unitName: z
    .string()
    .trim()
    .max(30, "Tên đơn vị quá dài")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  conversionRate: z.coerce
    .number()
    .int("Hệ số quy đổi phải là số nguyên")
    .min(1, "Hệ số quy đổi phải >= 1")
    .max(100_000, "Hệ số quy đổi quá lớn")
    .optional()
    .default(1),
});

export const doseComboSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Tên đơn liều mẫu phải có ít nhất 2 ký tự")
      .max(150, "Tên đơn liều mẫu quá dài"),
    description: z
      .string()
      .trim()
      .max(600, "Hướng dẫn uống tối đa 600 ký tự")
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null)),
    isActive: z.boolean().optional().default(true),
    items: z
      .array(doseComboItemInputSchema)
      .min(1, "Đơn liều mẫu phải có ít nhất 1 loại thuốc")
      .max(50, "Mỗi đơn liều mẫu tối đa 50 loại thuốc"),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    data.items.forEach((item, idx) => {
      if (seen.has(item.medicineId)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", idx, "medicineId"],
          message: `Dòng ${idx + 1}: Thuốc bị trùng lặp trong cùng đơn liều mẫu. Vui lòng gộp số lượng lại.`,
        });
      }
      seen.add(item.medicineId);
    });
  });

export const updateDoseComboWithIdSchema = doseComboSchema.extend({
  id: z.string().trim().min(1, "Thiếu mã đơn liều mẫu"),
});

export type DoseComboInput = z.infer<typeof doseComboSchema>;

export interface DoseComboItemDTO {
  id: string;
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  medicineActiveIngredient: string;
  medicineUnit: string;
  medicineSellPrice: number;
  medicineIsActive: boolean;
  medicineUnits: MedicineUnitDTO[];
  /** Số lượng theo đơn vị gốc cho 1 liều / 1 ngày */
  quantity: number;
  /** Tên đơn vị quy đổi nếu cấu hình theo đơn vị quy đổi (null = đơn vị gốc) */
  unitName: string | null;
  conversionRate: number;
  /** Số lượng hiển thị theo đơn vị đã chọn (VD: 4 Viên hoặc 1 Vỉ) */
  displayQuantity: number;
  /** Đơn giá ước tính của 1 ngày/1 liều cho thuốc này */
  estimatedDayPrice: number;
}

export interface DoseComboDTO {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
  estimatedDayTotal: number;
  createdAt: string;
  updatedAt: string;
  items: DoseComboItemDTO[];
}

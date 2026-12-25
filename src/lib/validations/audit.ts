import { z } from "zod";

export const auditItemInputSchema = z.object({
  batchId: z.string().min(1, "Thiếu thông tin lô thuốc"),
  actualQty: z.coerce
    .number()
    .int("Tồn thực tế phải là số nguyên")
    .min(0, "Tồn thực tế không được âm"),
  reason: z.string().trim().max(200, "Lý do quá dài").optional().nullable(),
});

export const createAuditSchema = z
  .object({
    auditDate: z.string().optional(),
    note: z.string().trim().max(500, "Ghi chú quá dài").optional().nullable(),
    items: z
      .array(auditItemInputSchema)
      .min(1, "Phiếu kiểm kê phải có ít nhất 1 lô thuốc"),
  })
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    data.items.forEach((item, idx) => {
      if (seen.has(item.batchId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["items", idx, "batchId"],
          message: "Không được kiểm kê trùng lặp cùng một lô thuốc trong một phiếu",
        });
      }
      seen.add(item.batchId);
    });
  });

export type CreateAuditInput = z.infer<typeof createAuditSchema>;

export interface AuditBatchDTO {
  batchId: string;
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  unit: string;
  batchNumber: string;
  expiryDate: string;
  systemQty: number;
  importPrice: number;
  isExpired: boolean;
  daysUntilExpiry: number;
}

export interface InventoryAuditItemDTO {
  id: string;
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  unit: string;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  systemQty: number;
  actualQty: number;
  differenceQty: number;
  unitCost: number;
  differenceValue: number;
  reason: string | null;
}

export interface InventoryAuditDTO {
  id: string;
  code: string;
  auditDate: string;
  note: string | null;
  totalItems: number;
  totalDifferenceQty: number;
  totalDifferenceValue: number;
  createdAt: string;
  items: InventoryAuditItemDTO[];
}

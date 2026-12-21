import { z } from "zod";

export const saleItemInputSchema = z.object({
  medicineId: z.string().min(1, "Vui lòng chọn thuốc"),
  quantity: z.coerce
    .number()
    .int("Số lượng bán phải là số nguyên")
    .min(1, "Số lượng bán phải lớn hơn 0"),
});

export const createSaleInvoiceSchema = z.object({
  customerName: z
    .string()
    .trim()
    .max(150, "Tên khách hàng quá dài")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : "Khách lẻ")),
  note: z.string().trim().max(500).optional().nullable(),
  items: z
    .array(saleItemInputSchema)
    .min(1, "Hóa đơn phải có ít nhất 1 mặt hàng thuốc"),
});

export type CreateSaleInvoiceInput = z.infer<typeof createSaleInvoiceSchema>;

export interface PosBatchDTO {
  id: string;
  batchNumber: string;
  expiryDate: string;
  remainingQty: number;
  daysUntilExpiry: number;
}

export interface PosMedicineDTO {
  id: string;
  code: string;
  name: string;
  activeIngredient: string;
  unit: string;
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
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface SaleInvoiceDTO {
  id: string;
  code: string;
  customerName: string;
  saleDate: string;
  totalAmount: number;
  note: string | null;
  items: SaleInvoiceItemDTO[];
}

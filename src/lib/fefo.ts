import { normalizeExpiryDateUtc } from "@/lib/date-vn";

export interface FefoBatchCandidate {
  id: string;
  batchNumber: string;
  expiryDate: Date | string;
  remainingQty: number;
  createdAt?: Date | string;
}

export interface FefoAllocation {
  batchId: string;
  batchNumber: string;
  expiryDate: Date;
  quantity: number;
}

export class FefoInsufficientStockError extends Error {
  readonly available: number;
  readonly requested: number;

  constructor(
    medicineLabel: string,
    unit: string,
    available: number,
    requested: number
  ) {
    super(
      `Thuốc "${medicineLabel}" không đủ tồn kho khả dụng (chỉ còn ${available} ${unit}, yêu cầu ${requested} ${unit}).`
    );
    this.name = "FefoInsufficientStockError";
    this.available = available;
    this.requested = requested;
  }
}

function toDate(d: Date | string): Date {
  return d instanceof Date ? d : new Date(d);
}

/**
 * Phân bổ số lượng xuất kho theo nguyên tắc FEFO (First Expired, First Out):
 * - Chỉ xét các lô còn hạn (expiryDate >= startOfToday) và remainingQty > 0.
 * - Ưu tiên trừ từ lô có hạn sử dụng gần nhất trước.
 * - Ném lỗi FefoInsufficientStockError nếu vượt quá tồn khả dụng.
 */
export function allocateFefoBatches(
  batches: FefoBatchCandidate[],
  requestedQty: number,
  startOfToday: Date,
  medicineLabel = "Thuốc",
  unit = "đơn vị"
): {
  allocations: FefoAllocation[];
  totalAvailable: number;
  remainingAfter: number;
} {
  if (!Number.isInteger(requestedQty) || requestedQty <= 0) {
    throw new Error("Số lượng bán phải là số nguyên lớn hơn 0.");
  }

  const todayUtc = normalizeExpiryDateUtc(startOfToday);

  const validBatches = batches
    .map((b) => ({
      ...b,
      expiryDateObj: normalizeExpiryDateUtc(b.expiryDate),
      createdAtObj: b.createdAt ? toDate(b.createdAt) : new Date(0),
    }))
    .filter((b) => b.remainingQty > 0 && b.expiryDateObj >= todayUtc)
    .sort((a, b) => {
      const diff = a.expiryDateObj.getTime() - b.expiryDateObj.getTime();
      if (diff !== 0) return diff;
      const createdDiff = a.createdAtObj.getTime() - b.createdAtObj.getTime();
      if (createdDiff !== 0) return createdDiff;
      return a.id.localeCompare(b.id);
    });

  const totalAvailable = validBatches.reduce((sum, b) => sum + b.remainingQty, 0);

  if (requestedQty > totalAvailable) {
    throw new FefoInsufficientStockError(
      medicineLabel,
      unit,
      totalAvailable,
      requestedQty
    );
  }

  let remainingToFulfill = requestedQty;
  const allocations: FefoAllocation[] = [];

  for (const batch of validBatches) {
    if (remainingToFulfill <= 0) break;
    const take = Math.min(batch.remainingQty, remainingToFulfill);
    allocations.push({
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      expiryDate: batch.expiryDateObj,
      quantity: take,
    });
    remainingToFulfill -= take;
  }

  return {
    allocations,
    totalAvailable,
    remainingAfter: totalAvailable - requestedQty,
  };
}

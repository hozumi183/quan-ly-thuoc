import { prisma } from "@/lib/prisma";
import {
  getDaysBetweenUtc,
  getTodayDateOnlyUtc,
  normalizeExpiryDateUtc,
} from "@/lib/date-vn";

export type OpeningStockExpiryFilter = "all" | "expiring" | "expired";

export interface OpeningStockRowDTO {
  id: string;
  receiptCode: string;
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  unit: string;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  currentRemainingQty: number;
  importDate: string;
  note: string | null;
  daysUntilExpiry: number;
  isExpired: boolean;
}

export interface OpeningStockSummaryDTO {
  medicineCount: number;
  batchCount: number;
  totalQty: number;
  totalValue: number;
}

export interface OpeningStockReportDTO {
  rows: OpeningStockRowDTO[];
  summary: OpeningStockSummaryDTO;
  overallSummary: OpeningStockSummaryDTO;
}

function computeSummary(rows: OpeningStockRowDTO[]): OpeningStockSummaryDTO {
  const medicineIds = new Set<string>();
  const batchIds = new Set<string>();
  let totalQty = 0;
  let totalValue = 0;

  for (const r of rows) {
    medicineIds.add(r.medicineId);
    batchIds.add(r.batchId);
    totalQty += r.quantity;
    totalValue += r.subtotal;
  }

  return {
    medicineCount: medicineIds.size,
    batchCount: batchIds.size,
    totalQty,
    totalValue,
  };
}

export async function getOpeningStockReport(filters?: {
  q?: string;
  expiry?: OpeningStockExpiryFilter;
}): Promise<OpeningStockReportDTO> {
  const todayExpiry = getTodayDateOnlyUtc();

  const items = await prisma.importItem.findMany({
    where: {
      receipt: {
        type: "OPENING_STOCK",
      },
    },
    include: {
      medicine: {
        select: { code: true, name: true, unit: true },
      },
      receipt: {
        select: { code: true, importDate: true, note: true },
      },
      batch: {
        select: { remainingQty: true },
      },
    },
    orderBy: [{ receipt: { importDate: "desc" } }, { id: "desc" }],
  });

  const allRows: OpeningStockRowDTO[] = items.map((item) => {
    const batchExpiry = normalizeExpiryDateUtc(item.expiryDate);
    const daysUntilExpiry = getDaysBetweenUtc(todayExpiry, batchExpiry);
    const isExpired = batchExpiry < todayExpiry;

    return {
      id: item.id,
      receiptCode: item.receipt.code,
      medicineId: item.medicineId,
      medicineCode: item.medicine.code,
      medicineName: item.medicine.name,
      unit: item.medicine.unit,
      batchId: item.batchId,
      batchNumber: item.batchNumber,
      expiryDate: item.expiryDate.toISOString(),
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      subtotal: Number(item.subtotal),
      currentRemainingQty: item.batch.remainingQty,
      importDate: item.receipt.importDate.toISOString(),
      note: item.receipt.note,
      daysUntilExpiry,
      isExpired,
    };
  });

  const overallSummary = computeSummary(allRows);

  const q = filters?.q?.trim().toLowerCase() ?? "";
  const expiry = filters?.expiry ?? "all";

  const filteredRows = allRows.filter((row) => {
    if (expiry === "expiring") {
      if (row.isExpired || row.daysUntilExpiry > 60) return false;
    } else if (expiry === "expired") {
      if (!row.isExpired) return false;
    }

    if (!q) return true;
    return (
      row.medicineName.toLowerCase().includes(q) ||
      row.medicineCode.toLowerCase().includes(q) ||
      row.batchNumber.toLowerCase().includes(q) ||
      row.receiptCode.toLowerCase().includes(q)
    );
  });

  const summary = computeSummary(filteredRows);

  return {
    rows: filteredRows,
    summary,
    overallSummary,
  };
}

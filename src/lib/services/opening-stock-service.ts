import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  addDaysUtc,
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

interface OverallSummarySqlRow {
  medicineCount: bigint | number;
  batchCount: bigint | number;
  totalQty: bigint | number;
  totalValue: bigint | number;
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
  const in60DaysExpiry = addDaysUtc(todayExpiry, 60);
  const q = filters?.q?.trim() ?? "";
  const expiry = filters?.expiry ?? "all";

  const expiryWhere: Prisma.ImportItemWhereInput =
    expiry === "expired"
      ? { expiryDate: { lt: todayExpiry } }
      : expiry === "expiring"
        ? { expiryDate: { gte: todayExpiry, lte: in60DaysExpiry } }
        : {};

  const where: Prisma.ImportItemWhereInput = {
    receipt: {
      type: "OPENING_STOCK",
    },
    ...expiryWhere,
    ...(q
      ? {
          OR: [
            { batchNumber: { contains: q, mode: "insensitive" } },
            { medicine: { name: { contains: q, mode: "insensitive" } } },
            { medicine: { code: { contains: q, mode: "insensitive" } } },
            { receipt: { code: { contains: q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [items, overallRows] = await Promise.all([
    prisma.importItem.findMany({
      where,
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
    }),
    // Tính tổng quan tồn đầu kỳ bằng 1 câu SQL aggregate thay vì tải toàn bộ bảng lên RAM
    prisma.$queryRaw<OverallSummarySqlRow[]>`
      SELECT
        COUNT(DISTINCT i."medicineId") AS "medicineCount",
        COUNT(DISTINCT i."batchId") AS "batchCount",
        COALESCE(SUM(i."quantity"), 0) AS "totalQty",
        COALESCE(SUM(i."subtotal"), 0) AS "totalValue"
      FROM "ImportItem" i
      INNER JOIN "ImportReceipt" r ON r."id" = i."receiptId"
      WHERE r."type" = 'OPENING_STOCK'
    `,
  ]);

  const rows: OpeningStockRowDTO[] = items.map((item) => {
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

  const summary = computeSummary(rows);
  const overallRow = overallRows[0];
  const overallSummary: OpeningStockSummaryDTO = overallRow
    ? {
        medicineCount: Number(overallRow.medicineCount),
        batchCount: Number(overallRow.batchCount),
        totalQty: Number(overallRow.totalQty),
        totalValue: Number(overallRow.totalValue),
      }
    : { medicineCount: 0, batchCount: 0, totalQty: 0, totalValue: 0 };

  return {
    rows,
    summary,
    overallSummary,
  };
}

import { prisma } from "@/lib/prisma";

export interface TransactionFilterParams {
  q?: string;
  type?: string;
  from?: string;
  to?: string;
}

export interface StockTransactionDTO {
  id: string;
  type: "IMPORT" | "EXPORT";
  referenceCode: string;
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  medicineUnit: string;
  batchNumber: string;
  expiryDate: string;
  quantityChange: number;
  unitPrice: number;
  totalAmount: number;
  balanceAfter: number;
  note: string | null;
  createdAt: string;
}

export interface TransactionSummaryDTO {
  totalCount: number;
  importCount: number;
  exportCount: number;
  totalImportAmount: number;
  totalExportAmount: number;
}

function parseDateBoundary(
  dateStr: string | undefined,
  endOfDay: boolean
): Date | undefined {
  if (!dateStr) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  return endOfDay
    ? new Date(year, month, day, 23, 59, 59, 999)
    : new Date(year, month, day, 0, 0, 0, 0);
}

export async function getFilteredTransactions(
  filters?: TransactionFilterParams
): Promise<{
  transactions: StockTransactionDTO[];
  summary: TransactionSummaryDTO;
}> {
  const fromDate = parseDateBoundary(filters?.from, false);
  const toDate = parseDateBoundary(filters?.to, true);
  const typeFilter =
    filters?.type === "IMPORT" || filters?.type === "EXPORT"
      ? filters.type
      : undefined;

  const createdAtFilter: { gte?: Date; lte?: Date } = {};
  if (fromDate) createdAtFilter.gte = fromDate;
  if (toDate) createdAtFilter.lte = toDate;

  const rows = await prisma.stockTransaction.findMany({
    where: {
      ...(typeFilter ? { type: typeFilter } : {}),
      ...(Object.keys(createdAtFilter).length > 0
        ? { createdAt: createdAtFilter }
        : {}),
    },
    include: {
      medicine: {
        select: {
          code: true,
          name: true,
          activeIngredient: true,
          unit: true,
        },
      },
      batch: {
        select: {
          batchNumber: true,
          expiryDate: true,
        },
      },
    },
    orderBy: [{ createdAt: "desc" }],
    take: 500,
  });

  const q = filters?.q?.trim().toLowerCase() ?? "";

  const filteredRows = q
    ? rows.filter(
        (r) =>
          r.medicine.name.toLowerCase().includes(q) ||
          r.medicine.code.toLowerCase().includes(q) ||
          r.medicine.activeIngredient.toLowerCase().includes(q) ||
          r.referenceCode.toLowerCase().includes(q) ||
          r.batch.batchNumber.toLowerCase().includes(q) ||
          (r.note?.toLowerCase().includes(q) ?? false)
      )
    : rows;

  let importCount = 0;
  let exportCount = 0;
  let totalImportAmount = 0;
  let totalExportAmount = 0;

  const transactions: StockTransactionDTO[] = filteredRows.map((r) => {
    const type: "IMPORT" | "EXPORT" = r.type === "IMPORT" ? "IMPORT" : "EXPORT";
    if (type === "IMPORT") {
      importCount++;
      totalImportAmount += r.totalAmount;
    } else {
      exportCount++;
      totalExportAmount += r.totalAmount;
    }

    return {
      id: r.id,
      type,
      referenceCode: r.referenceCode,
      medicineId: r.medicineId,
      medicineCode: r.medicine.code,
      medicineName: r.medicine.name,
      medicineUnit: r.medicine.unit,
      batchNumber: r.batch.batchNumber,
      expiryDate: r.batch.expiryDate.toISOString(),
      quantityChange: r.quantityChange,
      unitPrice: r.unitPrice,
      totalAmount: r.totalAmount,
      balanceAfter: r.balanceAfter,
      note: r.note,
      createdAt: r.createdAt.toISOString(),
    };
  });

  return {
    transactions,
    summary: {
      totalCount: transactions.length,
      importCount,
      exportCount,
      totalImportAmount,
      totalExportAmount,
    },
  };
}

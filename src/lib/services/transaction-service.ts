import { prisma } from "@/lib/prisma";

export type StockTransactionType =
  | "IMPORT"
  | "OPENING_STOCK"
  | "AUDIT"
  | "EXPORT";

export const TRANSACTION_TYPE_LABELS: Record<StockTransactionType, string> = {
  IMPORT: "Nhập hàng mới",
  OPENING_STOCK: "Tồn đầu kỳ",
  AUDIT: "Kiểm kê điều chỉnh",
  EXPORT: "Xuất bán",
};

export interface TransactionFilterParams {
  q?: string;
  type?: string;
  from?: string;
  to?: string;
}

export interface StockTransactionDTO {
  id: string;
  type: StockTransactionType;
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
  openingCount: number;
  auditCount: number;
  exportCount: number;
  totalImportAmount: number; // Chỉ tính IMPORT (Nhập hàng mới)
  totalOpeningAmount: number; // Chỉ tính OPENING_STOCK (Tồn đầu kỳ)
  totalAuditAmount: number; // Chỉ tính AUDIT (Kiểm kê điều chỉnh, có dấu ±)
  totalExportAmount: number; // Chỉ tính EXPORT (Xuất bán)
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

function normalizeTxType(raw: string): StockTransactionType {
  if (raw === "OPENING_STOCK" || raw === "AUDIT" || raw === "EXPORT") {
    return raw;
  }
  return "IMPORT";
}

export async function getFilteredTransactions(
  filters?: TransactionFilterParams
): Promise<{
  transactions: StockTransactionDTO[];
  summary: TransactionSummaryDTO;
}> {
  const fromDate = parseDateBoundary(filters?.from, false);
  const toDate = parseDateBoundary(filters?.to, true);

  let typeWhere: string | { in: string[] } | undefined;
  if (
    filters?.type === "IMPORT" ||
    filters?.type === "OPENING_STOCK" ||
    filters?.type === "AUDIT" ||
    filters?.type === "EXPORT"
  ) {
    typeWhere = filters.type;
  } else if (filters?.type === "ALL_INBOUND") {
    typeWhere = { in: ["IMPORT", "OPENING_STOCK", "AUDIT"] };
  } else if (filters?.type === "OPENING_AND_AUDIT") {
    typeWhere = { in: ["OPENING_STOCK", "AUDIT"] };
  }

  const createdAtFilter: { gte?: Date; lte?: Date } = {};
  if (fromDate) createdAtFilter.gte = fromDate;
  if (toDate) createdAtFilter.lte = toDate;

  const rows = await prisma.stockTransaction.findMany({
    where: {
      ...(typeWhere ? { type: typeWhere } : {}),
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
  let openingCount = 0;
  let auditCount = 0;
  let exportCount = 0;
  let totalImportAmount = 0;
  let totalOpeningAmount = 0;
  let totalAuditAmount = 0;
  let totalExportAmount = 0;

  const transactions: StockTransactionDTO[] = filteredRows.map((r) => {
    const type = normalizeTxType(r.type);
    if (type === "EXPORT") {
      exportCount++;
      totalExportAmount += r.totalAmount;
    } else if (type === "OPENING_STOCK") {
      openingCount++;
      totalOpeningAmount += r.totalAmount;
    } else if (type === "AUDIT") {
      auditCount++;
      totalAuditAmount += r.totalAmount;
    } else {
      importCount++;
      totalImportAmount += r.totalAmount;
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
      openingCount,
      auditCount,
      exportCount,
      totalImportAmount,
      totalOpeningAmount,
      totalAuditAmount,
      totalExportAmount,
    },
  };
}

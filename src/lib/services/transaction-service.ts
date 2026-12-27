import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseDateBoundaryVn } from "@/lib/date-vn";
import type { UserRole } from "@/lib/validations/auth";

export type StockTransactionType =
  | "IMPORT"
  | "OPENING_STOCK"
  | "AUDIT"
  | "EXPORT"
  | "VOID";

export const TRANSACTION_TYPE_LABELS: Record<StockTransactionType, string> = {
  IMPORT: "Nhập hàng mới",
  OPENING_STOCK: "Tồn đầu kỳ",
  AUDIT: "Kiểm kê điều chỉnh",
  EXPORT: "Xuất bán",
  VOID: "Hủy hóa đơn",
};

export interface TransactionFilterParams {
  q?: string;
  type?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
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

export interface TransactionViewerContext {
  role: UserRole;
  userId: string;
}

export interface TransactionSummaryDTO {
  totalCount: number;
  importCount: number;
  openingCount: number;
  auditCount: number;
  exportCount: number;
  voidCount: number;
  totalImportAmount: number | null; // Chỉ tính IMPORT (Nhập hàng mới) — STAFF = null
  totalOpeningAmount: number | null; // Chỉ tính OPENING_STOCK (Tồn đầu kỳ) — STAFF = null
  totalAuditAmount: number | null; // Chỉ tính AUDIT (Kiểm kê điều chỉnh, có dấu ±) — STAFF = null
  totalExportAmount: number; // Doanh thu xuất bán ròng (đã trừ VOID khi không lọc riêng VOID)
  totalVoidAmount: number; // Giá trị hóa đơn đã hủy (số âm)
}

export interface TransactionPaginationDTO {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

const DEFAULT_PAGE_SIZE = 100;
const MAX_PAGE_SIZE = 500;
const EXPORT_CHUNK_SIZE = 2000;
const MAX_EXPORT_ROWS = 50000;

const TRANSACTION_INCLUDE = {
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
} satisfies Prisma.StockTransactionInclude;

type RawTransactionRow = Prisma.StockTransactionGetPayload<{
  include: typeof TRANSACTION_INCLUDE;
}>;

function normalizeTxType(raw: string): StockTransactionType {
  if (
    raw === "OPENING_STOCK" ||
    raw === "AUDIT" ||
    raw === "EXPORT" ||
    raw === "VOID"
  ) {
    return raw;
  }
  return "IMPORT";
}

function buildTransactionWhere(
  filters?: TransactionFilterParams,
  viewer?: TransactionViewerContext
): Prisma.StockTransactionWhereInput {
  const isStaff = Boolean(viewer && viewer.role !== "ADMIN");
  const fromDate = parseDateBoundaryVn(filters?.from, false);
  const toDate = parseDateBoundaryVn(filters?.to, true);

  let typeWhere: Prisma.StringFilter | string | undefined;
  if (isStaff) {
    // STAFF chỉ được xem giao dịch bán hàng/hoàn trả (EXPORT, VOID) do chính mình tạo
    if (filters?.type === "EXPORT" || filters?.type === "VOID") {
      typeWhere = filters.type;
    } else if (
      filters?.type === "IMPORT" ||
      filters?.type === "OPENING_STOCK" ||
      filters?.type === "AUDIT" ||
      filters?.type === "ALL_INBOUND" ||
      filters?.type === "OPENING_AND_AUDIT"
    ) {
      typeWhere = { in: [] };
    } else {
      typeWhere = { in: ["EXPORT", "VOID"] };
    }
  } else if (
    filters?.type === "IMPORT" ||
    filters?.type === "OPENING_STOCK" ||
    filters?.type === "AUDIT" ||
    filters?.type === "EXPORT" ||
    filters?.type === "VOID"
  ) {
    typeWhere = filters.type;
  } else if (filters?.type === "ALL_INBOUND") {
    typeWhere = { in: ["IMPORT", "OPENING_STOCK", "AUDIT"] };
  } else if (filters?.type === "OPENING_AND_AUDIT") {
    typeWhere = { in: ["OPENING_STOCK", "AUDIT"] };
  } else if (filters?.type === "EXPORT_AND_VOID") {
    typeWhere = { in: ["EXPORT", "VOID"] };
  }

  const createdAtFilter: Prisma.DateTimeFilter = {};
  if (fromDate) createdAtFilter.gte = fromDate;
  if (toDate) createdAtFilter.lte = toDate;

  const q = filters?.q?.trim() ?? "";

  return {
    ...(isStaff && viewer ? { createdById: viewer.userId } : {}),
    ...(typeWhere ? { type: typeWhere } : {}),
    ...(Object.keys(createdAtFilter).length > 0
      ? { createdAt: createdAtFilter }
      : {}),
    ...(q
      ? {
          OR: [
            { referenceCode: { contains: q, mode: "insensitive" } },
            { note: { contains: q, mode: "insensitive" } },
            { medicine: { name: { contains: q, mode: "insensitive" } } },
            { medicine: { code: { contains: q, mode: "insensitive" } } },
            {
              medicine: {
                activeIngredient: { contains: q, mode: "insensitive" },
              },
            },
            { batch: { batchNumber: { contains: q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };
}

function mapTransactionRow(r: RawTransactionRow): StockTransactionDTO {
  return {
    id: r.id,
    type: normalizeTxType(r.type),
    referenceCode: r.referenceCode,
    medicineId: r.medicineId,
    medicineCode: r.medicine.code,
    medicineName: r.medicine.name,
    medicineUnit: r.medicine.unit,
    batchNumber: r.batch.batchNumber,
    expiryDate: r.batch.expiryDate.toISOString(),
    quantityChange: r.quantityChange,
    unitPrice: r.unitPrice,
    totalAmount: Number(r.totalAmount),
    balanceAfter: r.balanceAfter,
    note: r.note,
    createdAt: r.createdAt.toISOString(),
  };
}

/**
 * Truy vấn lịch sử giao dịch có phân trang cho UI, đồng thời tính tổng hợp
 * trên TOÀN BỘ tập khớp filter bằng Prisma `groupBy` (không bị cắt 500 dòng).
 */
export async function getFilteredTransactions(
  filters?: TransactionFilterParams,
  viewer?: TransactionViewerContext
): Promise<{
  transactions: StockTransactionDTO[];
  summary: TransactionSummaryDTO;
  pagination: TransactionPaginationDTO;
}> {
  const isStaff = Boolean(viewer && viewer.role !== "ADMIN");
  const where = buildTransactionWhere(filters, viewer);
  const page = Math.max(1, Math.trunc(filters?.page ?? 1));
  const pageSize = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Math.trunc(filters?.pageSize ?? DEFAULT_PAGE_SIZE))
  );

  const [rows, grouped] = await Promise.all([
    prisma.stockTransaction.findMany({
      where,
      include: TRANSACTION_INCLUDE,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.stockTransaction.groupBy({
      by: ["type"],
      where,
      _count: { id: true },
      _sum: { totalAmount: true },
    }),
  ]);

  let importCount = 0;
  let openingCount = 0;
  let auditCount = 0;
  let exportCount = 0;
  let voidCount = 0;
  let totalImportAmount = 0;
  let totalOpeningAmount = 0;
  let totalAuditAmount = 0;
  let grossExportAmount = 0;
  let totalVoidAmount = 0;

  for (const group of grouped) {
    const type = normalizeTxType(group.type);
    const count = group._count.id;
    const sum = Number(group._sum.totalAmount ?? 0);

    if (type === "EXPORT") {
      exportCount += count;
      grossExportAmount += sum;
    } else if (type === "VOID") {
      voidCount += count;
      totalVoidAmount += sum;
    } else if (type === "OPENING_STOCK") {
      openingCount += count;
      totalOpeningAmount += sum;
    } else if (type === "AUDIT") {
      auditCount += count;
      totalAuditAmount += sum;
    } else {
      importCount += count;
      totalImportAmount += sum;
    }
  }

  const totalCount =
    importCount + openingCount + auditCount + exportCount + voidCount;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const totalExportAmount =
    filters?.type === "VOID" ? 0 : grossExportAmount + totalVoidAmount;

  return {
    transactions: rows.map(mapTransactionRow),
    summary: {
      totalCount,
      importCount: isStaff ? 0 : importCount,
      openingCount: isStaff ? 0 : openingCount,
      auditCount: isStaff ? 0 : auditCount,
      exportCount,
      voidCount,
      totalImportAmount: isStaff ? null : totalImportAmount,
      totalOpeningAmount: isStaff ? null : totalOpeningAmount,
      totalAuditAmount: isStaff ? null : totalAuditAmount,
      totalExportAmount,
      totalVoidAmount,
    },
    pagination: {
      page,
      pageSize,
      totalCount,
      totalPages,
    },
  };
}

/**
 * Truy vấn chuyên biệt cho xuất báo cáo Excel/CSV:
 * - Đẩy toàn bộ điều kiện lọc (`q`, `type`, `from`, `to`) xuống PostgreSQL.
 * - Tải theo từng lô cursor không bị cắt cứng ở 500 dòng.
 */
export async function getTransactionsForExport(
  filters?: Omit<TransactionFilterParams, "page" | "pageSize">
): Promise<StockTransactionDTO[]> {
  const where = buildTransactionWhere(filters);
  const allRows: StockTransactionDTO[] = [];
  let cursorId: string | undefined;

  while (allRows.length < MAX_EXPORT_ROWS) {
    const remaining = MAX_EXPORT_ROWS - allRows.length;
    const batchSize = Math.min(EXPORT_CHUNK_SIZE, remaining);

    const chunk = await prisma.stockTransaction.findMany({
      where,
      include: TRANSACTION_INCLUDE,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: batchSize,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
    });

    if (chunk.length === 0) break;

    for (const row of chunk) {
      allRows.push(mapTransactionRow(row));
    }

    if (chunk.length < batchSize) break;
    cursorId = chunk[chunk.length - 1].id;
  }

  return allRows;
}

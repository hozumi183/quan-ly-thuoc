import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/api-error";
import {
  formatDateKeyVn,
  getStartOfMonthVn,
  parseDateBoundaryVn,
} from "@/lib/date-vn";

export interface ProfitReportItemDTO {
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  medicineUnit: string;
  soldQty: number;
  revenue: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
}

export interface ProfitReportDTO {
  from: string;
  to: string;
  summary: {
    invoiceCount: number;
    totalSoldQty: number;
    totalRevenue: number;
    totalCogs: number;
    totalGrossProfit: number;
    grossMarginPct: number;
  };
  items: ProfitReportItemDTO[];
}

export interface InventorySummaryItemDTO {
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  medicineUnit: string;
  isActive: boolean;
  openingQty: number;
  importQty: number;
  exportQty: number;
  auditQty: number;
  closingQty: number;
  closingValue: number;
}

export interface InventorySummaryReportDTO {
  from: string;
  to: string;
  summary: {
    medicineCount: number;
    totalOpeningQty: number;
    totalImportQty: number;
    totalExportQty: number;
    totalAuditQty: number;
    totalClosingQty: number;
    totalClosingValue: number;
  };
  items: InventorySummaryItemDTO[];
}

interface ProfitSqlRow {
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  medicineUnit: string;
  soldQty: bigint | number;
  revenue: bigint | number;
  cogs: bigint | number;
}

interface InventorySummarySqlRow {
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  medicineUnit: string;
  isActive: boolean;
  openingQty: bigint | number;
  importQty: bigint | number;
  exportQty: bigint | number;
  auditQty: bigint | number;
  closingValue: bigint | number;
}

function resolveDateRange(params?: { from?: string; to?: string }): {
  fromKey: string;
  toKey: string;
  fromDate: Date;
  toDate: Date;
} {
  const now = new Date();
  const defaultFromKey = formatDateKeyVn(getStartOfMonthVn(now), "-");
  const defaultToKey = formatDateKeyVn(now, "-");

  const fromKey = params?.from?.trim() || defaultFromKey;
  const toKey = params?.to?.trim() || defaultToKey;

  const fromDate = parseDateBoundaryVn(fromKey, false);
  const toDate = parseDateBoundaryVn(toKey, true);

  if (!fromDate || !toDate) {
    throw new AppError(
      "Khoảng ngày không hợp lệ. Vui lòng chọn đúng định dạng YYYY-MM-DD.",
      400
    );
  }

  if (fromDate > toDate) {
    throw new AppError(
      "Ngày bắt đầu không được lớn hơn ngày kết thúc.",
      400
    );
  }

  return { fromKey, toKey, fromDate, toDate };
}

/**
 * Báo cáo Lợi nhuận gộp (Doanh thu thực thu sau giảm giá - Giá vốn COGS) theo khoảng ngày (loại trừ hóa đơn VOIDED).
 */
export async function getGrossProfitReport(params?: {
  from?: string;
  to?: string;
}): Promise<ProfitReportDTO> {
  const { fromKey, toKey, fromDate, toDate } = resolveDateRange(params);

  const [rows, invoiceAgg] = await Promise.all([
    prisma.$queryRaw<ProfitSqlRow[]>`
      WITH invoice_subtotals AS (
        SELECT
          inv."id" AS "invoiceId",
          inv."discountAmount",
          COALESCE(SUM(si."subtotal"), 0) AS "invSubtotal"
        FROM "SaleInvoice" inv
        INNER JOIN "SaleItem" si ON si."invoiceId" = inv."id"
        WHERE inv."status" = 'COMPLETED'
          AND inv."saleDate" >= ${fromDate}
          AND inv."saleDate" <= ${toDate}
        GROUP BY inv."id", inv."discountAmount"
      )
      SELECT
        m."id" AS "medicineId",
        m."code" AS "medicineCode",
        m."name" AS "medicineName",
        m."unit" AS "medicineUnit",
        COALESCE(SUM(si."quantity"), 0) AS "soldQty",
        ROUND(
          COALESCE(
            SUM(
              si."subtotal"::numeric -
              CASE
                WHEN isub."invSubtotal" > 0
                THEN (isub."discountAmount"::numeric * si."subtotal"::numeric / isub."invSubtotal"::numeric)
                ELSE 0
              END
            ),
            0
          )
        )::bigint AS "revenue",
        COALESCE(SUM(si."quantity"::bigint * si."unitCost"::bigint), 0) AS "cogs"
      FROM "SaleItem" si
      INNER JOIN invoice_subtotals isub ON isub."invoiceId" = si."invoiceId"
      INNER JOIN "Medicine" m ON m."id" = si."medicineId"
      GROUP BY m."id", m."code", m."name", m."unit"
      ORDER BY
        (
          COALESCE(
            SUM(
              si."subtotal"::numeric -
              CASE
                WHEN isub."invSubtotal" > 0
                THEN (isub."discountAmount"::numeric * si."subtotal"::numeric / isub."invSubtotal"::numeric)
                ELSE 0
              END
            ),
            0
          ) - COALESCE(SUM(si."quantity"::bigint * si."unitCost"::bigint), 0)
        ) DESC,
        m."name" ASC
    `,
    prisma.saleInvoice.aggregate({
      where: {
        status: "COMPLETED",
        saleDate: { gte: fromDate, lte: toDate },
      },
      _sum: { totalAmount: true },
      _count: { id: true },
    }),
  ]);

  let totalSoldQty = 0;
  let totalCogs = 0;

  const items: ProfitReportItemDTO[] = rows.map((r) => {
    const soldQty = Number(r.soldQty);
    const revenue = Number(r.revenue);
    const cogs = Number(r.cogs);
    const grossProfit = revenue - cogs;
    const grossMarginPct =
      revenue > 0 ? Number(((grossProfit / revenue) * 100).toFixed(2)) : 0;

    totalSoldQty += soldQty;
    totalCogs += cogs;

    return {
      medicineId: r.medicineId,
      medicineCode: r.medicineCode,
      medicineName: r.medicineName,
      medicineUnit: r.medicineUnit,
      soldQty,
      revenue,
      cogs,
      grossProfit,
      grossMarginPct,
    };
  });

  // Dùng chính xác tổng doanh thu thực thu (totalAmount, đã trừ discountAmount) từ bảng SaleInvoice
  const totalRevenue = Number(invoiceAgg._sum.totalAmount ?? 0);
  const totalGrossProfit = totalRevenue - totalCogs;
  const grossMarginPct =
    totalRevenue > 0
      ? Number(((totalGrossProfit / totalRevenue) * 100).toFixed(2))
      : 0;

  return {
    from: fromKey,
    to: toKey,
    summary: {
      invoiceCount: invoiceAgg._count.id,
      totalSoldQty,
      totalRevenue,
      totalCogs,
      totalGrossProfit,
      grossMarginPct,
    },
    items,
  };
}

/**
 * Báo cáo Xuất - Nhập - Tồn (XNT) theo kỳ cho từng mặt hàng thuốc.
 * Đảm bảo đẳng thức kế toán kho: Tồn cuối kỳ = Tồn đầu kỳ + Nhập trong kỳ - Xuất trong kỳ + Điều chỉnh kiểm kê.
 */
export async function getInventorySummaryReport(params?: {
  from?: string;
  to?: string;
}): Promise<InventorySummaryReportDTO> {
  const { fromKey, toKey, fromDate, toDate } = resolveDateRange(params);

  const rows = await prisma.$queryRaw<InventorySummarySqlRow[]>`
    WITH batch_closing AS (
      SELECT
        b."medicineId",
        b."id" AS "batchId",
        b."importPrice",
        COALESCE(SUM(st."quantityChange"), 0) AS "batchClosingQty"
      FROM "MedicineBatch" b
      LEFT JOIN "StockTransaction" st
        ON st."batchId" = b."id"
        AND st."createdAt" <= ${toDate}
      GROUP BY b."medicineId", b."id", b."importPrice"
    ),
    med_closing_value AS (
      SELECT
        "medicineId",
        COALESCE(
          SUM(GREATEST("batchClosingQty", 0)::bigint * "importPrice"::bigint),
          0
        ) AS "closingValue"
      FROM batch_closing
      GROUP BY "medicineId"
    ),
    med_movements AS (
      SELECT
        st."medicineId",
        COALESCE(
          SUM(CASE WHEN st."createdAt" < ${fromDate} THEN st."quantityChange" ELSE 0 END),
          0
        ) AS "openingQty",
        COALESCE(
          SUM(
            CASE
              WHEN st."createdAt" >= ${fromDate}
                AND st."createdAt" <= ${toDate}
                AND st."type" IN ('IMPORT', 'OPENING_STOCK')
              THEN st."quantityChange"
              ELSE 0
            END
          ),
          0
        ) AS "importQty",
        COALESCE(
          SUM(
            CASE
              WHEN st."createdAt" >= ${fromDate}
                AND st."createdAt" <= ${toDate}
                AND st."type" IN ('EXPORT', 'VOID')
              THEN -st."quantityChange"
              ELSE 0
            END
          ),
          0
        ) AS "exportQty",
        COALESCE(
          SUM(
            CASE
              WHEN st."createdAt" >= ${fromDate}
                AND st."createdAt" <= ${toDate}
                AND st."type" = 'AUDIT'
              THEN st."quantityChange"
              ELSE 0
            END
          ),
          0
        ) AS "auditQty"
      FROM "StockTransaction" st
      WHERE st."createdAt" <= ${toDate}
      GROUP BY st."medicineId"
    )
    SELECT
      m."id" AS "medicineId",
      m."code" AS "medicineCode",
      m."name" AS "medicineName",
      m."unit" AS "medicineUnit",
      m."isActive" AS "isActive",
      COALESCE(mv."openingQty", 0) AS "openingQty",
      COALESCE(mv."importQty", 0) AS "importQty",
      COALESCE(mv."exportQty", 0) AS "exportQty",
      COALESCE(mv."auditQty", 0) AS "auditQty",
      COALESCE(cv."closingValue", 0) AS "closingValue"
    FROM "Medicine" m
    LEFT JOIN med_movements mv ON mv."medicineId" = m."id"
    LEFT JOIN med_closing_value cv ON cv."medicineId" = m."id"
    WHERE m."isActive" = true
       OR COALESCE(mv."openingQty", 0) <> 0
       OR COALESCE(mv."importQty", 0) <> 0
       OR COALESCE(mv."exportQty", 0) <> 0
       OR COALESCE(mv."auditQty", 0) <> 0
    ORDER BY m."code" ASC
  `;

  let totalOpeningQty = 0;
  let totalImportQty = 0;
  let totalExportQty = 0;
  let totalAuditQty = 0;
  let totalClosingQty = 0;
  let totalClosingValue = 0;

  const items: InventorySummaryItemDTO[] = rows.map((r) => {
    const openingQty = Number(r.openingQty);
    const importQty = Number(r.importQty);
    const exportQty = Number(r.exportQty);
    const auditQty = Number(r.auditQty);
    const closingQty = openingQty + importQty - exportQty + auditQty;
    const closingValue = Number(r.closingValue);

    totalOpeningQty += openingQty;
    totalImportQty += importQty;
    totalExportQty += exportQty;
    totalAuditQty += auditQty;
    totalClosingQty += closingQty;
    totalClosingValue += closingValue;

    return {
      medicineId: r.medicineId,
      medicineCode: r.medicineCode,
      medicineName: r.medicineName,
      medicineUnit: r.medicineUnit,
      isActive: r.isActive,
      openingQty,
      importQty,
      exportQty,
      auditQty,
      closingQty,
      closingValue,
    };
  });

  return {
    from: fromKey,
    to: toKey,
    summary: {
      medicineCount: items.length,
      totalOpeningQty,
      totalImportQty,
      totalExportQty,
      totalAuditQty,
      totalClosingQty,
      totalClosingValue,
    },
    items,
  };
}

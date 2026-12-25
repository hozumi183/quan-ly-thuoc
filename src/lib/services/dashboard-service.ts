import { prisma } from "@/lib/prisma";
import {
  addDaysUtc,
  formatDateKeyVn,
  getDaysBetweenUtc,
  getStartOfDayOffsetVn,
  getStartOfMonthVn,
  getStartOfTodayVn,
  getTodayDateOnlyUtc,
  getVnDateParts,
  normalizeExpiryDateUtc,
  pad2,
} from "@/lib/date-vn";

export interface LowStockMedicineDTO {
  id: string;
  code: string;
  name: string;
  unit: string;
  validStock: number;
  minStock: number;
}

export interface ExpiringBatchDTO {
  id: string;
  medicineId: string;
  medicineCode: string;
  medicineName: string;
  medicineUnit: string;
  batchNumber: string;
  expiryDate: string;
  remainingQty: number;
  daysUntilExpiry: number;
  status: "expired" | "urgent_30" | "warning_60";
}

export interface DailyTrendPoint {
  dateKey: string;
  label: string;
  revenue: number;
  importAmount: number;
}

export interface RecentActivityDTO {
  id: string;
  type: "IMPORT" | "OPENING_STOCK" | "AUDIT" | "EXPORT" | "VOID";
  referenceCode: string;
  medicineName: string;
  medicineUnit: string;
  batchNumber: string;
  quantityChange: number;
  totalAmount: number;
  createdAt: string;
}

export interface DashboardDataDTO {
  kpis: {
    totalMedicines: number;
    activeBatchesCount: number;
    todayRevenue: number;
    todayInvoiceCount: number;
    todayCashRevenue: number;
    todayCashCount: number;
    todayTransferRevenue: number;
    todayTransferCount: number;
    monthRevenue: number;
    monthInvoiceCount: number;
    lowStockCount: number;
    expiring30Count: number;
    expiring60Count: number;
    expiredBatchesCount: number;
  };
  lowStockMedicines: LowStockMedicineDTO[];
  expiringBatches: ExpiringBatchDTO[];
  dailyTrend: DailyTrendPoint[];
  recentActivities: RecentActivityDTO[];
}

interface LowStockSqlRow {
  id: string;
  code: string;
  name: string;
  unit: string;
  minStock: number;
  validStock: bigint | number;
}

interface DailySumSqlRow {
  dateKey: string;
  total: bigint | number;
}

export async function getDashboardData(): Promise<DashboardDataDTO> {
  const now = new Date();
  const todayExpiry = getTodayDateOnlyUtc(now);
  const in60DaysExpiry = addDaysUtc(todayExpiry, 60);

  const startOfTodayVn = getStartOfTodayVn(now);
  const startOfMonthVn = getStartOfMonthVn(now);
  const sevenDaysAgoVn = getStartOfDayOffsetVn(-6, now);

  const [
    totalMedicines,
    activeBatchesCount,
    lowStockRows,
    todaySalesAgg,
    todaySalesByMethod,
    monthSalesAgg,
    expiringOrExpiredBatches,
    dailyRevenueRows,
    dailyImportRows,
    recentLogs,
  ] = await Promise.all([
    prisma.medicine.count({
      where: { isActive: true },
    }),
    prisma.medicineBatch.count({
      where: {
        remainingQty: { gt: 0 },
        expiryDate: { gte: todayExpiry },
        medicine: { isActive: true },
      },
    }),
    // Tính trực tiếp thuốc dưới ngưỡng tồn tối thiểu bằng SQL (không tải cả bảng Medicine lên RAM)
    prisma.$queryRaw<LowStockSqlRow[]>`
      SELECT
        m."id",
        m."code",
        m."name",
        m."unit",
        m."minStock",
        COALESCE(SUM(b."remainingQty"), 0) AS "validStock"
      FROM "Medicine" m
      LEFT JOIN "MedicineBatch" b
        ON b."medicineId" = m."id"
        AND b."remainingQty" > 0
        AND b."expiryDate" >= ${todayExpiry}
      WHERE m."isActive" = true
      GROUP BY m."id", m."code", m."name", m."unit", m."minStock"
      HAVING COALESCE(SUM(b."remainingQty"), 0) < m."minStock"
      ORDER BY COALESCE(SUM(b."remainingQty"), 0) ASC, m."name" ASC
    `,
    prisma.saleInvoice.aggregate({
      where: {
        saleDate: { gte: startOfTodayVn },
        status: "COMPLETED",
      },
      _sum: { totalAmount: true },
      _count: { id: true },
    }),
    prisma.saleInvoice.groupBy({
      by: ["paymentMethod"],
      where: {
        saleDate: { gte: startOfTodayVn },
        status: "COMPLETED",
      },
      _sum: { totalAmount: true },
      _count: { id: true },
    }),
    prisma.saleInvoice.aggregate({
      where: {
        saleDate: { gte: startOfMonthVn },
        status: "COMPLETED",
      },
      _sum: { totalAmount: true },
      _count: { id: true },
    }),
    prisma.medicineBatch.findMany({
      where: {
        remainingQty: { gt: 0 },
        expiryDate: { lte: in60DaysExpiry },
        medicine: { isActive: true },
      },
      include: {
        medicine: {
          select: { code: true, name: true, unit: true },
        },
      },
      orderBy: [{ expiryDate: "asc" }, { id: "asc" }],
    }),
    // Tổng hợp doanh thu 7 ngày theo lịch Việt Nam (UTC+7) trực tiếp tại PostgreSQL (loại trừ hóa đơn VOIDED)
    prisma.$queryRaw<DailySumSqlRow[]>`
      SELECT
        TO_CHAR("saleDate" + INTERVAL '7 hours', 'YYYY-MM-DD') AS "dateKey",
        COALESCE(SUM("totalAmount"), 0) AS "total"
      FROM "SaleInvoice"
      WHERE "saleDate" >= ${sevenDaysAgoVn}
        AND "status" = 'COMPLETED'
      GROUP BY 1
    `,
    // Tổng hợp chi phí nhập hàng mới (IMPORT) 7 ngày theo lịch Việt Nam (UTC+7) tại PostgreSQL
    prisma.$queryRaw<DailySumSqlRow[]>`
      SELECT
        TO_CHAR("importDate" + INTERVAL '7 hours', 'YYYY-MM-DD') AS "dateKey",
        COALESCE(SUM("totalAmount"), 0) AS "total"
      FROM "ImportReceipt"
      WHERE "importDate" >= ${sevenDaysAgoVn}
        AND "type" = 'IMPORT'
      GROUP BY 1
    `,
    prisma.stockTransaction.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 6,
      include: {
        medicine: { select: { name: true, unit: true } },
        batch: { select: { batchNumber: true } },
      },
    }),
  ]);

  const lowStockMedicines: LowStockMedicineDTO[] = lowStockRows.map((row) => ({
    id: row.id,
    code: row.code,
    name: row.name,
    unit: row.unit,
    validStock: Number(row.validStock),
    minStock: row.minStock,
  }));

  let expiring30Count = 0;
  let expiring60Count = 0;
  let expiredBatchesCount = 0;

  const expiringBatches: ExpiringBatchDTO[] = expiringOrExpiredBatches.map(
    (b) => {
      const batchExpiry = normalizeExpiryDateUtc(b.expiryDate);
      const daysUntilExpiry = getDaysBetweenUtc(todayExpiry, batchExpiry);
      let status: ExpiringBatchDTO["status"] = "warning_60";
      if (batchExpiry < todayExpiry) {
        status = "expired";
        expiredBatchesCount++;
      } else if (daysUntilExpiry <= 30) {
        status = "urgent_30";
        expiring30Count++;
        expiring60Count++;
      } else {
        status = "warning_60";
        expiring60Count++;
      }

      return {
        id: b.id,
        medicineId: b.medicineId,
        medicineCode: b.medicine.code,
        medicineName: b.medicine.name,
        medicineUnit: b.medicine.unit,
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate.toISOString(),
        remainingQty: b.remainingQty,
        daysUntilExpiry,
        status,
      };
    }
  );

  // Xây dựng chuỗi 7 ngày gần nhất theo lịch Việt Nam (UTC+7)
  const trendMap = new Map<string, DailyTrendPoint>();
  for (let i = 6; i >= 0; i--) {
    const dayUtc = addDaysUtc(todayExpiry, -i);
    const parts = getVnDateParts(dayUtc);
    const key = formatDateKeyVn(dayUtc, "-");
    const label = `${pad2(parts.day)}/${pad2(parts.month)}`;
    trendMap.set(key, {
      dateKey: key,
      label,
      revenue: 0,
      importAmount: 0,
    });
  }

  for (const row of dailyRevenueRows) {
    const entry = trendMap.get(row.dateKey);
    if (entry) entry.revenue = Number(row.total);
  }

  for (const row of dailyImportRows) {
    const entry = trendMap.get(row.dateKey);
    if (entry) entry.importAmount = Number(row.total);
  }

  const dailyTrend = Array.from(trendMap.values());

  const recentActivities: RecentActivityDTO[] = recentLogs.map((log) => {
    const normalizedType: RecentActivityDTO["type"] =
      log.type === "EXPORT"
        ? "EXPORT"
        : log.type === "VOID"
          ? "VOID"
          : log.type === "OPENING_STOCK"
            ? "OPENING_STOCK"
            : log.type === "AUDIT"
              ? "AUDIT"
              : "IMPORT";

    return {
      id: log.id,
      type: normalizedType,
      referenceCode: log.referenceCode,
      medicineName: log.medicine.name,
      medicineUnit: log.medicine.unit,
      batchNumber: log.batch.batchNumber,
      quantityChange: log.quantityChange,
      totalAmount: Number(log.totalAmount),
      createdAt: log.createdAt.toISOString(),
    };
  });

  let todayCashRevenue = 0;
  let todayCashCount = 0;
  let todayTransferRevenue = 0;
  let todayTransferCount = 0;

  for (const row of todaySalesByMethod) {
    if (row.paymentMethod === "TRANSFER") {
      todayTransferRevenue = Number(row._sum.totalAmount ?? 0);
      todayTransferCount = row._count.id;
    } else {
      todayCashRevenue = Number(row._sum.totalAmount ?? 0);
      todayCashCount = row._count.id;
    }
  }

  return {
    kpis: {
      totalMedicines,
      activeBatchesCount,
      todayRevenue: Number(todaySalesAgg._sum.totalAmount ?? 0),
      todayInvoiceCount: todaySalesAgg._count.id,
      todayCashRevenue,
      todayCashCount,
      todayTransferRevenue,
      todayTransferCount,
      monthRevenue: Number(monthSalesAgg._sum.totalAmount ?? 0),
      monthInvoiceCount: monthSalesAgg._count.id,
      lowStockCount: lowStockMedicines.length,
      expiring30Count,
      expiring60Count,
      expiredBatchesCount,
    },
    lowStockMedicines,
    expiringBatches,
    dailyTrend,
    recentActivities,
  };
}

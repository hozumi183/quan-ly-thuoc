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
  type: "IMPORT" | "OPENING_STOCK" | "AUDIT" | "EXPORT";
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

export async function getDashboardData(): Promise<DashboardDataDTO> {
  const now = new Date();
  const todayExpiry = getTodayDateOnlyUtc(now);
  const in60DaysExpiry = addDaysUtc(todayExpiry, 60);

  const startOfTodayVn = getStartOfTodayVn(now);
  const startOfMonthVn = getStartOfMonthVn(now);
  const sevenDaysAgoVn = getStartOfDayOffsetVn(-6, now);

  const [
    medicines,
    todaySalesAgg,
    monthSalesAgg,
    expiringOrExpiredBatches,
    recentInvoices7d,
    recentImports7d,
    recentLogs,
  ] = await Promise.all([
    prisma.medicine.findMany({
      where: { isActive: true },
      include: {
        batches: {
          where: {
            remainingQty: { gt: 0 },
            expiryDate: { gte: todayExpiry },
          },
          select: { remainingQty: true },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.saleInvoice.aggregate({
      where: { saleDate: { gte: startOfTodayVn } },
      _sum: { totalAmount: true },
      _count: { id: true },
    }),
    prisma.saleInvoice.aggregate({
      where: { saleDate: { gte: startOfMonthVn } },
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
      orderBy: [{ expiryDate: "asc" }],
    }),
    prisma.saleInvoice.findMany({
      where: { saleDate: { gte: sevenDaysAgoVn } },
      select: { saleDate: true, totalAmount: true },
    }),
    prisma.importReceipt.findMany({
      where: { importDate: { gte: sevenDaysAgoVn }, type: "IMPORT" },
      select: { importDate: true, totalAmount: true },
    }),
    prisma.stockTransaction.findMany({
      orderBy: [{ createdAt: "desc" }],
      take: 6,
      include: {
        medicine: { select: { name: true, unit: true } },
        batch: { select: { batchNumber: true } },
      },
    }),
  ]);

  let activeBatchesCount = 0;
  const lowStockMedicines: LowStockMedicineDTO[] = [];

  for (const med of medicines) {
    activeBatchesCount += med.batches.length;
    const validStock = med.batches.reduce((sum, b) => sum + b.remainingQty, 0);
    if (validStock < med.minStock) {
      lowStockMedicines.push({
        id: med.id,
        code: med.code,
        name: med.name,
        unit: med.unit,
        validStock,
        minStock: med.minStock,
      });
    }
  }

  lowStockMedicines.sort((a, b) => a.validStock - b.validStock);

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

  for (const inv of recentInvoices7d) {
    const key = formatDateKeyVn(inv.saleDate, "-");
    const entry = trendMap.get(key);
    if (entry) entry.revenue += Number(inv.totalAmount);
  }

  for (const imp of recentImports7d) {
    const key = formatDateKeyVn(imp.importDate, "-");
    const entry = trendMap.get(key);
    if (entry) entry.importAmount += Number(imp.totalAmount);
  }

  const dailyTrend = Array.from(trendMap.values());

  const recentActivities: RecentActivityDTO[] = recentLogs.map((log) => {
    const normalizedType: RecentActivityDTO["type"] =
      log.type === "EXPORT"
        ? "EXPORT"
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

  return {
    kpis: {
      totalMedicines: medicines.length,
      activeBatchesCount,
      todayRevenue: Number(todaySalesAgg._sum.totalAmount ?? 0),
      todayInvoiceCount: todaySalesAgg._count.id,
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

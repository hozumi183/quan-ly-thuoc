import { prisma } from "@/lib/prisma";
import { getDaysBetween, getStartOfToday } from "@/lib/services/medicine-service";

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

function toDateKey(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export async function getDashboardData(): Promise<DashboardDataDTO> {
  const today = getStartOfToday();

  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const in60Days = new Date(today);
  in60Days.setDate(in60Days.getDate() + 60);

  const sevenDaysAgo = new Date(today);
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);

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
            expiryDate: { gte: today },
          },
          select: { remainingQty: true },
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.saleInvoice.aggregate({
      where: { saleDate: { gte: today } },
      _sum: { totalAmount: true },
      _count: { id: true },
    }),
    prisma.saleInvoice.aggregate({
      where: { saleDate: { gte: startOfMonth } },
      _sum: { totalAmount: true },
      _count: { id: true },
    }),
    prisma.medicineBatch.findMany({
      where: {
        remainingQty: { gt: 0 },
        expiryDate: { lte: in60Days },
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
      where: { saleDate: { gte: sevenDaysAgo } },
      select: { saleDate: true, totalAmount: true },
    }),
    prisma.importReceipt.findMany({
      where: { importDate: { gte: sevenDaysAgo }, type: "IMPORT" },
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
      const daysUntilExpiry = getDaysBetween(today, b.expiryDate);
      let status: ExpiringBatchDTO["status"] = "warning_60";
      if (b.expiryDate < today) {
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

  // Xây dựng chuỗi 7 ngày gần nhất cho biểu đồ
  const trendMap = new Map<string, DailyTrendPoint>();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = toDateKey(d);
    const label = `${String(d.getDate()).padStart(2, "0")}/${String(
      d.getMonth() + 1
    ).padStart(2, "0")}`;
    trendMap.set(key, {
      dateKey: key,
      label,
      revenue: 0,
      importAmount: 0,
    });
  }

  for (const inv of recentInvoices7d) {
    const key = toDateKey(inv.saleDate);
    const entry = trendMap.get(key);
    if (entry) entry.revenue += inv.totalAmount;
  }

  for (const imp of recentImports7d) {
    const key = toDateKey(imp.importDate);
    const entry = trendMap.get(key);
    if (entry) entry.importAmount += imp.totalAmount;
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
      totalAmount: log.totalAmount,
      createdAt: log.createdAt.toISOString(),
    };
  });

  return {
    kpis: {
      totalMedicines: medicines.length,
      activeBatchesCount,
      todayRevenue: todaySalesAgg._sum.totalAmount ?? 0,
      todayInvoiceCount: todaySalesAgg._count.id,
      monthRevenue: monthSalesAgg._sum.totalAmount ?? 0,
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

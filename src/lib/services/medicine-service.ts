import { prisma } from "@/lib/prisma";
import {
  getDaysBetweenUtc,
  getTodayDateOnlyUtc,
  normalizeExpiryDateUtc,
} from "@/lib/date-vn";
import type {
  MedicineBatchDTO,
  MedicineWithStockDTO,
  StockStatus,
} from "@/lib/validations/medicine";

export function getStartOfToday(): Date {
  return getTodayDateOnlyUtc();
}

export function getDaysBetween(from: Date, to: Date): number {
  return getDaysBetweenUtc(from, to);
}

export async function getMedicinesWithStock(params?: {
  q?: string;
  status?: string;
  includeInactive?: boolean;
}): Promise<{ medicines: MedicineWithStockDTO[]; nextSuggestedCode: string }> {
  const todayExpiry = getTodayDateOnlyUtc();

  const [rawMedicines, allCodes] = await Promise.all([
    prisma.medicine.findMany({
      where: params?.includeInactive ? undefined : { isActive: true },
      include: {
        batches: {
          orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
        },
        _count: {
          select: {
            stockLogs: true,
          },
        },
      },
      orderBy: [{ code: "asc" }],
    }),
    prisma.medicine.findMany({
      select: { code: true },
    }),
  ]);

  let maxNum = 0;
  for (const row of allCodes) {
    const match = /^TH(\d+)$/i.exec(row.code);
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  const nextSuggestedCode = `TH${String(maxNum + 1).padStart(4, "0")}`;

  const q = params?.q?.trim().toLowerCase() ?? "";
  const statusFilter = params?.status ?? "all";

  const mapped: MedicineWithStockDTO[] = rawMedicines.map((med) => {
    let validStock = 0;
    let expiredStock = 0;
    let nearestExpiryDate: string | null = null;
    let nearestDaysUntilExpiry: number | null = null;

    const batches: MedicineBatchDTO[] = med.batches.map((b) => {
      const batchExpiry = normalizeExpiryDateUtc(b.expiryDate);
      const daysUntilExpiry = getDaysBetweenUtc(todayExpiry, batchExpiry);
      const isExpired = batchExpiry < todayExpiry;
      const isExpiringSoon = !isExpired && daysUntilExpiry <= 60;

      if (b.remainingQty > 0) {
        if (isExpired) {
          expiredStock += b.remainingQty;
        } else {
          validStock += b.remainingQty;
          if (nearestExpiryDate === null) {
            nearestExpiryDate = b.expiryDate.toISOString();
            nearestDaysUntilExpiry = daysUntilExpiry;
          }
        }
      }

      return {
        id: b.id,
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate.toISOString(),
        initialQty: b.initialQty,
        remainingQty: b.remainingQty,
        importPrice: b.importPrice,
        isExpired,
        isExpiringSoon,
        daysUntilExpiry,
      };
    });

    let stockStatus: StockStatus = "in_stock";
    if (validStock <= 0) {
      stockStatus = "out_of_stock";
    } else if (validStock < med.minStock) {
      stockStatus = "low_stock";
    }

    return {
      id: med.id,
      code: med.code,
      name: med.name,
      activeIngredient: med.activeIngredient,
      unit: med.unit,
      importPrice: med.importPrice,
      sellPrice: med.sellPrice,
      minStock: med.minStock,
      isActive: med.isActive,
      hasActivity: med.batches.length > 0 || med._count.stockLogs > 0,
      validStock,
      expiredStock,
      nearestExpiryDate,
      nearestDaysUntilExpiry,
      stockStatus,
      batches,
      createdAt: med.createdAt.toISOString(),
      updatedAt: med.updatedAt.toISOString(),
    };
  });

  const filtered = mapped.filter((m) => {
    if (statusFilter !== "all" && m.stockStatus !== statusFilter) {
      return false;
    }
    if (!q) return true;
    return (
      m.code.toLowerCase().includes(q) ||
      m.name.toLowerCase().includes(q) ||
      m.activeIngredient.toLowerCase().includes(q)
    );
  });

  return { medicines: filtered, nextSuggestedCode };
}

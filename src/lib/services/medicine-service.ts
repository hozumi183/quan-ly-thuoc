import { Prisma } from "@prisma/client";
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
  includeImportPrice?: boolean;
}): Promise<{ medicines: MedicineWithStockDTO[]; nextSuggestedCode: string }> {
  const todayExpiry = getTodayDateOnlyUtc();
  const q = params?.q?.trim() ?? "";
  const statusFilter = params?.status ?? "all";
  const includeImportPrice = params?.includeImportPrice ?? false;

  const where: Prisma.MedicineWhereInput = {
    ...(params?.includeInactive ? {} : { isActive: true }),
    ...(q
      ? {
          OR: [
            { code: { contains: q, mode: "insensitive" } },
            { barcode: { contains: q, mode: "insensitive" } },
            { name: { contains: q, mode: "insensitive" } },
            { activeIngredient: { contains: q, mode: "insensitive" } },
            { units: { some: { barcode: { contains: q, mode: "insensitive" } } } },
          ],
        }
      : {}),
  };

  const [rawMedicines, maxCodeRows] = await Promise.all([
    prisma.medicine.findMany({
      where,
      include: {
        units: {
          orderBy: [{ conversionRate: "asc" }, { name: "asc" }],
        },
        // Chỉ tải các lô còn tồn kho để tiết kiệm băng thông & RAM trên Neon
        batches: {
          where: { remainingQty: { gt: 0 } },
          orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
        },
        _count: {
          select: {
            batches: true,
            stockLogs: true,
          },
        },
      },
      orderBy: [{ code: "asc" }],
    }),
    prisma.$queryRaw<Array<{ maxNum: number | bigint | null }>>`
      SELECT COALESCE(MAX(CAST(SUBSTRING("code" FROM 3) AS INTEGER)), 0) AS "maxNum"
      FROM "Medicine"
      WHERE "code" ~* '^TH[0-9]+$'
    `,
  ]);

  const maxNum = Number(maxCodeRows[0]?.maxNum ?? 0);
  const nextSuggestedCode = `TH${String(maxNum + 1).padStart(4, "0")}`;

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

      const batchDto: MedicineBatchDTO = {
        id: b.id,
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate.toISOString(),
        initialQty: b.initialQty,
        remainingQty: b.remainingQty,
        ...(includeImportPrice ? { importPrice: b.importPrice } : {}),
        isExpired,
        isExpiringSoon,
        daysUntilExpiry,
      };
      return batchDto;
    });

    let stockStatus: StockStatus = "in_stock";
    if (validStock <= 0) {
      stockStatus = "out_of_stock";
    } else if (validStock < med.minStock) {
      stockStatus = "low_stock";
    }

    const medDto: MedicineWithStockDTO = {
      id: med.id,
      code: med.code,
      barcode: med.barcode ?? null,
      name: med.name,
      activeIngredient: med.activeIngredient,
      unit: med.unit,
      units: med.units.map((u) => ({
        id: u.id,
        name: u.name,
        conversionRate: u.conversionRate,
        sellPrice: u.sellPrice,
        barcode: u.barcode ?? null,
      })),
      ...(includeImportPrice ? { importPrice: med.importPrice } : {}),
      sellPrice: med.sellPrice,
      minStock: med.minStock,
      isActive: med.isActive,
      hasActivity: med._count.batches > 0 || med._count.stockLogs > 0,
      validStock,
      expiredStock,
      nearestExpiryDate,
      nearestDaysUntilExpiry,
      stockStatus,
      batches,
      createdAt: med.createdAt.toISOString(),
      updatedAt: med.updatedAt.toISOString(),
    };
    return medDto;
  });

  const filtered =
    statusFilter === "all"
      ? mapped
      : mapped.filter((m) => m.stockStatus === statusFilter);

  return { medicines: filtered, nextSuggestedCode };
}

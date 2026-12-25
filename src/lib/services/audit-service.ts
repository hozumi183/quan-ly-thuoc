import { prisma } from "@/lib/prisma";
import { computeAuditDifference } from "@/lib/audit";
import { resolveImportDateTime } from "@/lib/services/import-service";
import {
  getDaysBetween,
  getStartOfToday,
} from "@/lib/services/medicine-service";
import type {
  AuditBatchDTO,
  CreateAuditInput,
  InventoryAuditDTO,
} from "@/lib/validations/audit";

function formatDateKey(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}${mm}${dd}`;
}

export async function getAuditPageData(): Promise<{
  batches: AuditBatchDTO[];
  audits: InventoryAuditDTO[];
}> {
  const today = getStartOfToday();

  const [rawBatches, rawAudits] = await Promise.all([
    prisma.medicineBatch.findMany({
      where: {
        medicine: { isActive: true },
      },
      include: {
        medicine: {
          select: { code: true, name: true, unit: true },
        },
      },
      orderBy: [{ medicine: { name: "asc" } }, { expiryDate: "asc" }],
    }),
    prisma.inventoryAudit.findMany({
      orderBy: [{ auditDate: "desc" }, { createdAt: "desc" }],
      take: 30,
      include: {
        items: {
          include: {
            medicine: {
              select: { code: true, name: true, unit: true },
            },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    }),
  ]);

  const batches: AuditBatchDTO[] = rawBatches.map((b) => ({
    batchId: b.id,
    medicineId: b.medicineId,
    medicineCode: b.medicine.code,
    medicineName: b.medicine.name,
    unit: b.medicine.unit,
    batchNumber: b.batchNumber,
    expiryDate: b.expiryDate.toISOString(),
    systemQty: b.remainingQty,
    importPrice: b.importPrice,
    isExpired: b.expiryDate < today,
    daysUntilExpiry: getDaysBetween(today, b.expiryDate),
  }));

  const audits: InventoryAuditDTO[] = rawAudits.map((a) => ({
    id: a.id,
    code: a.code,
    auditDate: a.auditDate.toISOString(),
    note: a.note,
    totalItems: a.totalItems,
    totalDifferenceQty: a.totalDifferenceQty,
    totalDifferenceValue: a.totalDifferenceValue,
    createdAt: a.createdAt.toISOString(),
    items: a.items.map((item) => ({
      id: item.id,
      medicineId: item.medicineId,
      medicineCode: item.medicine.code,
      medicineName: item.medicine.name,
      unit: item.medicine.unit,
      batchId: item.batchId,
      batchNumber: item.batchNumber,
      expiryDate: item.expiryDate.toISOString(),
      systemQty: item.systemQty,
      actualQty: item.actualQty,
      differenceQty: item.differenceQty,
      unitCost: item.unitCost,
      differenceValue: item.differenceValue,
      reason: item.reason,
    })),
  }));

  return { batches, audits };
}

export async function createInventoryAudit(
  input: CreateAuditInput
): Promise<InventoryAuditDTO> {
  const today = getStartOfToday();
  const auditTime = resolveImportDateTime(input.auditDate);
  const codePrefix = `KK-${formatDateKey(auditTime)}-`;

  return prisma.$transaction(
    async (tx) => {
      // 1. Tải các lô theo batchId kèm thuốc
      const batchIds = input.items.map((i) => i.batchId);
      const dbBatches = await tx.medicineBatch.findMany({
        where: { id: { in: batchIds } },
        include: {
          medicine: {
            select: { id: true, code: true, name: true, unit: true, isActive: true },
          },
        },
      });

      const batchMap = new Map(dbBatches.map((b) => [b.id, b]));

      interface PlannedAdjustment {
        batchId: string;
        medicineId: string;
        medicineCode: string;
        medicineName: string;
        unit: string;
        batchNumber: string;
        expiryDate: Date;
        systemQty: number;
        actualQty: number;
        differenceQty: number;
        unitCost: number;
        differenceValue: number;
        reason: string | null;
      }

      const adjustments: PlannedAdjustment[] = [];

      for (const item of input.items) {
        const batch = batchMap.get(item.batchId);
        if (!batch || !batch.medicine.isActive) {
          throw new Error(
            "Có lô thuốc không tồn tại hoặc thuộc mặt hàng đã ngừng kinh doanh."
          );
        }

        const systemQty = batch.remainingQty;
        const diff = computeAuditDifference(systemQty, item.actualQty);
        if (diff === 0) continue;

        adjustments.push({
          batchId: batch.id,
          medicineId: batch.medicineId,
          medicineCode: batch.medicine.code,
          medicineName: batch.medicine.name,
          unit: batch.medicine.unit,
          batchNumber: batch.batchNumber,
          expiryDate: batch.expiryDate,
          systemQty,
          actualQty: item.actualQty,
          differenceQty: diff,
          unitCost: batch.importPrice,
          differenceValue: diff * batch.importPrice,
          reason: item.reason?.trim() || null,
        });
      }

      if (adjustments.length === 0) {
        throw new Error(
          "Không có dòng nào chênh lệch giữa tồn thực tế và tồn hệ thống."
        );
      }

      // 2. Sinh mã phiếu kiểm kê tuần tự KK-YYYYMMDD-XXX
      const latest = await tx.inventoryAudit.findMany({
        where: { code: { startsWith: codePrefix } },
        select: { code: true },
        orderBy: { code: "desc" },
        take: 1,
      });

      let nextSeq = 1;
      if (latest.length > 0) {
        const tail = latest[0].code.slice(codePrefix.length);
        const parsed = Number.parseInt(tail, 10);
        if (!Number.isNaN(parsed)) nextSeq = parsed + 1;
      }
      const auditCode = `${codePrefix}${String(nextSeq).padStart(3, "0")}`;

      const totalDifferenceQty = adjustments.reduce(
        (sum, a) => sum + a.differenceQty,
        0
      );
      const totalDifferenceValue = adjustments.reduce(
        (sum, a) => sum + a.differenceValue,
        0
      );

      // 3. Tạo bản ghi InventoryAudit (KHÔNG tạo ImportReceipt hay SaleInvoice)
      const audit = await tx.inventoryAudit.create({
        data: {
          code: auditCode,
          auditDate: auditTime,
          note: input.note?.trim() || null,
          totalItems: adjustments.length,
          totalDifferenceQty,
          totalDifferenceValue,
        },
      });

      // 4. Cập nhật remainingQty từng lô (optimistic guard) + tạo InventoryAuditItem + StockTransaction(AUDIT)
      const createdItems: InventoryAuditDTO["items"] = [];

      for (const adj of adjustments) {
        const updated = await tx.medicineBatch.updateMany({
          where: {
            id: adj.batchId,
            remainingQty: adj.systemQty,
          },
          data: {
            remainingQty: adj.actualQty,
          },
        });

        if (updated.count === 0) {
          throw new Error(
            `Tồn lô ${adj.batchNumber} (${adj.medicineName}) vừa thay đổi, vui lòng tải lại trang và kiểm kê lại.`
          );
        }

        const auditItem = await tx.inventoryAuditItem.create({
          data: {
            auditId: audit.id,
            medicineId: adj.medicineId,
            batchId: adj.batchId,
            batchNumber: adj.batchNumber,
            expiryDate: adj.expiryDate,
            systemQty: adj.systemQty,
            actualQty: adj.actualQty,
            differenceQty: adj.differenceQty,
            unitCost: adj.unitCost,
            differenceValue: adj.differenceValue,
            reason: adj.reason,
          },
        });

        const validStockAgg = await tx.medicineBatch.aggregate({
          where: {
            medicineId: adj.medicineId,
            remainingQty: { gt: 0 },
            expiryDate: { gte: today },
          },
          _sum: { remainingQty: true },
        });
        const balanceAfter = validStockAgg._sum.remainingQty ?? 0;

        await tx.stockTransaction.create({
          data: {
            type: "AUDIT",
            referenceCode: audit.code,
            medicineId: adj.medicineId,
            batchId: adj.batchId,
            quantityChange: adj.differenceQty,
            unitPrice: adj.unitCost,
            totalAmount: adj.differenceValue,
            balanceAfter,
            note:
              adj.reason ||
              input.note?.trim() ||
              "Cân bằng kho sau kiểm kê",
            createdAt: auditTime,
          },
        });

        createdItems.push({
          id: auditItem.id,
          medicineId: adj.medicineId,
          medicineCode: adj.medicineCode,
          medicineName: adj.medicineName,
          unit: adj.unit,
          batchId: adj.batchId,
          batchNumber: adj.batchNumber,
          expiryDate: adj.expiryDate.toISOString(),
          systemQty: adj.systemQty,
          actualQty: adj.actualQty,
          differenceQty: adj.differenceQty,
          unitCost: adj.unitCost,
          differenceValue: adj.differenceValue,
          reason: adj.reason,
        });
      }

      return {
        id: audit.id,
        code: audit.code,
        auditDate: audit.auditDate.toISOString(),
        note: audit.note,
        totalItems: audit.totalItems,
        totalDifferenceQty: audit.totalDifferenceQty,
        totalDifferenceValue: audit.totalDifferenceValue,
        createdAt: audit.createdAt.toISOString(),
        items: createdItems,
      };
    },
    { timeout: 30000, maxWait: 10000 }
  );
}

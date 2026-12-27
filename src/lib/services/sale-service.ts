import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/api-error";
import { allocateFefoBatches } from "@/lib/fefo";
import { nextDailyDocumentCode } from "@/lib/code-counter";
import {
  formatDateKeyVn,
  getDaysBetweenUtc,
  getTodayDateOnlyUtc,
  normalizeExpiryDateUtc,
} from "@/lib/date-vn";
import {
  PAYMENT_METHOD_LABELS,
  type CreateSaleInvoiceInput,
  type PosMedicineDTO,
  type SaleInvoiceDTO,
} from "@/lib/validations/sale";

export async function createSaleInvoice(
  input: CreateSaleInvoiceInput,
  createdById?: string | null,
  options?: { includeUnitCost?: boolean }
): Promise<SaleInvoiceDTO> {
  const includeUnitCost = options?.includeUnitCost ?? false;
  const now = new Date();
  const todayExpiry = getTodayDateOnlyUtc(now);
  const dateKey = formatDateKeyVn(now);

  // Gộp các dòng trùng medicineId để kiểm tra tồn kho chính xác tuyệt đối
  const qtyByMedicine = new Map<string, number>();
  for (const item of input.items) {
    qtyByMedicine.set(
      item.medicineId,
      (qtyByMedicine.get(item.medicineId) ?? 0) + item.quantity
    );
  }

  return prisma.$transaction(
    async (tx) => {
      // 1. Sinh mã hóa đơn nguyên tử trong ngày (HD-YYYYMMDD-XXXX)
      const invoiceCode = await nextDailyDocumentCode(tx, "HD", dateKey);

      // 1b. Khóa các lô khả dụng theo thứ tự id ASC (FOR UPDATE) chống race condition & lệch balanceAfter
      const sortedMedicineIds = Array.from(qtyByMedicine.keys()).sort();
      if (sortedMedicineIds.length > 0) {
        await tx.$queryRaw`
          SELECT "id"
          FROM "MedicineBatch"
          WHERE "medicineId" IN (${Prisma.join(sortedMedicineIds)})
            AND "remainingQty" > 0
            AND "expiryDate" >= ${todayExpiry}
          ORDER BY "id" ASC
          FOR UPDATE
        `;
      }

      // 2. Gom đọc toàn bộ thuốc & lô khả dụng trong 1 query duy nhất (tránh N+1)
      const fetchedMedicines = await tx.medicine.findMany({
        where: { id: { in: sortedMedicineIds }, isActive: true },
        include: {
          batches: {
            where: {
              remainingQty: { gt: 0 },
              expiryDate: { gte: todayExpiry },
            },
            orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }, { id: "asc" }],
          },
        },
      });

      if (fetchedMedicines.length !== sortedMedicineIds.length) {
        throw new AppError(
          "Có mặt hàng thuốc không tồn tại hoặc đã ngừng kinh doanh.",
          400
        );
      }

      const medicineById = new Map(fetchedMedicines.map((m) => [m.id, m]));

      const plannedLines: {
        medicineId: string;
        medicineCode: string;
        medicineName: string;
        medicineUnit: string;
        unitPrice: number;
        unitCost: number;
        batchId: string;
        batchNumber: string;
        expiryDate: Date;
        quantity: number;
        subtotal: number;
        balanceAfter: number;
      }[] = [];

      let subtotalAmount = 0;

      for (const medicineId of sortedMedicineIds) {
        const requestedQty = qtyByMedicine.get(medicineId)!;
        const medicine = medicineById.get(medicineId)!;

        const batchCostMap = new Map(
          medicine.batches.map((b) => [b.id, b.importPrice])
        );

        const { allocations, totalAvailable } = allocateFefoBatches(
          medicine.batches,
          requestedQty,
          todayExpiry,
          medicine.name,
          medicine.unit
        );

        let runningBalance = totalAvailable;

        for (const alloc of allocations) {
          const subtotal = alloc.quantity * medicine.sellPrice;
          subtotalAmount += subtotal;
          runningBalance -= alloc.quantity;

          plannedLines.push({
            medicineId: medicine.id,
            medicineCode: medicine.code,
            medicineName: medicine.name,
            medicineUnit: medicine.unit,
            unitPrice: medicine.sellPrice,
            unitCost: batchCostMap.get(alloc.batchId) ?? 0,
            batchId: alloc.batchId,
            batchNumber: alloc.batchNumber,
            expiryDate: alloc.expiryDate,
            quantity: alloc.quantity,
            subtotal,
            balanceAfter: runningBalance,
          });
        }
      }

      const discountAmount = Math.trunc(input.discountAmount ?? 0);
      if (discountAmount < 0 || discountAmount > subtotalAmount) {
        throw new AppError(
          `Số tiền giảm giá phải nằm trong khoảng 0 đến ${subtotalAmount.toLocaleString("vi-VN")} đ.`,
          400
        );
      }
      const totalAmount = subtotalAmount - discountAmount;

      // Xác thực khách quen nếu có customerId
      let resolvedCustomerId: string | null = null;
      let resolvedCustomerName = input.customerName?.trim() || "Khách lẻ";
      let resolvedCustomerPhone: string | null = null;

      if (input.customerId) {
        const customer = await tx.customer.findUnique({
          where: { id: input.customerId },
          select: { id: true, name: true, phone: true },
        });
        if (!customer) {
          throw new AppError(
            "Hồ sơ khách hàng đã chọn không tồn tại. Vui lòng chọn lại.",
            400
          );
        }
        resolvedCustomerId = customer.id;
        resolvedCustomerName = customer.name;
        resolvedCustomerPhone = customer.phone;
      }

      // 3. Tạo Hóa đơn bán lẻ
      const paymentMethod = input.paymentMethod ?? "CASH";
      const invoice = await tx.saleInvoice.create({
        data: {
          code: invoiceCode,
          customerId: resolvedCustomerId,
          customerName: resolvedCustomerName,
          saleDate: now,
          discountAmount: BigInt(discountAmount),
          totalAmount: BigInt(totalAmount),
          paymentMethod,
          status: "COMPLETED",
          note: input.note?.trim() || null,
          createdById: createdById ?? null,
        },
        include: {
          createdBy: { select: { fullName: true } },
        },
      });

      // 4. Trừ tồn kho từng lô (atomic guard) + gom tạo SaleItem & StockTransaction bằng createMany
      for (const line of plannedLines) {
        const updatedBatch = await tx.medicineBatch.updateMany({
          where: {
            id: line.batchId,
            remainingQty: { gte: line.quantity },
          },
          data: {
            remainingQty: { decrement: line.quantity },
          },
        });

        if (updatedBatch.count === 0) {
          throw new AppError(
            `Tồn kho lô ${line.batchNumber} của thuốc "${line.medicineName}" vừa thay đổi. Vui lòng thử lại.`,
            409
          );
        }
      }

      const createdSaleItems = await tx.saleItem.createManyAndReturn({
        data: plannedLines.map((line) => ({
          invoiceId: invoice.id,
          medicineId: line.medicineId,
          batchId: line.batchId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          unitCost: line.unitCost,
          subtotal: BigInt(line.subtotal),
        })),
        select: { id: true },
      });

      await tx.stockTransaction.createMany({
        data: plannedLines.map((line) => ({
          type: "EXPORT",
          referenceCode: invoice.code,
          medicineId: line.medicineId,
          batchId: line.batchId,
          quantityChange: -line.quantity,
          unitPrice: line.unitPrice,
          totalAmount: BigInt(line.subtotal),
          balanceAfter: line.balanceAfter,
          note: `Bán lẻ (${PAYMENT_METHOD_LABELS[paymentMethod]}) - ${invoice.customerName}`,
          createdById: createdById ?? null,
          createdAt: now,
        })),
      });

      const createdItems: SaleInvoiceDTO["items"] = plannedLines.map(
        (line, idx) => ({
          id: createdSaleItems[idx].id,
          medicineId: line.medicineId,
          medicineCode: line.medicineCode,
          medicineName: line.medicineName,
          medicineUnit: line.medicineUnit,
          batchId: line.batchId,
          batchNumber: line.batchNumber,
          expiryDate: line.expiryDate.toISOString(),
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          ...(includeUnitCost ? { unitCost: line.unitCost } : {}),
          subtotal: line.subtotal,
        })
      );

      return {
        id: invoice.id,
        code: invoice.code,
        customerId: resolvedCustomerId,
        customerName: invoice.customerName,
        customerPhone: resolvedCustomerPhone,
        saleDate: invoice.saleDate.toISOString(),
        subtotalAmount,
        discountAmount,
        totalAmount: Number(invoice.totalAmount),
        paymentMethod: invoice.paymentMethod,
        status: invoice.status,
        voidedAt: null,
        voidReason: null,
        voidedByName: null,
        note: invoice.note,
        createdByName: invoice.createdBy?.fullName ?? null,
        items: createdItems,
      };
    },
    { timeout: 15000, maxWait: 5000 }
  );
}

/**
 * Hủy hóa đơn bán lẻ (VOID — chỉ ADMIN):
 * - Chỉ cho hủy hóa đơn đang ở trạng thái COMPLETED kèm lý do bắt buộc.
 * - Hoàn trả đúng số lượng về đúng từng `batchId` đã xuất theo FEFO.
 * - Ghi sổ StockTransaction loại "VOID" với totalAmount âm để báo cáo loại trừ doanh thu.
 */
export async function voidSaleInvoice(
  invoiceId: string,
  voidReason: string,
  voidedById: string
): Promise<SaleInvoiceDTO> {
  const now = new Date();
  const todayExpiry = getTodayDateOnlyUtc(now);
  const trimmedReason = voidReason.trim();

  return prisma.$transaction(
    async (tx) => {
      const invoice = await tx.saleInvoice.findUnique({
        where: { id: invoiceId },
        include: {
          customer: { select: { phone: true } },
          createdBy: { select: { fullName: true } },
          items: {
            include: {
              medicine: { select: { code: true, name: true, unit: true } },
              batch: { select: { id: true, batchNumber: true, expiryDate: true } },
            },
          },
        },
      });

      if (!invoice) {
        throw new AppError("Không tìm thấy hóa đơn cần hủy.", 404);
      }

      if (invoice.status === "VOIDED") {
        throw new AppError("Hóa đơn này đã được hủy trước đó.", 409);
      }

      // Cập nhật trạng thái nguyên tử để tránh hủy trùng 2 lần song song
      const updatedHeader = await tx.saleInvoice.updateMany({
        where: { id: invoiceId, status: "COMPLETED" },
        data: {
          status: "VOIDED",
          voidedAt: now,
          voidReason: trimmedReason,
          voidedById,
        },
      });

      if (updatedHeader.count === 0) {
        throw new AppError("Hóa đơn vừa được hủy bởi phiên thao tác khác.", 409);
      }

      const sortedBatchIds = Array.from(
        new Set(invoice.items.map((item) => item.batchId))
      ).sort();
      const uniqueMedicineIds = Array.from(
        new Set(invoice.items.map((item) => item.medicineId))
      );

      if (sortedBatchIds.length > 0) {
        await tx.$queryRaw`
          SELECT "id"
          FROM "MedicineBatch"
          WHERE "id" IN (${Prisma.join(sortedBatchIds)})
          ORDER BY "id" ASC
          FOR UPDATE
        `;
      }

      const initialValidGroups = await tx.medicineBatch.groupBy({
        by: ["medicineId"],
        where: {
          medicineId: { in: uniqueMedicineIds },
          remainingQty: { gt: 0 },
          expiryDate: { gte: todayExpiry },
        },
        _sum: { remainingQty: true },
      });

      const validBalanceMap = new Map<string, number>(
        initialValidGroups.map((g) => [g.medicineId, g._sum.remainingQty ?? 0])
      );

      const voidLogs: Prisma.StockTransactionCreateManyInput[] = [];

      for (const item of invoice.items) {
        await tx.medicineBatch.update({
          where: { id: item.batchId },
          data: {
            remainingQty: { increment: item.quantity },
          },
        });

        const batchExpiry = normalizeExpiryDateUtc(item.batch.expiryDate);
        let balanceAfter = validBalanceMap.get(item.medicineId) ?? 0;
        if (batchExpiry >= todayExpiry) {
          balanceAfter += item.quantity;
          validBalanceMap.set(item.medicineId, balanceAfter);
        }

        voidLogs.push({
          type: "VOID",
          referenceCode: invoice.code,
          medicineId: item.medicineId,
          batchId: item.batchId,
          quantityChange: item.quantity,
          unitPrice: item.unitPrice,
          totalAmount: -item.subtotal,
          balanceAfter,
          note: `Hủy hóa đơn (${trimmedReason})`,
          createdById: voidedById,
          createdAt: now,
        });
      }

      if (voidLogs.length > 0) {
        await tx.stockTransaction.createMany({ data: voidLogs });
      }

      const voidedByUser = await tx.user.findUnique({
        where: { id: voidedById },
        select: { fullName: true },
      });

      const voidedTotal = Number(invoice.totalAmount);
      const voidedDiscount = Number(invoice.discountAmount);

      return {
        id: invoice.id,
        code: invoice.code,
        customerId: invoice.customerId,
        customerName: invoice.customerName,
        customerPhone: invoice.customer?.phone ?? null,
        saleDate: invoice.saleDate.toISOString(),
        subtotalAmount: voidedTotal + voidedDiscount,
        discountAmount: voidedDiscount,
        totalAmount: voidedTotal,
        paymentMethod: invoice.paymentMethod,
        status: "VOIDED",
        voidedAt: now.toISOString(),
        voidReason: trimmedReason,
        voidedByName: voidedByUser?.fullName ?? null,
        note: invoice.note,
        createdByName: invoice.createdBy?.fullName ?? null,
        items: invoice.items.map((item) => ({
          id: item.id,
          medicineId: item.medicineId,
          medicineCode: item.medicine.code,
          medicineName: item.medicine.name,
          medicineUnit: item.medicine.unit,
          batchId: item.batchId,
          batchNumber: item.batch.batchNumber,
          expiryDate: item.batch.expiryDate.toISOString(),
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          unitCost: item.unitCost,
          subtotal: Number(item.subtotal),
        })),
      };
    },
    { timeout: 15000, maxWait: 5000 }
  );
}

export async function getPosPageData(options?: {
  includeUnitCost?: boolean;
}): Promise<{
  medicines: PosMedicineDTO[];
  recentInvoices: SaleInvoiceDTO[];
}> {
  const includeUnitCost = options?.includeUnitCost ?? false;
  const todayExpiry = getTodayDateOnlyUtc();

  const [rawMedicines, rawInvoices] = await Promise.all([
    prisma.medicine.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      include: {
        batches: {
          where: { remainingQty: { gt: 0 } },
          orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }, { id: "asc" }],
        },
      },
    }),
    prisma.saleInvoice.findMany({
      orderBy: [{ saleDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
      take: 30,
      include: {
        customer: { select: { phone: true } },
        createdBy: { select: { fullName: true } },
        voidedBy: { select: { fullName: true } },
        items: {
          include: {
            medicine: { select: { code: true, name: true, unit: true } },
            batch: { select: { batchNumber: true, expiryDate: true } },
          },
        },
      },
    }),
  ]);

  const medicines: PosMedicineDTO[] = rawMedicines.map((med) => {
    let validStock = 0;
    let expiredStock = 0;
    const validBatches: PosMedicineDTO["validBatches"] = [];

    for (const b of med.batches) {
      const batchExpiry = normalizeExpiryDateUtc(b.expiryDate);
      if (batchExpiry < todayExpiry) {
        expiredStock += b.remainingQty;
      } else {
        validStock += b.remainingQty;
        validBatches.push({
          id: b.id,
          batchNumber: b.batchNumber,
          expiryDate: b.expiryDate.toISOString(),
          remainingQty: b.remainingQty,
          daysUntilExpiry: getDaysBetweenUtc(todayExpiry, batchExpiry),
          createdAt: b.createdAt.toISOString(),
        });
      }
    }

    return {
      id: med.id,
      code: med.code,
      barcode: med.barcode ?? null,
      name: med.name,
      activeIngredient: med.activeIngredient,
      unit: med.unit,
      sellPrice: med.sellPrice,
      minStock: med.minStock,
      validStock,
      expiredStock,
      validBatches,
    };
  });

  const recentInvoices: SaleInvoiceDTO[] = rawInvoices.map((inv) => {
    const totalAmount = Number(inv.totalAmount);
    const discountAmount = Number(inv.discountAmount);
    return {
      id: inv.id,
      code: inv.code,
      customerId: inv.customerId,
      customerName: inv.customerName,
      customerPhone: inv.customer?.phone ?? null,
      saleDate: inv.saleDate.toISOString(),
      subtotalAmount: totalAmount + discountAmount,
      discountAmount,
      totalAmount,
      paymentMethod: inv.paymentMethod,
      status: inv.status,
      voidedAt: inv.voidedAt ? inv.voidedAt.toISOString() : null,
      voidReason: inv.voidReason,
      voidedByName: inv.voidedBy?.fullName ?? null,
      note: inv.note,
      createdByName: inv.createdBy?.fullName ?? null,
      items: inv.items.map((item) => ({
        id: item.id,
        medicineId: item.medicineId,
        medicineCode: item.medicine.code,
        medicineName: item.medicine.name,
        medicineUnit: item.medicine.unit,
        batchId: item.batchId,
        batchNumber: item.batch.batchNumber,
        expiryDate: item.batch.expiryDate.toISOString(),
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        ...(includeUnitCost ? { unitCost: item.unitCost } : {}),
        subtotal: Number(item.subtotal),
      })),
    };
  });

  return { medicines, recentInvoices };
}

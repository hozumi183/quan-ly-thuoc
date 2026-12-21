import { prisma } from "@/lib/prisma";
import { allocateFefoBatches } from "@/lib/fefo";
import { getDaysBetween, getStartOfToday } from "@/lib/services/medicine-service";
import type {
  CreateSaleInvoiceInput,
  PosMedicineDTO,
  SaleInvoiceDTO,
} from "@/lib/validations/sale";

function formatDateKey(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}${mm}${dd}`;
}

export async function createSaleInvoice(
  input: CreateSaleInvoiceInput
): Promise<SaleInvoiceDTO> {
  const now = new Date();
  const today = getStartOfToday();
  const codePrefix = `HD-${formatDateKey(now)}-`;

  // Gộp các dòng trùng medicineId để kiểm tra tồn kho chính xác tuyệt đối
  const qtyByMedicine = new Map<string, number>();
  for (const item of input.items) {
    qtyByMedicine.set(
      item.medicineId,
      (qtyByMedicine.get(item.medicineId) ?? 0) + item.quantity
    );
  }

  return prisma.$transaction(async (tx) => {
    // 1. Sinh mã hóa đơn tuần tự trong ngày (HD-YYYYMMDD-XXX)
    const latest = await tx.saleInvoice.findMany({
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
    const invoiceCode = `${codePrefix}${String(nextSeq).padStart(3, "0")}`;

    // 2. Kiểm tra tồn kho khả dụng & tính phân bổ FEFO cho từng thuốc
    const plannedLines: {
      medicineId: string;
      medicineCode: string;
      medicineName: string;
      medicineUnit: string;
      unitPrice: number;
      batchId: string;
      batchNumber: string;
      expiryDate: Date;
      quantity: number;
      subtotal: number;
      balanceAfter: number;
    }[] = [];

    let totalAmount = 0;

    for (const [medicineId, requestedQty] of qtyByMedicine.entries()) {
      const medicine = await tx.medicine.findFirst({
        where: { id: medicineId, isActive: true },
        include: {
          batches: {
            where: {
              remainingQty: { gt: 0 },
              expiryDate: { gte: today },
            },
            orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
          },
        },
      });

      if (!medicine) {
        throw new Error(
          "Có mặt hàng thuốc không tồn tại hoặc đã ngừng kinh doanh."
        );
      }

      const { allocations, totalAvailable } = allocateFefoBatches(
        medicine.batches,
        requestedQty,
        today,
        medicine.name,
        medicine.unit
      );

      let runningBalance = totalAvailable;

      for (const alloc of allocations) {
        const subtotal = alloc.quantity * medicine.sellPrice;
        totalAmount += subtotal;
        runningBalance -= alloc.quantity;

        plannedLines.push({
          medicineId: medicine.id,
          medicineCode: medicine.code,
          medicineName: medicine.name,
          medicineUnit: medicine.unit,
          unitPrice: medicine.sellPrice,
          batchId: alloc.batchId,
          batchNumber: alloc.batchNumber,
          expiryDate: alloc.expiryDate,
          quantity: alloc.quantity,
          subtotal,
          balanceAfter: runningBalance,
        });
      }
    }

    // 3. Tạo Hóa đơn bán lẻ
    const invoice = await tx.saleInvoice.create({
      data: {
        code: invoiceCode,
        customerName: input.customerName,
        saleDate: now,
        totalAmount,
        note: input.note?.trim() || null,
      },
    });

    // 4. Trừ tồn kho từng lô, tạo SaleItem và ghi sổ StockTransaction (EXPORT)
    const createdItems: SaleInvoiceDTO["items"] = [];

    for (const line of plannedLines) {
      // Bảo vệ tránh âm tồn nếu có giao dịch đồng thời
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
        throw new Error(
          `Tồn kho lô ${line.batchNumber} của thuốc "${line.medicineName}" vừa thay đổi. Vui lòng thử lại.`
        );
      }

      const saleItem = await tx.saleItem.create({
        data: {
          invoiceId: invoice.id,
          medicineId: line.medicineId,
          batchId: line.batchId,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          subtotal: line.subtotal,
        },
      });

      await tx.stockTransaction.create({
        data: {
          type: "EXPORT",
          referenceCode: invoice.code,
          medicineId: line.medicineId,
          batchId: line.batchId,
          quantityChange: -line.quantity,
          unitPrice: line.unitPrice,
          totalAmount: line.subtotal,
          balanceAfter: line.balanceAfter,
          note: `Bán lẻ - ${invoice.customerName}`,
          createdAt: now,
        },
      });

      createdItems.push({
        id: saleItem.id,
        medicineId: line.medicineId,
        medicineCode: line.medicineCode,
        medicineName: line.medicineName,
        medicineUnit: line.medicineUnit,
        batchNumber: line.batchNumber,
        expiryDate: line.expiryDate.toISOString(),
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        subtotal: line.subtotal,
      });
    }

    return {
      id: invoice.id,
      code: invoice.code,
      customerName: invoice.customerName,
      saleDate: invoice.saleDate.toISOString(),
      totalAmount: invoice.totalAmount,
      note: invoice.note,
      items: createdItems,
    };
  });
}

export async function getPosPageData(): Promise<{
  medicines: PosMedicineDTO[];
  recentInvoices: SaleInvoiceDTO[];
}> {
  const today = getStartOfToday();

  const [rawMedicines, rawInvoices] = await Promise.all([
    prisma.medicine.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      include: {
        batches: {
          where: { remainingQty: { gt: 0 } },
          orderBy: [{ expiryDate: "asc" }, { createdAt: "asc" }],
        },
      },
    }),
    prisma.saleInvoice.findMany({
      orderBy: [{ saleDate: "desc" }, { createdAt: "desc" }],
      take: 30,
      include: {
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
      if (b.expiryDate < today) {
        expiredStock += b.remainingQty;
      } else {
        validStock += b.remainingQty;
        validBatches.push({
          id: b.id,
          batchNumber: b.batchNumber,
          expiryDate: b.expiryDate.toISOString(),
          remainingQty: b.remainingQty,
          daysUntilExpiry: getDaysBetween(today, b.expiryDate),
        });
      }
    }

    return {
      id: med.id,
      code: med.code,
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

  const recentInvoices: SaleInvoiceDTO[] = rawInvoices.map((inv) => ({
    id: inv.id,
    code: inv.code,
    customerName: inv.customerName,
    saleDate: inv.saleDate.toISOString(),
    totalAmount: inv.totalAmount,
    note: inv.note,
    items: inv.items.map((item) => ({
      id: item.id,
      medicineId: item.medicineId,
      medicineCode: item.medicine.code,
      medicineName: item.medicine.name,
      medicineUnit: item.medicine.unit,
      batchNumber: item.batch.batchNumber,
      expiryDate: item.batch.expiryDate.toISOString(),
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      subtotal: item.subtotal,
    })),
  }));

  return { medicines, recentInvoices };
}

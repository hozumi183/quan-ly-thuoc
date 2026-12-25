import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { nextDailyDocumentCode } from "@/lib/code-counter";
import {
  formatDateKeyVn,
  getTodayDateOnlyUtc,
  normalizeExpiryDateUtc,
  resolveVnDateTime,
} from "@/lib/date-vn";
import type {
  CreatableReceiptType,
  CreateImportReceiptInput,
  ImportReceiptDTO,
  ImportReceiptType,
  MedicineOptionDTO,
  SupplierDTO,
} from "@/lib/validations/import";

export function resolveImportDateTime(dateInput?: string): Date {
  return resolveVnDateTime(dateInput);
}

function getReceiptPrefix(type: CreatableReceiptType): string {
  return type === "OPENING_STOCK" ? "TDK" : "PN";
}

function getDefaultSupplierLabel(type: CreatableReceiptType): string {
  return type === "OPENING_STOCK" ? "Tồn kho đầu kỳ" : "Nhà cung cấp lẻ";
}

function toImportReceiptType(raw: string): ImportReceiptType {
  if (raw === "OPENING_STOCK" || raw === "AUDIT") return raw;
  return "IMPORT";
}

export async function createImportReceiptTx(
  tx: Prisma.TransactionClient,
  input: CreateImportReceiptInput,
  createdById?: string | null
) {
  const todayExpiry = getTodayDateOnlyUtc();
  const receiptType: CreatableReceiptType = input.type ?? "IMPORT";
  const importDate = resolveImportDateTime(input.importDate);
  const dateKey = formatDateKeyVn(importDate);

  // 1. Xử lý Nhà cung cấp (chỉ tạo Supplier cho phiếu IMPORT; dùng upsert tránh race P2002)
  let supplierId: string | null = null;
  let supplierName =
    input.supplierName?.trim() || getDefaultSupplierLabel(receiptType);

  if (receiptType === "IMPORT") {
    supplierId = input.supplierId || null;
    if (supplierId) {
      const found = await tx.supplier.findUnique({ where: { id: supplierId } });
      if (found) {
        supplierName = found.name;
      } else {
        supplierId = null;
      }
    }

    if (!supplierId && supplierName) {
      const supplier = await tx.supplier.upsert({
        where: { name: supplierName },
        update: {},
        create: { name: supplierName },
        select: { id: true },
      });
      supplierId = supplier.id;
    }
  }

  // 2. Kiểm tra toàn bộ mã thuốc tồn tại và đang hoạt động
  const uniqueMedicineIds = Array.from(
    new Set(input.items.map((item) => item.medicineId))
  );
  const medicines = await tx.medicine.findMany({
    where: { id: { in: uniqueMedicineIds }, isActive: true },
    select: { id: true, name: true },
  });

  if (medicines.length !== uniqueMedicineIds.length) {
    throw new Error("Có mặt hàng thuốc không tồn tại hoặc đã ngừng kinh doanh.");
  }

  // 3. Sinh mã phiếu nguyên tử trong ngày (PN-/TDK-YYYYMMDD-XXXX)
  const receiptCode = await nextDailyDocumentCode(
    tx,
    getReceiptPrefix(receiptType),
    dateKey
  );

  const totalAmount = input.items.reduce(
    (sum, item) => sum + item.quantity * item.unitPrice,
    0
  );

  // 4. Tạo Phiếu nhập / Tồn đầu kỳ
  const receipt = await tx.importReceipt.create({
    data: {
      code: receiptCode,
      type: receiptType,
      supplierId,
      supplierName,
      importDate,
      totalAmount: BigInt(totalAmount),
      note: input.note?.trim() || null,
      createdById: createdById ?? null,
    },
  });

  // 5. Cộng dồn tồn kho vào MedicineBatch, tạo ImportItem và ghi StockTransaction
  for (const item of input.items) {
    const expiryDate = normalizeExpiryDateUtc(item.expiryDate);
    const subtotal = item.quantity * item.unitPrice;

    const batch = await tx.medicineBatch.upsert({
      where: {
        medicineId_batchNumber_expiryDate: {
          medicineId: item.medicineId,
          batchNumber: item.batchNumber,
          expiryDate,
        },
      },
      update: {
        initialQty: { increment: item.quantity },
        remainingQty: { increment: item.quantity },
        importPrice: item.unitPrice,
      },
      create: {
        medicineId: item.medicineId,
        batchNumber: item.batchNumber,
        expiryDate,
        initialQty: item.quantity,
        remainingQty: item.quantity,
        importPrice: item.unitPrice,
      },
    });

    await tx.importItem.create({
      data: {
        receiptId: receipt.id,
        medicineId: item.medicineId,
        batchId: batch.id,
        batchNumber: item.batchNumber,
        expiryDate,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        subtotal: BigInt(subtotal),
      },
    });

    // Tính tổng tồn kho khả dụng (chưa hết hạn) của thuốc này sau khi nhập
    const validStockAgg = await tx.medicineBatch.aggregate({
      where: {
        medicineId: item.medicineId,
        remainingQty: { gt: 0 },
        expiryDate: { gte: todayExpiry },
      },
      _sum: { remainingQty: true },
    });

    const balanceAfter = validStockAgg._sum.remainingQty ?? 0;

    const defaultTxNote =
      receiptType === "OPENING_STOCK"
        ? input.note?.trim() || "Nhập tồn đầu kỳ"
        : `Nhập từ ${supplierName}`;

    await tx.stockTransaction.create({
      data: {
        type: receiptType,
        referenceCode: receipt.code,
        medicineId: item.medicineId,
        batchId: batch.id,
        quantityChange: item.quantity,
        unitPrice: item.unitPrice,
        totalAmount: BigInt(subtotal),
        balanceAfter,
        note: defaultTxNote,
        createdById: createdById ?? null,
        createdAt: importDate,
      },
    });
  }

  return {
    ...receipt,
    totalAmount: Number(receipt.totalAmount),
  };
}

export async function createImportReceipt(
  input: CreateImportReceiptInput,
  createdById?: string | null
) {
  return prisma.$transaction(
    (tx) => createImportReceiptTx(tx, input, createdById),
    {
      timeout: 30000,
      maxWait: 10000,
    }
  );
}

export async function getImportPageData(options?: {
  types?: ImportReceiptType[];
}): Promise<{
  receipts: ImportReceiptDTO[];
  suppliers: SupplierDTO[];
  medicines: MedicineOptionDTO[];
}> {
  const [rawReceipts, suppliers, medicines] = await Promise.all([
    prisma.importReceipt.findMany({
      where:
        options?.types && options.types.length > 0
          ? { type: { in: options.types } }
          : undefined,
      orderBy: [{ importDate: "desc" }, { createdAt: "desc" }],
      take: 60,
      include: {
        createdBy: { select: { fullName: true } },
        items: {
          include: {
            medicine: {
              select: { code: true, name: true, unit: true },
            },
          },
        },
      },
    }),
    prisma.supplier.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, phone: true, address: true },
    }),
    prisma.medicine.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: {
        id: true,
        code: true,
        name: true,
        activeIngredient: true,
        unit: true,
        importPrice: true,
      },
    }),
  ]);

  const receipts: ImportReceiptDTO[] = rawReceipts.map((r) => ({
    id: r.id,
    code: r.code,
    type: toImportReceiptType(r.type),
    supplierId: r.supplierId,
    supplierName: r.supplierName,
    importDate: r.importDate.toISOString(),
    totalAmount: Number(r.totalAmount),
    note: r.note,
    createdByName: r.createdBy?.fullName ?? null,
    createdAt: r.createdAt.toISOString(),
    items: r.items.map((item) => ({
      id: item.id,
      medicineId: item.medicineId,
      medicineCode: item.medicine.code,
      medicineName: item.medicine.name,
      medicineUnit: item.medicine.unit,
      batchNumber: item.batchNumber,
      expiryDate: item.expiryDate.toISOString(),
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      subtotal: Number(item.subtotal),
    })),
  }));

  return { receipts, suppliers, medicines };
}

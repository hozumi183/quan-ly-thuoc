import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/api-error";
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

  // 2. Kiểm tra toàn bộ mã thuốc tồn tại và đang hoạt động (kèm đơn vị quy đổi)
  const uniqueMedicineIds = Array.from(
    new Set(input.items.map((item) => item.medicineId))
  );
  const medicines = await tx.medicine.findMany({
    where: { id: { in: uniqueMedicineIds }, isActive: true },
    select: {
      id: true,
      name: true,
      unit: true,
      units: {
        select: { name: true, conversionRate: true },
      },
    },
  });

  if (medicines.length !== uniqueMedicineIds.length) {
    throw new AppError(
      "Có mặt hàng thuốc không tồn tại hoặc đã ngừng kinh doanh.",
      400
    );
  }

  const medicineById = new Map(medicines.map((m) => [m.id, m]));

  // 2b. Kiểm tra quy tắc nghiệp vụ & quy đổi đa đơn vị về đơn vị cơ bản nhỏ nhất
  const normalizedItems = input.items.map((item) => {
    const med = medicineById.get(item.medicineId)!;
    const rawBatch = item.batchNumber?.trim() ?? "";
    const batchNumber =
      !rawBatch || /^[-—–\s]+$/.test(rawBatch)
        ? "KHONG-LO"
        : rawBatch.toUpperCase();
    const expiryDate = normalizeExpiryDateUtc(item.expiryDate);

    const requestedUnitName = item.unitName?.trim() || "";
    let resolvedUnitName = med.unit;
    let resolvedConversionRate = 1;

    if (
      requestedUnitName &&
      requestedUnitName.toLowerCase() !== med.unit.toLowerCase()
    ) {
      const matchedUnit = med.units.find(
        (u) => u.name.toLowerCase() === requestedUnitName.toLowerCase()
      );
      if (!matchedUnit) {
        throw new AppError(
          `Đơn vị "${requestedUnitName}" chưa được cấu hình cho thuốc "${med.name}".`,
          400
        );
      }
      resolvedUnitName = matchedUnit.name;
      resolvedConversionRate = matchedUnit.conversionRate;
    }

    const inputQuantity = item.quantity;
    const inputImportPrice = item.unitPrice;
    const baseQty = inputQuantity * resolvedConversionRate;
    const baseImportPrice = Math.round(
      inputImportPrice / resolvedConversionRate
    );
    const subtotal = inputQuantity * inputImportPrice;

    return {
      medicineId: item.medicineId,
      medicineName: med.name,
      medicineBaseUnit: med.unit,
      batchNumber,
      expiryDate,
      inputQuantity,
      inputImportPrice,
      unitName: resolvedUnitName,
      conversionRate: resolvedConversionRate,
      baseQty,
      baseImportPrice,
      subtotal,
    };
  });

  const seenBatchKeys = new Set<string>();
  for (const item of normalizedItems) {
    if (receiptType === "IMPORT" && item.expiryDate < todayExpiry) {
      throw new AppError(
        `Không được nhập lô "${item.batchNumber}" của thuốc "${item.medicineName}" đã hết hạn sử dụng vào phiếu nhập hàng mới.`,
        400
      );
    }

    const batchKey = `${item.medicineId}|${item.batchNumber}|${item.expiryDate.toISOString()}`;
    if (seenBatchKeys.has(batchKey)) {
      throw new AppError(
        `Trong cùng phiếu có dòng trùng Thuốc "${item.medicineName}", Số lô "${item.batchNumber}" và Hạn sử dụng. Vui lòng gộp số lượng lại để tránh nhập đúp.`,
        400
      );
    }
    seenBatchKeys.add(batchKey);
  }

  // 3. Sinh mã phiếu nguyên tử trong ngày (PN-/TDK-YYYYMMDD-XXXX)
  const receiptCode = await nextDailyDocumentCode(
    tx,
    getReceiptPrefix(receiptType),
    dateKey
  );

  const totalAmount = normalizedItems.reduce(
    (sum, item) => sum + item.subtotal,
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

  // 5. Gom đọc toàn bộ lô hiện có & tồn khả dụng 1 lần trước vòng lặp (giảm N+1)
  const [existingBatches, initialValidStockGroups] = await Promise.all([
    tx.medicineBatch.findMany({
      where: { medicineId: { in: uniqueMedicineIds } },
      select: {
        id: true,
        medicineId: true,
        batchNumber: true,
        expiryDate: true,
        remainingQty: true,
        importPrice: true,
      },
    }),
    tx.medicineBatch.groupBy({
      by: ["medicineId"],
      where: {
        medicineId: { in: uniqueMedicineIds },
        remainingQty: { gt: 0 },
        expiryDate: { gte: todayExpiry },
      },
      _sum: { remainingQty: true },
    }),
  ]);

  const existingBatchMap = new Map(
    existingBatches.map((b) => [
      `${b.medicineId}|${b.batchNumber}|${normalizeExpiryDateUtc(b.expiryDate).toISOString()}`,
      b,
    ])
  );

  const runningValidStockByMed = new Map<string, number>(
    initialValidStockGroups.map((g) => [
      g.medicineId,
      g._sum.remainingQty ?? 0,
    ])
  );

  const defaultTxNote =
    receiptType === "OPENING_STOCK"
      ? input.note?.trim() || "Nhập tồn đầu kỳ"
      : `Nhập từ ${supplierName}`;

  const importItemsData: Prisma.ImportItemCreateManyInput[] = [];
  const stockTransactionsData: Prisma.StockTransactionCreateManyInput[] = [];

  // Cộng dồn tồn kho vào MedicineBatch theo ĐƠN VỊ CƠ BẢN (giá vốn bình quân gia quyền nếu lô cũ còn tồn)
  for (const item of normalizedItems) {
    const {
      expiryDate,
      batchNumber,
      baseQty,
      baseImportPrice,
      subtotal,
      unitName,
      conversionRate,
      inputQuantity,
      medicineBaseUnit,
    } = item;
    const batchKey = `${item.medicineId}|${batchNumber}|${expiryDate.toISOString()}`;
    const existingBatch = existingBatchMap.get(batchKey);

    let batchId: string;
    if (existingBatch) {
      const oldQty = existingBatch.remainingQty;
      const oldPrice = existingBatch.importPrice;
      const weightedImportPrice =
        oldQty > 0
          ? Math.round(
              (oldQty * oldPrice + baseQty * baseImportPrice) /
                (oldQty + baseQty)
            )
          : baseImportPrice;

      const updated = await tx.medicineBatch.update({
        where: { id: existingBatch.id },
        data: {
          initialQty: { increment: baseQty },
          remainingQty: { increment: baseQty },
          importPrice: weightedImportPrice,
        },
        select: { id: true },
      });
      batchId = updated.id;
    } else {
      const created = await tx.medicineBatch.create({
        data: {
          medicineId: item.medicineId,
          batchNumber,
          expiryDate,
          initialQty: baseQty,
          remainingQty: baseQty,
          importPrice: baseImportPrice,
        },
        select: { id: true },
      });
      batchId = created.id;
    }

    // Cập nhật tổng tồn khả dụng sau giao dịch (đơn vị cơ bản)
    let balanceAfter = runningValidStockByMed.get(item.medicineId) ?? 0;
    if (expiryDate >= todayExpiry) {
      balanceAfter += baseQty;
      runningValidStockByMed.set(item.medicineId, balanceAfter);
    }

    importItemsData.push({
      receiptId: receipt.id,
      medicineId: item.medicineId,
      batchId,
      batchNumber,
      expiryDate,
      quantity: baseQty,
      unitPrice: baseImportPrice,
      subtotal: BigInt(subtotal),
      unitName,
      conversionRate,
      inputQuantity,
    });

    const txNote =
      conversionRate > 1
        ? `${defaultTxNote} (${inputQuantity} ${unitName} = ${baseQty} ${medicineBaseUnit})`
        : defaultTxNote;

    stockTransactionsData.push({
      type: receiptType,
      referenceCode: receipt.code,
      medicineId: item.medicineId,
      batchId,
      quantityChange: baseQty,
      unitPrice: baseImportPrice,
      totalAmount: BigInt(subtotal),
      balanceAfter,
      note: txNote,
      createdById: createdById ?? null,
      createdAt: importDate,
    });
  }

  // Gom ghi chi tiết phiếu nhập & sổ kho bằng createMany
  if (importItemsData.length > 0) {
    await tx.importItem.createMany({ data: importItemsData });
    await tx.stockTransaction.createMany({ data: stockTransactionsData });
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
        barcode: true,
        name: true,
        activeIngredient: true,
        unit: true,
        importPrice: true,
        units: {
          orderBy: [{ conversionRate: "asc" }, { name: "asc" }],
          select: {
            id: true,
            name: true,
            conversionRate: true,
            sellPrice: true,
            barcode: true,
          },
        },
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
    items: r.items.map((item) => {
      const subtotalNum = Number(item.subtotal);
      const inputQty = item.inputQuantity ?? item.quantity;
      const inputUnitPrice =
        inputQty > 0 ? Math.round(subtotalNum / inputQty) : item.unitPrice;

      return {
        id: item.id,
        medicineId: item.medicineId,
        medicineCode: item.medicine.code,
        medicineName: item.medicine.name,
        medicineUnit: item.medicine.unit,
        batchNumber: item.batchNumber,
        expiryDate: item.expiryDate.toISOString(),
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        subtotal: subtotalNum,
        unitName: item.unitName ?? item.medicine.unit,
        conversionRate: item.conversionRate ?? 1,
        inputQuantity: item.inputQuantity ?? item.quantity,
        inputUnitPrice,
      };
    }),
  }));

  return { receipts, suppliers, medicines };
}

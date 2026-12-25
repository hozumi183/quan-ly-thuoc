import { prisma } from "@/lib/prisma";
import { getStartOfToday } from "@/lib/services/medicine-service";
import type {
  CreateImportReceiptInput,
  ImportReceiptDTO,
  ImportReceiptType,
  MedicineOptionDTO,
  SupplierDTO,
} from "@/lib/validations/import";

function normalizeDateOnly(dateInput: string): Date {
  // Hỗ trợ YYYY-MM-DD hoặc ISO string, chuẩn hóa về 00:00:00 local time
  const parts = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateInput.trim());
  if (parts) {
    return new Date(
      Number(parts[1]),
      Number(parts[2]) - 1,
      Number(parts[3]),
      0,
      0,
      0,
      0
    );
  }
  const d = new Date(dateInput);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function resolveImportDateTime(dateInput?: string): Date {
  const now = new Date();
  if (!dateInput || !dateInput.trim()) {
    return now;
  }

  const parts = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateInput.trim());
  if (parts) {
    const year = Number(parts[1]);
    const month = Number(parts[2]) - 1;
    const day = Number(parts[3]);

    // Nếu ngày chọn là hôm nay -> dùng trực tiếp new Date() (đủ giờ:phút:giây thực tế)
    if (
      year === now.getFullYear() &&
      month === now.getMonth() &&
      day === now.getDate()
    ) {
      return now;
    }

    // Nếu chọn ngày khác -> giữ nguyên ngày đó nhưng ghép thêm giờ:phút:giây hiện tại
    return new Date(
      year,
      month,
      day,
      now.getHours(),
      now.getMinutes(),
      now.getSeconds(),
      now.getMilliseconds()
    );
  }

  const parsed = new Date(dateInput);
  return Number.isNaN(parsed.getTime()) ? now : parsed;
}

function formatDateKey(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}${mm}${dd}`;
}

function getReceiptPrefix(type: ImportReceiptType): string {
  if (type === "OPENING_STOCK") return "TDK";
  if (type === "AUDIT") return "KK";
  return "PN";
}

function getDefaultSupplierLabel(type: ImportReceiptType): string {
  if (type === "OPENING_STOCK") return "Tồn kho đầu kỳ";
  if (type === "AUDIT") return "Điều chỉnh kiểm kê";
  return "Nhà cung cấp lẻ";
}

function toImportReceiptType(raw: string): ImportReceiptType {
  if (raw === "OPENING_STOCK" || raw === "AUDIT") return raw;
  return "IMPORT";
}

export async function createImportReceipt(input: CreateImportReceiptInput) {
  const today = getStartOfToday();
  const receiptType: ImportReceiptType = input.type ?? "IMPORT";
  const importDate = resolveImportDateTime(input.importDate);
  const dateKey = formatDateKey(importDate);
  const codePrefix = `${getReceiptPrefix(receiptType)}-${dateKey}-`;

  return prisma.$transaction(async (tx) => {
    // 1. Xử lý Nhà cung cấp (chỉ tạo Supplier cho phiếu IMPORT; phiếu tồn đầu kỳ/kiểm kê dùng nhãn nội bộ)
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
        const existingByName = await tx.supplier.findUnique({
          where: { name: supplierName },
        });
        if (existingByName) {
          supplierId = existingByName.id;
        } else {
          const createdSupplier = await tx.supplier.create({
            data: { name: supplierName },
          });
          supplierId = createdSupplier.id;
        }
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

    // 3. Sinh mã phiếu tuần tự trong ngày (PN-/TDK-/KK-YYYYMMDD-XXX)
    const existingCodes = await tx.importReceipt.findMany({
      where: { code: { startsWith: codePrefix } },
      select: { code: true },
      orderBy: { code: "desc" },
      take: 1,
    });

    let nextSeq = 1;
    if (existingCodes.length > 0) {
      const tail = existingCodes[0].code.slice(codePrefix.length);
      const parsed = Number.parseInt(tail, 10);
      if (!Number.isNaN(parsed)) nextSeq = parsed + 1;
    }
    const receiptCode = `${codePrefix}${String(nextSeq).padStart(3, "0")}`;

    const totalAmount = input.items.reduce(
      (sum, item) => sum + item.quantity * item.unitPrice,
      0
    );

    // 4. Tạo Phiếu nhập / Tồn đầu kỳ / Kiểm kê
    const receipt = await tx.importReceipt.create({
      data: {
        code: receiptCode,
        type: receiptType,
        supplierId,
        supplierName,
        importDate,
        totalAmount,
        note: input.note?.trim() || null,
      },
    });

    // 5. Cộng dồn tồn kho vào MedicineBatch, tạo ImportItem và ghi StockTransaction
    for (const item of input.items) {
      const expiryDate = normalizeDateOnly(item.expiryDate);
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
          subtotal,
        },
      });

      // Tính tổng tồn kho khả dụng (chưa hết hạn) của thuốc này sau khi nhập
      const validStockAgg = await tx.medicineBatch.aggregate({
        where: {
          medicineId: item.medicineId,
          remainingQty: { gt: 0 },
          expiryDate: { gte: today },
        },
        _sum: { remainingQty: true },
      });

      const balanceAfter = validStockAgg._sum.remainingQty ?? 0;

      const defaultTxNote =
        receiptType === "OPENING_STOCK"
          ? input.note?.trim() || "Nhập tồn đầu kỳ"
          : receiptType === "AUDIT"
            ? input.note?.trim() || "Điều chỉnh kiểm kê"
            : `Nhập từ ${supplierName}`;

      await tx.stockTransaction.create({
        data: {
          type: receiptType,
          referenceCode: receipt.code,
          medicineId: item.medicineId,
          batchId: batch.id,
          quantityChange: item.quantity,
          unitPrice: item.unitPrice,
          totalAmount: subtotal,
          balanceAfter,
          note: defaultTxNote,
          createdAt: importDate,
        },
      });
    }

    return receipt;
  });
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
    totalAmount: r.totalAmount,
    note: r.note,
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
      subtotal: item.subtotal,
    })),
  }));

  return { receipts, suppliers, medicines };
}

import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { prisma } from "@/lib/prisma";
import {
  getDaysBetweenUtc,
  getTodayDateOnlyUtc,
  getVnDateParts,
  normalizeExpiryDateUtc,
  pad2,
} from "@/lib/date-vn";
import {
  applyCellFormats,
  buildColumnWidths,
  formatVnDate,
  formatVnDateTime,
  sanitizeSpreadsheetString,
} from "@/lib/excel-format";
import {
  TRANSACTION_TYPE_LABELS,
  type StockTransactionType,
} from "@/lib/services/transaction-service";

const MAX_BACKUP_TRANSACTIONS = 5000;

function normalizeTxType(raw: string): StockTransactionType {
  if (
    raw === "OPENING_STOCK" ||
    raw === "AUDIT" ||
    raw === "EXPORT" ||
    raw === "VOID"
  ) {
    return raw;
  }
  return "IMPORT";
}

export async function GET() {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const now = new Date();
    const todayExpiry = getTodayDateOnlyUtc(now);
    const vnParts = getVnDateParts(now);
    const fileStamp = `${vnParts.year}${pad2(vnParts.month)}${pad2(vnParts.day)}_${pad2(vnParts.hour)}${pad2(vnParts.minute)}`;

    const [medicines, activeBatches, transactions] = await Promise.all([
      prisma.medicine.findMany({
        include: {
          batches: {
            where: { remainingQty: { gt: 0 } },
            select: {
              remainingQty: true,
              expiryDate: true,
            },
          },
        },
        orderBy: [{ code: "asc" }],
      }),
      prisma.medicineBatch.findMany({
        where: { remainingQty: { gt: 0 } },
        include: {
          medicine: {
            select: {
              code: true,
              name: true,
              unit: true,
              isActive: true,
            },
          },
        },
        orderBy: [
          { medicine: { code: "asc" } },
          { expiryDate: "asc" },
          { createdAt: "asc" },
        ],
      }),
      prisma.stockTransaction.findMany({
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: MAX_BACKUP_TRANSACTIONS,
        include: {
          medicine: {
            select: {
              code: true,
              name: true,
              unit: true,
            },
          },
          batch: {
            select: {
              batchNumber: true,
              expiryDate: true,
            },
          },
          createdBy: {
            select: {
              fullName: true,
              username: true,
            },
          },
        },
      }),
    ]);

    const workbook = XLSX.utils.book_new();

    // Sheet 1: Danh_muc_thuoc
    const medHeaders = [
      "Mã thuốc",
      "Tên thuốc",
      "Hoạt chất",
      "ĐVT",
      "Giá nhập (VNĐ)",
      "Giá bán (VNĐ)",
      "Tồn tối thiểu",
      "Tồn khả dụng",
      "Tồn hết hạn",
      "Trạng thái",
      "Ngày tạo",
    ];
    const medRows: (string | number)[][] = medicines.map((med) => {
      let validStock = 0;
      let expiredStock = 0;
      for (const b of med.batches) {
        const batchExpiry = normalizeExpiryDateUtc(b.expiryDate);
        if (batchExpiry < todayExpiry) {
          expiredStock += b.remainingQty;
        } else {
          validStock += b.remainingQty;
        }
      }

      return [
        sanitizeSpreadsheetString(med.code),
        sanitizeSpreadsheetString(med.name),
        sanitizeSpreadsheetString(med.activeIngredient),
        sanitizeSpreadsheetString(med.unit),
        med.importPrice,
        med.sellPrice,
        med.minStock,
        validStock,
        expiredStock,
        med.isActive ? "Đang kinh doanh" : "Ngừng kinh doanh",
        formatVnDateTime(med.createdAt),
      ];
    });
    const medAoa: (string | number)[][] = [medHeaders, ...medRows];
    const medSheet = XLSX.utils.aoa_to_sheet(medAoa);
    applyCellFormats(medSheet, medAoa, [0, 1, 2, 3, 9, 10], [4, 5, 6, 7, 8]);
    medSheet["!cols"] = buildColumnWidths(
      medHeaders,
      medAoa,
      [14, 32, 28, 10, 18, 18, 14, 14, 14, 18, 20]
    );
    XLSX.utils.book_append_sheet(workbook, medSheet, "Danh_muc_thuoc");

    // Sheet 2: Ton_kho_theo_lo (các lô còn tồn > 0 kèm HSD, giá nhập)
    const batchHeaders = [
      "Mã thuốc",
      "Tên thuốc",
      "ĐVT",
      "Số lô",
      "Hạn sử dụng",
      "Trạng thái HSD",
      "SL nhập ban đầu",
      "SL còn tồn",
      "Giá nhập lô (VNĐ)",
      "Giá trị tồn (VNĐ)",
    ];
    let totalBatchQty = 0;
    let totalBatchValue = 0;
    const batchRows: (string | number)[][] = activeBatches.map((b) => {
      const batchExpiry = normalizeExpiryDateUtc(b.expiryDate);
      const daysUntil = getDaysBetweenUtc(todayExpiry, batchExpiry);
      const expiryStatus =
        batchExpiry < todayExpiry
          ? "Đã hết hạn"
          : daysUntil <= 60
            ? `Sắp hết hạn (${daysUntil} ngày)`
            : "Còn hạn";
      const stockValue = b.remainingQty * b.importPrice;
      totalBatchQty += b.remainingQty;
      totalBatchValue += stockValue;

      return [
        sanitizeSpreadsheetString(b.medicine.code),
        sanitizeSpreadsheetString(b.medicine.name),
        sanitizeSpreadsheetString(b.medicine.unit),
        sanitizeSpreadsheetString(b.batchNumber),
        formatVnDate(b.expiryDate),
        expiryStatus,
        b.initialQty,
        b.remainingQty,
        b.importPrice,
        stockValue,
      ];
    });
    const batchFooter: (string | number)[] = [
      "TỔNG CỘNG",
      `${activeBatches.length} lô còn tồn`,
      "",
      "",
      "",
      "",
      "",
      totalBatchQty,
      "",
      totalBatchValue,
    ];
    const batchAoa: (string | number)[][] = [
      batchHeaders,
      ...batchRows,
      batchFooter,
    ];
    const batchSheet = XLSX.utils.aoa_to_sheet(batchAoa);
    applyCellFormats(batchSheet, batchAoa, [0, 1, 2, 3, 4, 5], [6, 7, 8, 9]);
    batchSheet["!cols"] = buildColumnWidths(
      batchHeaders,
      batchAoa,
      [14, 32, 10, 18, 16, 22, 16, 14, 18, 22]
    );
    XLSX.utils.book_append_sheet(workbook, batchSheet, "Ton_kho_theo_lo");

    // Sheet 3: Lich_su_giao_dich (tối đa 5.000 dòng gần nhất)
    const txHeaders = [
      "Thời gian",
      "Loại giao dịch",
      "Mã chứng từ",
      "Mã thuốc",
      "Tên thuốc",
      "ĐVT",
      "Số lô",
      "Hạn sử dụng",
      "SL thay đổi",
      "Đơn giá (VNĐ)",
      "Thành tiền (VNĐ)",
      "Tồn sau GD",
      "Người thực hiện",
      "Ghi chú",
    ];
    const txRows: (string | number)[][] = transactions.map((tx) => {
      const txType = normalizeTxType(tx.type);
      const actor = tx.createdBy
        ? `${tx.createdBy.fullName} (@${tx.createdBy.username})`
        : "";
      return [
        formatVnDateTime(tx.createdAt),
        TRANSACTION_TYPE_LABELS[txType],
        sanitizeSpreadsheetString(tx.referenceCode),
        sanitizeSpreadsheetString(tx.medicine.code),
        sanitizeSpreadsheetString(tx.medicine.name),
        sanitizeSpreadsheetString(tx.medicine.unit),
        sanitizeSpreadsheetString(tx.batch.batchNumber),
        formatVnDate(tx.batch.expiryDate),
        tx.quantityChange,
        tx.unitPrice,
        Number(tx.totalAmount),
        tx.balanceAfter,
        sanitizeSpreadsheetString(actor),
        sanitizeSpreadsheetString(tx.note),
      ];
    });
    const txAoa: (string | number)[][] = [txHeaders, ...txRows];
    const txSheet = XLSX.utils.aoa_to_sheet(txAoa);
    applyCellFormats(
      txSheet,
      txAoa,
      [0, 1, 2, 3, 4, 5, 6, 7, 12, 13],
      [8, 9, 10, 11]
    );
    txSheet["!cols"] = buildColumnWidths(
      txHeaders,
      txAoa,
      [20, 20, 22, 14, 30, 10, 18, 16, 14, 18, 20, 14, 24, 30]
    );
    XLSX.utils.book_append_sheet(workbook, txSheet, "Lich_su_giao_dich");

    const buffer = XLSX.write(workbook, {
      type: "buffer",
      bookType: "xlsx",
    }) as Buffer;

    const filename = `NhaThuocTruongTho_Backup_${fileStamp}.xlsx`;

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleApiError(error, "GET /api/backup/export");
  }
}

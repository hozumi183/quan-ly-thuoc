import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { prisma } from "@/lib/prisma";
import { nextMedicineCode } from "@/lib/code-counter";
import { getTodayDateOnlyUtc, normalizeExpiryDateUtc } from "@/lib/date-vn";
import { createImportReceiptTx } from "@/lib/services/import-service";
import type { CreatableReceiptType } from "@/lib/validations/import";
import {
  EXCEL_EXPIRY_FORMAT_NOTE,
  findImportHeaderRowIndex,
  formatIsoDateToVnDisplay,
  isIgnoredExcelSheetName,
  normalizeBatchNumberInput,
  normalizeHeader,
  parseDiscountAmount,
  parseExcelCodeOrBatch,
  parseExcelExpiryDate,
  parseInteger,
  parsePrice,
  parseVatPercent,
} from "@/lib/excel-parse";

const MAX_EXCEL_FILE_BYTES = 5 * 1024 * 1024; // 5 MB (hỗ trợ file nhiều sheet)
const MAX_EXCEL_ROWS = 2000;
const MAX_RAW_ROWS_PER_SHEET = 3000;
const MAX_TOTAL_RAW_ROWS = 15000;
const MAX_PREVIEW_ROWS = 100;

function hasZipMagicBytes(buf: Buffer): boolean {
  return (
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    buf[2] === 0x03 &&
    buf[3] === 0x04
  );
}

function formatRowRef(sheetName: string, rowNum: number): string {
  return `[Sheet ${sheetName} - Dòng ${rowNum}]`;
}

const excelImportRowSchema = z
  .object({
    code: z
      .string()
      .trim()
      .max(30, "Mã hàng hóa không được vượt quá 30 ký tự"),
    name: z
      .string()
      .trim()
      .min(1, "Thiếu Tên hàng hóa")
      .min(2, "Tên hàng hóa phải có ít nhất 2 ký tự")
      .max(150, "Tên hàng hóa không được vượt quá 150 ký tự"),
    batchNumber: z
      .string()
      .trim()
      .min(1, "Thiếu Số lô")
      .max(50, "Số lô không được vượt quá 50 ký tự"),
    expiryDate: z
      .string()
      .regex(
        /^\d{4}-\d{2}-\d{2}$/,
        `Hạn sử dụng không hợp lệ (${EXCEL_EXPIRY_FORMAT_NOTE})`
      ),
    quantity: z
      .number({ message: "Số lượng phải là số nguyên dương" })
      .int("Số lượng phải là số nguyên")
      .min(1, "Số lượng phải lớn hơn 0")
      .max(1_000_000, "Số lượng tối đa 1.000.000"),
    unit: z
      .string()
      .trim()
      .min(1, "Thiếu Đơn vị nhập")
      .max(30, "Đơn vị nhập không được vượt quá 30 ký tự"),
    unitPrice: z
      .number({ message: "Đơn giá không hợp lệ" })
      .min(0, "Đơn giá không được âm")
      .max(1_000_000_000, "Đơn giá tối đa 1.000.000.000 VNĐ"),
    totalDiscount: z
      .number({ message: "Tổng chiết khấu không hợp lệ" })
      .min(0, "Tổng chiết khấu không được âm")
      .max(10_000_000_000, "Tổng chiết khấu vượt quá giới hạn"),
    vatPercent: z
      .number({ message: "VAT % không hợp lệ (nhập số từ 0 đến 100)" })
      .min(0, "VAT % không được âm")
      .max(100, "VAT % tối đa 100%"),
  })
  .superRefine((row, ctx) => {
    if (row.code && row.code.length < 2) {
      ctx.addIssue({
        code: "custom",
        message:
          "Mã hàng hóa phải có ít nhất 2 ký tự (hoặc để trống để tự sinh)",
      });
    }
  });

type ValidatedExcelRow = z.infer<typeof excelImportRowSchema> & {
  sheetName: string;
  rowNum: number;
  isMissingBatch: boolean;
  sellPrice: number;
  importUnitPrice: number;
};

export interface ExcelSheetSummaryDTO {
  sheetName: string;
  rowCount: number;
  validCount: number;
  errorCount: number;
}

export interface ExcelPreviewRowDTO {
  sheetName: string;
  rowNum: number;
  code: string;
  matchedCode: string;
  isNewMedicine: boolean;
  name: string;
  batchNumber: string;
  isMissingBatch: boolean;
  expiryDate: string;
  expiryDateDisplay: string;
  quantity: number;
  unit: string;
  sellPrice: number;
  importUnitPrice: number;
  totalDiscount: number;
  vatPercent: number;
}

export interface ExcelImportPreviewDTO {
  dryRun: true;
  receiptType: CreatableReceiptType;
  canImport: boolean;
  validRowsCount: number;
  errorCount: number;
  errors: string[];
  sheetsSummary: ExcelSheetSummaryDTO[];
  newMedicines: { code: string; name: string; unit: string }[];
  restoredMedicines: { code: string; name: string }[];
  totalQty: number;
  totalSellValue: number;
  totalImportValue: number;
  previewRows: ExcelPreviewRowDTO[];
  hasMorePreviewRows: boolean;
}

class ExcelRowValidationError extends Error {
  readonly details: string[];

  constructor(details: string[]) {
    super(
      `File Excel có ${details.length} dòng lỗi. Vui lòng sửa lại rồi tải lên:`
    );
    this.name = "ExcelRowValidationError";
    this.details = details;
  }
}

export async function processExcelImportRequest(
  request: NextRequest,
  defaultReceiptType: CreatableReceiptType
): Promise<NextResponse> {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  const logLabel =
    defaultReceiptType === "OPENING_STOCK"
      ? "POST /api/opening-stock/import-excel"
      : "POST /api/imports/import-excel";

  try {
    const isDryRun =
      new URL(request.url).searchParams.get("dryRun") === "true";
    const formData = await request.formData();
    const file = formData.get("file");

    const rawType = String(formData.get("type") ?? "").trim();
    const receiptType: CreatableReceiptType =
      rawType === "IMPORT" || rawType === "OPENING_STOCK"
        ? rawType
        : defaultReceiptType;

    const rawImportDate = String(formData.get("importDate") ?? "").trim();
    const importDate = rawImportDate ? rawImportDate.slice(0, 40) : undefined;

    const rawSupplierId = String(formData.get("supplierId") ?? "").trim();
    const supplierId = rawSupplierId ? rawSupplierId.slice(0, 50) : null;

    const rawSupplierName = String(formData.get("supplierName") ?? "").trim();
    const supplierName =
      receiptType === "OPENING_STOCK"
        ? "Tồn kho đầu kỳ"
        : rawSupplierName.slice(0, 150);

    const rawNote = String(formData.get("note") ?? "").trim();
    const defaultNote =
      receiptType === "OPENING_STOCK"
        ? "Kiểm kê tồn đầu kỳ (nhập từ Excel)"
        : "Nhập kho từ Excel";
    const note = (rawNote || defaultNote).slice(0, 500);

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn file Excel (.xlsx) để tải lên." },
        { status: 400 }
      );
    }

    // 1. Kiểm tra đuôi file .xlsx
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      return NextResponse.json(
        {
          error:
            "Chỉ chấp nhận file Excel định dạng .xlsx. Vui lòng tải file mẫu .xlsx và thử lại.",
        },
        { status: 400 }
      );
    }

    // 2. Kiểm tra dung lượng file (<= 5MB) trước khi đọc buffer
    if (file.size <= 0) {
      return NextResponse.json(
        { error: "File Excel rỗng, không có dữ liệu." },
        { status: 400 }
      );
    }
    if (file.size > MAX_EXCEL_FILE_BYTES) {
      return NextResponse.json(
        {
          error:
            "Dung lượng file Excel vượt quá giới hạn cho phép (tối đa 5MB).",
        },
        { status: 400 }
      );
    }

    // 3. Kiểm tra chữ ký ZIP (magic bytes 50 4B 03 04) trước khi gọi XLSX.read
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (!hasZipMagicBytes(buffer)) {
      return NextResponse.json(
        {
          error:
            "File tải lên không phải định dạng .xlsx hợp lệ (sai chữ ký file ZIP).",
        },
        { status: 400 }
      );
    }

    const wb = XLSX.read(buffer, { type: "buffer" });
    if (wb.SheetNames.length === 0) {
      return NextResponse.json(
        { error: "File Excel không có sheet dữ liệu nào." },
        { status: 400 }
      );
    }

    // 4. Quét toàn bộ các sheet trong workbook, bỏ qua sheet hướng dẫn / rỗng / không có cột Tên hàng hóa
    const parsedRows: ValidatedExcelRow[] = [];
    const errors: string[] = [];
    const sheetsSummary: ExcelSheetSummaryDTO[] = [];
    let totalRawRowCount = 0;
    let nonEmptyRowCount = 0;
    let validSheetCount = 0;
    const todayExpiry = getTodayDateOnlyUtc();

    for (const sheetName of wb.SheetNames) {
      if (isIgnoredExcelSheetName(sheetName)) {
        continue;
      }

      const ws = wb.Sheets[sheetName];
      if (!ws || !ws["!ref"]) {
        continue;
      }

      const headerRowIdx = findImportHeaderRowIndex(ws);
      if (headerRowIdx < 0) {
        continue;
      }

      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
        defval: "",
        raw: true,
        range: headerRowIdx,
      });

      if (rawRows.length === 0) {
        continue;
      }

      if (rawRows.length > MAX_RAW_ROWS_PER_SHEET) {
        return NextResponse.json(
          {
            error: `Sheet "${sheetName}" có quá nhiều dòng (${rawRows.length} dòng). Vui lòng chia nhỏ tối đa ${MAX_EXCEL_ROWS} dòng dữ liệu mỗi lần tải lên.`,
          },
          { status: 400 }
        );
      }

      totalRawRowCount += rawRows.length;
      if (totalRawRowCount > MAX_TOTAL_RAW_ROWS) {
        return NextResponse.json(
          {
            error: `File Excel có tổng số dòng thô quá lớn (${totalRawRowCount} dòng). Vui lòng chia nhỏ file và thử lại.`,
          },
          { status: 400 }
        );
      }

      const formattedRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        ws,
        {
          defval: "",
          raw: false,
          range: headerRowIdx,
        }
      );

      validSheetCount += 1;
      let sheetNonEmptyCount = 0;
      let sheetValidCount = 0;
      let sheetErrorCount = 0;

      rawRows.forEach((rawRow, idx) => {
        const rowNum = headerRowIdx + idx + 2; // Đúng số dòng hiển thị trên Excel (1-indexed)
        const rowRef = formatRowRef(sheetName, rowNum);
        const fmtRow = formattedRows[idx] ?? {};

        const normalizedRaw = new Map<string, unknown>();
        const normalizedFmt = new Map<string, unknown>();
        for (const [k, v] of Object.entries(rawRow)) {
          const nk = normalizeHeader(k);
          if (!normalizedRaw.has(nk)) {
            normalizedRaw.set(nk, v);
          }
        }
        for (const [k, v] of Object.entries(fmtRow)) {
          const nk = normalizeHeader(k);
          if (!normalizedFmt.has(nk)) {
            normalizedFmt.set(nk, v);
          }
        }

        const pickPair = (...keys: string[]): { raw: unknown; fmt: unknown } => {
          for (const k of keys) {
            const v = normalizedRaw.get(k);
            if (v !== undefined && v !== null && String(v).trim() !== "") {
              return { raw: v, fmt: normalizedFmt.get(k) };
            }
          }
          return { raw: "", fmt: "" };
        };

        const codeCell = pickPair(
          "mahanghoa",
          "mathuoc",
          "mahang",
          "code",
          "ma"
        );
        const nameCell = pickPair(
          "tenhanghoa",
          "tenthuoc",
          "tenhang",
          "name",
          "ten"
        );
        const batchCell = pickPair("solo", "lo", "batch", "batchnumber", "lot");
        const expiryCell = pickPair(
          "hansudung",
          "hansudungddmmyyyy",
          "hsd",
          "expirydate",
          "exp"
        );
        const qtyCell = pickPair(
          "soluong",
          "soluongtonthucte",
          "soluongnhap",
          "sl",
          "quantity",
          "qty"
        );
        const unitCell = pickPair(
          "donvinhap",
          "dvt",
          "donvitinh",
          "donvi",
          "unit"
        );
        const priceCell = pickPair(
          "dongia",
          "giaban",
          "giabanvnd",
          "sellprice",
          "dongianhap",
          "giavonvnd",
          "giavon",
          "gianhapvnd",
          "gianhap",
          "unitprice",
          "price"
        );
        const discountCell = pickPair(
          "tongchietkhau",
          "chietkhau",
          "ck",
          "discount",
          "totaldiscount"
        );
        // Nhận diện linh hoạt VAT, VAT%, VAT %, VAT (%) — tất cả đều chuẩn hóa về "vat"
        const vatCell = pickPair("vat", "vatpercent", "thuevat", "thue");

        const code = parseExcelCodeOrBatch(
          codeCell.raw,
          codeCell.fmt
        ).toUpperCase();
        const name = String(nameCell.raw ?? "").trim();
        const rawBatchStr = parseExcelCodeOrBatch(batchCell.raw, batchCell.fmt);
        const unit = String(unitCell.raw ?? "").trim();

        // Bỏ qua dòng hoàn toàn trống (bao gồm các dòng trống đã format sẵn trong file mẫu)
        const isCompletelyEmpty =
          !code &&
          !name &&
          !rawBatchStr &&
          !String(expiryCell.raw ?? "").trim() &&
          !String(qtyCell.raw ?? "").trim() &&
          !unit &&
          !String(priceCell.raw ?? "").trim() &&
          !String(discountCell.raw ?? "").trim() &&
          !String(vatCell.raw ?? "").trim();

        if (isCompletelyEmpty) {
          return;
        }

        nonEmptyRowCount += 1;
        sheetNonEmptyCount += 1;
        if (nonEmptyRowCount > MAX_EXCEL_ROWS) {
          return;
        }

        // Cho phép bỏ trống Số lô (hoặc "-") -> tự gán "KHONG-LO"
        const { batchNumber, isMissingBatch } = normalizeBatchNumberInput(
          batchCell.raw,
          batchCell.fmt
        );
        const expiryDate = parseExcelExpiryDate(expiryCell.raw) ?? "";
        const quantity = parseInteger(qtyCell.raw);
        const unitPrice = parsePrice(priceCell.raw, 0);
        // Xử lý linh hoạt ký tự đánh dấu không phải số ("X", "Đ", "-", ...) ở cột Tổng chiết khấu -> 0
        const totalDiscount = parseDiscountAmount(discountCell.raw);
        const vatPercent = parseVatPercent(vatCell.raw);

        const validated = excelImportRowSchema.safeParse({
          code,
          name,
          batchNumber,
          expiryDate,
          quantity,
          unit,
          unitPrice,
          totalDiscount,
          vatPercent,
        });

        if (!validated.success) {
          const firstMsg =
            validated.error.issues[0]?.message ?? "Dữ liệu dòng không hợp lệ";
          errors.push(`${rowRef}: ${firstMsg}.`);
          sheetErrorCount += 1;
          return;
        }

        if (
          receiptType === "IMPORT" &&
          normalizeExpiryDateUtc(validated.data.expiryDate) < todayExpiry
        ) {
          errors.push(
            `${rowRef}: Không được nhập lô "${validated.data.batchNumber}" đã hết hạn sử dụng (${formatIsoDateToVnDisplay(validated.data.expiryDate)}) vào phiếu nhập hàng mới.`
          );
          sheetErrorCount += 1;
          return;
        }

        // Quy đổi cột Đơn giá trong Excel làm Giá bán (sellPrice); Giá nhập mặc định = 0 (cập nhật sau)
        const sellPrice = Math.round(validated.data.unitPrice);

        parsedRows.push({
          sheetName,
          rowNum,
          isMissingBatch,
          ...validated.data,
          sellPrice,
          importUnitPrice: 0,
        });
        sheetValidCount += 1;
      });

      if (sheetNonEmptyCount > 0) {
        sheetsSummary.push({
          sheetName,
          rowCount: sheetNonEmptyCount,
          validCount: sheetValidCount,
          errorCount: sheetErrorCount,
        });
      }
    }

    if (validSheetCount === 0) {
      return NextResponse.json(
        {
          error:
            'File Excel không có sheet dữ liệu hợp lệ nào (không tìm thấy cột "Tên hàng hóa").',
        },
        { status: 400 }
      );
    }

    if (nonEmptyRowCount === 0) {
      return NextResponse.json(
        { error: "File Excel không có dòng dữ liệu nào." },
        { status: 400 }
      );
    }

    if (nonEmptyRowCount > MAX_EXCEL_ROWS) {
      return NextResponse.json(
        {
          error: `File Excel có ${nonEmptyRowCount} dòng dữ liệu trên các sheet, vượt quá giới hạn tối đa ${MAX_EXCEL_ROWS} dòng mỗi lần tải lên. Vui lòng chia nhỏ file.`,
        },
        { status: 400 }
      );
    }

    // Chế độ xem trước (?dryRun=true): chỉ kiểm tra đối chiếu DB (KHÔNG ghi dữ liệu)
    if (isDryRun) {
      const existingMedicines = await prisma.medicine.findMany({
        select: { id: true, code: true, name: true, unit: true, isActive: true },
      });

      type MedPreviewRow = (typeof existingMedicines)[number];
      const medByCode = new Map<string, MedPreviewRow>();
      const medByName = new Map<string, MedPreviewRow>();
      for (const m of existingMedicines) {
        medByCode.set(m.code.toUpperCase(), m);
        const nameKey = m.name.trim().toLowerCase();
        const prev = medByName.get(nameKey);
        if (!prev || (!prev.isActive && m.isActive)) {
          medByName.set(nameKey, m);
        }
      }

      const allErrors = [...errors];
      const newMedicinesMap = new Map<
        string,
        { code: string; name: string; unit: string }
      >();
      const restoredMedicinesMap = new Map<
        string,
        { code: string; name: string }
      >();
      const seenBatchRowByKey = new Map<
        string,
        { sheetName: string; rowNum: number }
      >();

      let totalQty = 0;
      let totalSellValue = 0;
      const previewRows: ExcelPreviewRowDTO[] = [];

      for (const row of parsedRows) {
        const matched =
          (row.code ? medByCode.get(row.code) : undefined) ??
          medByName.get(row.name.toLowerCase());

        const isNewMedicine = !matched;
        const matchedCode = matched
          ? matched.code
          : row.code || "(Tự sinh TH)";

        if (!matched) {
          const newKey = row.code
            ? `code:${row.code}`
            : `name:${row.name.toLowerCase()}`;
          if (!newMedicinesMap.has(newKey)) {
            newMedicinesMap.set(newKey, {
              code: row.code || "(Tự sinh TH)",
              name: row.name,
              unit: row.unit,
            });
          }
        } else if (!matched.isActive) {
          restoredMedicinesMap.set(matched.code, {
            code: matched.code,
            name: matched.name,
          });
        }

        const medIdentity = matched
          ? `id:${matched.id}`
          : row.code
            ? `code:${row.code}`
            : `name:${row.name.toLowerCase()}`;
        const dupKey = `${medIdentity}|${row.batchNumber}|${row.expiryDate}`;
        const prevRef = seenBatchRowByKey.get(dupKey);
        if (prevRef !== undefined) {
          allErrors.push(
            `${formatRowRef(row.sheetName, row.rowNum)}: Trùng lặp cùng Thuốc, Số lô "${row.batchNumber}" và HSD ${formatIsoDateToVnDisplay(row.expiryDate)} với ${formatRowRef(prevRef.sheetName, prevRef.rowNum)} trong cùng file Excel.`
          );
        } else {
          seenBatchRowByKey.set(dupKey, {
            sheetName: row.sheetName,
            rowNum: row.rowNum,
          });
        }

        totalQty += row.quantity;
        totalSellValue += row.quantity * row.sellPrice;

        if (previewRows.length < MAX_PREVIEW_ROWS) {
          previewRows.push({
            sheetName: row.sheetName,
            rowNum: row.rowNum,
            code: row.code,
            matchedCode,
            isNewMedicine,
            name: row.name,
            batchNumber: row.batchNumber,
            isMissingBatch: row.isMissingBatch,
            expiryDate: row.expiryDate,
            expiryDateDisplay: formatIsoDateToVnDisplay(row.expiryDate),
            quantity: row.quantity,
            unit: row.unit,
            sellPrice: row.sellPrice,
            importUnitPrice: row.importUnitPrice,
            totalDiscount: row.totalDiscount,
            vatPercent: row.vatPercent,
          });
        }
      }

      const payload: ExcelImportPreviewDTO = {
        dryRun: true,
        receiptType,
        canImport: allErrors.length === 0 && parsedRows.length > 0,
        validRowsCount: parsedRows.length,
        errorCount: allErrors.length,
        errors: allErrors.slice(0, 50),
        sheetsSummary,
        newMedicines: Array.from(newMedicinesMap.values()),
        restoredMedicines: Array.from(restoredMedicinesMap.values()),
        totalQty,
        totalSellValue,
        totalImportValue: 0,
        previewRows,
        hasMorePreviewRows: parsedRows.length > MAX_PREVIEW_ROWS,
      };

      return NextResponse.json(payload);
    }

    if (receiptType === "IMPORT" && supplierName.trim().length < 2) {
      return NextResponse.json(
        {
          error:
            "Vui lòng chọn hoặc nhập tên nhà cung cấp trước khi xác nhận nhập kho.",
        },
        { status: 400 }
      );
    }

    if (errors.length > 0) {
      return NextResponse.json(
        {
          error: `File Excel có ${errors.length} dòng lỗi. Vui lòng sửa lại rồi tải lên:`,
          details: errors.slice(0, 30),
        },
        { status: 400 }
      );
    }

    if (parsedRows.length === 0) {
      return NextResponse.json(
        { error: "Không tìm thấy dòng dữ liệu hợp lệ nào trong file Excel." },
        { status: 400 }
      );
    }

    // 5. Gói toàn bộ đọc danh mục + khôi phục + sinh mã TH nguyên tử + lập phiếu trong 1 transaction
    const result = await prisma.$transaction(
      async (tx) => {
        const existingMedicines = await tx.medicine.findMany({
          select: {
            id: true,
            code: true,
            name: true,
            unit: true,
            isActive: true,
            importPrice: true,
            sellPrice: true,
            units: {
              select: { name: true, conversionRate: true },
            },
          },
        });

        type MedRow = (typeof existingMedicines)[number];
        const medByCode = new Map<string, MedRow>();
        const medByName = new Map<string, MedRow>();
        let maxCodeNum = 0;

        for (const m of existingMedicines) {
          medByCode.set(m.code.toUpperCase(), m);
          const nameKey = m.name.trim().toLowerCase();
          const prev = medByName.get(nameKey);
          if (!prev || (!prev.isActive && m.isActive)) {
            medByName.set(nameKey, m);
          }
          const match = /^TH(\d+)$/i.exec(m.code);
          if (match) {
            const n = Number.parseInt(match[1], 10);
            if (n > maxCodeNum) maxCodeNum = n;
          }
        }

        const txValidationErrors: string[] = [];
        const seenBatchRowByKey = new Map<
          string,
          { sheetName: string; rowNum: number }
        >();

        for (const row of parsedRows) {
          const matched =
            (row.code ? medByCode.get(row.code) : undefined) ??
            medByName.get(row.name.toLowerCase());

          const medIdentity = matched
            ? `id:${matched.id}`
            : row.code
              ? `code:${row.code}`
              : `name:${row.name.toLowerCase()}`;
          const dupKey = `${medIdentity}|${row.batchNumber}|${row.expiryDate}`;
          const prevRef = seenBatchRowByKey.get(dupKey);
          if (prevRef !== undefined) {
            txValidationErrors.push(
              `${formatRowRef(row.sheetName, row.rowNum)}: Trùng lặp cùng Thuốc, Số lô "${row.batchNumber}" và HSD ${formatIsoDateToVnDisplay(row.expiryDate)} với ${formatRowRef(prevRef.sheetName, prevRef.rowNum)} trong cùng file Excel. Vui lòng gộp số lượng lại.`
            );
          } else {
            seenBatchRowByKey.set(dupKey, {
              sheetName: row.sheetName,
              rowNum: row.rowNum,
            });
          }
        }

        if (txValidationErrors.length > 0) {
          throw new ExcelRowValidationError(txValidationErrors);
        }

        let createdMedicinesCount = 0;
        const updatedSellPriceIds = new Set<string>();
        const restoredCodesSet = new Set<string>();
        const itemsToImport: {
          medicineId: string;
          batchNumber: string;
          expiryDate: string;
          quantity: number;
          unitPrice: number;
          unitName?: string;
          conversionRate?: number;
        }[] = [];

        for (const row of parsedRows) {
          let med =
            (row.code ? medByCode.get(row.code) : undefined) ??
            medByName.get(row.name.toLowerCase());

          if (med) {
            // Thuốc đã tồn tại: khôi phục nếu từng ngừng kinh doanh & cập nhật Giá bán nếu Đơn giá > 0
            // Giữ nguyên importPrice hiện có trong DB (không ghi đè thành 0)
            const needRestore = !med.isActive;
            const needUpdateSellPrice =
              row.sellPrice > 0 && row.sellPrice !== med.sellPrice;

            if (needRestore || needUpdateSellPrice) {
              await tx.medicine.update({
                where: { id: med.id },
                data: {
                  ...(needRestore ? { isActive: true } : {}),
                  ...(needUpdateSellPrice ? { sellPrice: row.sellPrice } : {}),
                },
              });
              med = {
                ...med,
                isActive: true,
                sellPrice: needUpdateSellPrice ? row.sellPrice : med.sellPrice,
              };
              medByCode.set(med.code.toUpperCase(), med);
              medByName.set(med.name.trim().toLowerCase(), med);
              if (needRestore) restoredCodesSet.add(med.code);
              if (needUpdateSellPrice) updatedSellPriceIds.add(med.id);
            }
          } else {
            const newCode =
              row.code || (await nextMedicineCode(tx, maxCodeNum));
            const matchCreated = /^TH(\d+)$/i.exec(newCode);
            if (matchCreated) {
              const n = Number.parseInt(matchCreated[1], 10);
              if (n > maxCodeNum) maxCodeNum = n;
            }

            // Tạo mới Medicine: sellPrice = Đơn giá từ Excel, importPrice = 0 (cập nhật sau)
            const created = await tx.medicine.create({
              data: {
                code: newCode,
                name: row.name,
                activeIngredient: "Đang cập nhật",
                unit: row.unit,
                importPrice: 0,
                sellPrice: row.sellPrice,
                minStock: 10,
              },
              select: {
                id: true,
                code: true,
                name: true,
                unit: true,
                isActive: true,
                importPrice: true,
                sellPrice: true,
                units: {
                  select: { name: true, conversionRate: true },
                },
              },
            });
            med = created;
            medByCode.set(created.code.toUpperCase(), created);
            medByName.set(created.name.trim().toLowerCase(), created);
            createdMedicinesCount += 1;
          }

          // Nếu Đơn vị nhập khớp với đơn vị quy đổi đã cấu hình trên thuốc, áp dụng hệ số quy đổi tự động
          let resolvedUnitName: string | undefined;
          let resolvedConversionRate: number | undefined;
          if (row.unit.toLowerCase() === med.unit.toLowerCase()) {
            resolvedUnitName = med.unit;
            resolvedConversionRate = 1;
          } else {
            const matchedUnit = med.units.find(
              (u) => u.name.toLowerCase() === row.unit.toLowerCase()
            );
            if (matchedUnit) {
              resolvedUnitName = matchedUnit.name;
              resolvedConversionRate = matchedUnit.conversionRate;
            }
          }

          // ImportItem & Batch lưu unitPrice / importPrice = 0 (tổng tiền phiếu nhập = 0)
          itemsToImport.push({
            medicineId: med.id,
            batchNumber: row.batchNumber,
            expiryDate: row.expiryDate,
            quantity: row.quantity,
            unitPrice: 0,
            ...(resolvedUnitName
              ? {
                  unitName: resolvedUnitName,
                  conversionRate: resolvedConversionRate,
                }
              : {}),
          });
        }

        const receipt = await createImportReceiptTx(
          tx,
          {
            type: receiptType,
            supplierId: receiptType === "IMPORT" ? supplierId : null,
            supplierName,
            importDate,
            note,
            items: itemsToImport,
          },
          auth.session.userId
        );

        const restoredCodes = Array.from(restoredCodesSet);
        return {
          receipt,
          importedRows: itemsToImport.length,
          sheetsSummary,
          createdMedicinesCount,
          updatedSellPriceCount: updatedSellPriceIds.size,
          restoredMedicinesCount: restoredCodes.length,
          restoredCodes,
        };
      },
      { timeout: 60000, maxWait: 10000 }
    );

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof ExcelRowValidationError) {
      return NextResponse.json(
        {
          error: error.message,
          details: error.details.slice(0, 30),
        },
        { status: 400 }
      );
    }

    return handleApiError(error, logLabel);
  }
}

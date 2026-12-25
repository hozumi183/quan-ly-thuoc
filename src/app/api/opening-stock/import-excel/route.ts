import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { prisma } from "@/lib/prisma";
import { nextMedicineCode } from "@/lib/code-counter";
import { createImportReceiptTx } from "@/lib/services/import-service";
import {
  normalizeHeader,
  parseExcelExpiryDate,
  parseInteger,
} from "@/lib/excel-parse";

const MAX_EXCEL_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_EXCEL_ROWS = 500;
const MAX_RAW_SHEET_ROWS = 2000; // Cho phép file mẫu có sẵn 500 dòng trống định dạng Text (@)

function hasZipMagicBytes(buf: Buffer): boolean {
  return (
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    buf[2] === 0x03 &&
    buf[3] === 0x04
  );
}

const excelOpeningStockRowSchema = z
  .object({
    code: z.string().trim().max(30, "Mã thuốc không được vượt quá 30 ký tự"),
    name: z.string().trim().max(150, "Tên thuốc không được vượt quá 150 ký tự"),
    activeIngredient: z
      .string()
      .trim()
      .max(200, "Tên hoạt chất không được vượt quá 200 ký tự"),
    unit: z
      .string()
      .trim()
      .min(1, "Đơn vị tính không được để trống")
      .max(30, "Đơn vị tính không được vượt quá 30 ký tự"),
    batchNumber: z
      .string()
      .trim()
      .min(1, "Thiếu Số lô (Batch)")
      .max(50, "Số lô không được vượt quá 50 ký tự"),
    expiryDate: z
      .string()
      .regex(
        /^\d{4}-\d{2}-\d{2}$/,
        "Hạn sử dụng không hợp lệ (cần DD/MM/YYYY hoặc YYYY-MM-DD)"
      ),
    quantity: z
      .number({ message: "Số lượng phải là số nguyên lớn hơn 0" })
      .int("Số lượng phải là số nguyên")
      .min(1, "Số lượng phải lớn hơn 0")
      .max(1_000_000, "Số lượng tối đa 1.000.000"),
    unitPrice: z
      .number({ message: "Giá vốn phải là số nguyên không âm" })
      .int("Giá vốn phải là số nguyên (VNĐ)")
      .min(0, "Giá vốn không được âm")
      .max(100_000_000, "Giá vốn tối đa 100.000.000 VNĐ"),
    sellPrice: z
      .number({ message: "Giá bán phải là số nguyên không âm" })
      .int("Giá bán phải là số nguyên (VNĐ)")
      .min(0, "Giá bán không được âm")
      .max(100_000_000, "Giá bán tối đa 100.000.000 VNĐ"),
  })
  .superRefine((row, ctx) => {
    if (!row.code && !row.name) {
      ctx.addIssue({
        code: "custom",
        message: "Thiếu cả Mã thuốc và Tên thuốc",
      });
    }
    if (row.code && row.code.length < 2) {
      ctx.addIssue({
        code: "custom",
        message: "Mã thuốc phải có ít nhất 2 ký tự",
      });
    }
    if (row.name && row.name.length < 2) {
      ctx.addIssue({
        code: "custom",
        message: "Tên thuốc phải có ít nhất 2 ký tự",
      });
    }
  });

type ValidatedExcelRow = z.infer<typeof excelOpeningStockRowSchema> & {
  rowNum: number;
};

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

export async function POST(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const isDryRun =
      new URL(request.url).searchParams.get("dryRun") === "true";
    const formData = await request.formData();
    const file = formData.get("file");
    const rawImportDate = String(formData.get("importDate") ?? "").trim();
    const importDate = rawImportDate ? rawImportDate.slice(0, 40) : undefined;
    const rawNote = String(formData.get("note") ?? "").trim();
    const note = (rawNote || "Kiểm kê tồn đầu kỳ (nhập từ Excel)").slice(
      0,
      500
    );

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

    // 2. Kiểm tra dung lượng file (<= 2MB) trước khi đọc buffer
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
            "Dung lượng file Excel vượt quá giới hạn cho phép (tối đa 2MB).",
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
    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) {
      return NextResponse.json(
        { error: "File Excel không có sheet dữ liệu nào." },
        { status: 400 }
      );
    }

    const ws = wb.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
      defval: "",
    });

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "File Excel không có dòng dữ liệu nào." },
        { status: 400 }
      );
    }

    // Chặn file quá lớn ở mức raw sheet trước khi duyệt
    if (rows.length > MAX_RAW_SHEET_ROWS) {
      return NextResponse.json(
        {
          error: `File Excel có quá nhiều dòng (${rows.length} dòng). Vui lòng chia nhỏ tối đa ${MAX_EXCEL_ROWS} dòng dữ liệu mỗi lần tải lên.`,
        },
        { status: 400 }
      );
    }

    // 4. Parse & Validate từng dòng bằng Zod trước khi ghi vào DB (bỏ qua dòng trống từ file mẫu)
    const parsedRows: ValidatedExcelRow[] = [];
    const errors: string[] = [];
    let nonEmptyRowCount = 0;

    rows.forEach((rawRow, idx) => {
      const rowNum = idx + 2; // Dòng 1 là tiêu đề
      const normalized = new Map<string, unknown>();
      for (const [k, v] of Object.entries(rawRow)) {
        normalized.set(normalizeHeader(k), v);
      }

      const pick = (...keys: string[]) => {
        for (const k of keys) {
          const v = normalized.get(k);
          if (v !== undefined && v !== null && String(v).trim() !== "") {
            return v;
          }
        }
        return "";
      };

      const code = String(pick("mathuoc", "code", "ma")).trim().toUpperCase();
      const name = String(pick("tenthuoc", "name", "ten")).trim();
      const activeIngredient = String(
        pick("hoatchat", "activeingredient")
      ).trim();
      const unit = String(pick("dvt", "donvitinh", "unit")).trim() || "Hộp";
      const batchNumber = String(pick("solo", "batch", "batchnumber"))
        .trim()
        .toUpperCase();
      const expiryRaw = pick(
        "hansudungddmmyyyy",
        "hansudung",
        "hsd",
        "expirydate"
      );
      const qtyRaw = pick("soluong", "soluongtonthucte", "sl", "quantity");
      const costRaw = pick(
        "giavonvnd",
        "giavon",
        "gianhapvnd",
        "gianhap",
        "dongia",
        "unitprice"
      );
      const sellRaw = pick("giabanvnd", "giaban", "sellprice");

      // Bỏ qua dòng hoàn toàn trống (bao gồm các dòng trống đã format sẵn cột HSD trong file mẫu)
      if (!code && !name && !batchNumber && !qtyRaw) {
        return;
      }

      nonEmptyRowCount += 1;
      if (nonEmptyRowCount > MAX_EXCEL_ROWS) {
        return;
      }

      const expiryDate = parseExcelExpiryDate(expiryRaw) ?? "";
      const quantity = parseInteger(qtyRaw);
      const unitPrice = parseInteger(costRaw, 0);
      const hasSellInput = String(sellRaw ?? "").trim() !== "";
      const sellPrice = hasSellInput ? parseInteger(sellRaw) : unitPrice;

      const validated = excelOpeningStockRowSchema.safeParse({
        code,
        name,
        activeIngredient,
        unit,
        batchNumber,
        expiryDate,
        quantity,
        unitPrice,
        sellPrice,
      });

      if (!validated.success) {
        const firstMsg =
          validated.error.issues[0]?.message ?? "Dữ liệu dòng không hợp lệ";
        errors.push(`Dòng ${rowNum}: ${firstMsg}.`);
        return;
      }

      parsedRows.push({
        rowNum,
        ...validated.data,
      });
    });

    if (nonEmptyRowCount > MAX_EXCEL_ROWS) {
      return NextResponse.json(
        {
          error: `File Excel có ${nonEmptyRowCount} dòng dữ liệu, vượt quá giới hạn tối đa ${MAX_EXCEL_ROWS} dòng mỗi lần tải lên. Vui lòng chia nhỏ file.`,
        },
        { status: 400 }
      );
    }

    // Chế độ xem trước (?dryRun=true): chỉ kiểm tra đối chiếu DB (KHÔNG ghi dữ liệu)
    if (isDryRun) {
      const existingMedicines = await prisma.medicine.findMany({
        select: { id: true, code: true, name: true, isActive: true },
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
      const seenBatchRowByKey = new Map<string, number>();

      let totalQty = 0;
      let totalValue = 0;

      for (const row of parsedRows) {
        const matched =
          (row.code ? medByCode.get(row.code) : undefined) ??
          (row.name ? medByName.get(row.name.toLowerCase()) : undefined);

        if (!matched) {
          if (!row.name && !newMedicinesMap.has(row.code)) {
            allErrors.push(
              `Dòng ${row.rowNum}: Mã thuốc "${row.code}" chưa có trong danh mục — vui lòng điền thêm cột Tên thuốc để hệ thống tự tạo mới.`
            );
          } else if (row.name) {
            const newKey = row.code || `name:${row.name.toLowerCase()}`;
            if (!newMedicinesMap.has(newKey)) {
              newMedicinesMap.set(newKey, {
                code: row.code || "(Tự sinh TH)",
                name: row.name,
                unit: row.unit,
              });
            }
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
        const prevRowNum = seenBatchRowByKey.get(dupKey);
        if (prevRowNum !== undefined) {
          allErrors.push(
            `Dòng ${row.rowNum}: Trùng lặp cùng Thuốc, Số lô "${row.batchNumber}" và HSD ${row.expiryDate} với dòng ${prevRowNum} trong cùng file Excel.`
          );
        } else {
          seenBatchRowByKey.set(dupKey, row.rowNum);
        }

        totalQty += row.quantity;
        totalValue += row.quantity * row.unitPrice;
      }

      return NextResponse.json({
        dryRun: true,
        canImport: allErrors.length === 0 && parsedRows.length > 0,
        validRowsCount: parsedRows.length,
        errorCount: allErrors.length,
        errors: allErrors.slice(0, 30),
        newMedicines: Array.from(newMedicinesMap.values()),
        restoredMedicines: Array.from(restoredMedicinesMap.values()),
        totalQty,
        totalValue,
        sampleRows: parsedRows.slice(0, 8),
      });
    }

    if (errors.length > 0) {
      return NextResponse.json(
        {
          error: `File Excel có ${errors.length} dòng lỗi. Vui lòng sửa lại rồi tải lên:`,
          details: errors.slice(0, 15),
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

    // 6. Gói toàn bộ đọc danh mục + khôi phục + sinh mã TH nguyên tử + lập phiếu Tồn đầu kỳ trong 1 transaction
    const result = await prisma.$transaction(
      async (tx) => {
        const existingMedicines = await tx.medicine.findMany({
          select: {
            id: true,
            code: true,
            name: true,
            isActive: true,
            importPrice: true,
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
          // Ưu tiên bản đang active nếu trùng tên
          if (!prev || (!prev.isActive && m.isActive)) {
            medByName.set(nameKey, m);
          }
          const match = /^TH(\d+)$/i.exec(m.code);
          if (match) {
            const n = Number.parseInt(match[1], 10);
            if (n > maxCodeNum) maxCodeNum = n;
          }
        }

        // Kiểm tra trước các dòng chỉ có mã mới nhưng thiếu Tên thuốc & kiểm tra trùng (Thuốc, Số lô, HSD) trong cùng file
        const txValidationErrors: string[] = [];
        const plannedNewCodes = new Set<string>();
        const seenBatchRowByKey = new Map<string, number>();

        for (const row of parsedRows) {
          const matched =
            (row.code ? medByCode.get(row.code) : undefined) ??
            (row.name ? medByName.get(row.name.toLowerCase()) : undefined);
          if (!matched && !row.name && !plannedNewCodes.has(row.code)) {
            txValidationErrors.push(
              `Dòng ${row.rowNum}: Mã thuốc "${row.code}" chưa có trong danh mục — vui lòng điền thêm cột Tên thuốc để hệ thống tự tạo mới.`
            );
          } else if (!matched && row.code && row.name) {
            plannedNewCodes.add(row.code);
          }

          const medIdentity = matched
            ? `id:${matched.id}`
            : row.code
              ? `code:${row.code}`
              : `name:${row.name.toLowerCase()}`;
          const dupKey = `${medIdentity}|${row.batchNumber}|${row.expiryDate}`;
          const prevRowNum = seenBatchRowByKey.get(dupKey);
          if (prevRowNum !== undefined) {
            txValidationErrors.push(
              `Dòng ${row.rowNum}: Trùng lặp cùng Thuốc, Số lô "${row.batchNumber}" và HSD ${row.expiryDate} với dòng ${prevRowNum} trong cùng file Excel. Vui lòng gộp số lượng lại.`
            );
          } else {
            seenBatchRowByKey.set(dupKey, row.rowNum);
          }
        }

        if (txValidationErrors.length > 0) {
          throw new ExcelRowValidationError(txValidationErrors);
        }

        let createdMedicinesCount = 0;
        const restoredCodesSet = new Set<string>();
        const itemsToImport: {
          medicineId: string;
          batchNumber: string;
          expiryDate: string;
          quantity: number;
          unitPrice: number;
        }[] = [];

        for (const row of parsedRows) {
          let med =
            (row.code ? medByCode.get(row.code) : undefined) ??
            (row.name ? medByName.get(row.name.toLowerCase()) : undefined);

          if (med && !med.isActive) {
            await tx.medicine.update({
              where: { id: med.id },
              data: { isActive: true },
            });
            med = { ...med, isActive: true };
            medByCode.set(med.code.toUpperCase(), med);
            medByName.set(med.name.trim().toLowerCase(), med);
            restoredCodesSet.add(med.code);
          } else if (!med) {
            const newCode =
              row.code || (await nextMedicineCode(tx, maxCodeNum));
            const matchCreated = /^TH(\d+)$/i.exec(newCode);
            if (matchCreated) {
              const n = Number.parseInt(matchCreated[1], 10);
              if (n > maxCodeNum) maxCodeNum = n;
            }

            const created = await tx.medicine.create({
              data: {
                code: newCode,
                name: row.name,
                activeIngredient: row.activeIngredient || "Đang cập nhật",
                unit: row.unit || "Hộp",
                importPrice: row.unitPrice,
                sellPrice: row.sellPrice > 0 ? row.sellPrice : row.unitPrice,
                minStock: 10,
              },
              select: {
                id: true,
                code: true,
                name: true,
                isActive: true,
                importPrice: true,
              },
            });
            med = created;
            medByCode.set(created.code.toUpperCase(), created);
            medByName.set(created.name.trim().toLowerCase(), created);
            createdMedicinesCount += 1;
          }

          itemsToImport.push({
            medicineId: med.id,
            batchNumber: row.batchNumber,
            expiryDate: row.expiryDate,
            quantity: row.quantity,
            unitPrice: row.unitPrice,
          });
        }

        const receipt = await createImportReceiptTx(
          tx,
          {
            type: "OPENING_STOCK",
            supplierName: "Tồn kho đầu kỳ",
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
          createdMedicinesCount,
          restoredMedicinesCount: restoredCodes.length,
          restoredCodes,
        };
      },
      { timeout: 30000, maxWait: 10000 }
    );

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof ExcelRowValidationError) {
      return NextResponse.json(
        {
          error: error.message,
          details: error.details.slice(0, 15),
        },
        { status: 400 }
      );
    }

    return handleApiError(error, "POST /api/opening-stock/import-excel");
  }
}

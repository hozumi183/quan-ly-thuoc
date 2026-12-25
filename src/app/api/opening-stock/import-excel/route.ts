import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { createImportReceiptTx } from "@/lib/services/import-service";
import {
  normalizeHeader,
  parseExcelExpiryDate,
  parseInteger,
} from "@/lib/excel-parse";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const importDate =
      String(formData.get("importDate") ?? "").trim() || undefined;
    const note =
      String(formData.get("note") ?? "").trim() ||
      "Kiểm kê tồn đầu kỳ (nhập từ Excel)";

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Vui lòng chọn file Excel (.xlsx) để tải lên." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const wb = XLSX.read(Buffer.from(arrayBuffer), { type: "buffer" });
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

    // Tải toàn bộ danh mục thuốc hiện có (kể cả đã xóa mềm isActive = false để tự khôi phục)
    const existingMedicines = await prisma.medicine.findMany({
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

    interface ParsedExcelRow {
      rowNum: number;
      code: string;
      name: string;
      activeIngredient: string;
      unit: string;
      sellPrice: number;
      batchNumber: string;
      expiryDate: string;
      quantity: number;
      unitPrice: number;
    }

    const parsedRows: ParsedExcelRow[] = [];
    const errors: string[] = [];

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

      // Bỏ qua dòng hoàn toàn trống
      if (!code && !name && !batchNumber && !qtyRaw) {
        return;
      }

      if (!code && !name) {
        errors.push(`Dòng ${rowNum}: Thiếu cả Mã thuốc và Tên thuốc.`);
        return;
      }
      if (!batchNumber) {
        errors.push(`Dòng ${rowNum}: Thiếu Số lô (Batch).`);
        return;
      }
      const expiryDate = parseExcelExpiryDate(expiryRaw);
      if (!expiryDate) {
        errors.push(
          `Dòng ${rowNum}: Hạn sử dụng không hợp lệ (cần DD/MM/YYYY hoặc YYYY-MM-DD).`
        );
        return;
      }
      const quantity = parseInteger(qtyRaw);
      if (!Number.isInteger(quantity) || quantity <= 0) {
        errors.push(`Dòng ${rowNum}: Số lượng phải là số nguyên lớn hơn 0.`);
        return;
      }
      const unitPrice = parseInteger(costRaw, 0);
      if (!Number.isInteger(unitPrice) || unitPrice < 0) {
        errors.push(`Dòng ${rowNum}: Giá vốn không được âm.`);
        return;
      }
      const sellPrice = parseInteger(sellRaw, unitPrice);

      // Nếu mã chưa có trong DB và không có Tên thuốc thì báo lỗi;
      // Nếu mã đã có nhưng đang xóa mềm (isActive = false) thì cho phép và sẽ tự khôi phục trong transaction
      const matched =
        (code ? medByCode.get(code) : undefined) ??
        (name ? medByName.get(name.toLowerCase()) : undefined);

      if (!matched && !name) {
        errors.push(
          `Dòng ${rowNum}: Mã thuốc "${code}" chưa có trong danh mục — vui lòng điền thêm cột Tên thuốc để hệ thống tự tạo mới.`
        );
        return;
      }

      parsedRows.push({
        rowNum,
        code,
        name,
        activeIngredient,
        unit,
        sellPrice: Math.max(0, sellPrice),
        batchNumber,
        expiryDate,
        quantity,
        unitPrice,
      });
    });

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

    // Gói toàn bộ khôi phục thuốc xóa mềm + tạo thuốc mới + lập phiếu Tồn đầu kỳ trong 1 transaction
    const result = await prisma.$transaction(
      async (tx) => {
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
            let newCode = row.code;
            if (!newCode) {
              maxCodeNum += 1;
              newCode = `TH${String(maxCodeNum).padStart(4, "0")}`;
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

        const receipt = await createImportReceiptTx(tx, {
          type: "OPENING_STOCK",
          supplierName: "Tồn kho đầu kỳ",
          importDate,
          note,
          items: itemsToImport,
        });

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
    console.error("POST /api/opening-stock/import-excel error:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Không thể xử lý file Excel tồn đầu kỳ.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

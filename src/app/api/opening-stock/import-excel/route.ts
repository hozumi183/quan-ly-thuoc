import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "@/lib/prisma";
import { createImportReceipt } from "@/lib/services/import-service";
import type { ImportReceiptType } from "@/lib/validations/import";

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]/g, "");
}

function parseExcelExpiryDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;

  // Trường hợp Excel lưu dạng serial number (VD: 46568)
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (parsed && parsed.y >= 1900 && parsed.m >= 1 && parsed.d >= 1) {
      return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
    }
    return null;
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return `${raw.getFullYear()}-${String(raw.getMonth() + 1).padStart(2, "0")}-${String(raw.getDate()).padStart(2, "0")}`;
  }

  const str = String(raw).trim();
  // Hỗ trợ DD/MM/YYYY hoặc DD-MM-YYYY
  const dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(str);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
    return null;
  }

  // Hỗ trợ YYYY-MM-DD hoặc YYYY/MM/DD
  const ymd = /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/.exec(str);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
    return null;
  }

  return null;
}

function parseInteger(raw: unknown, fallback = NaN): number {
  if (typeof raw === "number") return Math.round(raw);
  if (typeof raw === "string") {
    const cleaned = raw.replace(/[.,\s₫đ]/gi, "").trim();
    if (!cleaned) return fallback;
    const n = Number(cleaned);
    return Number.isFinite(n) ? Math.round(n) : fallback;
  }
  return fallback;
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const rawType = String(formData.get("type") ?? "OPENING_STOCK");
    const importDate = String(formData.get("importDate") ?? "").trim() || undefined;
    const note =
      String(formData.get("note") ?? "").trim() ||
      "Kiểm kê tồn đầu kỳ (nhập từ Excel)";

    const receiptType: ImportReceiptType =
      rawType === "AUDIT" ? "AUDIT" : "OPENING_STOCK";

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

    // Tải danh mục thuốc hiện có để khớp nhanh theo Mã thuốc hoặc Tên thuốc
    const existingMedicines = await prisma.medicine.findMany({
      select: { id: true, code: true, name: true, isActive: true, importPrice: true },
    });

    const medByCode = new Map<string, (typeof existingMedicines)[number]>();
    const medByName = new Map<string, (typeof existingMedicines)[number]>();
    let maxCodeNum = 0;

    for (const m of existingMedicines) {
      medByCode.set(m.code.toUpperCase(), m);
      if (m.isActive) {
        medByName.set(m.name.trim().toLowerCase(), m);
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

      // Kiểm tra xem thuốc đã có chưa; nếu chưa có và cũng không có Tên thuốc thì báo lỗi
      const matched =
        (code ? medByCode.get(code) : undefined) ??
        (name ? medByName.get(name.toLowerCase()) : undefined);

      if (matched && !matched.isActive) {
        errors.push(
          `Dòng ${rowNum}: Mã thuốc "${matched.code}" đã ngừng kinh doanh (xóa mềm).`
        );
        return;
      }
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

    // Tự động tạo mới các thuốc chưa có trong danh mục
    let createdMedicinesCount = 0;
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

      if (!med) {
        let newCode = row.code;
        if (!newCode) {
          maxCodeNum += 1;
          newCode = `TH${String(maxCodeNum).padStart(4, "0")}`;
        }
        const created = await prisma.medicine.create({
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

    const receipt = await createImportReceipt({
      type: receiptType,
      supplierName:
        receiptType === "AUDIT" ? "Điều chỉnh kiểm kê" : "Tồn kho đầu kỳ",
      importDate,
      note,
      items: itemsToImport,
    });

    return NextResponse.json(
      {
        receipt,
        importedRows: itemsToImport.length,
        createdMedicinesCount,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/opening-stock/import-excel error:", error);
    const message =
      error instanceof Error
        ? error.message
        : "Không thể xử lý file Excel tồn đầu kỳ.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

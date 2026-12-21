import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import {
  getFilteredTransactions,
  type StockTransactionDTO,
} from "@/lib/services/transaction-service";

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Định dạng cố định DD/MM/YYYY HH:mm cho Excel (ép kiểu chuỗi t: 's') */
function formatVnDateTime(dateInput: Date | string): string {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Định dạng cố định DD/MM/YYYY cho Excel (ép kiểu chuỗi t: 's') */
function formatVnDate(dateInput: Date | string): string {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Định dạng chuẩn quốc tế YYYY-MM-DD HH:mm cho CSV để Excel không đảo ngày/tháng */
function formatIsoDateTime(dateInput: Date | string): string {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Định dạng chuẩn quốc tế YYYY-MM-DD cho CSV để Excel không đảo ngày/tháng */
function formatIsoDate(dateInput: Date | string): string {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getFileDateStamp(): string {
  const now = new Date();
  return `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`;
}

function buildRowsForType(
  rows: StockTransactionDTO[],
  kind: "IMPORT" | "EXPORT",
  dateStyle: "vn" | "iso"
): {
  headers: string[];
  dataRows: (string | number)[][];
  totalRow: (string | number)[];
  minWidths: number[];
} {
  const isImport = kind === "IMPORT";

  const headers = [
    "Thời gian",
    isImport ? "Mã phiếu nhập" : "Mã hóa đơn",
    "Mã thuốc",
    "Tên thuốc",
    "ĐVT",
    "Số lô",
    "Hạn sử dụng",
    isImport ? "Số lượng nhập" : "Số lượng xuất",
    "Đơn giá (VNĐ)",
    "Thành tiền (VNĐ)",
    "Tồn sau giao dịch",
    "Ghi chú",
  ];

  // Độ rộng cột rộng rãi để tiêu đề và giá trị số/ngày không bị cắt chữ hoặc ########
  const minWidths = [22, 22, 14, 30, 10, 18, 16, 18, 18, 22, 20, 30];

  let totalQty = 0;
  let totalAmount = 0;

  const dataRows: (string | number)[][] = rows.map((t) => {
    const absQty = Math.abs(t.quantityChange);
    totalQty += absQty;
    totalAmount += t.totalAmount;

    const timeText =
      dateStyle === "vn"
        ? formatVnDateTime(t.createdAt)
        : formatIsoDateTime(t.createdAt);
    const expiryText =
      dateStyle === "vn"
        ? formatVnDate(t.expiryDate)
        : formatIsoDate(t.expiryDate);

    return [
      timeText,
      t.referenceCode,
      t.medicineCode,
      t.medicineName,
      t.medicineUnit,
      t.batchNumber,
      expiryText,
      absQty,
      t.unitPrice,
      t.totalAmount,
      t.balanceAfter,
      t.note ?? "",
    ];
  });

  const totalRow: (string | number)[] = [
    "Tổng cộng",
    `${rows.length} dòng`,
    "",
    "",
    "",
    "",
    "",
    totalQty,
    "",
    totalAmount,
    "",
    "",
  ];

  return { headers, dataRows, totalRow, minWidths };
}

function buildExcelSheet(
  rows: StockTransactionDTO[],
  kind: "IMPORT" | "EXPORT"
): XLSX.WorkSheet {
  const { headers, dataRows, totalRow, minWidths } = buildRowsForType(
    rows,
    kind,
    "vn"
  );

  const aoa: (string | number)[][] = [headers, ...dataRows, totalRow];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Ép kiểu chuỗi tường minh (t: 's', z: '@') cho cột Thời gian (cột 0) và Hạn sử dụng (cột 6)
  // để Excel không tự parse nhầm sang MM/DD/YYYY
  const textDateCols = [0, 6];
  const numericCols = [7, 8, 9, 10];

  for (let r = 1; r < aoa.length; r++) {
    for (const c of textDateCols) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (cell) {
        cell.t = "s";
        cell.v = String(cell.v ?? "");
        cell.z = "@";
      }
    }
    for (const c of numericCols) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (cell && typeof cell.v === "number") {
        cell.t = "n";
        cell.z = "#,##0";
      }
    }
  }

  // Tự động căn độ rộng cột đủ rộng để không bị cắt tiêu đề hoặc ########
  ws["!cols"] = headers.map((_, colIdx) => {
    let maxLen = minWidths[colIdx] ?? 16;
    for (const row of aoa) {
      const cell = row[colIdx];
      const text = cell === undefined || cell === null ? "" : String(cell);
      const needed = text.length + 5;
      if (needed > maxLen) {
        maxLen = Math.min(needed, 52);
      }
    }
    return { wch: maxLen };
  });

  return ws;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const format = (searchParams.get("format") ?? "csv").toLowerCase();
    const scope = (searchParams.get("scope") ?? "export").toLowerCase();
    const q = searchParams.get("q") ?? undefined;
    const from = searchParams.get("from") ?? undefined;
    const to = searchParams.get("to") ?? undefined;
    const stamp = getFileDateStamp();

    // 1. Xuất Excel (.xlsx) gồm 2 sheet riêng: Sheet 1 "Xuat ban", Sheet 2 "Nhap kho"
    if (format === "xlsx" || format === "excel") {
      const { transactions } = await getFilteredTransactions({ q, from, to });

      const exportRows = transactions.filter((t) => t.type === "EXPORT");
      const importRows = transactions.filter((t) => t.type === "IMPORT");

      const workbook = XLSX.utils.book_new();
      const exportSheet = buildExcelSheet(exportRows, "EXPORT");
      const importSheet = buildExcelSheet(importRows, "IMPORT");

      XLSX.utils.book_append_sheet(workbook, exportSheet, "Xuat ban");
      XLSX.utils.book_append_sheet(workbook, importSheet, "Nhap kho");

      const buffer = XLSX.write(workbook, {
        type: "buffer",
        bookType: "xlsx",
      }) as Buffer;

      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="lich-su-giao-dich-${stamp}.xlsx"`,
        },
      });
    }

    // 2. Xuất CSV tách riêng Nhập kho hoặc Xuất bán (UTF-8 BOM, ngày chuẩn ISO YYYY-MM-DD)
    const isImportScope = scope === "import";
    const kind: "IMPORT" | "EXPORT" = isImportScope ? "IMPORT" : "EXPORT";
    const filename = isImportScope
      ? `lich-su-nhap-kho-${stamp}.csv`
      : `lich-su-xuat-ban-${stamp}.csv`;

    const { transactions } = await getFilteredTransactions({
      q,
      from,
      to,
      type: kind,
    });

    const { headers, dataRows, totalRow } = buildRowsForType(
      transactions,
      kind,
      "iso"
    );

    const csvLines = [
      headers.map(escapeCsvCell).join(","),
      ...dataRows.map((row) => row.map(escapeCsvCell).join(",")),
      totalRow.map(escapeCsvCell).join(","),
    ];

    const csvContent = "\uFEFF" + csvLines.join("\r\n");

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error("GET /api/transactions/export error:", error);
    return NextResponse.json(
      { error: "Không thể xuất file lịch sử giao dịch" },
      { status: 500 }
    );
  }
}

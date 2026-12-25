import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import {
  getTransactionsForExport,
  TRANSACTION_TYPE_LABELS,
  type StockTransactionDTO,
} from "@/lib/services/transaction-service";
import {
  applyCellFormats,
  buildColumnWidths,
  formatIsoDate,
  formatIsoDateTime,
  formatVnDate,
  formatVnDateTime,
  sanitizeSpreadsheetString,
} from "@/lib/excel-format";
import { formatDateKeyVn } from "@/lib/date-vn";

function escapeCsvCell(value: string | number | null | undefined): string {
  // Chỉ sanitize giá trị chuỗi (giữ nguyên số âm cho quantityChange/totalAmount)
  const str =
    typeof value === "string"
      ? sanitizeSpreadsheetString(value)
      : String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getFileDateStamp(): string {
  return formatDateKeyVn(new Date());
}

function buildRowsForType(
  rows: StockTransactionDTO[],
  kind: "IMPORT" | "EXPORT",
  dateStyle: "vn" | "iso"
): {
  headers: string[];
  dataRows: (string | number)[][];
  footerRows: (string | number)[][];
  minWidths: number[];
  textDateCols: number[];
  numericCols: number[];
} {
  const isImport = kind === "IMPORT";

  if (isImport) {
    // Sheet / CSV Nhập kho: gồm Nhập hàng mới, Tồn đầu kỳ, Kiểm kê điều chỉnh (giữ dấu +/-)
    const headers = [
      "Thời gian",
      "Loại phiếu",
      "Mã phiếu",
      "Mã thuốc",
      "Tên thuốc",
      "ĐVT",
      "Số lô",
      "Hạn sử dụng",
      "Số lượng (+/-)",
      "Đơn giá (VNĐ)",
      "Thành tiền (VNĐ)",
      "Tồn sau giao dịch",
      "Ghi chú",
    ];

    const minWidths = [22, 22, 22, 14, 30, 10, 18, 16, 18, 18, 22, 20, 30];

    let importQty = 0;
    let importAmount = 0;
    let openingQty = 0;
    let openingAmount = 0;
    let auditQty = 0;
    let auditAmount = 0;

    const dataRows: (string | number)[][] = rows.map((t) => {
      if (t.type === "OPENING_STOCK") {
        openingQty += t.quantityChange;
        openingAmount += t.totalAmount;
      } else if (t.type === "AUDIT") {
        auditQty += t.quantityChange;
        auditAmount += t.totalAmount;
      } else {
        importQty += t.quantityChange;
        importAmount += t.totalAmount;
      }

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
        TRANSACTION_TYPE_LABELS[t.type],
        sanitizeSpreadsheetString(t.referenceCode),
        sanitizeSpreadsheetString(t.medicineCode),
        sanitizeSpreadsheetString(t.medicineName),
        sanitizeSpreadsheetString(t.medicineUnit),
        sanitizeSpreadsheetString(t.batchNumber),
        expiryText,
        t.quantityChange,
        t.unitPrice,
        t.totalAmount,
        t.balanceAfter,
        sanitizeSpreadsheetString(t.note),
      ];
    });

    const totalQty = importQty + openingQty + auditQty;
    const totalAmount = importAmount + openingAmount + auditAmount;

    const footerRows: (string | number)[][] = [
      [
        "Cộng Nhập hàng mới",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        importQty,
        "",
        importAmount,
        "",
        "",
      ],
      [
        "Cộng Tồn đầu kỳ",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        openingQty,
        "",
        openingAmount,
        "",
        "",
      ],
      [
        "Cộng Kiểm kê điều chỉnh",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        auditQty,
        "",
        auditAmount,
        "",
        "",
      ],
      [
        "Tổng cộng",
        "",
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
      ],
    ];

    return {
      headers,
      dataRows,
      footerRows,
      minWidths,
      textDateCols: [0, 7],
      numericCols: [8, 9, 10, 11],
    };
  }

  // Sheet / CSV Xuất bán (giữ nguyên cấu trúc)
  const headers = [
    "Thời gian",
    "Mã hóa đơn",
    "Mã thuốc",
    "Tên thuốc",
    "ĐVT",
    "Số lô",
    "Hạn sử dụng",
    "Số lượng xuất",
    "Đơn giá (VNĐ)",
    "Thành tiền (VNĐ)",
    "Tồn sau giao dịch",
    "Ghi chú",
  ];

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
      sanitizeSpreadsheetString(t.referenceCode),
      sanitizeSpreadsheetString(t.medicineCode),
      sanitizeSpreadsheetString(t.medicineName),
      sanitizeSpreadsheetString(t.medicineUnit),
      sanitizeSpreadsheetString(t.batchNumber),
      expiryText,
      absQty,
      t.unitPrice,
      t.totalAmount,
      t.balanceAfter,
      sanitizeSpreadsheetString(t.note),
    ];
  });

  const footerRows: (string | number)[][] = [
    [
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
    ],
  ];

  return {
    headers,
    dataRows,
    footerRows,
    minWidths,
    textDateCols: [0, 6],
    numericCols: [7, 8, 9, 10],
  };
}

function buildExcelSheet(
  rows: StockTransactionDTO[],
  kind: "IMPORT" | "EXPORT"
): XLSX.WorkSheet {
  const { headers, dataRows, footerRows, minWidths, textDateCols, numericCols } =
    buildRowsForType(rows, kind, "vn");

  const aoa: (string | number)[][] = [headers, ...dataRows, ...footerRows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  applyCellFormats(ws, aoa, textDateCols, numericCols);
  ws["!cols"] = buildColumnWidths(headers, aoa, minWidths);

  return ws;
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const format = (searchParams.get("format") ?? "csv").toLowerCase();
    const scope = (searchParams.get("scope") ?? "export").toLowerCase();
    const q = searchParams.get("q") ?? undefined;
    const from = searchParams.get("from") ?? undefined;
    const to = searchParams.get("to") ?? undefined;
    const stamp = getFileDateStamp();

    // 1. Xuất Excel (.xlsx) gồm 2 sheet riêng: Sheet 1 "Xuat ban", Sheet 2 "Nhap kho"
    // Truy vấn độc lập từng scope không giới hạn 500 dòng để không cắt dữ liệu hoặc trắng sheet
    if (format === "xlsx" || format === "excel") {
      const [exportRows, importRows] = await Promise.all([
        getTransactionsForExport({ q, from, to, type: "EXPORT" }),
        getTransactionsForExport({ q, from, to, type: "ALL_INBOUND" }),
      ]);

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
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    // 2. Xuất CSV tách riêng Nhập kho (gồm Nhập hàng mới + Tồn đầu kỳ + Kiểm kê) hoặc Xuất bán
    const isImportScope = scope === "import";
    const kind: "IMPORT" | "EXPORT" = isImportScope ? "IMPORT" : "EXPORT";
    const filename = isImportScope
      ? `lich-su-nhap-kho-${stamp}.csv`
      : `lich-su-xuat-ban-${stamp}.csv`;

    const transactions = await getTransactionsForExport({
      q,
      from,
      to,
      type: isImportScope ? "ALL_INBOUND" : "EXPORT",
    });

    const { headers, dataRows, footerRows } = buildRowsForType(
      transactions,
      kind,
      "iso"
    );

    const csvLines = [
      headers.map(escapeCsvCell).join(","),
      ...dataRows.map((row) => row.map(escapeCsvCell).join(",")),
      ...footerRows.map((row) => row.map(escapeCsvCell).join(",")),
    ];

    const csvContent = "\uFEFF" + csvLines.join("\r\n");

    return new NextResponse(csvContent, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleApiError(error, "GET /api/transactions/export");
  }
}

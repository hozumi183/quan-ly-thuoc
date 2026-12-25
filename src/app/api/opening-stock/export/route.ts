import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import {
  getOpeningStockReport,
  type OpeningStockExpiryFilter,
} from "@/lib/services/opening-stock-service";
import {
  applyCellFormats,
  buildColumnWidths,
  formatVnDate,
  formatVnDateTime,
  sanitizeSpreadsheetString,
} from "@/lib/excel-format";
import { formatDateKeyVn } from "@/lib/date-vn";

function getFileDateStamp(): string {
  return formatDateKeyVn(new Date());
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? undefined;
    const rawExpiry = searchParams.get("expiry");
    const expiry: OpeningStockExpiryFilter =
      rawExpiry === "expiring" || rawExpiry === "expired" ? rawExpiry : "all";

    const { rows, summary } = await getOpeningStockReport({ q, expiry });

    const headers = [
      "Ngày ghi nhận",
      "Mã phiếu",
      "Mã thuốc",
      "Tên thuốc",
      "ĐVT",
      "Số lô",
      "Hạn sử dụng",
      "Số lượng",
      "Giá vốn (VNĐ)",
      "Thành tiền (VNĐ)",
      "Tồn hiện tại",
      "Ghi chú",
    ];

    const minWidths = [22, 22, 14, 30, 10, 18, 16, 14, 18, 22, 16, 30];

    const dataRows: (string | number)[][] = rows.map((r) => [
      formatVnDateTime(r.importDate),
      sanitizeSpreadsheetString(r.receiptCode),
      sanitizeSpreadsheetString(r.medicineCode),
      sanitizeSpreadsheetString(r.medicineName),
      sanitizeSpreadsheetString(r.unit),
      sanitizeSpreadsheetString(r.batchNumber),
      formatVnDate(r.expiryDate),
      r.quantity,
      r.unitPrice,
      r.subtotal,
      r.currentRemainingQty,
      sanitizeSpreadsheetString(r.note),
    ]);

    const totalRow: (string | number)[] = [
      "Tổng cộng",
      `${rows.length} dòng`,
      `${summary.medicineCount} mã thuốc`,
      "",
      "",
      `${summary.batchCount} lô`,
      "",
      summary.totalQty,
      "",
      summary.totalValue,
      "",
      "",
    ];

    const aoa: (string | number)[][] = [headers, ...dataRows, totalRow];
    const ws = XLSX.utils.aoa_to_sheet(aoa);

    applyCellFormats(ws, aoa, [0, 6], [7, 8, 9, 10]);
    ws["!cols"] = buildColumnWidths(headers, aoa, minWidths);

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Ton dau ky");

    const buffer = XLSX.write(wb, {
      type: "buffer",
      bookType: "xlsx",
    }) as Buffer;

    const stamp = getFileDateStamp();
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="bao-cao-ton-dau-ky-${stamp}.xlsx"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleApiError(error, "GET /api/opening-stock/export");
  }
}

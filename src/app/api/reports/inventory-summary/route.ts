import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-error";
import { getInventorySummaryReport } from "@/lib/services/report-service";
import {
  applyCellFormats,
  buildColumnWidths,
  sanitizeSpreadsheetString,
} from "@/lib/excel-format";

export async function GET(request: NextRequest) {
  const auth = await requireAuth(["ADMIN"]);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const from = searchParams.get("from") ?? undefined;
    const to = searchParams.get("to") ?? undefined;
    const format = (searchParams.get("format") ?? "json").toLowerCase();

    const report = await getInventorySummaryReport({ from, to });

    if (format === "xlsx" || format === "excel") {
      const headers = [
        "Mã thuốc",
        "Tên thuốc",
        "ĐVT",
        "Trạng thái",
        "Tồn đầu kỳ",
        "Nhập trong kỳ",
        "Xuất trong kỳ",
        "Điều chỉnh kiểm kê",
        "Tồn cuối kỳ",
        "Giá trị tồn cuối kỳ (VNĐ)",
      ];

      const minWidths = [14, 34, 10, 16, 14, 16, 16, 18, 14, 24];

      const dataRows: (string | number)[][] = report.items.map((item) => [
        sanitizeSpreadsheetString(item.medicineCode),
        sanitizeSpreadsheetString(item.medicineName),
        sanitizeSpreadsheetString(item.medicineUnit),
        item.isActive ? "Đang kinh doanh" : "Ngừng kinh doanh",
        item.openingQty,
        item.importQty,
        item.exportQty,
        item.auditQty,
        item.closingQty,
        item.closingValue,
      ]);

      const footerRow: (string | number)[] = [
        "TỔNG CỘNG",
        `${report.summary.medicineCount} mặt hàng (${report.from} → ${report.to})`,
        "",
        "",
        report.summary.totalOpeningQty,
        report.summary.totalImportQty,
        report.summary.totalExportQty,
        report.summary.totalAuditQty,
        report.summary.totalClosingQty,
        report.summary.totalClosingValue,
      ];

      const aoa: (string | number)[][] = [headers, ...dataRows, footerRow];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      applyCellFormats(ws, aoa, [0, 1, 2, 3], [4, 5, 6, 7, 8, 9]);
      ws["!cols"] = buildColumnWidths(headers, aoa, minWidths);

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Bao_cao_XNT");

      const buffer = XLSX.write(wb, {
        type: "buffer",
        bookType: "xlsx",
      }) as Buffer;

      const fromStamp = report.from.replace(/-/g, "");
      const toStamp = report.to.replace(/-/g, "");
      const filename = `Bao_cao_XNT_${fromStamp}_${toStamp}.xlsx`;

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
    }

    return NextResponse.json(report);
  } catch (error) {
    return handleApiError(error, "GET /api/reports/inventory-summary");
  }
}

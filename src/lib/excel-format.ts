import * as XLSX from "xlsx";
import {
  formatDateTimeVn,
  formatDateVn,
  formatIsoDateTimeVn,
  formatIsoDateVn,
  pad2,
} from "@/lib/date-vn";

export { pad2 };

/**
 * Chống CSV / Excel Formula Injection (DDE Injection):
 * Nếu chuỗi bắt đầu bằng =, +, -, @, \t, \r (kể cả sau khoảng trắng đầu),
 * tự động thêm dấu nháy đơn (') ở đầu để Excel hiểu là văn bản thuần.
 */
export function sanitizeSpreadsheetString(
  value: string | null | undefined
): string {
  const str = String(value ?? "");
  if (/^[\s]*[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/** Định dạng cố định DD/MM/YYYY HH:mm theo giờ VN cho Excel (ép kiểu chuỗi t: 's') */
export function formatVnDateTime(dateInput: Date | string): string {
  return formatDateTimeVn(dateInput);
}

/** Định dạng cố định DD/MM/YYYY theo giờ VN cho Excel (ép kiểu chuỗi t: 's') */
export function formatVnDate(dateInput: Date | string): string {
  return formatDateVn(dateInput);
}

/** Định dạng chuẩn quốc tế YYYY-MM-DD HH:mm theo giờ VN cho CSV để Excel không đảo ngày/tháng */
export function formatIsoDateTime(dateInput: Date | string): string {
  return formatIsoDateTimeVn(dateInput);
}

/** Định dạng chuẩn quốc tế YYYY-MM-DD theo giờ VN cho CSV để Excel không đảo ngày/tháng */
export function formatIsoDate(dateInput: Date | string): string {
  return formatIsoDateVn(dateInput);
}

/** Ép kiểu chuỗi (t: 's', z: '@') cho cột ngày và định dạng số #,##0 cho cột số, bỏ qua dòng tiêu đề (r = 0) */
export function applyCellFormats(
  ws: XLSX.WorkSheet,
  aoa: (string | number)[][],
  textCols: number[],
  numericCols: number[]
): void {
  for (let r = 1; r < aoa.length; r++) {
    for (const c of textCols) {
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
}

/** Tính độ rộng cột wch tự động: max(min, len + 5), trần 52 */
export function buildColumnWidths(
  headers: string[],
  aoa: (string | number)[][],
  minWidths: number[]
): { wch: number }[] {
  return headers.map((_, colIdx) => {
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
}

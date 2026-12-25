import * as XLSX from "xlsx";

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Định dạng cố định DD/MM/YYYY HH:mm cho Excel (ép kiểu chuỗi t: 's') */
export function formatVnDateTime(dateInput: Date | string): string {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Định dạng cố định DD/MM/YYYY cho Excel (ép kiểu chuỗi t: 's') */
export function formatVnDate(dateInput: Date | string): string {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Định dạng chuẩn quốc tế YYYY-MM-DD HH:mm cho CSV để Excel không đảo ngày/tháng */
export function formatIsoDateTime(dateInput: Date | string): string {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Định dạng chuẩn quốc tế YYYY-MM-DD cho CSV để Excel không đảo ngày/tháng */
export function formatIsoDate(dateInput: Date | string): string {
  const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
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

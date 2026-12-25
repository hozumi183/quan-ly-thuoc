import * as XLSX from "xlsx";
import { isValidCalendarDate } from "@/lib/date-vn";

export function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]/g, "");
}

export function parseExcelExpiryDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;

  // Trường hợp Excel lưu dạng serial number (VD: 46568)
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (
      parsed &&
      parsed.y >= 1900 &&
      isValidCalendarDate(parsed.y, parsed.m, parsed.d)
    ) {
      return `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
    }
    return null;
  }

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = raw.getMonth() + 1;
    const d = raw.getDate();
    if (!isValidCalendarDate(y, m, d)) return null;
    return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }

  const str = String(raw).trim();

  // Hỗ trợ DD/MM/YYYY hoặc DD-MM-YYYY và kiểm tra ngược lại với Date.UTC (chặn 31/02, 31/04...)
  const dmy = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(str);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
    return null;
  }

  // Hỗ trợ YYYY-MM-DD hoặc YYYY/MM/DD
  const ymd = /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/.exec(str);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
    return null;
  }

  return null;
}

/**
 * Parse số nguyên từ ô Excel (số lượng, giá vốn, giá bán):
 * - Phân biệt dấu phân cách hàng nghìn (VD: "18.000", "1.250.000", "18,000")
 *   với phần thập phân ở cuối (VD: "18000.00", "18,000.00", "18.000,00").
 * - Chấp nhận phần thập phân toàn số 0 (".00", ",00") và từ chối số lẻ thực sự (VD: "10.5") bằng NaN.
 */
export function parseInteger(raw: unknown, fallback = NaN): number {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) return fallback;
    if (Math.abs(raw - Math.round(raw)) > 1e-9) return NaN;
    return Math.round(raw);
  }

  if (typeof raw === "string") {
    const cleaned = raw
      .trim()
      .replace(/[\s₫đ]/gi, "")
      .replace(/vnd$/i, "");
    if (!cleaned) return fallback;

    // 1. Số nguyên thuần (VD: "18000", "-5000")
    if (/^[+-]?\d+$/.test(cleaned)) {
      return Number(cleaned);
    }

    // 2. Có cả dấu phẩy và dấu chấm:
    //    - Kiểu US: 1,250,000.00
    const usMixed = /^([+-]?\d{1,3}(?:,\d{3})+)\.(\d+)$/.exec(cleaned);
    if (usMixed) {
      if (!/^0+$/.test(usMixed[2])) return NaN;
      return Number(usMixed[1].replace(/,/g, ""));
    }
    //    - Kiểu VN/EU: 1.250.000,00
    const vnMixed = /^([+-]?\d{1,3}(?:\.\d{3})+),(\d+)$/.exec(cleaned);
    if (vnMixed) {
      if (!/^0+$/.test(vnMixed[2])) return NaN;
      return Number(vnMixed[1].replace(/\./g, ""));
    }

    // 3. Chỉ có dấu chấm:
    //    - Phân cách hàng nghìn chuẩn VN: 18.000 hoặc 1.250.000
    if (/^[+-]?\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
      return Number(cleaned.replace(/\./g, ""));
    }
    //    - Dấu chấm thập phân: 18000.00, 18000.0, 10.5
    const dotDecimal = /^([+-]?\d+)\.(\d+)$/.exec(cleaned);
    if (dotDecimal) {
      if (!/^0+$/.test(dotDecimal[2])) return NaN;
      return Number(dotDecimal[1]);
    }

    // 4. Chỉ có dấu phẩy:
    //    - Phân cách hàng nghìn chuẩn US: 18,000 hoặc 1,250,000
    if (/^[+-]?\d{1,3}(?:,\d{3})+$/.test(cleaned)) {
      return Number(cleaned.replace(/,/g, ""));
    }
    //    - Dấu phẩy thập phân: 18000,00, 10,5
    const commaDecimal = /^([+-]?\d+),(\d+)$/.exec(cleaned);
    if (commaDecimal) {
      if (!/^0+$/.test(commaDecimal[2])) return NaN;
      return Number(commaDecimal[1]);
    }

    return NaN;
  }

  return fallback;
}

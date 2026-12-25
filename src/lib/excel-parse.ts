import * as XLSX from "xlsx";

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

export function parseInteger(raw: unknown, fallback = NaN): number {
  if (typeof raw === "number") return Math.round(raw);
  if (typeof raw === "string") {
    const cleaned = raw.replace(/[.,\s₫đ]/gi, "").trim();
    if (!cleaned) return fallback;
    const n = Number(cleaned);
    return Number.isFinite(n) ? Math.round(n) : fallback;
  }
  return fallback;
}

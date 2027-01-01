import * as XLSX from "xlsx";
import { getVnDateParts, isValidCalendarDate, pad2 } from "@/lib/date-vn";

export const EXCEL_IMPORT_TEMPLATE_HEADERS = [
  "Mã hàng hóa",
  "Tên hàng hóa",
  "Số lô",
  "Hạn sử dụng",
  "Số lượng",
  "Đơn vị nhập",
  "Đơn giá",
  "Tổng chiết khấu",
  "VAT %",
] as const;

export const EXCEL_EXPIRY_FORMAT_NOTE =
  "Hạn sử dụng hỗ trợ: dd/mm/yyyy, dd/mm/yy, mm/yyyy, mm/yy";

export const DEFAULT_NO_BATCH_NUMBER = "KHONG-LO";

export const EXCEL_NAME_HEADER_KEYS = new Set([
  "tenhanghoa",
  "tenthuoc",
  "tenhang",
  "name",
  "ten",
]);

const IGNORED_SHEET_KEYWORDS = ["huongdan", "guide", "note", "info"];

export function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Kiểm tra tên sheet hướng dẫn / ghi chú cần tự động bỏ qua khi quét nhiều sheet
 * (VD: "Hướng dẫn", "HuongDan", "Guide", "Note", "Info").
 */
export function isIgnoredExcelSheetName(sheetName: string): boolean {
  const normalized = normalizeHeader(sheetName);
  if (!normalized) return true;
  return IGNORED_SHEET_KEYWORDS.some((kw) => normalized.includes(kw));
}

/**
 * Kiểm tra sheet có dòng tiêu đề hợp lệ hay không (tìm thấy cột `Tên hàng hóa` hoặc bí danh hợp lệ).
 */
export function hasValidImportSheetHeaders(headerKeys: string[]): boolean {
  return headerKeys.some((k) => EXCEL_NAME_HEADER_KEYS.has(normalizeHeader(k)));
}

/**
 * Tìm chỉ số dòng tiêu đề (0-indexed) trong `maxScanRows` dòng đầu tiên của sheet.
 * Trả về `-1` nếu sheet rỗng hoặc không tìm thấy cột `Tên hàng hóa`.
 */
export function findImportHeaderRowIndex(
  ws: XLSX.WorkSheet,
  maxScanRows = 5
): number {
  const ref = ws["!ref"];
  if (!ref) return -1;
  const range = XLSX.utils.decode_range(ref);
  const lastScanRow = Math.min(range.e.r, range.s.r + maxScanRows - 1);

  for (let r = range.s.r; r <= lastScanRow; r++) {
    const rowHeaders: string[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell && cell.v !== undefined && cell.v !== null) {
        rowHeaders.push(String(cell.v));
      }
    }
    if (hasValidImportSheetHeaders(rowHeaders)) {
      return r;
    }
  }

  return -1;
}

/** Ngày cuối cùng của tháng `month` (1-12) trong năm `year` (tự động xử lý năm nhuận) */
export function getLastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Chuyển chuỗi ngày chuẩn ISO YYYY-MM-DD sang DD/MM/YYYY để hiển thị không lệ thuộc múi giờ */
export function formatIsoDateToVnDisplay(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Đọc và chuẩn hóa Hạn sử dụng từ ô Excel về chuỗi chuẩn ISO `YYYY-MM-DD` (hoặc `null` nếu không hợp lệ).
 * Hỗ trợ dấu phân cách `/`, `-`, `.` và tự `trim()`:
 * - `dd/mm/yyyy` (VD: `21/08/2029`, `5/8/2029`)
 * - `dd/mm/yy`   (VD: `21/08/29`, `5/8/29` -> năm `20yy`)
 * - `mm/yyyy`    (VD: `08/2029`, `02/2028` -> ngày cuối tháng: `31/08/2029`, `29/02/2028`)
 * - `mm/yy`      (VD: `08/29`, `8/29` -> năm `20yy`, ngày cuối tháng)
 * - ISO `yyyy-mm-dd` (và `yyyy/mm/dd`, `yyyy.mm.dd`)
 * - Excel Serial Date (`number`) & `Date` instance
 * Kiểm tra chặt chẽ ngày/tháng lịch hợp lệ (chặn tháng > 12, 31/02/2029...).
 */
export function parseExcelExpiryDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === "") return null;

  // 1. Excel Serial Date (VD: 47351 -> 2029-08-21)
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 1) return null;
    const parsed = XLSX.SSF.parse_date_code(raw);
    if (
      parsed &&
      parsed.y >= 1900 &&
      parsed.y <= 9999 &&
      isValidCalendarDate(parsed.y, parsed.m, parsed.d)
    ) {
      return `${parsed.y}-${pad2(parsed.m)}-${pad2(parsed.d)}`;
    }
    return null;
  }

  // 2. Đối tượng Date (chuẩn hóa theo lịch VN/UTC để không lệch múi giờ)
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const { year, month, day } = getVnDateParts(raw);
    if (year < 1900 || !isValidCalendarDate(year, month, day)) return null;
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  const str = String(raw).trim();
  if (!str) return null;

  // 3. ISO YYYY-MM-DD (có thể kèm hậu tố T00:00:00.000Z) hoặc YYYY/MM/DD, YYYY.MM.DD
  const isoWithTime =
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.exec(
      str
    );
  if (isoWithTime) {
    const year = Number(isoWithTime[1]);
    const month = Number(isoWithTime[2]);
    const day = Number(isoWithTime[3]);
    if (year >= 1900 && isValidCalendarDate(year, month, day)) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
    return null;
  }

  const ymd = /^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/.exec(str);
  if (ymd) {
    const year = Number(ymd[1]);
    const month = Number(ymd[2]);
    const day = Number(ymd[3]);
    if (year >= 1900 && isValidCalendarDate(year, month, day)) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
    return null;
  }

  // 4. dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy
  const dmy4 = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/.exec(str);
  if (dmy4) {
    const day = Number(dmy4[1]);
    const month = Number(dmy4[2]);
    const year = Number(dmy4[3]);
    if (year >= 1900 && isValidCalendarDate(year, month, day)) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
    return null;
  }

  // 5. dd/mm/yy, dd-mm-yy, dd.mm.yy (quy đổi năm 2 chữ số -> 20yy)
  const dmy2 = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2})$/.exec(str);
  if (dmy2) {
    const day = Number(dmy2[1]);
    const month = Number(dmy2[2]);
    const year = 2000 + Number(dmy2[3]);
    if (isValidCalendarDate(year, month, day)) {
      return `${year}-${pad2(month)}-${pad2(day)}`;
    }
    return null;
  }

  // 6. mm/yyyy, mm-yyyy, mm.yyyy -> ngày cuối cùng của tháng đó
  const my4 = /^(\d{1,2})[\/\-.](\d{4})$/.exec(str);
  if (my4) {
    const month = Number(my4[1]);
    const year = Number(my4[2]);
    if (year >= 1900 && month >= 1 && month <= 12) {
      const lastDay = getLastDayOfMonth(year, month);
      return `${year}-${pad2(month)}-${pad2(lastDay)}`;
    }
    return null;
  }

  // 7. mm/yy, mm-yy, mm.yy -> năm 20yy & ngày cuối cùng của tháng đó
  const my2 = /^(\d{1,2})[\/\-.](\d{2})$/.exec(str);
  if (my2) {
    const month = Number(my2[1]);
    const year = 2000 + Number(my2[2]);
    if (month >= 1 && month <= 12) {
      const lastDay = getLastDayOfMonth(year, month);
      return `${year}-${pad2(month)}-${pad2(lastDay)}`;
    }
    return null;
  }

  return null;
}

/**
 * Trả về đối tượng `Date` thuần UTC (`Date.UTC(y, m - 1, d)`) an toàn không lệch múi giờ khi lưu PostgreSQL.
 */
export function parseExcelExpiryDateToUtc(raw: unknown): Date | null {
  const iso = parseExcelExpiryDate(raw);
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/**
 * Ép kiểu Mã hàng hóa / Số lô về String, giữ nguyên chữ số 0 ở đầu (VD: `0081225`, `04726`).
 * Nếu ô Excel lưu dạng số có custom format giữ số 0 ở đầu (cell.w = "0081225"), ưu tiên chuỗi định dạng.
 */
/**
 * Ép kiểu Mã hàng hóa / Số lô về String, giữ nguyên chữ số 0 ở đầu (VD: `0081225`, `04726`).
 * Nếu ô Excel lưu dạng số có custom format giữ số 0 ở đầu (cell.w = "0081225"), ưu tiên chuỗi định dạng.
 */
export function parseExcelCodeOrBatch(
  raw: unknown,
  formatted?: unknown
): string {
  if (raw === null || raw === undefined) return "";
  if (typeof raw === "string") {
    return raw.trim();
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const fmt = typeof formatted === "string" ? formatted.trim() : "";
    if (/^0\d+$/.test(fmt)) {
      return fmt;
    }
    return Number.isInteger(raw) ? raw.toFixed(0) : String(raw).trim();
  }
  return String(raw).trim();
}

/**
 * Chuẩn hóa Số lô từ ô Excel hoặc form nhập tay:
 * - Giữ nguyên số 0 ở đầu (VD: `0081225`, `04726`).
 * - Nếu trống hoặc chỉ có khoảng trắng / dấu `-` (`-`, `--`, `—`, `–`):
 *   tự động gán mặc định `"KHONG-LO"` và đánh dấu `isMissingBatch = true`.
 */
export function normalizeBatchNumberInput(
  raw: unknown,
  formatted?: unknown
): { batchNumber: string; isMissingBatch: boolean } {
  const cleaned = parseExcelCodeOrBatch(raw, formatted).trim();
  if (!cleaned || /^[-—–\s]+$/.test(cleaned)) {
    return { batchNumber: DEFAULT_NO_BATCH_NUMBER, isMissingBatch: true };
  }
  return { batchNumber: cleaned.toUpperCase(), isMissingBatch: false };
}

/**
 * Parse số nguyên từ ô Excel (dùng cho Số lượng):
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

    if (/^[+-]?\d+$/.test(cleaned)) {
      return Number(cleaned);
    }

    const usMixed = /^([+-]?\d{1,3}(?:,\d{3})+)\.(\d+)$/.exec(cleaned);
    if (usMixed) {
      if (!/^0+$/.test(usMixed[2])) return NaN;
      return Number(usMixed[1].replace(/,/g, ""));
    }

    const vnMixed = /^([+-]?\d{1,3}(?:\.\d{3})+),(\d+)$/.exec(cleaned);
    if (vnMixed) {
      if (!/^0+$/.test(vnMixed[2])) return NaN;
      return Number(vnMixed[1].replace(/\./g, ""));
    }

    if (/^[+-]?\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
      return Number(cleaned.replace(/\./g, ""));
    }

    const dotDecimal = /^([+-]?\d+)\.(\d+)$/.exec(cleaned);
    if (dotDecimal) {
      if (!/^0+$/.test(dotDecimal[2])) return NaN;
      return Number(dotDecimal[1]);
    }

    if (/^[+-]?\d{1,3}(?:,\d{3})+$/.test(cleaned)) {
      return Number(cleaned.replace(/,/g, ""));
    }

    const commaDecimal = /^([+-]?\d+),(\d+)$/.exec(cleaned);
    if (commaDecimal) {
      if (!/^0+$/.test(commaDecimal[2])) return NaN;
      return Number(commaDecimal[1]);
    }

    return NaN;
  }

  return fallback;
}

/**
 * Parse số tiền từ ô Excel (Đơn giá, Tổng chiết khấu):
 * Hỗ trợ số nguyên, số thập phân (VD: hóa đơn chưa VAT `12380.95`) và dấu phân cách hàng nghìn VN/US.
 */
export function parseDecimalNumber(raw: unknown, fallback = NaN): number {
  if (raw === null || raw === undefined) return fallback;

  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : fallback;
  }

  if (typeof raw === "string") {
    const cleaned = raw
      .trim()
      .replace(/[\s₫đ]/gi, "")
      .replace(/vnd$/i, "");
    if (!cleaned) return fallback;

    if (/^[+-]?\d+$/.test(cleaned)) {
      return Number(cleaned);
    }

    // Kiểu US: 1,250,000.50
    const usMixed = /^([+-]?\d{1,3}(?:,\d{3})+)\.(\d+)$/.exec(cleaned);
    if (usMixed) {
      return Number(`${usMixed[1].replace(/,/g, "")}.${usMixed[2]}`);
    }

    // Kiểu VN/EU: 1.250.000,50
    const vnMixed = /^([+-]?\d{1,3}(?:\.\d{3})+),(\d+)$/.exec(cleaned);
    if (vnMixed) {
      return Number(`${vnMixed[1].replace(/\./g, "")}.${vnMixed[2]}`);
    }

    // Phân cách hàng nghìn chuẩn VN: 18.000 hoặc 1.250.000
    if (/^[+-]?\d{1,3}(?:\.\d{3})+$/.test(cleaned)) {
      return Number(cleaned.replace(/\./g, ""));
    }

    // Thập phân dấu chấm: 12380.95
    if (/^[+-]?\d+\.\d+$/.test(cleaned)) {
      return Number(cleaned);
    }

    // Phân cách hàng nghìn chuẩn US: 18,000 hoặc 1,250,000
    if (/^[+-]?\d{1,3}(?:,\d{3})+$/.test(cleaned)) {
      return Number(cleaned.replace(/,/g, ""));
    }

    // Thập phân dấu phẩy: 12380,95
    const commaDecimal = /^([+-]?\d+),(\d+)$/.exec(cleaned);
    if (commaDecimal) {
      return Number(`${commaDecimal[1]}.${commaDecimal[2]}`);
    }

    return NaN;
  }

  return fallback;
}

/**
 * Parse số tiền VNĐ từ ô Excel (dùng cho Đơn giá, Tổng chiết khấu) về số nguyên VNĐ:
 * - Hỗ trợ số thuần (`3500`, `1300`), phân cách hàng nghìn VN/US (`3.500`, `12.000`, `3,500`, `20,000`).
 * - Tự động bóc tách cụm số đầu tiên khi nhập lẫn chữ/đơn vị phía sau:
 *   `3500/viên`, `3500/ viên`, `300đồng/viên`, `1.300đồng/viên`, `1.500đồng/viên.`,
 *   `12.000đồng/gói`, `20.000đồng/chai`, `5.000đồng/tuýp`, `3.500đ`, `3500 vnd`.
 * - Hỗ trợ hậu tố `k` đứng sau số (`3.5k` -> `3500`, `12k` -> `12000`, `3.5k/viên` -> `3500`).
 * - Ô trống / null / undefined -> trả về `fallback` (mặc định `0`).
 */
export function parsePrice(raw: unknown, fallback = 0): number {
  if (raw === null || raw === undefined) return fallback;

  if (typeof raw === "number") {
    return Number.isFinite(raw) ? Math.round(raw) : NaN;
  }

  if (typeof raw === "string") {
    const trimmed = raw
      .trim()
      .toLowerCase()
      .replace(/^₫\s*/, "");
    if (!trimmed) return fallback;

    // Bóc tách cụm số đầu tiên (có thể kèm dấu . hoặc , phân cách) và hậu tố `k` (không dính chữ cái tiếp theo)
    const match =
      /^([+-]?\d+(?:[.,]\d+)*)(?:\s*(k)(?![a-z\u00c0-\u1ef9]))?/.exec(trimmed);
    if (!match) return NaN;

    const numToken = match[1];
    const hasKSuffix = Boolean(match[2]);
    const remainder = trimmed.slice(match[0].length);

    // Chặn lỗi gõ nhầm kiểu "50a00" (chữ cái đơn lẻ dính liền chữ số phía sau mà không có dấu phân cách)
    if (/^[a-z]\d/.test(remainder)) {
      return NaN;
    }

    const parsed = parseDecimalNumber(numToken);
    if (Number.isNaN(parsed)) return NaN;

    return Math.round(hasKSuffix ? parsed * 1000 : parsed);
  }

  return NaN;
}

/**
 * Parse cột Tổng chiết khấu từ ô Excel:
 * - Số hợp lệ hoặc chuỗi kèm tiền tệ/đơn vị (qua `parsePrice`) -> số nguyên VNĐ.
 * - Ô trống hoặc chỉ chứa ký tự đánh dấu không phải số (VD: "X", "x", "Đ", "đ", "-", "—", "N/A", "Không"...) -> 0.
 */
export function parseDiscountAmount(raw: unknown): number {
  if (raw === null || raw === undefined || raw === "") return 0;
  if (typeof raw === "boolean") return 0;

  if (typeof raw === "number") {
    return Number.isFinite(raw) ? Math.round(raw) : NaN;
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return 0;

    const parsed = parsePrice(trimmed, 0);
    if (!Number.isNaN(parsed)) return parsed;

    // Nếu ô chỉ chứa ký tự chữ / ký hiệu đánh dấu (không có chữ số nào) -> coi là 0
    if (!/\d/.test(trimmed)) {
      return 0;
    }

    return NaN;
  }

  return 0;
}

/**
 * Parse VAT % về thang `0–100`:
 * - Rỗng / null / undefined -> `0`
 * - Số nguyên/thập phân `5`, `8`, `10`, `5.5` -> `5`, `8`, `10`, `5.5`
 * - Số thập phân Excel định dạng % (`0.05`, `0.08`, `0.1`) -> `5`, `8`, `10`
 * - Chuỗi `"5%"`, `" 8 % "`, `"10%"`, `"0.05"`, `"5,5%"` -> `5`, `8`, `10`, `5`, `5.5`
 * - Ngoài khoảng `0–100` hoặc không hợp lệ -> `NaN`
 */
export function parseVatPercent(raw: unknown): number {
  if (raw === null || raw === undefined) return 0;

  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw < 0 || raw > 100) return NaN;
    const normalized = raw > 0 && raw < 1 ? raw * 100 : raw;
    return Math.round(normalized * 1e6) / 1e6;
  }

  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return 0;

    const hasPercentSign = /%$/.test(trimmed);
    const numStr = trimmed
      .replace(/%$/, "")
      .replace(/\s+/g, "")
      .replace(/,/g, ".");

    if (!/^[+-]?\d+(?:\.\d+)?$/.test(numStr)) return NaN;

    const val = Number(numStr);
    if (!Number.isFinite(val) || val < 0 || val > 100) return NaN;

    const normalized = !hasPercentSign && val > 0 && val < 1 ? val * 100 : val;
    return Math.round(normalized * 1e6) / 1e6;
  }

  return NaN;
}

export interface ExcelCostCalculation {
  grossAmount: number;
  subtotalBeforeVat: number;
  subtotalAfterVat: number;
  effectiveUnitCost: number;
}

/**
 * Công thức tính Giá vốn thực tế sau chiết khấu & VAT:
 * - Thành tiền trước thuế = Math.max(0, (Số lượng * Đơn giá) - Tổng chiết khấu)
 * - Thành tiền sau VAT    = Thành tiền trước thuế * (1 + VAT% / 100)
 * - Đơn giá vốn lưu DB    = Math.round(Thành tiền sau VAT / Số lượng)
 */
export function calculateExcelImportCost(params: {
  quantity: number;
  unitPrice: number;
  totalDiscount: number;
  vatPercent: number;
}): ExcelCostCalculation {
  const { quantity, unitPrice, totalDiscount, vatPercent } = params;
  const grossAmount = quantity * unitPrice;
  const subtotalBeforeVat = Math.max(0, grossAmount - totalDiscount);
  const rawAfterVat = subtotalBeforeVat * (1 + vatPercent / 100);
  const subtotalAfterVat = Math.round(rawAfterVat);
  const effectiveUnitCost =
    quantity > 0 ? Math.round(rawAfterVat / quantity) : 0;

  return {
    grossAmount,
    subtotalBeforeVat,
    subtotalAfterVat,
    effectiveUnitCost,
  };
}

/**
 * Tạo file Excel mẫu 9 cột chuẩn dùng chung cho Nhập kho & Tồn đầu kỳ.
 * - Sheet 1: 9 cột đúng thứ tự (Mã hàng hóa, Tên hàng hóa, Số lô, Hạn sử dụng,
 *   Số lượng, Đơn vị nhập, Đơn giá, Tổng chiết khấu, VAT %), ép kiểu Text (@) cho
 *   cột Mã hàng hóa, Số lô, Hạn sử dụng trên 500 dòng trống.
 * - Sheet 2 ("HuongDan"): Ghi chú định dạng Hạn sử dụng và công thức tính giá vốn.
 */
export function buildImportExcelTemplateBuffer(
  sheetName = "MauNhapKho"
): Buffer {
  const headers: string[] = [...EXCEL_IMPORT_TEMPLATE_HEADERS];

  const sampleRows: (string | number)[][] = [
    [
      "TH0001",
      "Hapacol 500mg",
      "0081225",
      "21/08/2029",
      50,
      "Hộp",
      18000,
      50000,
      5,
    ],
    [
      "",
      "Panadol Extra 500mg",
      "04726",
      "08/2029",
      30,
      "Hộp",
      26000,
      0,
      8,
    ],
    [
      "",
      "Thuốc nhỏ mắt V.Rohto 13ml",
      "0926A",
      "08/29",
      20,
      "Chai",
      42000,
      20000,
      10,
    ],
  ];

  const aoa: (string | number)[][] = [headers, ...sampleRows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Gắn ghi chú trực tiếp trên ô tiêu đề Hạn sử dụng (D1) và Đơn giá (G1)
  if (ws["D1"]) {
    ws["D1"].c = [
      {
        a: "Nhà thuốc Trường Thọ",
        t: `${EXCEL_EXPIRY_FORMAT_NOTE}\nVD: 21/08/2029, 21/08/29, 08/2029 (31/08/2029), 08/29 (31/08/2029).`,
      },
    ];
  }
  if (ws["G1"]) {
    ws["G1"].c = [
      {
        a: "Nhà thuốc Trường Thọ",
        t: "Đơn giá là Giá bán (VNĐ) của thuốc. Giá nhập mặc định = 0đ (có thể cập nhật sau trong Danh mục thuốc / Lô hàng).",
      },
    ];
  }

  // Ép kiểu chuỗi Text (@) cho Mã hàng hóa (cột 0), Số lô (cột 2), Hạn sử dụng (cột 3)
  // cho dòng mẫu + 500 dòng trống để giữ số 0 ở đầu và không bị Excel đảo ngày/tháng.
  const BLANK_TEXT_ROWS = 500;
  const totalFormattedRows = aoa.length + BLANK_TEXT_ROWS;
  const textCols = [0, 2, 3];
  const moneyCols = [4, 6, 7];

  for (let r = 1; r < totalFormattedRows; r++) {
    for (const c of textCols) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const existing = ws[addr];
      if (existing) {
        existing.t = "s";
        existing.v = String(existing.v ?? "");
        existing.z = "@";
      } else {
        ws[addr] = { t: "s", v: "", z: "@" };
      }
    }

    if (r < aoa.length) {
      for (const c of moneyCols) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const existing = ws[addr];
        if (existing && typeof existing.v === "number") {
          existing.t = "n";
          existing.z = "#,##0";
        }
      }
    }
  }

  ws["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: totalFormattedRows - 1, c: headers.length - 1 },
  });

  ws["!cols"] = [
    { wch: 15 }, // Mã hàng hóa
    { wch: 30 }, // Tên hàng hóa
    { wch: 16 }, // Số lô
    { wch: 18 }, // Hạn sử dụng
    { wch: 12 }, // Số lượng
    { wch: 14 }, // Đơn vị nhập
    { wch: 16 }, // Đơn giá
    { wch: 18 }, // Tổng chiết khấu
    { wch: 10 }, // VAT %
  ];

  // Sheet 2: Hướng dẫn chi tiết
  const guideRows: string[][] = [
    ["HƯỚNG DẪN NHẬP FILE EXCEL KHO / TỒN ĐẦU KỲ"],
    [EXCEL_EXPIRY_FORMAT_NOTE],
    [""],
    ["Cột", "Tên cột", "Bắt buộc", "Quy tắc & Ví dụ"],
    [
      "1",
      "Mã hàng hóa",
      "Không",
      "Nếu để trống: tự tìm thuốc trùng Tên hàng hóa trong hệ thống; chưa có sẽ tự sinh mã THxxxx.",
    ],
    ["2", "Tên hàng hóa", "Có", "Tên thuốc / hàng hóa (tối thiểu 2 ký tự)."],
    [
      "3",
      "Số lô",
      "Không",
      "Tùy chọn (nếu để trống hoặc '-' tự gán KHONG-LO). Định dạng Text để giữ nguyên số 0 ở đầu (VD: 0081225, 04726).",
    ],
    [
      "4",
      "Hạn sử dụng",
      "Có",
      `${EXCEL_EXPIRY_FORMAT_NOTE}. Chấp nhận dấu /, -, . (VD: 21/08/2029, 21/08/29, 08/2029 -> 31/08/2029, 02/2028 -> 29/02/2028).`,
    ],
    ["5", "Số lượng", "Có", "Số nguyên dương (> 0)."],
    [
      "6",
      "Đơn vị nhập",
      "Có",
      "Đơn vị nhập kho (VD: Chai, Hộp, Tuýp, Vỉ, Viên).",
    ],
    [
      "7",
      "Đơn giá",
      "Không",
      "Giá bán của thuốc (VNĐ, mặc định 0 nếu bỏ trống). Lưu làm Giá bán (sellPrice).",
    ],
    [
      "8",
      "Tổng chiết khấu",
      "Không",
      "Tùy chọn (mặc định 0; ký tự đánh dấu như X, Đ, - được coi là 0). Không tính đè vào Giá bán / Giá nhập.",
    ],
    [
      "9",
      "VAT %",
      "Không",
      "Tùy chọn (mặc định 0; hỗ trợ 5, 8, 10, '5%' hoặc 0.05). Không tính đè vào Giá bán / Giá nhập.",
    ],
    [""],
    ["LƯU Ý GIÁ BÁN & GIÁ NHẬP"],
    [
      "• Giá trong file Excel (cột Đơn giá) được lưu làm Giá bán; Giá nhập mặc định = 0đ (có thể cập nhật sau trong Danh mục thuốc / Lô hàng).",
    ],
    [
      "• Nếu thuốc đã có trong danh mục và Đơn giá > 0: hệ thống tự cập nhật Giá bán mới và giữ nguyên Giá nhập cũ trong DB.",
    ],
    [
      "• Hỗ trợ đọc nối tiếp tất cả các sheet dữ liệu hợp lệ trong cùng 1 file Excel (tự bỏ qua sheet Hướng dẫn / rỗng).",
    ],
  ];

  const guideWs = XLSX.utils.aoa_to_sheet(guideRows);
  guideWs["!cols"] = [{ wch: 8 }, { wch: 20 }, { wch: 12 }, { wch: 82 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.utils.book_append_sheet(wb, guideWs, "HuongDan");

  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

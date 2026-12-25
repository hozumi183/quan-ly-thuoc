/**
 * Bộ helper chuẩn hóa ngày/giờ theo múi giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7)
 * và quy ước ngày thuần UTC (Date.UTC(y, m - 1, d)) cho hạn sử dụng (expiryDate).
 *
 * Lưu ý: Việt Nam (UTC+7) không áp dụng giờ mùa hè (DST), nên offset +07:00
 * là hằng số tuyệt đối, đảm bảo kết quả đồng nhất 100% giữa local UTC+7,
 * server Vercel UTC+0 và trình duyệt ở bất kỳ múi giờ nào.
 */

export const VN_TIMEZONE = "Asia/Ho_Chi_Minh";
export const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toDateObj(dateInput: Date | string): Date {
  return dateInput instanceof Date ? dateInput : new Date(dateInput);
}

export function isValidCalendarDate(
  year: number,
  month: number,
  day: number
): boolean {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

/** Tách các thành phần ngày/giờ theo lịch Việt Nam (UTC+7) */
export function getVnDateParts(dateInput: Date | string = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  ms: number;
} {
  const d = toDateObj(dateInput);
  const shifted = new Date(d.getTime() + VN_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    ms: shifted.getUTCMilliseconds(),
  };
}

/**
 * Mốc 00:00:00.000 giờ Việt Nam (UTC+7) của ngày hôm nay.
 * Dùng cho truy vấn timestamp giao dịch (saleDate, importDate, createdAt).
 */
export function getStartOfTodayVn(now: Date = new Date()): Date {
  const { year, month, day } = getVnDateParts(now);
  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0) - VN_OFFSET_MS);
}

/** Mốc 00:00:00.000 giờ Việt Nam của ngày đầu tháng hiện tại */
export function getStartOfMonthVn(now: Date = new Date()): Date {
  const { year, month } = getVnDateParts(now);
  return new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0) - VN_OFFSET_MS);
}

/** Mốc 00:00:00.000 giờ Việt Nam lệch `offsetDays` ngày so với hôm nay */
export function getStartOfDayOffsetVn(
  offsetDays: number,
  now: Date = new Date()
): Date {
  return new Date(getStartOfTodayVn(now).getTime() + offsetDays * MS_PER_DAY);
}

/**
 * Mốc thuần Date.UTC(y, m - 1, d) (00:00:00.000Z) đại diện ngày hôm nay theo lịch Việt Nam.
 * Dùng để so sánh với cột `expiryDate` đã chuẩn hóa về Date.UTC(y, m - 1, d).
 */
export function getTodayDateOnlyUtc(now: Date = new Date()): Date {
  const { year, month, day } = getVnDateParts(now);
  return new Date(Date.UTC(year, month - 1, day));
}

/**
 * Chuẩn hóa `expiryDate` về mốc thuần Date.UTC(y, m - 1, d) (00:00:00.000Z)
 * khi tạo, tìm kiếm hoặc so sánh lô để không bị lệch ngày giữa local UTC+7 và Vercel UTC+0.
 */
export function normalizeExpiryDateUtc(dateInput: Date | string): Date {
  if (typeof dateInput === "string") {
    const trimmed = dateInput.trim();
    const pureDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (pureDate) {
      const year = Number(pureDate[1]);
      const month = Number(pureDate[2]);
      const day = Number(pureDate[3]);
      return new Date(Date.UTC(year, month - 1, day));
    }
  }
  const { year, month, day } = getVnDateParts(dateInput);
  return new Date(Date.UTC(year, month - 1, day));
}

/** Cộng/trừ số ngày nguyên trên mốc ngày thuần UTC */
export function addDaysUtc(baseUtc: Date, days: number): Date {
  return new Date(baseUtc.getTime() + days * MS_PER_DAY);
}

/** Tính số ngày lịch chính xác giữa hai mốc ngày (không lệ thuộc múi giờ server) */
export function getDaysBetweenUtc(
  from: Date | string,
  to: Date | string
): number {
  const fromUtc = normalizeExpiryDateUtc(from);
  const toUtc = normalizeExpiryDateUtc(to);
  return Math.round((toUtc.getTime() - fromUtc.getTime()) / MS_PER_DAY);
}

/**
 * Tạo chuỗi khóa ngày theo lịch Việt Nam:
 * - separator = ""  -> "YYYYMMDD" (dùng cho mã phiếu HD/PN/TDK/KK & tên file export)
 * - separator = "-" -> "YYYY-MM-DD" (dùng cho input[type="date"] & biểu đồ)
 */
export function formatDateKeyVn(
  dateInput: Date | string = new Date(),
  separator = ""
): string {
  const { year, month, day } = getVnDateParts(dateInput);
  return `${year}${separator}${pad2(month)}${separator}${pad2(day)}`;
}

/** Giá trị mặc định YYYY-MM-DD cho input[type="date"] theo lịch Việt Nam */
export function getTodayInputValueVn(now: Date = new Date()): string {
  return formatDateKeyVn(now, "-");
}

/**
 * Chuyển chuỗi YYYY-MM-DD thành ranh giới đầu ngày (00:00:00.000+07:00)
 * hoặc cuối ngày (23:59:59.999+07:00) theo giờ Việt Nam.
 */
export function parseDateBoundaryVn(
  dateStr: string | undefined,
  endOfDay: boolean
): Date | undefined {
  if (!dateStr) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) return undefined;

  const utcWallMs = endOfDay
    ? Date.UTC(year, month - 1, day, 23, 59, 59, 999)
    : Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  return new Date(utcWallMs - VN_OFFSET_MS);
}

/**
 * Chuẩn hóa ngày chứng từ (YYYY-MM-DD) kết hợp giờ:phút:giây hiện tại theo giờ Việt Nam.
 */
export function resolveVnDateTime(
  dateInput?: string,
  now: Date = new Date()
): Date {
  if (!dateInput || !dateInput.trim()) {
    return now;
  }

  const trimmed = dateInput.trim();
  const pureDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (pureDate) {
    const year = Number(pureDate[1]);
    const month = Number(pureDate[2]);
    const day = Number(pureDate[3]);
    if (isValidCalendarDate(year, month, day)) {
      const nowVn = getVnDateParts(now);
      if (
        year === nowVn.year &&
        month === nowVn.month &&
        day === nowVn.day
      ) {
        return now;
      }
      const wallMs = Date.UTC(
        year,
        month - 1,
        day,
        nowVn.hour,
        nowVn.minute,
        nowVn.second,
        nowVn.ms
      );
      return new Date(wallMs - VN_OFFSET_MS);
    }
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? now : parsed;
}

/** Định dạng DD/MM/YYYY cố định theo giờ Việt Nam (Asia/Ho_Chi_Minh) */
export function formatDateVn(dateInput: Date | string): string {
  const { year, month, day } = getVnDateParts(dateInput);
  return `${pad2(day)}/${pad2(month)}/${year}`;
}

/** Định dạng DD/MM/YYYY HH:mm cố định theo giờ Việt Nam (Asia/Ho_Chi_Minh) */
export function formatDateTimeVn(dateInput: Date | string): string {
  const { year, month, day, hour, minute } = getVnDateParts(dateInput);
  return `${pad2(day)}/${pad2(month)}/${year} ${pad2(hour)}:${pad2(minute)}`;
}

/** Định dạng YYYY-MM-DD cố định theo giờ Việt Nam (dùng cho CSV) */
export function formatIsoDateVn(dateInput: Date | string): string {
  const { year, month, day } = getVnDateParts(dateInput);
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** Định dạng YYYY-MM-DD HH:mm cố định theo giờ Việt Nam (dùng cho CSV) */
export function formatIsoDateTimeVn(dateInput: Date | string): string {
  const { year, month, day, hour, minute } = getVnDateParts(dateInput);
  return `${year}-${pad2(month)}-${pad2(day)} ${pad2(hour)}:${pad2(minute)}`;
}

/** Định dạng thứ, ngày tháng năm đầy đủ theo Asia/Ho_Chi_Minh (dùng trên Header) */
export function formatFullDateVn(dateInput: Date | string = new Date()): string {
  const d = toDateObj(dateInput);
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: VN_TIMEZONE,
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

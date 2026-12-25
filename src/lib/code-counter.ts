import { Prisma } from "@prisma/client";

/**
 * Sinh số thứ tự nguyên tử theo cặp (prefix, dateKey) trong PostgreSQL
 * bằng `INSERT ... ON CONFLICT DO UPDATE ... RETURNING seq`.
 *
 * - Chạy bên trong `tx` của `prisma.$transaction`, khóa dòng nguyên tử ở mức DB
 *   nên không bao giờ trùng mã `P2002` khi nhiều quầy thao tác đồng thời.
 * - `minCurrentSeq`: giá trị sàn (VD mã `THxxxx` lớn nhất đã có trong DB) để
 *   không đụng mã cũ khi bảng `CodeCounter` mới khởi tạo hoặc có mã nhập tay.
 */
export async function nextAtomicSeq(
  tx: Prisma.TransactionClient,
  prefix: string,
  dateKey: string,
  minCurrentSeq = 0
): Promise<number> {
  const floor = Math.max(0, Math.trunc(minCurrentSeq));
  const initialSeq = floor + 1;

  const rows = await tx.$queryRaw<Array<{ seq: number }>>`
    INSERT INTO "CodeCounter" ("prefix", "dateKey", "seq")
    VALUES (${prefix}, ${dateKey}, ${initialSeq})
    ON CONFLICT ("prefix", "dateKey")
    DO UPDATE SET "seq" = GREATEST("CodeCounter"."seq", ${floor}) + 1
    RETURNING "seq"
  `;

  return Number(rows[0].seq);
}

/**
 * Sinh mã chứng từ theo ngày: `{prefix}-{dateKey}-{seq}` với ít nhất 4 chữ số
 * (VD: `HD-20261225-0001`, `PN-20261225-0001`, `TDK-20261225-0001`, `KK-20261225-0001`).
 */
export async function nextDailyDocumentCode(
  tx: Prisma.TransactionClient,
  prefix: string,
  dateKey: string,
  padLength = 4
): Promise<string> {
  const seq = await nextAtomicSeq(tx, prefix, dateKey);
  return `${prefix}-${dateKey}-${String(seq).padStart(padLength, "0")}`;
}

/**
 * Sinh mã thuốc tự động nguyên tử `TH0001`, `TH0002`, ... (tối thiểu 4 chữ số).
 */
export async function nextMedicineCode(
  tx: Prisma.TransactionClient,
  minCurrentSeq = 0,
  padLength = 4
): Promise<string> {
  const seq = await nextAtomicSeq(tx, "TH", "GLOBAL", minCurrentSeq);
  return `TH${String(seq).padStart(padLength, "0")}`;
}

/**
 * Tính chênh lệch kiểm kê = tồn thực tế - tồn hệ thống.
 * Chặn nếu tồn thực tế không phải số nguyên hoặc âm.
 */
export function computeAuditDifference(
  systemQty: number,
  actualQty: number
): number {
  if (!Number.isInteger(actualQty) || actualQty < 0) {
    throw new Error("Tồn thực tế phải là số nguyên không âm.");
  }
  return actualQty - systemQty;
}

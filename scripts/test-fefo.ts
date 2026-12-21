import assert from "node:assert/strict";
import {
  allocateFefoBatches,
  FefoInsufficientStockError,
  type FefoBatchCandidate,
} from "../src/lib/fefo";

const today = new Date("2026-12-21T00:00:00.000Z");

const sampleBatches: FefoBatchCandidate[] = [
  // Lô đã hết hạn (phải bị bỏ qua!)
  {
    id: "batch-expired",
    batchNumber: "LOT-EXPIRED",
    expiryDate: new Date("2026-12-10T00:00:00.000Z"),
    remainingQty: 50,
  },
  // Lô hạn xa
  {
    id: "batch-far",
    batchNumber: "LOT-FAR",
    expiryDate: new Date("2027-08-01T00:00:00.000Z"),
    remainingQty: 30,
  },
  // Lô hạn gần nhất còn hiệu lực
  {
    id: "batch-near",
    batchNumber: "LOT-NEAR",
    expiryDate: new Date("2027-01-15T00:00:00.000Z"),
    remainingQty: 10,
  },
];

// Test 1: Ưu tiên xuất lô gần hạn nhất và bỏ qua lô đã hết hạn
{
  const res = allocateFefoBatches(sampleBatches, 6, today, "Hapacol", "Hộp");
  assert.equal(res.totalAvailable, 40);
  assert.equal(res.remainingAfter, 34);
  assert.equal(res.allocations.length, 1);
  assert.equal(res.allocations[0].batchId, "batch-near");
  assert.equal(res.allocations[0].quantity, 6);
}

// Test 2: Tự động tách nhiều lô khi lô gần hạn nhất không đủ số lượng
{
  const res = allocateFefoBatches(sampleBatches, 15, today, "Hapacol", "Hộp");
  assert.equal(res.allocations.length, 2);
  assert.equal(res.allocations[0].batchId, "batch-near");
  assert.equal(res.allocations[0].quantity, 10);
  assert.equal(res.allocations[1].batchId, "batch-far");
  assert.equal(res.allocations[1].quantity, 5);
  assert.equal(res.remainingAfter, 25);
}

// Test 3: Chặn bán khi vượt quá tổng tồn khả dụng (không tính lô đã hết hạn)
{
  assert.throws(
    () => allocateFefoBatches(sampleBatches, 41, today, "Hapacol", "Hộp"),
    (err: unknown) => {
      assert.ok(err instanceof FefoInsufficientStockError);
      assert.equal(err.available, 40);
      assert.equal(err.requested, 41);
      return true;
    }
  );
}

console.log("PASS: Toàn bộ 3 kịch bản kiểm thử thuật toán FEFO đều đạt!");

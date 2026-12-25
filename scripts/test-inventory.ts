import assert from "node:assert/strict";
import { computeAuditDifference } from "../src/lib/audit";
import { parseExcelExpiryDate, parseInteger } from "../src/lib/excel-parse";
import {
  CREATABLE_RECEIPT_TYPES,
  RECEIPT_TYPE_LABELS,
} from "../src/lib/validations/import";

// 1. Kiểm thử computeAuditDifference
assert.equal(computeAuditDifference(10, 7), -3);
assert.equal(computeAuditDifference(5, 8), 3);
assert.equal(computeAuditDifference(4, 4), 0);
assert.throws(() => computeAuditDifference(10, -1));
assert.throws(() => computeAuditDifference(10, 2.5));

// 2. Kiểm thử parseExcelExpiryDate
assert.equal(parseExcelExpiryDate("30/06/2027"), "2027-06-30");
assert.equal(parseExcelExpiryDate("2027-6-5"), "2027-06-05");
const serialParsed = parseExcelExpiryDate(46568);
assert.ok(serialParsed !== null && /^\d{4}-\d{2}-\d{2}$/.test(serialParsed));
assert.equal(parseExcelExpiryDate("31/13/2027"), null);
assert.equal(parseExcelExpiryDate(""), null);

// 3. Kiểm thử parseInteger
assert.equal(parseInteger("18.000"), 18000);

// 4. Kiểm thử hằng số loại phiếu
assert.equal(RECEIPT_TYPE_LABELS.AUDIT, "Kiểm kê điều chỉnh");
assert.equal(
  (CREATABLE_RECEIPT_TYPES as readonly string[]).includes("AUDIT"),
  false
);

console.log(
  "PASS: Toàn bộ kiểm thử logic Kiểm kê, parse Excel và loại phiếu đều đạt!"
);

import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import {
  buildImportExcelTemplateBuffer,
  calculateExcelImportCost,
  DEFAULT_NO_BATCH_NUMBER,
  EXCEL_EXPIRY_FORMAT_NOTE,
  EXCEL_IMPORT_TEMPLATE_HEADERS,
  findImportHeaderRowIndex,
  formatIsoDateToVnDisplay,
  hasValidImportSheetHeaders,
  isIgnoredExcelSheetName,
  normalizeBatchNumberInput,
  normalizeHeader,
  parseDecimalNumber,
  parseDiscountAmount,
  parseExcelCodeOrBatch,
  parseExcelExpiryDate,
  parseExcelExpiryDateToUtc,
  parseInteger,
  parsePrice,
  parseVatPercent,
} from "../src/lib/excel-parse";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

// 1. Date parsing tests
test("dd/mm/yyyy formats (/, -, ., trim)", () => {
  assert.equal(parseExcelExpiryDate("21/08/2029"), "2029-08-21");
  assert.equal(parseExcelExpiryDate("5/8/2029"), "2029-08-05");
  assert.equal(parseExcelExpiryDate("  21-08-2029  "), "2029-08-21");
  assert.equal(parseExcelExpiryDate("21.08.2029"), "2029-08-21");
  assert.equal(parseExcelExpiryDate("29/02/2028"), "2028-02-29");
  assert.equal(formatIsoDateToVnDisplay("2029-08-21"), "21/08/2029");
});

test("dd/mm/yy formats (2-digit year -> 20yy)", () => {
  assert.equal(parseExcelExpiryDate("21/08/29"), "2029-08-21");
  assert.equal(parseExcelExpiryDate("5/8/29"), "2029-08-05");
  assert.equal(parseExcelExpiryDate("21-08-29"), "2029-08-21");
  assert.equal(parseExcelExpiryDate("21.08.29"), "2029-08-21");
});

test("mm/yyyy formats (last day of month & leap year)", () => {
  assert.equal(parseExcelExpiryDate("08/2029"), "2029-08-31");
  assert.equal(parseExcelExpiryDate("8/2029"), "2029-08-31");
  assert.equal(parseExcelExpiryDate("08-2029"), "2029-08-31");
  assert.equal(parseExcelExpiryDate("08.2029"), "2029-08-31");
  assert.equal(parseExcelExpiryDate("02/2028"), "2028-02-29"); // Leap year
  assert.equal(parseExcelExpiryDate("02/2029"), "2029-02-28"); // Non-leap year
  assert.equal(parseExcelExpiryDate("04/2029"), "2029-04-30");
});

test("mm/yy formats (20yy & last day of month)", () => {
  assert.equal(parseExcelExpiryDate("08/29"), "2029-08-31");
  assert.equal(parseExcelExpiryDate("8/29"), "2029-08-31");
  assert.equal(parseExcelExpiryDate("02/28"), "2028-02-29");
  assert.equal(parseExcelExpiryDate("02-29"), "2029-02-28");
  assert.equal(parseExcelExpiryDate("11.29"), "2029-11-30");
});

test("ISO yyyy-mm-dd, Excel Serial Date, and UTC Date safety", () => {
  assert.equal(parseExcelExpiryDate("2029-08-21"), "2029-08-21");
  assert.equal(parseExcelExpiryDate("2029-08-21T00:00:00.000Z"), "2029-08-21");
  assert.equal(parseExcelExpiryDate("2029/08/21"), "2029-08-21");
  // Excel Serial Date for 2029-08-21 = 47351
  assert.equal(parseExcelExpiryDate(47351), "2029-08-21");
  // Date object
  assert.equal(
    parseExcelExpiryDate(new Date(Date.UTC(2029, 7, 21))),
    "2029-08-21"
  );
  // UTC Date helper (no timezone shift)
  const utc = parseExcelExpiryDateToUtc("02/2028");
  assert.ok(utc instanceof Date);
  assert.equal(utc.toISOString(), "2028-02-29T00:00:00.000Z");
});

test("Invalid dates are strictly rejected", () => {
  assert.equal(parseExcelExpiryDate("31/02/2029"), null);
  assert.equal(parseExcelExpiryDate("29/02/2029"), null);
  assert.equal(parseExcelExpiryDate("31/04/2029"), null);
  assert.equal(parseExcelExpiryDate("13/2029"), null);
  assert.equal(parseExcelExpiryDate("13/29"), null);
  assert.equal(parseExcelExpiryDate("00/2029"), null);
  assert.equal(parseExcelExpiryDate("21/13/2029"), null);
  assert.equal(parseExcelExpiryDate("21/13/29"), null);
  assert.equal(parseExcelExpiryDate("00/08/2029"), null);
  assert.equal(parseExcelExpiryDate("not-a-date"), null);
  assert.equal(parseExcelExpiryDate(""), null);
  assert.equal(parseExcelExpiryDate(0), null);
  assert.equal(parseExcelExpiryDate(-10), null);
});

// 2. VAT & Header normalization tests
test("VAT header variants normalize to 'vat'", () => {
  assert.equal(normalizeHeader("VAT"), "vat");
  assert.equal(normalizeHeader("VAT%"), "vat");
  assert.equal(normalizeHeader("VAT %"), "vat");
  assert.equal(normalizeHeader("VAT (%)"), "vat");
});

test("parseVatPercent normalizes numbers, strings, and Excel decimals to 0-100", () => {
  assert.equal(parseVatPercent(""), 0);
  assert.equal(parseVatPercent(null), 0);
  assert.equal(parseVatPercent(undefined), 0);
  assert.equal(parseVatPercent(0), 0);
  assert.equal(parseVatPercent(5), 5);
  assert.equal(parseVatPercent(8), 8);
  assert.equal(parseVatPercent(10), 10);
  assert.equal(parseVatPercent("5%"), 5);
  assert.equal(parseVatPercent(" 8 % "), 8);
  assert.equal(parseVatPercent("10%"), 10);
  assert.equal(parseVatPercent(0.05), 5);
  assert.equal(parseVatPercent(0.08), 8);
  assert.equal(parseVatPercent(0.1), 10);
  assert.equal(parseVatPercent("0.05"), 5);
  assert.equal(parseVatPercent("5,5%"), 5.5);
  assert.ok(Number.isNaN(parseVatPercent(-5)));
  assert.ok(Number.isNaN(parseVatPercent(120)));
  assert.ok(Number.isNaN(parseVatPercent("abc")));
});

// 3. Batch number leading-zero preservation & numeric parsing
test("Batch/code preserves leading zeros", () => {
  assert.equal(parseExcelCodeOrBatch("0081225"), "0081225");
  assert.equal(parseExcelCodeOrBatch(" 04726 "), "04726");
  assert.equal(parseExcelCodeOrBatch(81225, "0081225"), "0081225");
  assert.equal(parseExcelCodeOrBatch(4726, "04726"), "04726");
  assert.equal(parseExcelCodeOrBatch(12345, "12,345"), "12345");
});

test("parseInteger and parseDecimalNumber", () => {
  assert.equal(parseInteger("50"), 50);
  assert.ok(Number.isNaN(parseInteger("10.5")));
  assert.equal(parseDecimalNumber("18.000"), 18000);
  assert.equal(parseDecimalNumber("1.250.000,50"), 1250000.5);
  assert.equal(parseDecimalNumber("12380.95"), 12380.95);
  assert.equal(parseDecimalNumber("", 0), 0);
});

// 4. Cost calculation formula (Discount + VAT)
test("calculateExcelImportCost computes discount + VAT accurately", () => {
  const c1 = calculateExcelImportCost({
    quantity: 10,
    unitPrice: 10000,
    totalDiscount: 5000,
    vatPercent: 8,
  });
  assert.equal(c1.subtotalBeforeVat, 95000);
  assert.equal(c1.subtotalAfterVat, 102600);
  assert.equal(c1.effectiveUnitCost, 10260);

  const c2 = calculateExcelImportCost({
    quantity: 50,
    unitPrice: 18000,
    totalDiscount: 50000,
    vatPercent: 5,
  });
  assert.equal(c2.subtotalBeforeVat, 850000);
  assert.equal(c2.subtotalAfterVat, 892500);
  assert.equal(c2.effectiveUnitCost, 17850);

  // Rounding unit cost
  const c3 = calculateExcelImportCost({
    quantity: 3,
    unitPrice: 10000,
    totalDiscount: 1000,
    vatPercent: 10,
  });
  assert.equal(c3.subtotalBeforeVat, 29000);
  assert.equal(c3.subtotalAfterVat, 31900);
  assert.equal(c3.effectiveUnitCost, 10633);

  // Discount larger than gross clamps to 0
  const c4 = calculateExcelImportCost({
    quantity: 5,
    unitPrice: 1000,
    totalDiscount: 99999,
    vatPercent: 10,
  });
  assert.equal(c4.subtotalBeforeVat, 0);
  assert.equal(c4.subtotalAfterVat, 0);
  assert.equal(c4.effectiveUnitCost, 0);
});

// 5. Template workbook roundtrip test
test("buildImportExcelTemplateBuffer produces exact 9-column template with guide", () => {
  const buf = buildImportExcelTemplateBuffer("MauTonDauKy");
  const wb = XLSX.read(buf, { type: "buffer" });
  assert.equal(wb.SheetNames[0], "MauTonDauKy");
  assert.equal(wb.SheetNames[1], "HuongDan");

  const ws = wb.Sheets[wb.SheetNames[0]];
  const rowsAoa = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    defval: "",
  });
  assert.deepEqual(rowsAoa[0], [...EXCEL_IMPORT_TEMPLATE_HEADERS]);
  assert.equal(rowsAoa[0].length, 9);

  // Sample rows preserve leading zeros and parse expiry dates cleanly
  assert.equal(rowsAoa[1][2], "0081225");
  assert.equal(parseExcelExpiryDate(rowsAoa[1][3]), "2029-08-21");
  assert.equal(rowsAoa[2][2], "04726");
  assert.equal(parseExcelExpiryDate(rowsAoa[2][3]), "2029-08-31");
  assert.equal(parseExcelExpiryDate(rowsAoa[3][3]), "2029-08-31");

  // Guide sheet contains exact expiry note and new sellPrice / importPrice=0 rule
  const guideWs = wb.Sheets["HuongDan"];
  const guideAoa = XLSX.utils.sheet_to_json<string[]>(guideWs, {
    header: 1,
    defval: "",
  });
  const guideText = guideAoa.flat().join(" ");
  assert.ok(guideText.includes(EXCEL_EXPIRY_FORMAT_NOTE));
  assert.ok(guideText.includes("Giá bán"));
  assert.ok(guideText.includes("Giá nhập mặc định = 0đ"));
});

// 6. Multi-sheet & discount marker tests
test("isIgnoredExcelSheetName skips guide/note/info sheets and keeps data sheets", () => {
  assert.equal(isIgnoredExcelSheetName("Hướng dẫn"), true);
  assert.equal(isIgnoredExcelSheetName("HuongDan"), true);
  assert.equal(isIgnoredExcelSheetName("Huong dan su dung"), true);
  assert.equal(isIgnoredExcelSheetName("Guide"), true);
  assert.equal(isIgnoredExcelSheetName("Notes"), true);
  assert.equal(isIgnoredExcelSheetName("Info"), true);
  assert.equal(isIgnoredExcelSheetName("Tho"), false);
  assert.equal(isIgnoredExcelSheetName("Linh"), false);
  assert.equal(isIgnoredExcelSheetName("Tien"), false);
  assert.equal(isIgnoredExcelSheetName("Bo"), false);
});

test("findImportHeaderRowIndex detects header row and rejects non-data sheets", () => {
  const wsRow1 = XLSX.utils.aoa_to_sheet([
    ["Mã hàng hóa", "Tên hàng hóa", "Số lô"],
    ["TH001", "Hapacol", "001"],
  ]);
  assert.equal(findImportHeaderRowIndex(wsRow1), 0);

  const wsRow2 = XLSX.utils.aoa_to_sheet([
    ["BẢNG KIỂM KÊ - LINH"],
    ["Mã hàng hóa", "Tên hàng hóa", "Số lô"],
    ["", "Panadol", "002"],
  ]);
  assert.equal(findImportHeaderRowIndex(wsRow2), 1);

  const wsNoHeader = XLSX.utils.aoa_to_sheet([
    ["STT", "Ghi chú", "Người kiểm"],
    [1, "Đã kiểm", "Tho"],
  ]);
  assert.equal(findImportHeaderRowIndex(wsNoHeader), -1);
  assert.equal(hasValidImportSheetHeaders(["STT", "Ghi chú"]), false);
  assert.equal(hasValidImportSheetHeaders(["Mã hàng hóa", "Tên hàng hóa"]), true);
});

test("parseDiscountAmount treats non-numeric markers (X, Đ, -) as 0 and parses numbers", () => {
  assert.equal(parseDiscountAmount(""), 0);
  assert.equal(parseDiscountAmount(null), 0);
  assert.equal(parseDiscountAmount(undefined), 0);
  assert.equal(parseDiscountAmount("X"), 0);
  assert.equal(parseDiscountAmount("x"), 0);
  assert.equal(parseDiscountAmount(" Đ "), 0);
  assert.equal(parseDiscountAmount("đ"), 0);
  assert.equal(parseDiscountAmount("-"), 0);
  assert.equal(parseDiscountAmount("—"), 0);
  assert.equal(parseDiscountAmount("--"), 0);
  assert.equal(parseDiscountAmount("Không"), 0);
  assert.equal(parseDiscountAmount("N/A"), 0);
  assert.equal(parseDiscountAmount(50000), 50000);
  assert.equal(parseDiscountAmount("50.000"), 50000);
  assert.equal(parseDiscountAmount("1.250.000,50"), 1250001);
  assert.equal(parseDiscountAmount("12.000đồng/đơn"), 12000);
  assert.equal(parseDiscountAmount("15k"), 15000);
  assert.equal(parseDiscountAmount("-5000"), -5000);
  assert.ok(Number.isNaN(parseDiscountAmount("50a00")));
});

test("parsePrice extracts integer VND from numbers, thousand separators, units, and k-suffix", () => {
  // Ô trống -> 0
  assert.equal(parsePrice(""), 0);
  assert.equal(parsePrice("   "), 0);
  assert.equal(parsePrice(null), 0);
  assert.equal(parsePrice(undefined), 0);

  // Số thuần & làm tròn number
  assert.equal(parsePrice(3500), 3500);
  assert.equal(parsePrice(1300), 1300);
  assert.equal(parsePrice(3500.6), 3501);
  assert.equal(parsePrice("3500"), 3500);
  assert.equal(parsePrice("1300"), 1300);

  // Dấu phân cách hàng nghìn VN / US
  assert.equal(parsePrice("3.500"), 3500);
  assert.equal(parsePrice("12.000"), 12000);
  assert.equal(parsePrice("3,500"), 3500);
  assert.equal(parsePrice("20,000"), 20000);
  assert.equal(parsePrice("1.250.000"), 1250000);

  // Chuỗi lẫn chữ đơn vị / tiền tệ
  assert.equal(parsePrice("3500/viên"), 3500);
  assert.equal(parsePrice("3500/ viên"), 3500);
  assert.equal(parsePrice("300đồng/viên"), 300);
  assert.equal(parsePrice("1.300đồng/viên"), 1300);
  assert.equal(parsePrice("1.500đồng/viên."), 1500);
  assert.equal(parsePrice("12.000đồng/gói"), 12000);
  assert.equal(parsePrice("20.000đồng/chai"), 20000);
  assert.equal(parsePrice("5.000đồng/tuýp"), 5000);
  assert.equal(parsePrice("3.500đ"), 3500);
  assert.equal(parsePrice("3500 vnd"), 3500);
  assert.equal(parsePrice("20.000 đồng / 1 chai"), 20000);

  // Hậu tố k (x1000) & không nhận nhầm chữ k của từ khác
  assert.equal(parsePrice("3.5k"), 3500);
  assert.equal(parsePrice("3,5k"), 3500);
  assert.equal(parsePrice("12k"), 12000);
  assert.equal(parsePrice("12K/hộp"), 12000);
  assert.equal(parsePrice("3.5k/viên"), 3500);
  assert.equal(parsePrice("12000/khay"), 12000);
  assert.equal(parsePrice("12000 không VAT"), 12000);

  // Giá trị không hợp lệ
  assert.ok(Number.isNaN(parsePrice("abc")));
  assert.ok(Number.isNaN(parsePrice("50a00")));
});

test("normalizeBatchNumberInput defaults empty/whitespace/dash to KHONG-LO and keeps valid batches", () => {
  assert.deepEqual(normalizeBatchNumberInput(""), {
    batchNumber: DEFAULT_NO_BATCH_NUMBER,
    isMissingBatch: true,
  });
  assert.deepEqual(normalizeBatchNumberInput("   "), {
    batchNumber: DEFAULT_NO_BATCH_NUMBER,
    isMissingBatch: true,
  });
  assert.deepEqual(normalizeBatchNumberInput(null), {
    batchNumber: DEFAULT_NO_BATCH_NUMBER,
    isMissingBatch: true,
  });
  assert.deepEqual(normalizeBatchNumberInput(undefined), {
    batchNumber: DEFAULT_NO_BATCH_NUMBER,
    isMissingBatch: true,
  });
  assert.deepEqual(normalizeBatchNumberInput("-"), {
    batchNumber: DEFAULT_NO_BATCH_NUMBER,
    isMissingBatch: true,
  });
  assert.deepEqual(normalizeBatchNumberInput(" — "), {
    batchNumber: DEFAULT_NO_BATCH_NUMBER,
    isMissingBatch: true,
  });
  assert.deepEqual(normalizeBatchNumberInput("--"), {
    batchNumber: DEFAULT_NO_BATCH_NUMBER,
    isMissingBatch: true,
  });

  // Valid batch numbers preserve leading zeros & uppercase
  assert.deepEqual(normalizeBatchNumberInput("0081225"), {
    batchNumber: "0081225",
    isMissingBatch: false,
  });
  assert.deepEqual(normalizeBatchNumberInput(4726, "04726"), {
    batchNumber: "04726",
    isMissingBatch: false,
  });
  assert.deepEqual(normalizeBatchNumberInput("lot-01a"), {
    batchNumber: "LOT-01A",
    isMissingBatch: false,
  });
});

console.log(`\nALL ${passed} TESTS PASSED!`);

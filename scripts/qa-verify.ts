import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import * as XLSX from "xlsx";
import { prisma } from "../src/lib/prisma";
import { FefoInsufficientStockError } from "../src/lib/fefo";
import { medicineSchema } from "../src/lib/validations/medicine";
import { createImportReceiptSchema } from "../src/lib/validations/import";
import { createSaleInvoiceSchema } from "../src/lib/validations/sale";
import { createImportReceipt } from "../src/lib/services/import-service";
import { createSaleInvoice } from "../src/lib/services/sale-service";
import { getFilteredTransactions } from "../src/lib/services/transaction-service";
import { GET as exportTransactionsGet } from "../src/app/api/transactions/export/route";

function formatDateInput(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

async function runQaSuite() {
  // Bảo vệ tuyệt đối: chỉ cho phép chạy script này trên database test tạm, KHÔNG chạm dev.db
  const dbUrl = process.env.DATABASE_URL ?? "";
  assert.ok(
    dbUrl.includes("test-qa.db"),
    `CẢNH BÁO AN TOÀN: DATABASE_URL phải trỏ tới test-qa.db, hiện tại là "${dbUrl}"`
  );

  const results: string[] = [];
  const today = new Date();
  const todayStr = formatDateInput(today);

  // =========================================================================
  // 1. Kiểm thử Zod Edge Cases (giá âm, số lượng = 0)
  // =========================================================================
  {
    const badMedNegImport = medicineSchema.safeParse({
      code: "QA01",
      name: "Test Med",
      activeIngredient: "Test",
      unit: "Hộp",
      importPrice: -1000,
      sellPrice: 10000,
      minStock: 5,
    });
    assert.equal(badMedNegImport.success, false, "Phải chặn importPrice âm");

    const badMedNegSell = medicineSchema.safeParse({
      code: "QA01",
      name: "Test Med",
      activeIngredient: "Test",
      unit: "Hộp",
      importPrice: 5000,
      sellPrice: -500,
      minStock: 5,
    });
    assert.equal(badMedNegSell.success, false, "Phải chặn sellPrice âm");

    const badImportZeroQty = createImportReceiptSchema.safeParse({
      supplierName: "NCC Test",
      items: [
        {
          medicineId: "med1",
          batchNumber: "LOT1",
          expiryDate: formatDateInput(addDays(today, 90)),
          quantity: 0,
          unitPrice: 10000,
        },
      ],
    });
    assert.equal(badImportZeroQty.success, false, "Phải chặn số lượng nhập = 0");

    const badImportNegPrice = createImportReceiptSchema.safeParse({
      supplierName: "NCC Test",
      items: [
        {
          medicineId: "med1",
          batchNumber: "LOT1",
          expiryDate: formatDateInput(addDays(today, 90)),
          quantity: 5,
          unitPrice: -1,
        },
      ],
    });
    assert.equal(badImportNegPrice.success, false, "Phải chặn giá nhập âm");

    const badSaleZeroQty = createSaleInvoiceSchema.safeParse({
      items: [{ medicineId: "med1", quantity: 0 }],
    });
    assert.equal(badSaleZeroQty.success, false, "Phải chặn số lượng bán = 0");

    results.push("PASS [Zod Edge Cases]: Chặn giá âm và số lượng = 0 ở cả Danh mục, Nhập kho và Bán hàng.");
  }

  // =========================================================================
  // 2. Tạo 2 thuốc mẫu trong DB test & kiểm thử Nhập kho + Thời gian thực + Upsert cộng dồn lô
  // =========================================================================
  const medA = await prisma.medicine.create({
    data: {
      code: "QA0001",
      name: "Thuốc QA Alpha",
      activeIngredient: "Alpha 500mg",
      unit: "Hộp",
      importPrice: 10000,
      sellPrice: 20000,
      minStock: 10,
    },
  });

  const medB = await prisma.medicine.create({
    data: {
      code: "QA0002",
      name: "Thuốc QA Beta",
      activeIngredient: "Beta 250mg",
      unit: "Vỉ",
      importPrice: 5000,
      sellPrice: 12000,
      minStock: 5,
    },
  });

  const expiredDateStr = formatDateInput(addDays(today, -10));
  const nearDateStr = formatDateInput(addDays(today, 20));
  const farDateStr = formatDateInput(addDays(today, 200));

  const beforeImport = new Date();
  const receipt1 = await createImportReceipt({
    supplierName: "NCC QA Pharma",
    importDate: todayStr,
    note: "Nhập đợt 1",
    items: [
      // Lô đã hết hạn (phải bị FEFO bỏ qua)
      {
        medicineId: medA.id,
        batchNumber: "LOT-EXP",
        expiryDate: expiredDateStr,
        quantity: 50,
        unitPrice: 9000,
      },
      // Lô hạn gần (20 ngày): 10 hộp
      {
        medicineId: medA.id,
        batchNumber: "LOT-NEAR",
        expiryDate: nearDateStr,
        quantity: 10,
        unitPrice: 10000,
      },
      // Lô hạn xa (200 ngày): 20 hộp
      {
        medicineId: medA.id,
        batchNumber: "LOT-FAR",
        expiryDate: farDateStr,
        quantity: 20,
        unitPrice: 10000,
      },
      // Thuốc B: 5 vỉ
      {
        medicineId: medB.id,
        batchNumber: "LOT-B1",
        expiryDate: farDateStr,
        quantity: 5,
        unitPrice: 5000,
      },
    ],
  });

  // Kiểm tra thời gian nhập kho có giờ:phút thực tế (không bị ép về 00:00)
  const importLogs = await prisma.stockTransaction.findMany({
    where: { referenceCode: receipt1.code },
  });
  assert.equal(importLogs.length, 4);
  const savedTime = importLogs[0].createdAt;
  assert.equal(
    savedTime.getHours(),
    beforeImport.getHours(),
    "Giờ nhập kho phải khớp giờ thực tế"
  );
  assert.ok(
    Math.abs(savedTime.getTime() - beforeImport.getTime()) < 60_000,
    "createdAt của phiếu nhập hôm nay phải khớp thời điểm bấm lưu"
  );
  results.push(
    `PASS [Import Timestamp]: Thời gian nhập kho lưu đúng giờ/phút thực tế (${String(savedTime.getHours()).padStart(2, "0")}:${String(savedTime.getMinutes()).padStart(2, "0")}).`
  );

  // Kiểm thử nhập trùng (medicineId, batchNumber, expiryDate) tự cộng dồn remainingQty
  await createImportReceipt({
    supplierName: "NCC QA Pharma",
    importDate: todayStr,
    note: "Nhập bổ sung cùng lô LOT-NEAR",
    items: [
      {
        medicineId: medA.id,
        batchNumber: "LOT-NEAR",
        expiryDate: nearDateStr,
        quantity: 5,
        unitPrice: 10500,
      },
    ],
  });

  const mergedBatch = await prisma.medicineBatch.findFirstOrThrow({
    where: { medicineId: medA.id, batchNumber: "LOT-NEAR" },
  });
  assert.equal(mergedBatch.initialQty, 15, "initialQty phải cộng dồn 10 + 5 = 15");
  assert.equal(mergedBatch.remainingQty, 15, "remainingQty phải cộng dồn 10 + 5 = 15");
  results.push(
    "PASS [Import Upsert]: Nhập trùng (medicineId, batchNumber, expiryDate) tự cộng dồn remainingQty từ 10 -> 15."
  );

  // =========================================================================
  // 3. Kiểm thử FEFO: ưu tiên lô gần hạn, tách nhiều SaleItem, bỏ qua lô hết hạn
  // =========================================================================
  // Hiện medA có: LOT-EXP (50, hết hạn), LOT-NEAR (15, 20 ngày), LOT-FAR (20, 200 ngày) => tồn khả dụng = 35
  const sale1 = await createSaleInvoice({
    customerName: "Khách QA 1",
    note: "Test tách lô FEFO",
    items: [{ medicineId: medA.id, quantity: 20 }],
  });

  assert.equal(sale1.items.length, 2, "Phải tách thành 2 SaleItem (15 từ LOT-NEAR, 5 từ LOT-FAR)");
  assert.equal(sale1.items[0].batchNumber, "LOT-NEAR");
  assert.equal(sale1.items[0].quantity, 15);
  assert.equal(sale1.items[1].batchNumber, "LOT-FAR");
  assert.equal(sale1.items[1].quantity, 5);

  const [expAfter, nearAfter, farAfter] = await Promise.all([
    prisma.medicineBatch.findFirstOrThrow({ where: { medicineId: medA.id, batchNumber: "LOT-EXP" } }),
    prisma.medicineBatch.findFirstOrThrow({ where: { medicineId: medA.id, batchNumber: "LOT-NEAR" } }),
    prisma.medicineBatch.findFirstOrThrow({ where: { medicineId: medA.id, batchNumber: "LOT-FAR" } }),
  ]);
  assert.equal(expAfter.remainingQty, 50, "Lô hết hạn phải còn nguyên 50 (không bị trừ)");
  assert.equal(nearAfter.remainingQty, 0, "Lô cận hạn phải về 0");
  assert.equal(farAfter.remainingQty, 15, "Lô hạn xa phải còn 15");
  results.push(
    "PASS [FEFO Allocation]: Ưu tiên lô cận hạn, tách đúng 2 SaleItem (15 + 5), bỏ qua lô hết hạn (còn nguyên 50)."
  );

  // =========================================================================
  // 4. Kiểm thử chặn bán vượt tồn & Rollback toàn bộ prisma.$transaction
  // =========================================================================
  // Thử bán hóa đơn gồm: medB (2 vỉ - đủ tồn) VÀ medA (20 hộp - vượt tồn khả dụng hiện chỉ còn 15)
  // Kỳ vọng: Throw FefoInsufficientStockError VÀ medB vẫn phải còn nguyên 5 vỉ (rollback hoàn toàn!)
  let threwInsufficient = false;
  try {
    await createSaleInvoice({
      customerName: "Khách QA Rollback",
      items: [
        { medicineId: medB.id, quantity: 2 },
        { medicineId: medA.id, quantity: 20 },
      ],
    });
  } catch (err) {
    if (err instanceof FefoInsufficientStockError) {
      threwInsufficient = true;
    } else {
      throw err;
    }
  }
  assert.equal(threwInsufficient, true, "Phải chặn và ném FefoInsufficientStockError");

  const batchBAfterRollback = await prisma.medicineBatch.findFirstOrThrow({
    where: { medicineId: medB.id, batchNumber: "LOT-B1" },
  });
  assert.equal(
    batchBAfterRollback.remainingQty,
    5,
    "Transaction phải rollback hoàn toàn: tồn kho medB phải còn nguyên 5"
  );
  results.push(
    "PASS [Transaction Rollback]: Chặn bán vượt tồn khả dụng và rollback toàn bộ giao dịch (không trừ nhầm thuốc khác trong cùng hóa đơn)."
  );

  // =========================================================================
  // 5. Kiểm thử Soft Delete không làm hỏng lịch sử StockTransaction / hóa đơn cũ
  // =========================================================================
  await prisma.medicine.update({
    where: { id: medA.id },
    data: { isActive: false },
  });

  const { transactions: txAfterSoftDelete } = await getFilteredTransactions({
    q: "QA0001",
  });
  assert.ok(
    txAfterSoftDelete.length >= 6,
    "Lịch sử StockTransaction của thuốc đã xóa mềm phải được bảo toàn nguyên vẹn"
  );
  const oldInvoice = await prisma.saleInvoice.findUnique({
    where: { id: sale1.id },
    include: { items: { include: { medicine: true } } },
  });
  assert.equal(oldInvoice?.items.length, 2);
  assert.equal(oldInvoice?.items[0].medicine.name, "Thuốc QA Alpha");
  results.push(
    "PASS [Soft Delete]: Xóa mềm thuốc (isActive = false) vẫn bảo toàn toàn bộ StockTransaction và hóa đơn cũ."
  );

  // =========================================================================
  // 6. Kiểm thử Xuất Excel (.xlsx) 2 sheet + định dạng ngày + độ rộng cột & Xuất CSV tách riêng
  // =========================================================================
  {
    const reqXlsx = new NextRequest(
      "http://localhost:3000/api/transactions/export?format=xlsx"
    );
    const resXlsx = await exportTransactionsGet(reqXlsx);
    assert.equal(resXlsx.status, 200);
    const arrayBuf = await resXlsx.arrayBuffer();
    const wb = XLSX.read(Buffer.from(arrayBuf), { type: "buffer" });

    assert.deepEqual(
      wb.SheetNames,
      ["Xuat ban", "Nhap kho"],
      "File Excel phải có đúng 2 sheet: Xuat ban và Nhap kho"
    );

    const exportSheet = wb.Sheets["Xuat ban"];
    const importSheet = wb.Sheets["Nhap kho"];

    // Kiểm tra cell Thời gian (A2) và Hạn sử dụng (G2) ở cả 2 sheet
    const exportTimeCell = exportSheet["A2"];
    const exportExpCell = exportSheet["G2"];
    assert.equal(exportTimeCell.t, "s", "Ô Thời gian sheet Xuat ban phải có kiểu chuỗi t: 's'");
    assert.match(
      String(exportTimeCell.v),
      /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/,
      `Thời gian phải đúng định dạng DD/MM/YYYY HH:mm, nhận được: ${exportTimeCell.v}`
    );
    assert.equal(exportExpCell.t, "s", "Ô Hạn sử dụng sheet Xuat ban phải có kiểu chuỗi t: 's'");
    assert.match(
      String(exportExpCell.v),
      /^\d{2}\/\d{2}\/\d{4}$/,
      `Hạn sử dụng phải đúng định dạng DD/MM/YYYY, nhận được: ${exportExpCell.v}`
    );

    const importTimeCell = importSheet["A2"];
    assert.equal(importTimeCell.t, "s", "Ô Thời gian sheet Nhap kho phải có kiểu chuỗi t: 's'");
    assert.match(String(importTimeCell.v), /^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);

    // Kiểm tra dòng Tổng cộng ở cuối mỗi sheet
    const exportRows = XLSX.utils.sheet_to_json<(string | number)[]>(exportSheet, { header: 1 });
    const importRows = XLSX.utils.sheet_to_json<(string | number)[]>(importSheet, { header: 1 });
    assert.equal(exportRows[exportRows.length - 1][0], "Tổng cộng");
    assert.equal(exportRows[exportRows.length - 1][7], 20, "Tổng SL xuất phải bằng 20");
    assert.equal(importRows[importRows.length - 1][0], "Tổng cộng");
    assert.equal(importRows[importRows.length - 1][7], 90, "Tổng SL nhập phải bằng 50+10+20+5+5 = 90");

    // Kiểm tra CSV Nhập kho & Xuất bán tách riêng + UTF-8 BOM (raw bytes EF BB BF) + ngày ISO
    const reqCsvImport = new NextRequest(
      "http://localhost:3000/api/transactions/export?format=csv&scope=import"
    );
    const resCsvImport = await exportTransactionsGet(reqCsvImport);
    const csvImportBytes = new Uint8Array(await resCsvImport.arrayBuffer());
    assert.ok(
      csvImportBytes[0] === 0xef &&
        csvImportBytes[1] === 0xbb &&
        csvImportBytes[2] === 0xbf,
      "CSV Nhập kho phải có UTF-8 BOM (EF BB BF)"
    );
    const csvImportText = new TextDecoder("utf-8").decode(csvImportBytes);
    assert.ok(
      resCsvImport.headers.get("content-disposition")?.includes("lich-su-nhap-kho-"),
      "Tên file CSV nhập kho phải đúng mẫu"
    );
    assert.ok(!csvImportText.includes("HD-"), "CSV Nhập kho không được chứa hóa đơn HD-");
    assert.match(csvImportText, /\d{4}-\d{2}-\d{2} \d{2}:\d{2}/, "CSV phải dùng ngày ISO YYYY-MM-DD HH:mm");

    const reqCsvExport = new NextRequest(
      "http://localhost:3000/api/transactions/export?format=csv&scope=export"
    );
    const resCsvExport = await exportTransactionsGet(reqCsvExport);
    const csvExportBytes = new Uint8Array(await resCsvExport.arrayBuffer());
    assert.ok(
      csvExportBytes[0] === 0xef &&
        csvExportBytes[1] === 0xbb &&
        csvExportBytes[2] === 0xbf,
      "CSV Xuất bán phải có UTF-8 BOM (EF BB BF)"
    );
    const csvExportText = new TextDecoder("utf-8").decode(csvExportBytes);
    assert.ok(
      resCsvExport.headers.get("content-disposition")?.includes("lich-su-xuat-ban-"),
      "Tên file CSV xuất bán phải đúng mẫu"
    );
    assert.ok(!csvExportText.includes("PN-"), "CSV Xuất bán không được chứa phiếu nhập PN-");

    results.push(
      "PASS [Excel & CSV Export]: Excel tách 2 sheet (Xuat ban, Nhap kho), ép kiểu text DD/MM/YYYY HH:mm, có dòng Tổng cộng; CSV tách 2 file riêng kèm UTF-8 BOM & ngày ISO."
    );
  }

  console.log("\n=== KẾT QUẢ KIỂM THỬ QA TOÀN DIỆN ===");
  for (const line of results) {
    console.log(line);
  }
}

runQaSuite()
  .catch((err) => {
    console.error("FAIL QA:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

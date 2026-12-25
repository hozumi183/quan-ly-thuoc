import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function addDaysUtc(baseUtc: Date, days: number): Date {
  return new Date(baseUtc.getTime() + days * 24 * 60 * 60 * 1000);
}

async function main() {
  if (
    process.env.NODE_ENV === "production" &&
    process.env.ALLOW_PRODUCTION_SEED !== "true"
  ) {
    console.error(
      "[seed] Đã chặn chạy seed trên môi trường production để bảo vệ dữ liệu thật. Nếu thực sự cần, hãy truyền ALLOW_PRODUCTION_SEED=true."
    );
    process.exit(1);
  }

  console.log("Bắt đầu seed dữ liệu mẫu kho thuốc (idempotent, không ghi đè dữ liệu hiện có)...");

  const now = new Date();
  const vnShifted = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const today = new Date(
    Date.UTC(
      vnShifted.getUTCFullYear(),
      vnShifted.getUTCMonth(),
      vnShifted.getUTCDate()
    )
  );

  // 1. Upsert Nhà cung cấp mẫu
  const suppliersInput = [
    {
      name: "Công ty CP Dược Hậu Giang (DHG Pharma)",
      phone: "0292 3891 433",
      address: "288 Bis Nguyễn Văn Cừ, Ninh Kiều, Cần Thơ",
    },
    {
      name: "Công ty CP Dược phẩm Trung ương 1 (Pharbaco)",
      phone: "024 3845 4561",
      address: "160 Tôn Đức Thắng, Đống Đa, Hà Nội",
    },
    {
      name: "Công ty TNHH Dược phẩm Eco",
      phone: "1800 556 889",
      address: "148 Hoàng Hoa Thám, Tân Bình, TP.HCM",
    },
  ];

  const [dhg, pharbaco, eco] = await Promise.all(
    suppliersInput.map((s) =>
      prisma.supplier.upsert({
        where: { name: s.name },
        update: {},
        create: s,
      })
    )
  );

  // 2. Upsert Danh mục thuốc mẫu
  const medicinesData = [
    {
      code: "TH0001",
      name: "Hapacol 500mg",
      activeIngredient: "Paracetamol 500mg",
      unit: "Hộp",
      importPrice: 18000,
      sellPrice: 25000,
      minStock: 20,
    },
    {
      code: "TH0002",
      name: "Amoxicillin 500mg DHG",
      activeIngredient: "Amoxicillin trihydrate 500mg",
      unit: "Hộp",
      importPrice: 42000,
      sellPrice: 55000,
      minStock: 15,
    },
    {
      code: "TH0003",
      name: "Omeprazole 20mg",
      activeIngredient: "Omeprazole 20mg",
      unit: "Hộp",
      importPrice: 30000,
      sellPrice: 42000,
      minStock: 15,
    },
    {
      code: "TH0004",
      name: "Vitamin C 500mg",
      activeIngredient: "Acid Ascorbic 500mg",
      unit: "Hộp",
      importPrice: 22000,
      sellPrice: 32000,
      minStock: 25,
    },
    {
      code: "TH0005",
      name: "Loratadine 10mg",
      activeIngredient: "Loratadine 10mg",
      unit: "Vỉ",
      importPrice: 8000,
      sellPrice: 15000,
      minStock: 30,
    },
    {
      code: "TH0006",
      name: "Berberin 100mg",
      activeIngredient: "Berberin clorid 100mg",
      unit: "Lọ",
      importPrice: 15000,
      sellPrice: 24000,
      minStock: 20,
    },
    {
      code: "TH0007",
      name: "Nước muối sinh lý NaCl 0.9%",
      activeIngredient: "Natri clorid 0.9% (500ml)",
      unit: "Chai",
      importPrice: 6500,
      sellPrice: 10000,
      minStock: 40,
    },
    {
      code: "TH0008",
      name: "Oresol 245 vị cam",
      activeIngredient: "Glucose, NaCl, KCl, Natri citrat",
      unit: "Hộp",
      importPrice: 28000,
      sellPrice: 40000,
      minStock: 15,
    },
  ];

  const medicines = await Promise.all(
    medicinesData.map((m) =>
      prisma.medicine.upsert({
        where: { code: m.code },
        update: {},
        create: m,
      })
    )
  );
  const medByCode = Object.fromEntries(medicines.map((m) => [m.code, m]));

  // 3. Seed Phiếu nhập đầu kỳ & các lô mẫu (chỉ chạy nếu phiếu mẫu chưa tồn tại)
  const sampleReceiptCode = "PN-20261211-001";
  const existingReceipt = await prisma.importReceipt.findUnique({
    where: { code: sampleReceiptCode },
  });

  if (existingReceipt) {
    console.log(
      `Dữ liệu phiếu nhập/xuất mẫu (${sampleReceiptCode}) đã tồn tại — bỏ qua để tránh trùng lặp.`
    );
    return;
  }

  const importDate1 = new Date(
    addDaysUtc(today, -10).getTime() + 2 * 60 * 60 * 1000 + 15 * 60 * 1000
  ); // 09:15 giờ VN

  const batchConfigs = [
    { code: "TH0001", batchNumber: "LOT-HP-2601", expiryDate: addDaysUtc(today, 25), qty: 18, price: 18000 },
    { code: "TH0001", batchNumber: "LOT-HP-2608", expiryDate: addDaysUtc(today, 240), qty: 45, price: 18000 },
    { code: "TH0002", batchNumber: "LOT-AM-2602", expiryDate: addDaysUtc(today, 48), qty: 12, price: 42000 },
    { code: "TH0002", batchNumber: "LOT-AM-2609", expiryDate: addDaysUtc(today, 300), qty: 25, price: 42000 },
    { code: "TH0003", batchNumber: "LOT-OM-2605", expiryDate: addDaysUtc(today, 180), qty: 10, price: 30000 },
    { code: "TH0004", batchNumber: "LOT-VC-OLD", expiryDate: addDaysUtc(today, -5), qty: 6, price: 21000 },
    { code: "TH0004", batchNumber: "LOT-VC-2606", expiryDate: addDaysUtc(today, 150), qty: 35, price: 22000 },
    { code: "TH0005", batchNumber: "LOT-LO-2603", expiryDate: addDaysUtc(today, 35), qty: 12, price: 8000 },
    { code: "TH0006", batchNumber: "LOT-BB-2610", expiryDate: addDaysUtc(today, 365), qty: 40, price: 15000 },
    { code: "TH0007", batchNumber: "LOT-NM-2611", expiryDate: addDaysUtc(today, 400), qty: 80, price: 6500 },
  ];

  const totalImport1 = batchConfigs.reduce((sum, b) => sum + b.qty * b.price, 0);

  const receipt1 = await prisma.importReceipt.create({
    data: {
      code: sampleReceiptCode,
      supplierId: dhg.id,
      supplierName: dhg.name,
      importDate: importDate1,
      totalAmount: totalImport1,
      note: "Nhập hàng đầu kỳ mẫu (nhiều lô hạn sử dụng khác nhau)",
    },
  });

  const runningValidBalance: Record<string, number> = {};
  const batchByKey: Record<string, { id: string; remainingQty: number }> = {};

  for (const cfg of batchConfigs) {
    const med = medByCode[cfg.code];
    const batch = await prisma.medicineBatch.upsert({
      where: {
        medicineId_batchNumber_expiryDate: {
          medicineId: med.id,
          batchNumber: cfg.batchNumber,
          expiryDate: cfg.expiryDate,
        },
      },
      update: {},
      create: {
        medicineId: med.id,
        batchNumber: cfg.batchNumber,
        expiryDate: cfg.expiryDate,
        initialQty: cfg.qty,
        remainingQty: cfg.qty,
        importPrice: cfg.price,
      },
    });
    batchByKey[`${cfg.code}:${cfg.batchNumber}`] = {
      id: batch.id,
      remainingQty: batch.remainingQty,
    };

    await prisma.importItem.create({
      data: {
        receiptId: receipt1.id,
        medicineId: med.id,
        batchId: batch.id,
        batchNumber: cfg.batchNumber,
        expiryDate: cfg.expiryDate,
        quantity: cfg.qty,
        unitPrice: cfg.price,
        subtotal: cfg.qty * cfg.price,
      },
    });

    const isValid = cfg.expiryDate >= today;
    if (isValid) {
      runningValidBalance[med.id] = (runningValidBalance[med.id] ?? 0) + cfg.qty;
    }

    await prisma.stockTransaction.create({
      data: {
        type: "IMPORT",
        referenceCode: receipt1.code,
        medicineId: med.id,
        batchId: batch.id,
        quantityChange: cfg.qty,
        unitPrice: cfg.price,
        totalAmount: cfg.qty * cfg.price,
        balanceAfter: runningValidBalance[med.id] ?? 0,
        note: `Nhập từ ${dhg.name}`,
        createdAt: importDate1,
      },
    });
  }

  // 4. Seed 2 Hóa đơn bán lẻ mẫu (hôm qua và hôm nay) theo nguyên tắc FEFO
  const yesterdaySaleTime = new Date(
    addDaysUtc(today, -1).getTime() + 8 * 60 * 60 * 1000 + 30 * 60 * 1000
  ); // 15:30 giờ VN

  const saleItemsSpec = [
    {
      invoiceCode: "HD-20261220-001",
      customerName: "Nguyễn Văn An",
      saleDate: yesterdaySaleTime,
      lines: [
        { code: "TH0001", batchNumber: "LOT-HP-2601", qty: 5, sellPrice: 25000 },
        { code: "TH0003", batchNumber: "LOT-OM-2605", qty: 2, sellPrice: 42000 },
      ],
    },
    {
      invoiceCode: "HD-20261221-001",
      customerName: "Trần Thị Bình",
      saleDate: new Date(),
      lines: [
        { code: "TH0001", batchNumber: "LOT-HP-2601", qty: 3, sellPrice: 25000 },
        { code: "TH0007", batchNumber: "LOT-NM-2611", qty: 6, sellPrice: 10000 },
        { code: "TH0002", batchNumber: "LOT-AM-2602", qty: 2, sellPrice: 55000 },
      ],
    },
  ];

  for (const inv of saleItemsSpec) {
    const exists = await prisma.saleInvoice.findUnique({
      where: { code: inv.invoiceCode },
    });
    if (exists) continue;

    const totalAmount = inv.lines.reduce(
      (sum, l) => sum + l.qty * l.sellPrice,
      0
    );
    const invoice = await prisma.saleInvoice.create({
      data: {
        code: inv.invoiceCode,
        customerName: inv.customerName,
        saleDate: inv.saleDate,
        totalAmount,
        note: "Bán lẻ tại quầy",
      },
    });

    for (const line of inv.lines) {
      const med = medByCode[line.code];
      const batchRef = batchByKey[`${line.code}:${line.batchNumber}`];

      await prisma.medicineBatch.update({
        where: { id: batchRef.id },
        data: { remainingQty: { decrement: line.qty } },
      });

      runningValidBalance[med.id] = Math.max(
        0,
        (runningValidBalance[med.id] ?? 0) - line.qty
      );

      await prisma.saleItem.create({
        data: {
          invoiceId: invoice.id,
          medicineId: med.id,
          batchId: batchRef.id,
          quantity: line.qty,
          unitPrice: line.sellPrice,
          subtotal: line.qty * line.sellPrice,
        },
      });

      await prisma.stockTransaction.create({
        data: {
          type: "EXPORT",
          referenceCode: invoice.code,
          medicineId: med.id,
          batchId: batchRef.id,
          quantityChange: -line.qty,
          unitPrice: line.sellPrice,
          totalAmount: line.qty * line.sellPrice,
          balanceAfter: runningValidBalance[med.id],
          note: `Bán lẻ - ${inv.customerName}`,
          createdAt: inv.saleDate,
        },
      });
    }
  }

  console.log(
    `Hoàn tất seed dữ liệu mẫu: ${medicines.length} mặt hàng thuốc, 3 nhà cung cấp (${dhg.name}, ${pharbaco.name}, ${eco.name}), 1 phiếu nhập và 2 hóa đơn bán lẻ.`
  );
}

main()
  .catch((err) => {
    console.error("Lỗi khi chạy seed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

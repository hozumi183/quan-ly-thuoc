import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

// Nạp biến môi trường từ .env khi chạy trực tiếp bằng `npx tsx scripts/reset-for-production.ts`
function loadEnvIfNeeded() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadEnvIfNeeded();

const args = new Set(process.argv.slice(2));
const hasConfirmWipe = args.has("--confirm-wipe");
const shouldWipeStaff = args.has("--wipe-staff");

if (!hasConfirmWipe) {
  console.log("================================================================");
  console.log("[reset-for-production] THAO TÁC XÓA DỮ LIỆU TEST TRƯỚC DEPLOY");
  console.log("================================================================");
  console.log(
    "Để tránh xóa nhầm dữ liệu, script BẮT BUỘC phải truyền cờ --confirm-wipe."
  );
  console.log("");
  console.log("Cách chạy:");
  console.log(
    "  1) Dọn sạch dữ liệu thuốc/kho/hóa đơn/khách/combo (giữ PharmacySetting & mọi tài khoản):"
  );
  console.log("     npx tsx scripts/reset-for-production.ts --confirm-wipe");
  console.log("");
  console.log(
    "  2) Dọn sạch dữ liệu + xóa luôn các tài khoản STAFF (chỉ giữ lại tài khoản ADMIN & PharmacySetting):"
  );
  console.log(
    "     npx tsx scripts/reset-for-production.ts --confirm-wipe --wipe-staff"
  );
  console.log("================================================================");
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  console.log(
    `[reset-for-production] Bắt đầu dọn dữ liệu test (wipeStaff=${shouldWipeStaff})...`
  );

  const stats = await prisma.$transaction(
    async (tx) => {
      const deleted: { table: string; count: number }[] = [];

      const stockTx = await tx.stockTransaction.deleteMany();
      deleted.push({ table: "StockTransaction", count: stockTx.count });

      const saleItems = await tx.saleItem.deleteMany();
      deleted.push({ table: "SaleItem", count: saleItems.count });

      const saleInvoices = await tx.saleInvoice.deleteMany();
      deleted.push({ table: "SaleInvoice", count: saleInvoices.count });

      const importItems = await tx.importItem.deleteMany();
      deleted.push({ table: "ImportItem", count: importItems.count });

      const importReceipts = await tx.importReceipt.deleteMany();
      deleted.push({ table: "ImportReceipt", count: importReceipts.count });

      const auditItems = await tx.inventoryAuditItem.deleteMany();
      deleted.push({ table: "InventoryAuditItem", count: auditItems.count });

      const audits = await tx.inventoryAudit.deleteMany();
      deleted.push({ table: "InventoryAudit", count: audits.count });

      const comboItems = await tx.doseComboItem.deleteMany();
      deleted.push({ table: "DoseComboItem", count: comboItems.count });

      const combos = await tx.doseCombo.deleteMany();
      deleted.push({ table: "DoseCombo", count: combos.count });

      const medicineUnits = await tx.medicineUnit.deleteMany();
      deleted.push({ table: "MedicineUnit", count: medicineUnits.count });

      const medicineBatches = await tx.medicineBatch.deleteMany();
      deleted.push({ table: "MedicineBatch", count: medicineBatches.count });

      const medicines = await tx.medicine.deleteMany();
      deleted.push({ table: "Medicine", count: medicines.count });

      const customers = await tx.customer.deleteMany();
      deleted.push({ table: "Customer", count: customers.count });

      const suppliers = await tx.supplier.deleteMany();
      deleted.push({ table: "Supplier", count: suppliers.count });

      const codeCounters = await tx.codeCounter.deleteMany();
      deleted.push({ table: "CodeCounter", count: codeCounters.count });

      if (shouldWipeStaff) {
        const staffUsers = await tx.user.deleteMany({
          where: { role: "STAFF" },
        });
        deleted.push({ table: "User (STAFF)", count: staffUsers.count });
      }

      const [adminCount, remainingStaffCount, settingCount] = await Promise.all([
        tx.user.count({ where: { role: "ADMIN" } }),
        tx.user.count({ where: { role: "STAFF" } }),
        tx.pharmacySetting.count(),
      ]);

      return {
        deleted,
        preserved: {
          adminCount,
          remainingStaffCount,
          settingCount,
        },
      };
    },
    { timeout: 60000, maxWait: 10000 }
  );

  const totalDeleted = stats.deleted.reduce((sum, r) => sum + r.count, 0);

  console.log("================================================================");
  console.log("[reset-for-production] ĐÃ DỌN SẠCH DỮ LIỆU TEST THÀNH CÔNG!");
  console.log("----------------------------------------------------------------");
  for (const row of stats.deleted) {
    console.log(`  - ${row.table.padEnd(20, " ")} : ${row.count} bản ghi`);
  }
  console.log("----------------------------------------------------------------");
  console.log(`  Tổng số bản ghi đã xóa : ${totalDeleted}`);
  console.log(
    `  Giữ nguyên             : ${stats.preserved.settingCount} cấu hình PharmacySetting, ${stats.preserved.adminCount} tài khoản ADMIN, ${stats.preserved.remainingStaffCount} tài khoản STAFF`
  );
  console.log("================================================================");
}

main()
  .catch((err) => {
    console.error("[reset-for-production] Lỗi khi dọn dữ liệu:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

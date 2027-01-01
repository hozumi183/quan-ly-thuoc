import type { Metadata } from "next";
import { requirePageUser } from "@/lib/auth";
import { getImportPageData } from "@/lib/services/import-service";
import { getOpeningStockReport } from "@/lib/services/opening-stock-service";
import { getAuditPageData } from "@/lib/services/audit-service";
import { InventoryTabsClient } from "@/components/opening-stock/inventory-tabs-client";

export const metadata: Metadata = {
  title: "Kiểm kê / Tồn đầu kỳ",
};

export const dynamic = "force-dynamic";

export default async function OpeningStockPage() {
  await requirePageUser(["ADMIN"]);

  const [importData, openingReport, auditData] = await Promise.all([
    getImportPageData({ types: ["OPENING_STOCK"] }),
    getOpeningStockReport(),
    getAuditPageData(),
  ]);

  return (
    <InventoryTabsClient
      initialOpeningReceipts={importData.receipts}
      initialMedicines={importData.medicines}
      initialOpeningReport={openingReport}
      initialAuditBatches={auditData.batches}
      initialAudits={auditData.audits}
    />
  );
}

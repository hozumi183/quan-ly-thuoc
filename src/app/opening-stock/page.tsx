import { getImportPageData } from "@/lib/services/import-service";
import { OpeningStockClient } from "@/components/opening-stock/opening-stock-client";

export const dynamic = "force-dynamic";

export default async function OpeningStockPage() {
  const { receipts, medicines } = await getImportPageData({
    types: ["OPENING_STOCK", "AUDIT"],
  });

  return (
    <OpeningStockClient
      initialReceipts={receipts}
      initialMedicines={medicines}
    />
  );
}
